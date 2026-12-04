"use strict";

const $ = id => document.getElementById(id);
const params = new URLSearchParams(location.search);
let lang = params.get("lang") === "ko" ? "ko" : "en", mode = 0, active = null, idle, previous = "";
const drafts = ["", "", ""];
let settings = {ai:false, provider:null, link_scan:true, remote_rendering:false};
const kiosk = params.has("kiosk");
const t = (en, ko) => lang === "ko" ? ko : en;
const local = pair => t(...pair);
const modes = [
  {name:["Check a message","메시지 검사"], route:"checks/message", icon:"message",
    label:["Paste a message","메시지 붙여넣기"], hint:["Paste a text, email, or chat message here","문자, 이메일, 채팅 메시지를 붙여넣어 주세요"],
    submit:["Check message","메시지 검사하기"], samples:[
      [["Delivery scam","배송 사기"],["[Parcel notice] Final notice: pay a redelivery fee within 30 minutes. Reply with your verification code.","[배송 안내] 마지막 통보입니다. 30분 내에 재배송비를 결제하고 인증번호를 회신하세요."]],
      [["Campus message","학교 메시지"],["Our study group meets in the library at 3 PM. Bring your notes.","스터디 모임은 오후 3시에 도서관에서 시작합니다. 필기 노트를 가져오세요."]]
    ]},
  {name:["Check a link","링크 검사"], route:"checks/url", icon:"link",
    label:["Paste a link","링크 붙여넣기"], hint:["https://example.org/","https://example.org/"],
    submit:["Check link","링크 검사하기"], samples:[
      [["Public test page","공개 테스트 페이지"],["https://example.org/","https://example.org/"]],
      [["Lookalike example","유사 주소 예시"],["https://paypal-verify.example/sign-in","https://paypal-verify.example/sign-in"]]
    ]},
  {name:["Get help","대처 방법"], route:"assistant", icon:"help",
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
const intros = [
  [["Does this look like a scam?","이거 사기일까요?"], ["Check a suspicious text before you reply, tap, or pay.","답장하거나 링크를 누르기 전에 의심스러운 메시지를 확인해 보세요."]],
  [["Should I open this link?","이 링크 눌러도 될까요?"], ["Paste the address here to check it before you open it.","링크를 열기 전에 주소를 여기에 붙여넣어 확인해 보세요."]],
  [["Already clicked or paid?","이미 눌렀거나 송금했나요?"], ["Tell us what happened. We’ll show you what to do next.","어떤 일이 있었는지 알려 주세요. 지금 할 수 있는 일을 안내해 드릴게요."]]
];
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
  passwordCheckup.reset();
  passwordCheckup.localize();
  armIdle();
}

function armIdle() {
  clearTimeout(idle);
  if (kiosk) idle = setTimeout(newSession, 120000);
}

function consentText() {
  const ai = settings.ai ? t("We remove some personal details before sending text to the AI service.", "일부 개인정보를 가린 텍스트를 AI 서비스에 보냅니다.")
    : t("AI is unavailable on this booth device.", "이 기기에서는 AI를 사용할 수 없습니다.");
  if (!settings.link_scan) return ai;
  return ai + (settings.remote_rendering
    ? t(" The scanner or Firecrawl may read public links.", "검사기 또는 Firecrawl이 공개 링크를 읽을 수 있습니다.")
    : t(" The checker may read public links without opening them on your device.", "이 기기에서 링크를 열지 않고도 공개 페이지를 확인할 수 있습니다."));
}

function render() {
  const item = modes[mode];
  document.documentElement.lang = lang;
  const [heading, note] = intros[mode];
  $("heading").textContent = local(heading);
  $("intro-note").textContent = local(note);
  $("language").textContent = t("한국어", "English");
  $("language").lang = t("ko", "en");
  $("reset").textContent = t("New session", "다시 시작");
  const game = new URL("/game", location.origin);
  if (kiosk) game.searchParams.set("kiosk", "");
  if (lang === "ko") game.searchParams.set("lang", "ko");
  $("game-link").href = game.pathname + game.search;
  $("game-label").textContent = t("Scam Arena", "스캠 아레나");
  $("game-note").textContent = t("Practice spotting scams in a quick quiz.", "간단한 퀴즈로 사기를 구별하는 연습을 해 보세요.");
  $("password-link").href = "/password-checkup" + game.search;
  $("password-back-link").href = "/" + game.search;
  $("password-label").textContent = t("Password Checkup", "비밀번호 점검");
  $("password-note").textContent = t("Create a strong password or review your habits.", "강한 비밀번호를 만들거나 사용 습관을 점검해 보세요.");
  $("tools-heading").textContent = t("More safety tools", "다른 안전 도구");
  $("nav").setAttribute("aria-label", t("Safety tools","안전 도구"));
  $("findings-title").textContent = mode === 2 ? t("What to do now","지금 할 일") : t("Check result","검사 결과");
  $("title").textContent = local(item.name);
  $("nav").replaceChildren();
  modes.forEach((value, i) => {
    const control = button($("nav"), local(value.name), () => choose(i, true), "mode");
    const icon = el("span", null, undefined, "mode-icon " + value.icon + "-mode-icon");
    icon.setAttribute("aria-hidden", "true");
    control.prepend(icon);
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
  const hint = el("p", form, t("Leave out passwords, verification codes, card numbers, and private sign-in links.", "비밀번호, 인증번호, 카드번호, 개인 로그인 링크는 빼고 입력해 주세요."), "field-hint");
  hint.id = "entry-hint";
  input.setAttribute("aria-describedby", hint.id);
  const consent = el("div", form, undefined, "consent");
  const option = el("label", consent);
  const checkbox = el("input", option);
  checkbox.id = "online";
  checkbox.type = "checkbox";
  checkbox.checked = true;
  option.append(document.createTextNode(mode === 2 ? t("Use AI when available","가능하면 AI 사용") : t("Allow online checks","온라인 검사 허용")));
  const disclosure = el("p", consent, consentText());
  disclosure.id = "online-hint";
  checkbox.setAttribute("aria-describedby", disclosure.id);
  const send = el("button", form, local(item.submit), "primary");
  send.id = "submit";
  const error = el("p", form, "", "error");
  error.setAttribute("role", "alert");
  error.hidden = true;
  const examples = el("div", form, undefined, "examples");
  el("p", examples, t("Try an example", "예시로 해 보기"), "examples-label");
  const samples = el("div", examples, undefined, "samples");
  for (const [title, value] of item.samples) {
    button(samples, local(title), () => {
      input.value = local(value);
      error.hidden = true;
      input.focus();
    }, "sample");
  }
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
    const body = {text:value, language:lang, online};
    if (mode === 2 && previous) body.context = previous;
    const response = await fetch("/api/v1/" + item.route, {
      method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify(body), signal:request.signal
    });
    const data = await response.json();
    if ((response.status === 503 && data.reason)) {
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
    const isDeliveryDemo = mode === 0 && modes[0].samples[0][1].includes(value);
    showResult(data, isDeliveryDemo);
    $("result").focus({preventScroll:true});
    $("findings").scrollIntoView({block:"nearest"});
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

function showResult(data, isDeliveryDemo) {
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
    const caught = isDeliveryDemo && (level === "high" || level === "suspicious");
    const resultHeading = caught ? t("Caught it.","수상한 메시지를 잡았어요.") : heading;
    if (isDeliveryDemo) el("p", verdict, t("Delivery scam example","배송 사기 예시"), "verdict-context");
    el("h3", verdict, resultHeading);
    if (caught) el("p", verdict, heading, "verdict-status");
    el("p", verdict, data.summary);
    list(stack, t("What to do now","지금 할 일"), data.actions || [data.action], true);
    const signals = (data.indicators || []).map(item => item.detail);
    const observations = (data.reasons || []).map(item => item.text);
    if (signals.length) list(stack, level === "low" ? t("Signals considered","검토한 신호") : t("Warning signs found","발견한 경고 신호"), signals);
    if (observations.length) list(stack, t("AI observations","AI 검토 내용"), observations);
    previous = [heading, data.summary, ...signals.slice(0,4)].join(" ").slice(0, 900);
    button(stack, t("Get help with what happened","상황에 맞는 도움 받기"), () => { choose(2); $("entry").focus(); }, "secondary");
    $("announcement").textContent = caught ? resultHeading + " " + heading : heading;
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

function setupPasswordCoach() {
  const draft = $("password-draft");
  const feedback = $("password-feedback");
  const suggestion = $("password-suggestion");
  const output = $("generated-password");
  const failure = $("generator-error");
  const groups = ["abcdefghijklmnopqrstuvwxyz", "ABCDEFGHIJKLMNOPQRSTUVWXYZ", "0123456789", "!@#$%&*+-_"];
  const alphabet = groups.join("");
  const cutoff = 256 - 256 % alphabet.length;
  const sequences = ["abcdefghijklmnopqrstuvwxyz", "01234567890", "qwertyuiop", "asdfghjkl", "zxcvbnm"];

  function updateLab() {
    const length = Number($("guess-length").value);
    const size = {digits: 10, letters: 52, mixed: alphabet.length}[$("guess-alphabet").value];
    const seconds = (size ** length + 1) / 2_000_000;
    const year = 365.25 * 24 * 60 * 60;
    const units = [
      [year, t("years", "년")], [86400, t("days", "일")],
      [3600, t("hours", "시간")], [60, t("minutes", "분")],
      [1, t("seconds", "초")], [0.001, t("ms", "밀리초")]
    ];
    const [scale, unit] = units.find(([threshold]) => seconds >= threshold) || units.at(-1);
    const amount = seconds / scale;
    const format = new Intl.NumberFormat(lang, {maximumSignificantDigits: 2, notation: amount >= 1e6 ? "scientific" : "standard"});
    $("guess-length-label").textContent = length;
    $("guess-time").textContent = t("About ", "약 ") + format.format(amount) + " " + unit;
  }

  function updateMix(value) {
    const types = [
      [/\p{Lu}/u, t("Uppercase", "대문자")],
      [/\p{Ll}/u, t("Lowercase", "소문자")],
      [/\p{Nd}/u, t("Numbers", "숫자")],
      [/[\p{P}\p{S}]/u, t("Symbols", "특수문자")],
      [/\s/u, t("Spaces", "공백")]
    ];
    $("password-mix").hidden = !value;
    $("password-types").replaceChildren(...types.map(([pattern, label]) => {
      const item = document.createElement("li");
      const present = pattern.test(value);
      item.dataset.present = String(present);
      item.textContent = label + ": " + (present ? t("present", "있음") : t("none", "없음"));
      return item;
    }));
  }

  function generate() {
    if (!globalThis.crypto?.getRandomValues) {
      failure.hidden = false;
      failure.textContent = t("Secure generation is unavailable in this browser.", "이 브라우저에서는 안전한 비밀번호를 생성할 수 없어요.");
      return;
    }
    const bytes = new Uint8Array(32);
    let value;
    do {
      value = "";
      while (value.length < 24) {
        globalThis.crypto.getRandomValues(bytes);
        for (const byte of bytes) {
          if (byte < cutoff) value += alphabet[byte % alphabet.length];
          if (value.length === 24) break;
        }
      }
    } while (!groups.every(group => [...value].some(char => group.includes(char))));
    output.textContent = value;
    suggestion.hidden = false;
    failure.hidden = true;
  }

  function update() {
    const value = draft.value;
    updateMix(value);
    updateLab();
    feedback.hidden = !value;
    if (!value) return;
    const length = [...value].length;
    const lower = value.normalize("NFKC").toLowerCase();
    const hasSequence = sequences.some(sequence =>
      [sequence, [...sequence].reverse().join("")].some(line =>
        [...line].some((_, i) => i + 4 <= line.length && lower.includes(line.slice(i, i + 4)))
      )
    );
    const hasRepeat = /([^\s])\1{2,}|^(.{1,6})\2+$/u.test(lower);
    const hasCommonWord = /password|passw0rd|qwerty|letmein|iloveyou|admin|비밀번호/u.test(lower);
    const hasYear = /(?:19|20)\d{2}/.test(lower);
    const flagged = length < 15 || hasSequence || hasRepeat || hasCommonWord || hasYear;
    feedback.className = "checkup-section verdict " + (flagged ? "caution" : "low");
    $("password-verdict").textContent = flagged
      ? t("Needs work", "더 개선할 수 있어요")
      : t("Good length, no obvious patterns", "길이가 충분하고 뚜렷한 패턴이 없어요");
    const messages = [t(length + " characters. " + (length < 15 ? "Try at least 15." : "Good length for a draft."),
      length + "자예요. " + (length < 15 ? "15자 이상을 목표로 해 보세요." : "초안으로 충분히 긴 편이에요."))];
    if (hasSequence) messages.push(t("It contains a keyboard or number sequence. Adding a symbol won’t hide it.", "키보드나 숫자 순서가 보여요. 특수문자를 붙여도 이 패턴은 남아요."));
    if (hasRepeat) messages.push(t("Repeating a character or a short chunk adds less protection than using random characters.", "글자나 짧은 문자열을 반복하는 것보다 무작위 문자를 쓰는 편이 안전해요."));
    if (hasCommonWord) messages.push(t("It contains a common password word. Pick a random alternative instead.", "흔한 비밀번호에 들어가는 단어가 있어요. 무작위로 만든 비밀번호를 써 보세요."));
    if (hasYear) messages.push(t("It includes what looks like a year. Avoid dates tied to you, such as your birth year.", "연도처럼 보이는 숫자가 있어요. 태어난 해처럼 나와 관련된 날짜는 피하세요."));
    if (!flagged) messages.push(t("Make sure this draft is unique and doesn’t include personal details the coach can’t recognize.", "다른 계정과 중복되지 않는지, 점검에서 알아볼 수 없는 개인정보가 들어 있지 않은지 확인하세요."));
    $("password-signals").replaceChildren(...messages.map(message => {
      const item = document.createElement("li");
      item.textContent = message;
      return item;
    }));
  }

  function clear() {
    draft.value = "";
    output.textContent = "";
    $("password-verdict").textContent = "";
    $("password-signals").replaceChildren();
    $("password-types").replaceChildren();
    $("password-mix").hidden = true;
    feedback.hidden = true;
    suggestion.hidden = true;
    failure.hidden = true;
  }

  draft.addEventListener("input", () => {
    update();
    if (draft.value && suggestion.hidden && failure.hidden) generate();
  });
  $("generate-password").addEventListener("click", generate);
  $("guess-length").addEventListener("input", updateLab);
  $("guess-alphabet").addEventListener("change", updateLab);
  return {clear, update};
}

function setupPasswordCheckup() {
  let recommendation = "";
  const coach = setupPasswordCoach();

  const copy = {
    back: ["Back to checker", "검사 화면으로 돌아가기"],
    heading: ["Password Checkup", "비밀번호 점검"],
    intro: ["Generate a new password or explore what makes one harder to guess.", "새 비밀번호를 만들거나 어떤 비밀번호가 추측하기 어려운지 알아보세요."],
    generatorHeading: ["Password generator", "비밀번호 생성기"],
    draftAction: ["Check a practice password", "연습용 비밀번호 확인하기"],
    habitsAction: ["Check my password habits", "내 비밀번호 사용 습관 점검하기"],
    habitsIntro: ["Think of one account and answer three questions.", "계정 하나를 떠올리고 세 질문에 답해 보세요."],
    reuse: ["Do you use the same password on another account?", "다른 계정에서도 같은 비밀번호를 쓰나요?"],
    guessable: ["Does it include something easy to guess, like your name or birthday?", "이름이나 생일처럼 쉽게 짐작할 수 있는 정보가 들어 있나요?"],
    mfa: ["Is two-step verification turned on?", "2단계 인증을 켜 두었나요?"],
    yes: ["Yes", "예"],
    no: ["No", "아니요"],
    unsure: ["Not sure", "잘 모르겠어요"],
    submit: ["Show my next step", "먼저 할 일 보기"],
    missing: ["Choose an answer for all three questions.", "세 질문에 모두 답해 주세요."],
    result: ["What to do first", "먼저 할 일"],
    changeReused: ["Give this account a password you don’t use anywhere else. If you reuse your email password, change that one first because other accounts may use your email for password resets.", "이 계정에는 다른 곳에서 쓰지 않는 비밀번호를 설정하세요. 이메일 비밀번호를 재사용 중이라면 이메일부터 바꾸세요. 다른 계정의 비밀번호를 이메일로 재설정할 수 있기 때문이에요."],
    checkReuse: ["Check your password manager for reused passwords. If you find one on your email account, replace it with a unique password first.", "비밀번호 관리 도구에서 중복된 비밀번호가 있는지 확인해 보세요. 이메일 계정에 같은 비밀번호를 쓰고 있다면 이메일부터 고유한 비밀번호로 바꾸세요."],
    changeGuessable: ["Use a password manager to generate a long, random password for this account.", "비밀번호 관리 도구로 이 계정에 쓸 길고 무작위인 비밀번호를 만들어 보세요."],
    enableMfa: ["Open this account’s security settings and turn on two-step verification if it’s off.", "이 계정의 보안 설정에서 2단계 인증이 켜져 있는지 확인하세요. 꺼져 있다면 켜 주세요."],
    keep: ["Make sure you can recover this account if you lose access to your second step. Check the recovery options in its security settings.", "2단계 인증에 쓰는 기기를 잃어버려도 계정을 되찾을 수 있도록 보안 설정에서 복구 방법을 확인하세요."],
    coachNote: ["Try a practice draft. On a shared device, never type a password you already use. The coach checks your draft in this browser.", "연습용 비밀번호를 입력해 보세요. 공용 기기에서는 실제 비밀번호를 입력하지 마세요. 입력한 내용은 이 브라우저 안에서만 확인해요."],
    draftLabel: ["Practice password", "연습용 비밀번호"],
    mixHeading: ["What your draft includes", "입력한 비밀번호에 들어 있는 문자"],
    mixTip: ["If a site requires numbers or symbols, mix them in unpredictably. Length and uniqueness matter more than ticking every box.", "사이트에서 숫자나 특수문자를 요구하면 예측하기 어렵게 섞어 보세요. 모든 종류를 넣는 것보다 길고 다른 곳과 겹치지 않는 비밀번호를 만드는 게 더 중요해요."],
    generate: ["Generate a strong password", "강한 비밀번호 만들기"],
    suggestion: ["Random suggestion · 24 characters", "무작위 추천 · 24자"],
    coachLimit: ["This check can spot common patterns. It can’t tell if a password has leaked or is reused. Use a unique password for each account, save it in a password manager, and turn on two-step verification.", "이 점검은 흔한 패턴을 찾지만 유출이나 재사용 여부는 알 수 없어요. 계정마다 다른 비밀번호를 관리 도구에 저장하고 2단계 인증을 켜세요."],
    labHeading: ["Explore guessing times", "비밀번호 추측 시간 살펴보기"],
    labIntro: ["Change the length and character set to see how the average guessing time changes for a fully random password.", "길이와 문자 종류를 바꿔 보세요. 완전히 무작위인 비밀번호를 맞히는 데 걸리는 평균 시간이 어떻게 달라지는지 볼 수 있어요."],
    labLength: ["Length", "길이"],
    labSet: ["Character set", "문자 종류"],
    labDigits: ["Numbers only", "숫자만"],
    labLetters: ["Uppercase and lowercase letters", "대문자와 소문자"],
    labMixed: ["Letters, numbers, and symbols", "영문자, 숫자, 특수문자"],
    labLimit: ["This model assumes one million guesses per second and independent random characters. Real guessing speeds vary. The result doesn’t estimate the time to guess your draft.", "초당 100만 번을 시도하고 각 문자를 독립적으로 무작위 선택했다고 가정해요. 실제 속도는 다를 수 있으며 입력한 비밀번호의 추측 시간을 뜻하지 않아요."],
    demoHeading: ["Why reuse is risky", "같은 비밀번호를 쓰면 왜 위험할까요?"],
    demoIntro: ["Imagine that a fictional campus club site leaks its passwords. What happens to a student’s email account?", "가상의 동아리 사이트에서 비밀번호가 유출됐다고 가정해 볼게요. 학생의 이메일 계정에는 어떤 영향이 있을까요?"],
    demoToggle: ["Use a different password for email", "이메일에 다른 비밀번호 쓰기"],
    demoShared: ["With the same password, the club leak puts the email account at risk too.", "같은 비밀번호를 쓰면 동아리 사이트에서 유출된 비밀번호로 이메일 계정에도 접근할 수 있어요."],
    demoUnique: ["With a different password, the leaked password won’t unlock the email account.", "다른 비밀번호를 쓰면 동아리 사이트에서 유출된 비밀번호로는 이메일에 로그인할 수 없어요."]
  };

  const text = key => t(...copy[key]);

  function nextStep({reuse, guessable, mfa}) {
    if (reuse === "yes") return "changeReused";
    if (guessable === "yes") return "changeGuessable";
    if (reuse === "unsure") return "checkReuse";
    if (guessable === "unsure") return "changeGuessable";
    if (mfa !== "yes") return "enableMfa";
    return "keep";
  }

  function updateDemo() {
    const unique = $("unique-password").checked;
    $("reuse-outcome").textContent = text(unique ? "demoUnique" : "demoShared");
    $("reuse-outcome").className = "verdict " + (unique ? "low" : "caution");
  }

  function localize() {
    $("password-checkup").querySelectorAll("[data-copy]").forEach(node => {
      node.textContent = text(node.dataset.copy);
    });
    $("checkup-error").textContent = text("missing");
    if (recommendation) $("next-step").textContent = text(recommendation);
    coach.update();
    updateDemo();
  }

  function reset() {
    $("checkup").reset();
    $("password-checkup").querySelectorAll(".password-option[open]").forEach(panel => { panel.open = false; });
    $("unique-password").checked = false;
    $("checkup-error").hidden = true;
    $("checkup-result").hidden = true;
    $("next-step").textContent = "";
    recommendation = "";
    coach.clear();
    updateDemo();
  }

  $("checkup").addEventListener("submit", event => {
    event.preventDefault();
    const form = event.currentTarget;
    const answers = new FormData(form);
    const missing = ["reuse", "guessable", "mfa"].find(name => !answers.has(name));
    $("checkup-error").hidden = !missing;
    if (missing) {
      form.elements[missing][0].focus();
      return;
    }
    recommendation = nextStep(Object.fromEntries(answers));
    $("next-step").textContent = text(recommendation);
    $("checkup-result").hidden = false;
    $("checkup-result").focus();
  });
  $("checkup").addEventListener("change", () => {
    recommendation = "";
    $("checkup-result").hidden = true;
    $("checkup-error").hidden = true;
  });
  $("unique-password").addEventListener("change", updateDemo);
  reset();
  $("checkup").hidden = false;
  $("checkup-loading").hidden = true;
  $("unique-password").disabled = false;
  return {reset, localize, clearDraft: coach.clear};
}

const passwordCheckup = setupPasswordCheckup();

async function openPasswordPage(event) {
  if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  const destination = new URL(event.currentTarget.href);
  try {
    const response = await fetch(destination.pathname + destination.search);
    if (response.ok) {
      location.assign(destination.href);
      return;
    }
  } catch (_) {}
  // An already running booth server may predate the password page route.
  destination.pathname = "/";
  destination.searchParams.set("tool", "password");
  location.assign(destination.href);
}

function showTool(moveFocus = false) {
  const onCoach = location.hash === "#password-coach";
  const onPasswordPage = location.pathname === "/password-checkup" || params.get("tool") === "password" ||
    location.hash === "#password-checkup" || onCoach;
  if (!onPasswordPage) passwordCheckup.clearDraft();
  $("checker").hidden = onPasswordPage;
  $("password-checkup").hidden = !onPasswordPage;
  document.title = onPasswordPage ? t("CYBERGUARD · Password Checkup", "CYBERGUARD · 비밀번호 점검") : "CYBERGUARD · TU All Fest";
  if (moveFocus) $(onCoach ? "generate-password" : onPasswordPage ? "password-heading" : "heading").focus();
}

$("language").addEventListener("click", () => {
  lang = t("ko","en");
  choose(mode);
  passwordCheckup.localize();
  showTool();
});
window.addEventListener("hashchange", () => showTool(true));
window.addEventListener("pagehide", passwordCheckup.clearDraft);
$("password-link").addEventListener("click", openPasswordPage);
$("reset").addEventListener("click", newSession);
["pointerdown","keydown","input"].forEach(event => document.addEventListener(event, armIdle, {passive:true}));
fetch("/api/v1/health").then(response => response.ok ? response.json() : null).then(data => {
  if (!data) return;
  settings = data;
  if ($("online-hint")) $("online-hint").textContent = consentText();
}).catch(() => {});
render();
passwordCheckup.localize();
showTool(location.hash === "#password-coach");
armIdle();
