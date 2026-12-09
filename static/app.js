"use strict";

const $ = id => document.getElementById(id);
let lang = "en", mode = 0, active = null, idle, previous = "";
let simulatorSession = null;
let voiceEnabled = false, theme = "dark", activeAudio = null, activeAudioUrl = null;
try { theme = localStorage.getItem("cg-theme") === "light" ? "light" : "dark"; } catch (_) {}
const simulatorModel = window.CYBERGUARD_SIMULATOR;
const simulatorMode = 3;
const drafts = ["", "", ""];
let settings = {ai:false, provider:null, link_scan:true, remote_rendering:false, tts:false, tts_provider:null, stt:false};
const kiosk = new URLSearchParams(location.search).has("kiosk");
const t = (en, ko) => lang === "ko" ? ko : en;
const local = pair => Array.isArray(pair) ? t(...pair) : t(pair.en, pair.ko);
const modes = [
  {name:["Message check","메시지 검사"], icon:"message", route:"checks/message",
    label:["Paste a message","메시지 붙여넣기"], hint:["Paste a text, email, or DM here…","문자, 이메일, DM을 붙여넣으세요…"],
    submit:["Check message","메시지 검사하기"], samples:[
      [["Delivery scam example","배송 사기 예시"],["[Parcel notice] Final notice: pay a redelivery fee within 30 minutes. Reply with your verification code.","[배송 안내] 마지막 통보입니다. 30분 내에 재배송비를 결제하고 인증번호를 회신하세요."]],
      [["Campus message example","학교 메시지 예시"],["Our study group meets in the library at 3 PM. Bring your notes.","스터디 모임은 오후 3시에 도서관에서 시작합니다. 필기 노트를 가져오세요."]]
    ]},
  {name:["Link check","링크 검사"], icon:"link", route:"checks/url",
    label:["Paste a link","링크 붙여넣기"], hint:["https://example.org/","https://example.org/"],
    submit:["Inspect link","링크 검사하기"], samples:[
      [["Public test page","공개 테스트 페이지"],["https://example.org/","https://example.org/"]],
      [["Lookalike example","유사 주소 예시"],["https://paypal-verify.example/sign-in","https://paypal-verify.example/sign-in"]]
    ]},
  {name:["Ask for help","도움 요청"], icon:"help", route:"assistant",
    label:["What happened?","무슨 일이 있었나요?"], hint:["I opened a message link and entered my password. What should I do?","메시지 링크에서 비밀번호를 입력했어요. 어떻게 해야 하나요?"],
    submit:["Get next steps","대처 방법 보기"], samples:[
      [["I clicked a link","링크를 눌렀어요"],["I clicked the link in a suspicious message. What should I do now?","의심스러운 메시지의 링크를 눌렀어요. 어떻게 해야 하나요?"]],
      [["I entered a password","비밀번호를 입력했어요"],["I entered my password on a page from a suspicious message. What do I do first?","의심스러운 메시지의 페이지에 비밀번호를 입력했어요. 무엇부터 해야 하나요?"]],
      [["I sent money","송금했어요"],["I sent money after receiving a suspicious message. What should I do now?","의심스러운 메시지를 받고 송금했어요. 어떻게 해야 하나요?"]]
    ]},
  {name:["Scam simulator","사기 시뮬레이터"], icon:"target", route:null}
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

function svgIcon(name) {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("class", "icon-svg");
  const paths = {
    "volume-on": ["M11 5 6 9H2v6h4l5 4V5Z", "M15.5 8.5a5 5 0 0 1 0 7", "M18.5 5.5a9 9 0 0 1 0 13"],
    "volume-off": ["M11 5 6 9H2v6h4l5 4V5Z", "M22 9l-6 6", "M16 9l6 6"],
    "sun": ["M12 3v2", "M12 19v2", "M4.93 4.93l1.41 1.41", "M17.66 17.66l1.41 1.41", "M3 12h2", "M19 12h2", "M4.93 19.07l1.41-1.41", "M17.66 6.34l1.41-1.41", "M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z"],
    "moon": ["M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79Z"],
    "message": ["M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z", "M8 9h8", "M8 13h5"],
    "link": ["M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71", "M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"],
    "help": ["M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20Z", "M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z", "M4.93 4.93l4.24 4.24", "M14.83 14.83l4.24 4.24", "M14.83 9.17l4.24-4.24", "M4.93 19.07l4.24-4.24"],
    "target": ["M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20Z", "M12 18a6 6 0 1 0 0-12 6 6 0 0 0 0 12Z", "M12 14a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z"],
    "shield": ["M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z"],
    "shield-check": ["M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z", "m9 12 2 2 4-4"],
    "alert": ["M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z", "M12 9v4", "M12 17h.01"],
    "octagon": ["M7.86 2h8.28L22 7.86v8.28L16.14 22H7.86L2 16.14V7.86L7.86 2Z", "M12 8v4", "M12 16h.01"],
    "eye-off": ["M9.88 9.88a3 3 0 1 0 4.24 4.24", "M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68", "M6.61 6.61A13.53 13.53 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61", "M2 2l20 20"],
    "check": ["M20 6 9 17l-5-5"],
    "arrow": ["M5 12h14", "m12 5 7 7-7 7"],
    "plus": ["M12 5v14", "M5 12h14"],
    "lock": ["M5 11h14v10H5z", "M8 11V7a4 4 0 0 1 8 0v4"],
    "globe": ["M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20Z", "M2 12h20", "M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10Z"],
    "search": ["M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16Z", "m21 21-4.35-4.35"],
    "flag": ["M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z", "M4 22v-7"],
    "x": ["M18 6 6 18", "M6 6l12 12"],
    "spark": ["M12 3v4", "M12 17v4", "M3 12h4", "M17 12h4", "m5.6 5.6 2.8 2.8", "m15.6 15.6 2.8 2.8", "m5.6 18.4 2.8-2.8", "m15.6 8.4 2.8-2.8"],
    "award": ["M12 15a7 7 0 1 0 0-14 7 7 0 0 0 0 14Z", "M8.21 13.89 7 23l5-3 5 3-1.21-9.12"],
    "info": ["M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20Z", "M12 16v-4", "M12 8h.01"],
    "mic": ["M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z", "M19 10v2a7 7 0 0 1-14 0v-2", "M12 19v3"],
    "stop": ["M7 7h10v10H7z"]
  };
  (paths[name] || []).forEach(d => {
    const p = document.createElementNS(ns, "path");
    p.setAttribute("d", d);
    svg.append(p);
  });
  return svg;
}

function setIcon(target, name) {
  if (!target) return;
  target.replaceChildren(svgIcon(name));
}

function speakButton(parent, handler) {
  const btn = button(parent, undefined, () => handler(btn), "speak-btn");
  btn.append(svgIcon("volume-on"), document.createTextNode(t("Read aloud", "음성으로 듣기")));
  return btn;
}

function setHud(state, text) {
  const orb = $("jarvis-orb"), hud = $("hud-text");
  if (orb) {
    orb.classList.toggle("is-scanning", state === "scanning");
    orb.classList.toggle("is-speaking", state === "speaking");
  }
  if (hud) hud.textContent = text || t("SENTINEL READY", "센티넬 대기 중");
  if (state !== "speaking") document.querySelectorAll(".speak-btn.is-speaking").forEach(b => b.classList.remove("is-speaking"));
}

let speechToken = 0, speechFetch = null, audioCtx = null;

function stopSpeech() {
  speechToken++;
  if (speechFetch) {
    try { speechFetch.abort(); } catch (_) {}
    speechFetch = null;
  }
  document.querySelectorAll(".speak-btn.is-speaking").forEach(b => b.classList.remove("is-speaking"));
  if (activeAudio) {
    try { activeAudio.pause(); } catch (_) {}
    activeAudio = null;
  }
  if (activeAudioUrl) {
    URL.revokeObjectURL(activeAudioUrl);
    activeAudioUrl = null;
  }
  try {
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
  } catch (_) {}
  setHud("idle");
}

function playChime(kind) {
  if (!voiceEnabled) return;
  try {
    // Reuse one context: browsers cap live AudioContexts, so creating one per chime silences them after a few checks.
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    if (!audioCtx) audioCtx = new Ctx();
    const ctx = audioCtx;
    if (ctx.state === "suspended") ctx.resume().catch(() => {});
    const notes = kind === "warn" ? [440, 349.23] : [523.25, 659.25];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator(), gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.001, ctx.currentTime + i * 0.11);
      gain.gain.exponentialRampToValueAtTime(0.045, ctx.currentTime + i * 0.11 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + i * 0.11 + 0.22);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(ctx.currentTime + i * 0.11);
      osc.stop(ctx.currentTime + i * 0.11 + 0.24);
    });
  } catch (_) {}
}

