"use strict";

const $ = id => document.getElementById(id);
let lang = "en", mode = 0, active = null, idle, previous = "";
const drafts = ["", "", ""];
let settings = {ai:false, provider:null, link_scan:true, remote_rendering:false};
const kiosk = new URLSearchParams(location.search).has("kiosk");
const t = (en, ko) => lang === "ko" ? ko : en;
const local = pair => t(...pair);
const modes = [
  {name:["Message check","메시지 검사"], icon:"✉", route:"checks/message",
    label:["Paste a message","메시지 붙여넣기"], hint:["Paste a text, email, or DM here…","문자, 이메일, DM을 붙여넣으세요…"],
    submit:["Check message","메시지 검사하기"], samples:[
      [["Delivery scam example","배송 사기 예시"],["[Parcel notice] Final notice: pay a redelivery fee within 30 minutes. Reply with your verification code.","[배송 안내] 마지막 통보입니다. 30분 내에 재배송비를 결제하고 인증번호를 회신하세요."]],
      [["Campus message example","학교 메시지 예시"],["Our study group meets in the library at 3 PM. Bring your notes.","스터디 모임은 오후 3시에 도서관에서 시작합니다. 필기 노트를 가져오세요."]]
    ]},
  {name:["Link check","링크 검사"], icon:"⛓", route:"checks/url",
    label:["Paste a link","링크 붙여넣기"], hint:["https://example.org/","https://example.org/"],
    submit:["Inspect link","링크 검사하기"], samples:[
      [["Public test page","공개 테스트 페이지"],["https://example.org/","https://example.org/"]],
      [["Lookalike example","유사 주소 예시"],["https://paypal-verify.example/sign-in","https://paypal-verify.example/sign-in"]]
    ]},
  {name:["Ask for help","도움 요청"], icon:"?", route:"assistant",
    label:["What happened?","무슨 일이 있었나요?"], hint:["I opened a message link and entered my password. What should I do?","메시지 링크에서 비밀번호를 입력했어요. 어떻게 해야 하나요?"],
    submit:["Get next steps","대처 방법 보기"], samples:[
      [["I clicked a link","링크를 눌렀어요"],["I clicked the link in a suspicious message. What should I do now?","의심스러운 메시지의 링크를 눌렀어요. 어떻게 해야 하나요?"]],
      [["I entered a password","비밀번호를 입력했어요"],["I entered my password on a page from a suspicious message. What do I do first?","의심스러운 메시지의 페이지에 비밀번호를 입력했어요. 무엇부터 해야 하나요?"]],
      [["I sent money","송금했어요"],["I sent money after receiving a suspicious message. What should I do now?","의심스러운 메시지를 받고 송금했어요. 어떻게 해야 하나요?"]]
    ]}
];
const verdicts = {
  high:["High risk","고위험"], suspicious:["Suspicious","의심스러움"], caution:["Verify first","먼저 확인하세요"],
  low:["No warning signs found","경고 신호를 찾지 못했습니다"], unverified:["Destination unverified","목적지 확인 불가"]
};
const failures = {
  not_configured:["AI setup is required.","AI 설정이 필요합니다."],
  not_requested:["Online checks were turned off.","온라인 검사가 꺼져 있었습니다."],
  network_blocked:["The operating system denied the booth server’s outbound AI connection.","운영체제가 서버의 외부 AI 연결을 차단했습니다."],
  dns_failed:["The booth server could not resolve the AI service’s hostname.","서버에서 AI 서비스의 도메인을 찾을 수 없습니다."],
  tls_failed:["The secure connection to the AI service failed. Check the booth computer’s clock and trusted certificates.","AI 서비스 보안 연결에 실패했습니다. 시간과 인증서를 확인하세요."],
  provider_timeout:["The AI service took too long to respond. Try again.","AI 서비스 응답이 지연되었습니다. 다시 시도하세요."],
  network_unavailable:["The AI service could not be reached from this device.","이 기기에서 AI 서비스에 연결할 수 없습니다."],
  api_key_rejected:["The AI provider rejected its credentials.","AI 서비스가 인증 정보를 거부했습니다."],
  provider_access_denied:["The AI provider denied access to this model.","AI 서비스의 모델 접근이 거부되었습니다."],
  model_unavailable:["The configured model is unavailable.","설정된 모델을 사용할 수 없습니다."],
  local_rate_limit:["AI is busy. Try again in a moment.","AI가 사용 중입니다. 잠시 후 다시 시도하세요."],
  provider_rate_limit:["The AI service reached its request limit.","AI 서비스의 요청 한도에 도달했습니다."],
  provider_unavailable:["The AI models are temporarily unavailable.","AI 모델을 일시적으로 사용할 수 없습니다."],
  cooling_down:["AI is busy. Try again in a moment.","AI가 사용 중입니다. 잠시 후 다시 시도하세요."]
};