function speakFallback(text) {
  if (!text || !("speechSynthesis" in window)) {
    setHud("idle");
    return;
  }
  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = lang === "ko" ? "ko-KR" : "en-US";
    utter.rate = 1.02;
    const voices = window.speechSynthesis.getVoices();
    const match = voices.find(v => v.lang.toLowerCase().startsWith(lang));
    if (match) utter.voice = match;
    utter.onstart = () => setHud("speaking", t("SPEAKING…", "음성 안내 중…"));
    utter.onend = () => setHud("idle");
    utter.onerror = () => setHud("idle");
    window.speechSynthesis.speak(utter);
  } catch (_) {
    setHud("idle");
  }
}

async function speakText(text, trigger) {
  if (!text) return;
  stopSpeech();
  // Each call owns a token so a slow, superseded TTS response can never start playing over a newer one.
  const token = speechToken;
  if (trigger) trigger.classList.add("is-speaking");
  if (settings.tts) {
    const request = new AbortController();
    speechFetch = request;
    const timer = setTimeout(() => request.abort(), 20000);
    try {
      setHud("speaking", t("SPEAKING…", "음성 안내 중…"));
      const resp = await fetch("/api/v1/tts", {
        method: "POST",
        headers: {"Content-Type": "application/json"},
        body: JSON.stringify({text, language: lang}),
        signal: request.signal
      });
      if (token !== speechToken) return;
      if (resp.ok) {
        const blob = await resp.blob();
        if (token !== speechToken) return;
        activeAudioUrl = URL.createObjectURL(blob);
        activeAudio = new Audio(activeAudioUrl);
        activeAudio.onended = () => stopSpeech();
        activeAudio.onerror = () => stopSpeech();
        await activeAudio.play();
        return;
      }
    } catch (_) {
      if (token !== speechToken) return;
    } finally {
      clearTimeout(timer);
      if (speechFetch === request) speechFetch = null;
    }
  }
  speakFallback(text);
}

function applyTheme() {
  if (theme === "light") document.documentElement.setAttribute("data-theme", "light");
  else document.documentElement.removeAttribute("data-theme");
  const themeColor = document.querySelector('meta[name="theme-color"]');
  if (themeColor) themeColor.content = theme === "light" ? "#f4f7f1" : "#050c1a";
  const btn = $("theme-toggle");
  if (!btn) return;
  btn.setAttribute("aria-pressed", String(theme === "light"));
  setIcon(btn.querySelector(".btn-ico"), theme === "light" ? "moon" : "sun");
  btn.querySelector(".btn-txt").textContent = theme === "light" ? t("Dark", "다크") : t("Light", "라이트");
}

function updateVoiceButton() {
  const btn = $("voice-toggle");
  if (!btn) return;
  btn.setAttribute("aria-pressed", String(voiceEnabled));
  setIcon(btn.querySelector(".btn-ico"), voiceEnabled ? "volume-on" : "volume-off");
  btn.querySelector(".btn-txt").textContent = voiceEnabled ? t("Voice on", "음성 켜짐") : t("Voice", "음성");
}

// ---------------------------------------------------------------- microphone (ElevenLabs speech-to-text)
let mic = null;

function micAvailable() {
  return !!(settings.stt && window.isSecureContext && navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.MediaRecorder);
}

function updateMicAvailability() {
  document.querySelectorAll(".mic-btn").forEach(btn => { btn.hidden = !micAvailable(); });
}

function micStatus(text, isError) {
  const node = $("mic-status");
  if (!node) return;
  node.textContent = text || "";
  node.hidden = !text;
  node.classList.toggle("is-error", !!isError);
}

function stopMic(transcribe) {
  if (!mic) return;
  const session = mic;
  session.send = transcribe;
  clearInterval(session.timer);
  if (session.recorder.state !== "inactive") session.recorder.stop();
  else finishMic(session);
}

function releaseMic(session) {
  session.stream.getTracks().forEach(track => track.stop());
  if (session.ctx) session.ctx.close().catch(() => {});
  if (mic === session) mic = null;
  const btn = session.button;
  if (btn && btn.isConnected) {
    btn.classList.remove("is-listening");
    btn.style.setProperty("--mic-level", 0);
    btn.setAttribute("aria-pressed", "false");
    btn.setAttribute("aria-label", t("Speak instead of typing", "말로 입력하기"));
    btn.replaceChildren(svgIcon("mic"));
  }
}

async function finishMic(session) {
  releaseMic(session);
  if (!session.send) { micStatus(""); return; }
  const blob = new Blob(session.chunks, {type: session.mime});
  if (!session.heard || blob.size < 1000) {
    micStatus(t("I didn't catch that. Tap the mic and try again.", "잘 듣지 못했어요. 마이크를 다시 눌러 말씀해 주세요."), true);
    return;
  }
  const btn = session.button;
  if (btn.isConnected) { btn.classList.add("is-busy"); btn.disabled = true; }
  micStatus(t("Turning your voice into text…", "음성을 글자로 바꾸는 중…"));
  try {
    const audio = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result).split(",")[1] || "");
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });
    const response = await fetch("/api/v1/stt", {
      method: "POST", headers: {"Content-Type": "application/json"},
      body: JSON.stringify({audio, mime: session.mime, language: lang})
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data.text) throw Error(data.error || "empty");
    if (!session.input.isConnected) return;
    const input = session.input;
    input.value = (input.value.trim() ? input.value.trim() + " " : "") + data.text;
    input.dispatchEvent(new Event("input"));
    input.focus();
    micStatus(t("Check the text, fix anything I misheard, then press the button below.", "글자를 확인하고 잘못 들은 부분을 고친 뒤 아래 버튼을 누르세요."));
  } catch (_) {
    micStatus(t("Voice input isn't available right now. Please type instead.", "지금은 음성 입력을 사용할 수 없습니다. 직접 입력해 주세요."), true);
  } finally {
    if (btn.isConnected) { btn.classList.remove("is-busy"); btn.disabled = false; }
  }
}

async function startMic(button, input) {
  if (mic) { stopMic(true); return; }
  stopSpeech();  // never record our own read-aloud voice
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({audio: {echoCancellation: true, noiseSuppression: true, autoGainControl: true}});
  } catch (_) {
    micStatus(t("Microphone permission was blocked. Allow it in the browser, or type instead.", "마이크 권한이 차단되었습니다. 브라우저에서 허용하거나 직접 입력해 주세요."), true);
    return;
  }
  const mime = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg"].find(type => MediaRecorder.isTypeSupported(type)) || "";
  const recorder = new MediaRecorder(stream, mime ? {mimeType: mime} : undefined);
  const session = {button, input, stream, recorder, chunks: [], mime: (recorder.mimeType || mime || "audio/webm").split(";")[0],
    send: true, heard: false, started: performance.now(), lastLoud: performance.now(), ctx: null, timer: 0};
  mic = session;
  recorder.ondataavailable = event => { if (event.data && event.data.size) session.chunks.push(event.data); };
  recorder.onstop = () => finishMic(session);
  recorder.start(250);
  // Live level meter + auto-stop after ~2 s of silence once the visitor has spoken (45 s max).
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    session.ctx = new Ctx();
    const analyser = session.ctx.createAnalyser();
    analyser.fftSize = 1024;
    session.ctx.createMediaStreamSource(stream).connect(analyser);
    const samples = new Float32Array(analyser.fftSize);
    session.timer = setInterval(() => {
      analyser.getFloatTimeDomainData(samples);
      let sum = 0;
      for (const v of samples) sum += v * v;
      const rms = Math.sqrt(sum / samples.length), now = performance.now();
      button.style.setProperty("--mic-level", Math.min(1, rms * 12).toFixed(2));
      if (rms > 0.03) { session.heard = true; session.lastLoud = now; }
      if ((session.heard && now - session.lastLoud > 2000) || (!session.heard && now - session.started > 8000) || now - session.started > 45000) stopMic(true);
    }, 100);
  } catch (_) {
    session.heard = true;
    session.timer = setTimeout(() => stopMic(true), 15000);
  }
  button.classList.add("is-listening");
  button.setAttribute("aria-pressed", "true");
  button.setAttribute("aria-label", t("Stop recording", "녹음 중지"));
  button.replaceChildren(svgIcon("stop"));
  micStatus(t("Listening… speak now. I'll stop when you pause. Your voice goes to ElevenLabs only to become text; nothing is saved.",
    "듣고 있어요… 말씀하세요. 말을 멈추면 자동으로 끝납니다. 음성은 글자로 바꾸는 데만 ElevenLabs로 전송되며 저장되지 않습니다."));
}

function cancel() {
  stopMic(false);
  if (active) active.abort();
  active = null;
  stopSpeech();
  $("result").removeAttribute("aria-busy");
  $("findings").classList.remove("is-scanning");
}

function choose(index, focus = false) {
  if ($("entry")) drafts[mode] = $("entry").value;
  cancel();
  if (mode !== index && (mode === simulatorMode || index === simulatorMode)) simulatorSession = null;
  mode = index;
  render();
  if (focus) {
    $("nav").children[mode].focus();
    // On phones the tabs live in a bottom bar; bring the chosen tool into view like a native app tab switch.
    if (matchMedia("(max-width: 660px)").matches && $("studio").getBoundingClientRect().top < 0) $("studio").scrollIntoView({block:"start"});
  }
}