function el(tag, parent, value, className) {
  const node = document.createElement(tag);
  if (value !== undefined) node.textContent = value;
  if (className) node.className = className;
  if (parent) parent.append(node);
  return node;
}

function button(parent, label, handler, className) {
  const control = el("button", parent, label, className);
  control.type = "button";
  control.addEventListener("click", handler);
  return control;
}

function cancel() {
  if (active) active.abort();
  active = null;
  $("result").removeAttribute("aria-busy");
}

function choose(index, focus = false) {
  if ($("entry")) drafts[mode] = $("entry").value;
  cancel();
  mode = index;
  render();
  if (focus) $("nav").children[mode].focus();
}

function newSession() {
  previous = "";
  lang = "en";
  if ($("entry")) $("entry").value = "";
  drafts.fill("");
  choose(0);
  armIdle();
}

function armIdle() {
  clearTimeout(idle);
  if (kiosk) idle = setTimeout(newSession, 120000);
}

function consentText() {
  const ai = settings.ai ? t("The AI service receives the text after basic redaction.", "일부 개인정보를 가린 텍스트를 AI 서비스에 보냅니다.")
    : t("AI is unavailable on this booth device.", "이 기기에서는 AI를 사용할 수 없습니다.");
  if (!settings.link_scan) return ai;
  return ai + (settings.remote_rendering
    ? t(" Public links may be read by the scanner or rendered by Firecrawl.", "공개 링크를 검사기가 읽거나 Firecrawl에서 렌더링할 수 있습니다.")
    : t(" The scanner can read public pages without opening them in your browser.", "브라우저에서 페이지를 열지 않고 검사기가 공개 페이지를 읽습니다."));
}

function render() {
  const item = modes[mode];
  document.documentElement.lang = lang;
  $("heading").textContent = t("Does this look like a scam?", "이거 사기일까요?");
  $("language").textContent = t("한국어", "English");
  $("language").lang = t("ko", "en");
  $("reset").textContent = t("New session", "새 세션");
  $("nav").setAttribute("aria-label", t("Safety tools","안전 도구"));
  $("findings-title").textContent = mode === 2 ? t("Your next steps","대처 방법") : t("Findings","검사 결과");
  $("title").textContent = local(item.name);
  $("nav").replaceChildren();
  modes.forEach((value, i) => {
    const control = button($("nav"), undefined, () => choose(i, true), "mode");
    el("span", control, value.icon).setAttribute("aria-hidden", "true");
    control.append(document.createTextNode(local(value.name)));
    control.setAttribute("aria-pressed", String(i === mode));
    control.setAttribute("aria-controls", "panel");
  });
  $("content").replaceChildren();
  const form = el("form", $("content"));
  el("label", form, local(item.label), "field-label").htmlFor = "entry";
  const input = el(mode === 1 ? "input" : "textarea", form);
  input.id = "entry";
  input.maxLength = 4000;
  input.required = true;
  input.autocomplete = "off";
  input.spellcheck = false;
  input.placeholder = local(item.hint);
  input.value = drafts[mode];
  if (mode === 1) {
    input.type = "text";
    input.inputMode = "url";
    input.autocapitalize = "none";
  }
  const hint = el("p", form, t("Remove real passwords, codes, card numbers, and private sign-in links.", "실제 비밀번호, 인증번호, 카드번호, 개인 로그인 링크는 삭제하세요."), "field-hint");
  hint.id = "entry-hint";
  input.setAttribute("aria-describedby", hint.id);
  const samples = el("div", form, undefined, "samples");
  for (const [title, value] of item.samples) {
    button(samples, local(title), () => {
      input.value = local(value);
      input.focus();
    }, "sample");
  }
  const consent = el("div", form, undefined, "consent");
  const option = el("label", consent);
  const checkbox = el("input", option);
  checkbox.id = "online";
  checkbox.type = "checkbox";
  checkbox.checked = true;
  option.append(document.createTextNode(mode === 2 ? t("Use AI when available","가능하면 AI 사용") : t("Use AI and inspect linked pages when available","가능하면 AI와 링크 페이지 검사 사용")));
  const disclosure = el("p", consent, consentText());
  disclosure.id = "online-hint";
  checkbox.setAttribute("aria-describedby", disclosure.id);
  const send = el("button", form, local(item.submit), "primary");
  send.id = "submit";
  const error = el("p", form, "", "error");
  error.setAttribute("role", "alert");
  error.hidden = true;
  form.addEventListener("submit", event => {
    event.preventDefault();
    const value = input.value.trim();
    if (!value) {
      error.textContent = t("Enter something to check first.","먼저 검사할 내용을 입력하세요.");
      error.hidden = false;
      input.focus();
      return;
    }
    submit(item, value, checkbox.checked, error, send);
  });
  $("announcement").textContent = "";
  showEmpty();
}