function newSession() {
  previous = "";
  simulatorSession = null;
  lang = "en";
  voiceEnabled = false;
  stopSpeech();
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

let statsCounted = false;
function countUp(node, target, suffix) {
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (reduce || statsCounted) { node.textContent = target.toLocaleString("en-US"); return; }
  const start = performance.now(), duration = 1400;
  const step = now => {
    const p = Math.min(1, (now - start) / duration);
    node.textContent = Math.round(target * (1 - Math.pow(1 - p, 3))).toLocaleString("en-US");
    if (p < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

function renderIntro() {
  if ($("intro-lead")) {
    $("intro-lead").textContent = mode === simulatorMode
      ? t("Train your instincts on realistic scam conversations with instant feedback, clues, and private scoring.", "실제와 비슷한 사기 대화 시나리오로 즉시 피드백과 주의 신호를 확인하며 대응 감각을 연습해 보세요.")
      : t("Verify suspicious messages and links in seconds, get clear recovery steps, or train in our offline scam simulator.", "의심스러운 문자와 링크를 몇 초 만에 확인하고, 복구 방법 안내와 오프라인 사기 시뮬레이터까지 한 곳에서 이용해 보세요.");
  }
  if ($("hero-eyebrow")) $("hero-eyebrow").textContent = t("TU ALL FESTA 2026 · LIVE BOOTH", "TU 올 페스타 2026 · 체험 부스");
  const pills = $("hero-pills");
  if (pills) {
    pills.replaceChildren();
    [
      ["No login required", "로그인 불필요"],
      ["English & 한국어", "한국어 & English"],
      ["Private by design", "개인정보 저장 없음"]
    ].forEach(pair => {
      const pill = el("span", pills, undefined, "hero-pill");
      el("span", pill, undefined, "pill-ico").append(svgIcon("check"));
      pill.append(document.createTextNode(local(pair)));
    });
  }
  const stats = $("hero-stats");
  if (stats) {
    stats.replaceChildren();
    [
      [54047, "+", ["Phishing hosts", "피싱 도메인"]],
      [12, "", ["Scam scenarios", "사기 시나리오"]],
      [2, "", ["Languages", "지원 언어"]],
      [0, "", ["Accounts needed", "필요한 계정"]]
    ].forEach(([value, suffix, label]) => {
      const stat = el("div", stats, undefined, "stat");
      const num = el("b", stat);
      const digits = el("span", num, "0");
      if (suffix) el("em", num, suffix);
      el("small", stat, local(label));
      countUp(digits, value);
    });
    statsCounted = true;
  }
  const preview = $("hero-preview");
  if (preview) {
    // A static product preview: a sample scam message and the verdict CyberGuard gives it.
    preview.replaceChildren();
    const bar = el("div", preview, undefined, "preview-bar");
    el("span", bar, undefined, "preview-dots");
    el("span", bar, t("Message check · sample", "메시지 검사 · 예시"), "preview-title");
    const msg = el("div", preview, undefined, "preview-msg");
    el("span", msg, t("Unknown sender · SMS", "알 수 없는 발신자 · 문자"), "preview-from");
    el("p", msg, t("[Parcel notice] Final notice: pay a redelivery fee within 30 minutes. Reply with your verification code.",
      "[배송 안내] 마지막 통보입니다. 30분 내에 재배송비를 결제하고 인증번호를 회신하세요."));
    el("span", preview, undefined, "preview-scan");
    const verdict = el("div", preview, undefined, "preview-verdict");
    el("span", verdict, undefined, "preview-ico").append(svgIcon("alert"));
    const copy = el("div", verdict);
    el("b", copy, t("High risk", "고위험"));
    el("small", copy, t("Don't reply or pay. Check the courier's official app.", "회신·결제하지 말고 택배사 공식 앱에서 확인하세요."));
    const meter = el("div", preview, undefined, "preview-meter");
    el("span", meter);
    const tags = el("div", preview, undefined, "preview-tags");
    [["Urgent deadline", "촉박한 기한"], ["Fee request", "결제 요구"], ["Asks for a code", "인증번호 요구"]]
      .forEach((pair, i) => el("span", tags, local(pair)).style.setProperty("--i", i));
  }
  const ticker = $("ticker");
  if (ticker) {
    ticker.replaceChildren();
    const words = [
      ["Pause before you click", "누르기 전에 잠시 멈춤"], ["Verify independently", "별도로 확인하기"], ["Never share codes", "인증번호 공유 금지"],
      ["Check the real host", "실제 주소 확인"], ["Report safely", "안전하게 신고"], ["Urgency is a red flag", "급하게 재촉하면 의심"]
    ];
    for (let r = 0; r < 2; r++) words.forEach(pair => el("span", ticker, local(pair), "tick"));
  }
  if ($("studio-bar-title")) {
    $("studio-bar-title").textContent = t("CYBERGUARD STUDIO · DEN OF BUILDERS", "사이버가드 스튜디오 · 덴 오브 빌더스");
  }
  if ($("club-eyebrow")) {
    $("club-eyebrow").textContent = t("BUILT BY DEN OF BUILDERS · TONGMYONG UNIVERSITY", "덴 오브 빌더스 제작 · 동명대학교");
  }
  if ($("club-title")) {
    $("club-title").textContent = t("Crafted for TU All Festa 2026", "TU 올 페스타 2026을 위해 만들었습니다");
  }
  const clubGrid = $("club-grid");
  if (clubGrid) {
    clubGrid.replaceChildren();
    [
      ["lock", "01", [["01 · CAMPUS BOOTH", "01 · 축제 부스"], ["Private & Login-Free", "로그인 없는 안전한 체험"], ["No accounts or tracking. Visitors test messages, links, and recovery steps in seconds.", "계정이나 추적 없이 누구나 몇 초 만에 문자·링크 검사와 복구 안내를 체험할 수 있습니다."]]],
      ["shield", "02", [["02 · BUILT-IN SHIELD", "02 · 내장 보안 엔진"], ["54,047+ Phishing Hosts", "54,047+ 피싱 도메인 탐지"], ["Combines local pattern matching, static link inspection, and optional AI + neural voice.", "로컬 패턴 분석과 정적 링크 검사에 선택형 AI와 음성 안내를 결합했습니다."]]],
      ["target", "03", [["03 · INTERACTIVE LAB", "03 · 실전 시뮬레이터"], ["12 Scam Scenarios", "12가지 사기 시뮬레이터"], ["Practice pausing before clicking with branching choices, clues, and instant scoring.", "분기형 선택과 주의 신호 해설, 즉시 점수로 사기 대응 감각을 길러 보세요."]]]
    ].forEach(([icon, big, [num, heading, desc]], i) => {
      const card = el("article", clubGrid, undefined, "club-card spot");
      card.setAttribute("data-reveal", "");
      card.style.transitionDelay = (i * 90) + "ms";
      el("span", card, big, "club-big");
      el("span", card, undefined, "club-ico").append(svgIcon(icon));
      el("p", card, local(num), "club-num");
      el("h3", card, local(heading));
      el("p", card, local(desc), "club-desc");
    });
    observeReveals();
  }
}

function setHeroHeading(lines) {
  const h = $("heading");
  h.setAttribute("aria-label", lines.join(" "));
  h.replaceChildren();
  lines.forEach((line, i) => {
    const row = el("span", h, undefined, "h1-line" + (i === lines.length - 1 ? " accent" : ""));
    row.setAttribute("aria-hidden", "true");
    const inner = el("span", row, line);
    inner.style.setProperty("--i", i);
  });
}

let revealObserver = null;
function observeReveals() {
  const targets = document.querySelectorAll("[data-reveal]:not(.is-in)");
  if (!("IntersectionObserver" in window)) { targets.forEach(n => n.classList.add("is-in")); return; }
  if (!revealObserver) revealObserver = new IntersectionObserver(entries => entries.forEach(entry => {
    if (entry.isIntersecting) { entry.target.classList.add("is-in"); revealObserver.unobserve(entry.target); }
  }), {threshold: .12});
  targets.forEach(n => revealObserver.observe(n));
}

function placeIndicator() {
  const nav = $("nav");
  const activeMode = nav && nav.querySelector('.mode[aria-pressed="true"]');
  if (!activeMode) return;
  nav.style.setProperty("--ix", activeMode.offsetLeft + "px");
  nav.style.setProperty("--iy", activeMode.offsetTop + "px");
  nav.style.setProperty("--iw", activeMode.offsetWidth + "px");
  nav.style.setProperty("--ih", activeMode.offsetHeight + "px");
  nav.classList.add("has-indicator");
}

function updateStatus() {
  const chip = $("status-chip"), text = $("status-text");
  if (!chip || !text) return;
  chip.classList.toggle("is-offline", !settings.ai);
  text.textContent = settings.ai ? t("AI online", "AI 연결됨") : t("Offline mode", "오프라인 모드");
}

function render() {
  const item = modes[mode];
  document.documentElement.lang = lang;
  setHeroHeading(mode === simulatorMode
    ? (lang === "ko" ? ["잠시 멈추고,", "다음 행동을", "지키세요."] : ["Practice the pause.", "Stay one step", "ahead."])
    : (lang === "ko" ? ["이거", "사기일까요?"] : ["Does this", "look like a", "scam?"]));
  renderIntro();
  $("language").textContent = t("한국어", "English");
  $("language").lang = t("ko", "en");
  $("reset").textContent = t("New session", "새 세션");
  applyTheme();
  updateVoiceButton();
  updateStatus();
  setHud("idle");
  $("nav").setAttribute("aria-label", t("Safety tools","안전 도구"));
  $("findings-title").textContent = mode === 2 ? t("Your next steps","대처 방법")
    : mode === simulatorMode ? t("Decision feedback","선택 피드백") : t("Findings","검사 결과");
  $("title").textContent = local(item.name);
  $("nav").replaceChildren();
  modes.forEach((value, i) => {
    const control = button($("nav"), undefined, () => choose(i, true), "mode");
    const icon = el("span", control, undefined, "mode-ico");
    icon.setAttribute("aria-hidden", "true");
    icon.append(svgIcon(value.icon));
    el("span", control, local(value.name), "mode-label");
    control.setAttribute("aria-pressed", String(i === mode));
    control.setAttribute("aria-controls", "panel");
  });
  placeIndicator();
  $("content").replaceChildren();
  if (mode === simulatorMode) {
    showEmpty();
    renderSimulator();
    return;
  }
  $("sim-announcement").textContent = "";
  const form = el("form", $("content"));
  const fieldRow = el("div", form, undefined, "field-row");
  el("label", fieldRow, local(item.label), "field-label").htmlFor = "entry";
  const counter = el("span", fieldRow, undefined, "char-count");
  counter.setAttribute("aria-hidden", "true");
  const shell = el("div", form, undefined, "field-shell");
  const input = el(mode === 1 ? "input" : "textarea", shell);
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
  if (mode !== 1) {
    shell.classList.add("has-mic");
    const micButton = button(shell, undefined, () => startMic(micButton, input), "mic-btn");
    micButton.setAttribute("aria-pressed", "false");
    micButton.setAttribute("aria-label", t("Speak instead of typing", "말로 입력하기"));
    micButton.title = t("Speak instead of typing", "말로 입력하기");
    micButton.append(svgIcon("mic"));
    micButton.hidden = !micAvailable();
    const micLine = el("p", form, "", "mic-status");
    micLine.id = "mic-status";
    micLine.setAttribute("role", "status");
    micLine.hidden = true;
  }
  const updateCount = () => {
    counter.textContent = input.value.length.toLocaleString("en-US") + " / 4,000";
    counter.classList.toggle("is-high", input.value.length > 3600);
  };
  input.addEventListener("input", updateCount);
  updateCount();
  const hint = el("p", form, undefined, "field-hint");
  hint.append(svgIcon("eye-off"), document.createTextNode(t("Remove real passwords, codes, card numbers, and private sign-in links.", "실제 비밀번호, 인증번호, 카드번호, 개인 로그인 링크는 삭제하세요.")));
  hint.id = "entry-hint";
  input.setAttribute("aria-describedby", hint.id);
  const samples = el("div", form, undefined, "samples");
  el("span", samples, t("Try an example", "예시로 해 보기"), "samples-label");
  for (const [title, value] of item.samples) {
    const sample = button(samples, undefined, () => {
      input.value = local(value);
      updateCount();
      input.focus();
    }, "sample");
    sample.append(svgIcon("plus"), document.createTextNode(local(title)));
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
  const send = el("button", form, undefined, "primary");
  send.id = "submit";
  el("span", send, local(item.submit), "primary-label");
  send.append(svgIcon("arrow"));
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

function actionLabel(action) {
  const labels = {
    trust:["Trust the sender","발신자를 믿고 진행"],
    ignore:["Ignore for now","일단 무시"],
    investigate:["Investigate independently","별도로 확인"],
    report:["Report safely","안전하게 신고"]
  };
  return local(labels[action]);
}

function formatSimulatorScore(score) {
  return score > 0 ? "+" + score : String(score);
}

function simulatorScoreRationale(points) {
  const explanations = {
    2:["Strongly protective: this meaningfully reduces exposure, verifies independently, or reports safely.","위험을 크게 낮춘 대응입니다. 노출을 줄이거나 별도로 확인하고 안전하게 신고했습니다."],
    1:["Safer than complying, though it is not the strongest available protection in this situation.","요청에 따르는 것보다 안전하지만, 이 상황에서 가장 강력한 보호 조치까지는 아닙니다."],
    0:["No safety-score change: this avoids immediate exposure but leaves the claim unverified.","안전 점수의 변화는 없습니다. 당장의 노출은 피했지만 요청의 진위는 확인하지 않았습니다."],
    "-1":["Some risk remains: this did not fully verify the request or stop further exposure.","위험이 일부 남아 있습니다. 요청을 충분히 확인하거나 추가 노출을 막지는 못했습니다."],
    "-2":["High risk: this accepts an unverified claim or increases exposure to it.","확인되지 않은 주장을 믿거나 그 요청에 더 노출되어 위험이 큽니다."]
  };
  return local(explanations[points]);
}

function renderSimulator(focusId, announcement) {
  $("content").replaceChildren();
  const host = el("div", $("content"), undefined, "simulator");
  const rulesText = t(
    "Scoring is contextual: each option shows its points, based on how that choice affects safety. Each conversation shows its possible final score range.",
    "점수는 상황별로 달라집니다. 각 선택지에 표시된 점수는 그 선택이 안전에 미치는 영향을 반영합니다. 대화마다 가능한 최종 점수 범위가 표시됩니다."
  );
  const promise = t(
    "Fictional conversations only. Your choices stay in this session and are never sent to a service.",
    "모두 허구의 대화입니다. 선택은 현재 세션에만 유지되며 외부 서비스로 전송되지 않습니다."
  );
  const note = el("p", host, undefined, "simulator-note");
  note.append(svgIcon("lock"), document.createTextNode(promise));

  if (!simulatorSession) {
    const title = el("h2", host, t("Choose a conversation", "대화를 선택하세요"), "simulator-title");
    title.id = "simulator-title";
    title.tabIndex = -1;
    el("p", host, t("Read the message, choose a response, and see what happens next.", "메시지를 읽고 대응을 선택한 뒤 다음 상황을 확인하세요."), "simulator-intro");
    const rules = el("section", host, undefined, "score-rules");
    el("h3", rules, t("How scoring works", "점수 산정 방식"));
    el("p", rules, rulesText);
    const list = el("div", host, undefined, "scenario-list");
    simulatorModel.scenarios.forEach((scenario, scenarioIndex) => {
      const metadata = simulatorModel.getScenarioMetadata(scenario.id);
      const decisionRange = metadata.decisionBounds;
      const scoreRange = metadata.scoreBounds;
      const decisionCount = decisionRange.min === decisionRange.max
        ? String(decisionRange.max)
        : decisionRange.min + "–" + decisionRange.max;
      const option = button(list, undefined, () => {
        simulatorSession = simulatorModel.createSession(scenario.id);
        renderSimulator("sim-conversation-title", t("Scenario selected. First decision ready.", "상황을 선택했습니다. 첫 번째 선택을 진행하세요."));
      }, "scenario-option");
      option.style.setProperty("--i", scenarioIndex);
      el("span", option, String(scenarioIndex + 1).padStart(2, "0"), "scenario-index").setAttribute("aria-hidden", "true");
      el("span", option, local(scenario.category), "scenario-category");
      el("span", option, local(scenario.title), "scenario-name");
      el("span", option, local([
        "Score " + formatSimulatorScore(scoreRange.min) + " to " + formatSimulatorScore(scoreRange.max) + " · " + decisionCount + " decisions",
        "점수 " + formatSimulatorScore(scoreRange.min) + "~" + formatSimulatorScore(scoreRange.max) + " · " + decisionCount + "회 선택"
      ]), "scenario-range");
    });
    $("sim-announcement").textContent = announcement || t("Scenario selection ready.", "상황 선택 화면입니다.");
    if (focusId) $(focusId).focus();
    return;
  }

  const scenario = simulatorModel.getScenario(simulatorSession.scenarioId);
  const current = scenario.nodes[simulatorSession.nodeId];
  const metadata = simulatorModel.getScenarioMetadata(simulatorSession.scenarioId);
  const remaining = metadata.nodes[simulatorSession.nodeId];
  const header = el("div", host, undefined, "simulator-header");
  el("span", header, local(scenario.category), "scenario-category");
  const title = el("h2", header, local(scenario.title), "simulator-title");
  title.id = "simulator-title";
  title.tabIndex = -1;
  el("p", header, rulesText, "score-rules-inline");

  const tracker = el("div", host, undefined, "simulator-tracker");
  const completed = simulatorSession.decisions.length;
  const totalMin = completed + remaining.minDecisions;
  const totalMax = completed + remaining.maxDecisions;
  const step = simulatorSession.status === "complete"
    ? local([`Scenario complete · ${completed} decisions`, `상황 완료 · ${completed}회 선택`])
    : totalMin === totalMax
      ? local([`Decision ${completed + 1} of ${totalMax}`, `선택 ${completed + 1} / ${totalMax}`])
      : local([
        `Decision ${completed + 1} · ${totalMin}–${totalMax} total decisions`,
        `선택 ${completed + 1} · 총 ${totalMin}~${totalMax}회 선택`
      ]);
  el("span", tracker, step, "simulator-step");
  const progress = el("progress", tracker);
  progress.max = Math.max(totalMax, 1);
  progress.value = completed;
  progress.setAttribute("aria-label", t("Scenario decision progress", "상황 선택 진행률"));
  progress.setAttribute("aria-valuetext", step);
  const possibleMin = simulatorSession.score + remaining.minScore;
  const possibleMax = simulatorSession.score + remaining.maxScore;
  const scoreNode = el("span", tracker, local([
    "Score " + formatSimulatorScore(simulatorSession.score) + " · possible final total " +
      formatSimulatorScore(possibleMin) + " to " + formatSimulatorScore(possibleMax),
    "점수 " + formatSimulatorScore(simulatorSession.score) + " · 예상 최종 합계 " +
      formatSimulatorScore(possibleMin) + "~" + formatSimulatorScore(possibleMax)
  ]), "simulator-score");

  const conversation = el("section", host, undefined, "conversation");
  const conversationTitle = el("h3", conversation, t("Conversation", "대화"), "conversation-title");
  conversationTitle.id = "sim-conversation-title";
  conversationTitle.tabIndex = -1;
  const transcript = el("div", conversation, undefined, "transcript");
  transcript.setAttribute("aria-label", t("Fictional conversation", "허구의 대화"));
  simulatorSession.history.forEach(message => {
    const own = message.sender.en === "Your choice";
    const bubble = el("article", transcript, undefined, own ? "message-bubble own" : "message-bubble");
    el("p", bubble, local(message.sender), "message-sender");
    el("p", bubble, local(message.text), "message-copy");
  });

  if (simulatorSession.decisions.length) {
    const feedback = el("section", host, undefined, "decision-feedback");
    const head = el("div", feedback, undefined, "feedback-head");
    const feedbackTitle = el("h3", head, t("What your choice changed", "선택으로 달라진 점"), "feedback-title");
    feedbackTitle.id = "sim-feedback-title";
    feedbackTitle.tabIndex = -1;
    const latest = simulatorSession.decisions.at(-1);
    const spoken = actionLabel(latest.actionId) + ". " + local(latest.feedback) + " " + simulatorScoreRationale(latest.points);
    speakButton(head, btn => speakText(spoken, btn));
    simulatorSession.decisions.forEach((decision, index) => {
      const review = el("article", feedback, undefined, "feedback-item");
      const points = formatSimulatorScore(decision.points);
      el("h4", review, t("Decision ", "선택 ") + (index + 1) + " · " + actionLabel(decision.actionId) + " · " + points);
      el("p", review, local(decision.feedback));
      el("p", review, simulatorScoreRationale(decision.points), "score-rationale");
      el("p", review, t("Warning signs", "주의 신호"), "clue-label");
      const clues = el("ul", review, undefined, "clue-list");
      decision.clues.forEach(clue => el("li", clues, local(clue)));
    });
  }

  if (current.type === "decision") {
    const prompt = el("h3", host, local(current.prompt), "decision-prompt");
    prompt.id = "sim-prompt";
    prompt.tabIndex = -1;
    const choices = el("div", host, undefined, "decision-choices");
    choices.setAttribute("role", "group");
    choices.setAttribute("aria-labelledby", "sim-prompt");
    choices.setAttribute("aria-describedby", "sim-score-rule");
    const inlineRule = el("p", host, rulesText, "sr-only");
    inlineRule.id = "sim-score-rule";
    const renderedSession = simulatorSession;
    const renderedNodeId = simulatorSession.nodeId;
    const actionIcons = {trust:"x", ignore:"eye-off", investigate:"search", report:"flag"};
    simulatorModel.actions.forEach((action, actionIndex) => {
      const points = current.choices[action].points;
      const scoreLabel = points > 0 ? "+" + points : String(points);
      const control = button(choices, undefined, () => {
        if (simulatorSession !== renderedSession || simulatorSession.nodeId !== renderedNodeId) return;
        simulatorModel.selectChoice(simulatorSession, action);
        if (voiceEnabled) {
          const d = simulatorSession.decisions.at(-1);
          playChime(d.points > 0 ? "ok" : "warn");
          speakText(actionLabel(d.actionId) + ". " + local(d.feedback));
        }
        renderSimulator(
          simulatorSession.status === "complete" ? "sim-results-title" : "sim-feedback-title",
          t("Decision recorded. Feedback and warning signs are shown.", "선택을 기록했습니다. 피드백과 주의 신호를 확인하세요.")
        );
      }, "simulator-choice choice-" + action);
      control.style.setProperty("--i", actionIndex);
      el("span", control, undefined, "choice-ico").append(svgIcon(actionIcons[action] || "arrow"));
      el("span", control, actionLabel(action), "choice-label");
      el("span", control, " · " + scoreLabel + t(" points", "점"), "choice-points");
      control.setAttribute("aria-describedby", "sim-score-rule");
    });
  } else if (current.type === "interlude") {
    const renderedSession = simulatorSession;
    const renderedNodeId = simulatorSession.nodeId;
    const continueButton = button(host, t("Continue conversation", "대화 계속하기"), () => {
      if (simulatorSession !== renderedSession || simulatorSession.nodeId !== renderedNodeId) return;
      simulatorModel.advance(simulatorSession);
      renderSimulator("sim-prompt", t("Next message ready.", "다음 메시지가 준비되었습니다."));
    }, "primary simulator-continue");
    continueButton.setAttribute("aria-describedby", "sim-feedback-title");
  } else {
    renderSimulatorResults(host, scenario);
  }

  $("sim-announcement").textContent = announcement || (simulatorSession.status === "complete"
    ? t("Performance report ready.", "성과 보고서가 준비되었습니다.")
    : t("Scenario in progress.", "상황을 진행 중입니다."));
  if (simulatorSession.decisions.length) scoreNode.classList.add("bump");
  if (focusId && $(focusId)) $(focusId).focus();
}

function renderSimulatorResults(host, scenario) {
  const report = el("section", host, undefined, "simulator-report");
  const metadata = simulatorModel.getScenarioMetadata(scenario.id);
  const scoreRange = metadata.scoreBounds;
  const total = formatSimulatorScore(simulatorSession.score);
  const span = scoreRange.max - scoreRange.min;
  const position = span === 0 ? 1 : (simulatorSession.score - scoreRange.min) / span;
  const head = el("div", report, undefined, "report-head");
  const ring = el("div", head, undefined, "score-ring");
  ring.setAttribute("aria-hidden", "true");
  ring.style.setProperty("--p", Math.round(Math.max(0, Math.min(1, position)) * 100));
  el("b", ring, total);
  const headCopy = el("div", head);
  const title = el("h3", headCopy, t("Your performance report", "성과 보고서"), "report-title");
  title.id = "sim-results-title";
  title.tabIndex = -1;
  el("p", headCopy, local([
    "Final score: " + total + " · possible range: " +
      formatSimulatorScore(scoreRange.min) + " to " + formatSimulatorScore(scoreRange.max),
    "최종 점수: " + total + " · 가능한 범위: " +
      formatSimulatorScore(scoreRange.min) + "~" + formatSimulatorScore(scoreRange.max)
  ]), "report-score");
  if (position >= 0.625 && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
    const confetti = el("div", report, undefined, "confetti");
    confetti.setAttribute("aria-hidden", "true");
    const colors = ["#bfff35", "#98e800", "#45b4ff", "#ffbf1f", "#ffffff"];
    for (let i = 0; i < 28; i++) {
      const bit = el("i", confetti);
      bit.style.setProperty("--x", (Math.random() * 100).toFixed(1) + "%");
      bit.style.setProperty("--r", Math.round(Math.random() * 360) + "deg");
      bit.style.setProperty("--d", (Math.random() * 0.5).toFixed(2) + "s");
      bit.style.setProperty("--c", colors[i % colors.length]);
    }
  }
  const scoreSpan = scoreRange.max - scoreRange.min;
  const scorePosition = scoreSpan === 0 ? 1 : (simulatorSession.score - scoreRange.min) / scoreSpan;
  const summary = scorePosition >= 0.875
    ? t("You made protective choices and checked the request through safer routes.", "안전한 선택을 하고 더 신뢰할 수 있는 경로로 요청을 확인했습니다.")
    : scorePosition >= 0.625
      ? t("You paused before sharing information. Keep verifying unexpected requests independently.", "정보를 공유하기 전에 멈췄습니다. 예상하지 못한 요청은 계속 별도로 확인하세요.")
      : t("Review the warning signs and practice a safer route before acting on an unexpected message.", "주의 신호를 다시 살펴보고 예상하지 못한 메시지에 대응하기 전에 안전한 경로를 연습해 보세요.");
  el("p", report, summary);

  const achieved = new Set(simulatorSession.decisions.map(decision => decision.actionId));
  const achievements = [];
  if (!achieved.has("trust")) achievements.push({en:"Kept information private",ko:"정보를 안전하게 지킴"});
  if (achieved.has("investigate")) achievements.push({en:"Verified independently",ko:"별도로 확인함"});
  if (achieved.has("report")) achievements.push({en:"Reported safely",ko:"안전하게 신고함"});
  if (achievements.length) {
    el("h4", report, t("Achievements", "달성한 배지"));
    const list = el("ul", report, undefined, "achievement-list");
    achievements.forEach((item, i) => {
      const badge = el("li", list);
      badge.style.setProperty("--i", i);
      badge.append(svgIcon("award"), document.createTextNode(local(item)));
    });
  }
  el("p", report, t(
    "Remember: pause, verify independently, and report safely. This exercise used only fictional data.",
    "기억하세요. 잠시 멈추고, 별도로 확인하고, 안전하게 신고하세요. 이 연습에는 허구의 정보만 사용했습니다."
  ), "report-takeaway");
  button(report, t("Replay this scenario", "이 상황 다시 하기"), () => {
    simulatorSession = simulatorModel.createSession(scenario.id);
    renderSimulator("sim-conversation-title");
  }, "primary");
  button(report, t("Choose another scenario", "다른 상황 선택"), () => {
    simulatorSession = null;
    renderSimulator("simulator-title");
  }, "secondary simulator-back");
}

function setStepIcon(name) {
  const node = document.querySelector("#findings .step-icon");
  if (node) node.replaceChildren(svgIcon(name));
}

function showEmpty() {
  setStepIcon("shield-check");
  $("result").replaceChildren();
  $("findings").hidden = true;
  $("findings").classList.remove("is-scanning");
  if ($("workspace")) $("workspace").classList.remove("has-findings");
  setHud("idle");
}

async function submit(item, value, online, error, send) {
  cancel();
  const request = new AbortController();
  active = request;
  send.disabled = true;
  send.classList.add("is-loading");
  const sendLabel = send.querySelector(".primary-label");
  if (sendLabel) sendLabel.textContent = t("Scanning…", "검사 중…");
  $("findings").hidden = false;
  $("findings").classList.add("is-scanning");
  setStepIcon("spark");
  if ($("workspace")) $("workspace").classList.add("has-findings");
  setHud("scanning", t("SCANNING…", "검사 중…"));
  if (voiceEnabled) speakText(t("Scanning now.", "검사를 시작합니다."));
  error.hidden = true;
  $("result").replaceChildren();
  const box = el("div", $("result"), undefined, "empty");
  el("span", box, undefined, "scan-loader").setAttribute("aria-hidden", "true");
  const progress = t("Checking your submission…","입력한 내용을 검사 중입니다…");
  el("h3", box, progress);
  el("p", box, online ? t("Live checks and AI may take a few seconds.","실시간 검사와 AI 검토에 시간이 걸릴 수 있습니다.") : t("Running the built-in checks.","기본 검사 중입니다."));
  const skeleton = el("div", box, undefined, "skeleton");
  skeleton.setAttribute("aria-hidden", "true");
  for (let i = 0; i < 3; i++) el("span", skeleton);
  $("announcement").textContent = progress;
  $("result").setAttribute("aria-busy","true");
  let timedOut = false;
  const timer = setTimeout(() => { timedOut = true; request.abort(); }, 100000);
  try {
    // The checkbox promises AI "when available": never require it, or an AI outage hides the built-in result.
    const body = {text:value, language:lang, online};
    if (mode === 2 && previous) body.context = previous;
    const response = await fetch("/api/v1/" + item.route, {
      method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify(body), signal:request.signal
    });
    const data = await response.json();
    if (response.status === 503 && data.reason) {
      const detail = failures[data.reason];
      const lines = [detail ? local(detail) : t("The AI service could not complete this review. Please retry.", "AI 검토를 완료하지 못했습니다. 다시 시도해 주세요.")];
      for (const page of data.evidence || []) {
        let host = page.input_url || "";
        try { host = new URL(page.input_url).hostname; } catch (_) {}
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
      send.classList.remove("is-loading");
      if (sendLabel) sendLabel.textContent = local(item.submit);
      $("result").removeAttribute("aria-busy");
      $("findings").classList.remove("is-scanning");
    }
  }
}

function list(parent, heading, items, ordered = false, icon) {
  const box = el("section", parent, undefined, "result-section" + (ordered ? " next" : ""));
  const title = el("h3", box);
  if (icon) title.append(svgIcon(icon));
  title.append(document.createTextNode(heading));
  const group = el(ordered ? "ol" : "ul", box);
  items.forEach((item, i) => el("li", group, item).style.setProperty("--i", i));
}

const levelStyle = {
  high:{icon:"octagon", pct:96}, suspicious:{icon:"alert", pct:76}, caution:{icon:"alert", pct:50},
  low:{icon:"shield-check", pct:12}, unverified:{icon:"info", pct:34}
};

function stagger(stack) {
  Array.from(stack.children).forEach((child, i) => child.style.setProperty("--i", i));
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
  setStepIcon("shield-check");
  const out = $("result");
  out.replaceChildren();
  const stack = el("div", out, undefined, "result-stack");
  let spokenSummary = "";
  if (typeof data.answer === "string") {
    spokenSummary = data.answer.replace(/\*\*/g, "").slice(0, 420);
    const bar = el("div", stack, undefined, "result-toolbar");
    el("span", bar, t("Sentinel guidance", "센티넬 안내"), "badge");
    speakButton(bar, btn => speakText(spokenSummary, btn));
    formatAnswer(stack, data.answer);
    $("announcement").textContent = t("Your next steps are ready.","대처 방법이 준비되었습니다.");
    playChime("ok");
  } else {
    const level = data.level === "low" && data.unverified ? "unverified" : data.level;
    const heading = local(verdicts[level] || verdicts.unverified);
    const actions = data.actions || [data.action];
    spokenSummary = [heading, data.summary, actions[0]].filter(Boolean).join(". ");
    const bar = el("div", stack, undefined, "result-toolbar");
    el("span", bar, t("Threat assessment", "위험도 분석"), "badge");
    speakButton(bar, btn => speakText(spokenSummary, btn));
    const verdict = el("section", stack, undefined, "verdict " + level);
    const look = levelStyle[level] || levelStyle.unverified;
    el("span", verdict, undefined, "verdict-ico").append(svgIcon(look.icon));
    el("h3", verdict, heading);
    el("p", verdict, data.summary);
    const meter = el("div", verdict, undefined, "meter");
    meter.setAttribute("aria-hidden", "true");
    const fill = el("span", el("div", meter, undefined, "meter-track"), undefined, "meter-fill");
    fill.style.setProperty("--level", look.pct + "%");
    const labels = el("div", meter, undefined, "meter-labels");
    [["Safe","안전"],["Verify","확인"],["Danger","위험"]].forEach(pair => el("span", labels, local(pair)));
    list(stack, t("What to do now","지금 할 일"), actions, true, "check");
    const signals = (data.indicators || []).map(item => item.detail);
    const observations = (data.reasons || []).map(item => item.text);
    if (signals.length) list(stack, level === "low" ? t("Signals considered","검토한 신호") : t("Warning signs found","발견한 경고 신호"), signals, false, level === "low" ? "search" : "flag");
    if (observations.length) list(stack, t("AI observations","AI 검토 내용"), observations, false, "spark");
    previous = [heading, data.summary, ...signals.slice(0,4)].join(" ").slice(0, 900);
    button(stack, t("Get help with what happened","상황에 맞는 도움 받기"), () => { choose(2); $("entry").focus(); }, "secondary");
    $("announcement").textContent = heading;
    playChime(level === "high" || level === "suspicious" ? "warn" : "ok");
  }
  if (voiceEnabled && spokenSummary) speakText(spokenSummary);
  else setHud("idle");
  const coverage = el("div", stack, undefined, "coverage");
  const source = data.analysis || {};
  const modeBadge = el("span", coverage, undefined, "badge" + (source.mode === "ai" ? " is-ai" : ""));
  if (source.mode === "ai") el("span", modeBadge, undefined, "live-dot");
  modeBadge.append(document.createTextNode(source.mode === "ai" ? t("AI reviewed","AI 검토 완료") : t("Built-in guidance","기본 안내")));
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
  stagger(stack);
}

$("voice-toggle").addEventListener("click", () => {
  voiceEnabled = !voiceEnabled;
  updateVoiceButton();
  if (voiceEnabled) {
    playChime("ok");
    speakText(t("Cyberguard sentinel online.", "사이버가드 센티넬이 준비되었습니다."));
  } else {
    stopSpeech();
  }
});
$("theme-toggle").addEventListener("click", event => {
  theme = theme === "light" ? "dark" : "light";
  try { localStorage.setItem("cg-theme", theme); } catch (_) {}
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!document.startViewTransition || reduce) { applyTheme(); return; }
  // Circular reveal that grows out of the toggle button.
  const box = event.currentTarget.getBoundingClientRect();
  document.documentElement.style.setProperty("--vtx", (box.left + box.width / 2) + "px");
  document.documentElement.style.setProperty("--vty", (box.top + box.height / 2) + "px");
  document.startViewTransition(applyTheme);
});
// Cursor-following spotlight on cards and panels.
document.addEventListener("pointermove", event => {
  if (event.pointerType !== "mouse") return;  // touch drags would only cause needless restyles while scrolling
  const card = event.target instanceof Element ? event.target.closest(".spot") : null;
  if (!card) return;
  const box = card.getBoundingClientRect();
  card.style.setProperty("--mx", (event.clientX - box.left) + "px");
  card.style.setProperty("--my", (event.clientY - box.top) + "px");
}, {passive:true});
let resizeFrame = 0;
addEventListener("resize", () => {
  cancelAnimationFrame(resizeFrame);
  resizeFrame = requestAnimationFrame(placeIndicator);
});
if (document.fonts && document.fonts.ready) document.fonts.ready.then(placeIndicator).catch(() => {});
$("language").addEventListener("click", () => { lang = t("ko","en"); choose(mode); });
$("reset").addEventListener("click", newSession);
["pointerdown","keydown","input"].forEach(event => document.addEventListener(event, armIdle, {passive:true}));
fetch("/api/v1/health").then(response => response.ok ? response.json() : null).then(data => {
  if (!data) return;
  settings = data;
  updateStatus();
  updateMicAvailability();
  if ($("online-hint")) $("online-hint").textContent = consentText();
}).catch(() => {});
render();
armIdle();