function showEmpty() {
  $("result").replaceChildren();
  $("findings").hidden = true;
}

async function submit(item, value, online, error, send) {
  cancel();
  const request = new AbortController();
  active = request;
  send.disabled = true;
  $("findings").hidden = false;
  error.hidden = true;
  $("result").replaceChildren();
  const box = el("div", $("result"), undefined, "empty");
  const progress = t("Checking your submission…","입력한 내용을 검사 중입니다…");
  el("h3", box, progress);
  el("p", box, online ? t("Live checks and AI may take a few seconds.","실시간 검사와 AI 검토에 시간이 걸릴 수 있습니다.") : t("Running the built-in checks.","기본 검사 중입니다."));
  $("announcement").textContent = progress;
  $("result").setAttribute("aria-busy","true");
  let timedOut = false;
  const timer = setTimeout(() => { timedOut = true; request.abort(); }, 100000);
  try {
    const body = {text:value, language:lang, online, require_ai:online};
    if (mode === 2 && previous) body.context = previous;
    const response = await fetch("/api/v1/" + item.route, {
      method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify(body), signal:request.signal
    });
    const data = await response.json();
    if ((response.status === 503 && data.reason) || (online && response.ok && data.analysis?.mode !== "ai")) {
      const detail = failures[data.reason || data.analysis?.offline_reason];
      const lines = [detail ? local(detail) : t("The AI service could not complete this review. Please retry.", "AI 검토를 완료하지 못했습니다. 다시 시도해 주세요.")];
      for (const page of data.evidence || []) {
        const host = new URL(page.input_url).hostname;
        const reader = page.page_reader === "firecrawl" ? "Firecrawl" : t("the static scanner", "정적 검사기");
        lines.push(page.page_content ? t(host + " was read by " + reader + ".", host + " 페이지 확인 완료 (" + reader + ").") : t("Page content could not be verified for " + host + ".", host + " 페이지 내용을 확인하지 못했습니다."));
      }
      throw Error(lines.join(" "));
    }
    if (!response.ok) throw Error(response.status === 429 ? t("The booth is busy. Try again in a moment.","잠시 후 다시 시도하세요.") : data.error);
    if (active !== request) return;
    showResult(data);
    if (matchMedia("(max-width: 660px)").matches) {
      $("result").focus({preventScroll:true});
      $("findings").scrollIntoView({block:"start"});
    }
  } catch (failure) {
    if (active !== request) return;
    showEmpty();
    error.textContent = timedOut ? t("This check took too long. Try again or turn off online checks.","검사 시간이 초과되었습니다. 다시 시도하거나 온라인 검사를 끄세요.")
      : failure instanceof TypeError ? t("Could not reach the booth server. Check the connection and try again.","서버에 연결할 수 없습니다. 연결을 확인하고 다시 시도하세요.") : failure.message;
    error.hidden = false;
    $("announcement").textContent = "";
  } finally {
    clearTimeout(timer);
    if (active === request) {
      active = null;
      send.disabled = false;
      $("result").removeAttribute("aria-busy");
    }
  }
}

function list(parent, heading, items, ordered = false) {
  const box = el("section", parent, undefined, "result-section" + (ordered ? " next" : ""));
  el("h3", box, heading);
  const group = el(ordered ? "ol" : "ul", box);
  items.forEach(item => el("li", group, item));
}

function formatAnswer(parent, answer) {
  const box = el("div", parent, undefined, "answer");
  let group = null;
  answer.split(/\r?\n/).forEach(line => {
    const clean = line.trim().replace(/\*\*/g, "");
    if (!clean) { group = null; return; }
    const match = clean.match(/^(\d+[.)]|[-•])\s+(.*)$/);
    if (!match) { el("p", box, clean); group = null; return; }
    const tag = /^\d/.test(match[1]) ? "ol" : "ul";
    if (!group || group.localName !== tag) group = el(tag, box);
    el("li", group, match[2]);
  });
}

function showResult(data) {
  const out = $("result");
  out.replaceChildren();
  const stack = el("div", out, undefined, "result-stack");
  if (typeof data.answer === "string") {
    formatAnswer(stack, data.answer);
    $("announcement").textContent = t("Your next steps are ready.","대처 방법이 준비되었습니다.");
  } else {
    const level = data.level === "low" && data.unverified ? "unverified" : data.level;
    const heading = local(verdicts[level] || verdicts.unverified);
    const verdict = el("section", stack, undefined, "verdict " + level);
    el("h3", verdict, heading);
    el("p", verdict, data.summary);
    list(stack, t("What to do now","지금 할 일"), data.actions || [data.action], true);
    const signals = (data.indicators || []).map(item => item.detail);
    const observations = (data.reasons || []).map(item => item.text);
    if (signals.length) list(stack, level === "low" ? t("Signals considered","검토한 신호") : t("Warning signs found","발견한 경고 신호"), signals);
    if (observations.length) list(stack, t("AI observations","AI 검토 내용"), observations);
    previous = [heading, data.summary, ...signals.slice(0,4)].join(" ").slice(0, 900);
    button(stack, t("Get help with what happened","상황에 맞는 도움 받기"), () => { choose(2); $("entry").focus(); }, "secondary");
    $("announcement").textContent = heading;
  }
  const coverage = el("div", stack, undefined, "coverage");
  const source = data.analysis || {};
  el("span", coverage, source.mode === "ai" ? t("AI reviewed","AI 검토 완료") : t("Built-in guidance","기본 안내"), "badge");
  const pages = data.evidence || [];
  if (pages.length) {
    const read = pages.filter(item => item.page_content).length;
    el("span", coverage, t(read + " of " + pages.length + " pages read", pages.length + "개 중 " + read + "개 페이지 읽음"), "badge");
    const details = el("details", stack, undefined, "result-section");
    details.open = mode === 1;
    el("summary", details, t("Link evidence","링크 검사 근거"));
    pages.forEach(item => {
      const row = el("div", details, undefined, "evidence-line");
      let host = t("Unknown host","알 수 없는 호스트");
      try { host = new URL(item.final_url).hostname; } catch (_) {}
      el("strong", row, host);
      try {
        const original = new URL(item.input_url).hostname;
        if (original !== host) el("p", row, t("Redirected from ", "이 주소에서 이동함: ") + original, "detail");
      } catch (_) {}
      const via = item.page_reader === "firecrawl" ? t("Rendered by Firecrawl","Firecrawl 렌더링")
        : item.page_content ? t("Read by the static scanner","정적 검사기로 읽음") : t("Page content unverified","페이지 내용 확인 불가");
      el("p", row, via + (item.title ? " · " + item.title : ""), "detail");
      if (item.asks_for && item.asks_for.length) {
        const labels = {password:t("password","비밀번호"),otp:t("verification code","인증번호"),financial_or_id:t("payment or ID details","결제 또는 신분 정보")};
        el("p", row, t("Detected form fields: ","감지한 입력 항목: ") + item.asks_for.map(field => labels[field] || field).join(", "), "detail");
      }
    });
  }
  const reason = source.offline_reason;
  if (reason) el("p", stack, failures[reason] ? local(failures[reason]) : t("AI did not return a usable answer for this request.","이 요청에 대해 AI의 응답을 사용할 수 없습니다."), "fine");
  if (data.limitation) el("p", stack, data.limitation, "fine");
}

$("language").addEventListener("click", () => { lang = t("ko","en"); choose(mode); });
$("reset").addEventListener("click", newSession);
["pointerdown","keydown","input"].forEach(event => document.addEventListener(event, armIdle, {passive:true}));
fetch("/api/v1/health").then(response => response.ok ? response.json() : null).then(data => {
  if (!data) return;
  settings = data;
  if ($("online-hint")) $("online-hint").textContent = consentText();
}).catch(() => {});
render();
armIdle();
