"use strict";
const params = new URLSearchParams(location.search);
let lang = params.get("lang") === "ko" ? "ko" : "en";
let sets, step, index, scores, picked, idle, practiceGuess, missed, ticket = 0;
let practiceStreak, bestStreak, hintsUsed, hintOpen;
let difficulty = "easy";
const $ = id => document.getElementById(id);
const L = pair => pair[lang === "ko" ? 1 : 0];

const DIFFICULTIES = {
  easy: ["Easy", "쉬움"],
  medium: ["Medium", "보통"],
  hard: ["Hard", "어려움"]
};

function shuffled(values) {
  const copy = [...values];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function pickRounds(tier) {
  const unique = new Map();
  for (const scenario of shuffled(scenarioPool(tier))) {
    if (!unique.has(scenario.patternIndex)) unique.set(scenario.patternIndex, scenario);
  }
  const questions = [...unique.values()];
  const warnings = questions.filter(item => item.warning);
  const routine = questions.filter(item => !item.warning);
  return [0, 2, 4].map(i => shuffled([...warnings.slice(i, i + 2), ...routine.slice(i, i + 2)]));
}
const CARDS = [
  ["Who", "누구인 척", [["Delivery company", "택배사", ["Hanbit Parcel notice.", "[한빛택배] 안내입니다."]], ["Campus office", "학교 행정실", ["Campus office notice.", "[학교 행정실] 안내입니다."]], ["A friend", "친구", ["Hey, it's me on a new number.", "나야, 번호 바꿨어."]]]],
  ["Pressure", "압박", [["Urgent", "긴급", ["Act within 30 minutes.", "30분 내에 처리하세요."]], ["Threat", "위협", ["Your account will be closed.", "계정이 정지됩니다."]], ["Prize", "당첨", ["You won a free gift.", "무료 경품에 당첨되었습니다."]]]],
  ["Request", "요구", [["Code", "인증번호", ["Reply with your verification code.", "인증번호를 회신하세요."]], ["Money", "돈", ["Send the payment now.", "지금 송금해 주세요."]], ["Link", "링크", ["Log in at https://login-check.example", "https://login-check.example 에서 로그인하세요."]]]]
];

function el(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  $("stage").append(node);
  return node;
}
function button(text, action, className = "secondary") {
  const node = el("button", text, className);
  node.type = "button";
  node.addEventListener("click", action);
  return node;
}
function restart() {
  ticket++;
  sets = [];
  step = "start"; index = 0; scores = [0, 0, 0]; picked = [null, null, null]; practiceGuess = null; missed = [];
  practiceStreak = 0;
  bestStreak = 0;
  hintsUsed = 0;
  hintOpen = false;
  render();
}
function render() {
  ticket++;
  $("stage").replaceChildren();
  document.documentElement.lang = lang;
  $("language").textContent = lang === "ko" ? "English" : "한국어";
  $("language").lang = lang === "ko" ? "en" : "ko";
  const back = new URLSearchParams();
  if (params.has("kiosk")) back.set("kiosk", "");
  if (lang === "ko") back.set("lang", "ko");
  $("checker-link").href = back.toString() ? "/?" + back : "/";
  $("checker-link").textContent = L(["Back to checker", "검사 화면으로 돌아가기"]);
  $("reset").textContent = L(["New player", "처음부터"]);
  $("heading").textContent = L(["Can you spot a scam?", "사기를 알아챌 수 있나요?"]);
  if (step === "start") {
    el("p", L(["Take a quick test, practice with clues, and see how your score changes. Then try to fool our scam detector with a fictional example.", "간단한 테스트와 단서 연습을 통해 점수 변화를 확인해 보세요. 마지막에는 가상의 예시로 사기 탐지기에 도전해 보세요."]));
    el("p", L(["Each miss shows where the detector can improve.", "탐지기가 놓친 예시를 보면 어떤 부분을 개선할지 알 수 있어요."]), "fine");
    el("label", L(["Difficulty", "난이도"]), "field-label").htmlFor = "difficulty";
    const select = el("select", undefined, "difficulty");
    select.id = "difficulty";
    for (const [key, label] of Object.entries(DIFFICULTIES)) {
      const option = document.createElement("option");
      option.value = key;
      option.textContent = L(label);
      select.append(option);
    }
    select.value = difficulty;
    select.addEventListener("change", () => { difficulty = select.value; arm(); });
    button(L(["Start", "시작"]), () => {
      sets = pickRounds(difficulty);
      if (sets.some(round => round.length !== 4)) {
        error.textContent = L(["The questions couldn’t load. Reload the game and try again.", "문제를 불러오지 못했어요. 화면을 새로고침하고 다시 시도해 주세요."]);
        error.hidden = false;
        return;
      }
      step = 0;
      render();
      $("stage").focus();
    }, "primary");
    const error = el("p", "", "error");
    error.setAttribute("role", "alert");
    error.hidden = true;
  } else if (typeof step === "number") quiz();
  else if (step === "result") result();
  else if (step === "builder") builder();
  else tips();
}
function quiz() {
  const scenario = sets[step][index];
  const {warning, context, story, clue} = scenario;
  el("p", L(DIFFICULTIES[difficulty]) + " · " + L([["Test 1", "Practice", "Test 2"][step], ["1차 테스트", "연습", "2차 테스트"][step]]) + " · " + (index + 1) + "/4", "badge");
  const answered = step * 4 + index + Number(practiceGuess !== null);
  const progress = el("progress", undefined, "game-progress");
  progress.max = 12;
  progress.value = answered;
  progress.setAttribute("aria-label", L(["Questions answered", "답한 문제 수"]));
  el("p", L(["Answered", "진행"]) + " " + answered + "/12", "fine");
  if (step === 1) {
    el("p", L(["Practice score", "연습 점수"]) + " " + scores[1] + "/4 · " +
      L(["Current streak", "연속 정답"]) + " " + practiceStreak, "practice-hud");
  }
  el("h2", L(context), "scenario-heading");
  el("div", L(story), "verdict").setAttribute("role", "status");
  const next = () => {
    practiceGuess = null;
    hintOpen = false;
    index++;
    if (index === 4) { index = 0; step = step === 2 ? "result" : step + 1; }
    render();
    $("stage").focus();
  };
  const answer = guess => {
    const correct = guess === warning;
    if (correct) scores[step]++;
    else missed.push(scenario);
    if (step !== 1) return next();
    practiceStreak = correct ? practiceStreak + 1 : 0;
    bestStreak = Math.max(bestStreak, practiceStreak);
    practiceGuess = guess;
    render();
    $("stage").focus();
  };
  if (step === 1 && practiceGuess !== null) {
    const right = practiceGuess === warning;
    el("div", (right ? L(["Correct. ", "정답이에요. "]) : L(["Not quite. ", "아쉬워요. "])) + L(clue), "answer");
    button(L(["Next", "다음"]), next, "primary");
    return;
  }
  button(L(["Worth checking first", "먼저 확인이 필요해요"]), () => answer(true));
  button(L(["Looks routine", "평범해 보여요"]), () => answer(false));
  if (step === 1) {
    const hintButton = button(L(["Reveal a hint", "힌트 보기"]), () => {
      hintOpen = true;
      hintsUsed++;
      hintButton.hidden = true;
      hint.hidden = false;
      hint.focus();
    });
    hintButton.hidden = hintOpen;
    const hint = el("p", L(clue), "hint-note");
    hint.tabIndex = -1;
    hint.hidden = !hintOpen;
  }
}
function result() {
  const total = scores.reduce((sum, score) => sum + score, 0);
  const change = scores[2] - scores[0];
  el("h2", L(["Your score", "내 점수"]));
  el("p", total + "/12 " + L(["correct", "정답"]), "game-total");
  const scorecard = el("dl", undefined, "game-scorecard");
  const entries = [
    [L(["Before practice", "연습 전"]), scores[0] + "/4"],
    [L(["Practice", "연습"]), scores[1] + "/4"],
    [L(["After practice", "연습 후"]), scores[2] + "/4"],
    [L(["Best practice streak", "연습 최다 연속 정답"]), String(bestStreak)],
    [L(["Hints used", "사용한 힌트"]), String(hintsUsed)]
  ];
  for (const [label, value] of entries) {
    const name = document.createElement("dt");
    const score = document.createElement("dd");
    name.textContent = label;
    score.textContent = value;
    scorecard.append(name, score);
  }
  const signed = change > 0 ? "+" + change : String(change);
  el("p", L(["Change after practice", "연습 후 점수 변화"]) + " " + signed,
    "verdict" + (change > 0 ? " low" : ""));
  if (scores[2] === 4) {
    el("p", L(["Achievement: Perfect final round", "도전 과제 달성: 마지막 라운드 만점"]), "game-achievement");
  }
  if (bestStreak >= 3) {
    el("p", L(["Achievement: Three in a row", "도전 과제 달성: 3문제 연속 정답"]), "game-achievement");
  }
  el("p", L(["A short quiz is a snapshot, not proof of lasting skill.", "짧은 퀴즈 결과이며 실력이 오래 유지된다는 증거는 아닙니다."]), "fine");
  if (missed.length) {
    const review = el("details", undefined, "result-section");
    const summary = document.createElement("summary");
    summary.textContent = L(["Review missed answers", "틀린 문제 다시 보기"]) + " (" + missed.length + ")";
    review.append(summary);
    for (const {context, story, clue, warning} of missed) {
      const item = document.createElement("div");
      item.className = "evidence-line";
      const title = document.createElement("strong");
      title.textContent = L(context);
      const prompt = document.createElement("p");
      prompt.textContent = L(story);
      const explanation = document.createElement("p");
      explanation.className = "detail";
      explanation.textContent = L(warning ? ["Worth checking first", "먼저 확인이 필요해요"] : ["Looks routine", "평범해 보여요"]) + " · " + L(clue);
      item.append(title, prompt, explanation);
      review.append(item);
    }
  }
  button(L(["Try the scam builder", "사기 메시지 조합해 보기"]), () => { step = "builder"; render(); $("stage").focus(); }, "primary");
}
const build = choice => CARDS.map((group, i) => choice[i] === null ? "" : L(group[2][choice[i]][2])).filter(Boolean).join(" ");
async function check(text) {
  const response = await fetch("/api/v1/checks/message", {method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify({text, language: lang, online: false})});
  if (!response.ok) throw Error();
  return response.json();
}
const LEVEL = {low: ["Slipped through", "탐지 실패"], caution: ["Weak warning only", "약한 경고만"], suspicious: ["Caught: suspicious", "탐지: 의심"], high: ["Caught: high risk", "탐지: 위험"]};
function builder() {
  el("p", L(["Pick one card from each row. This game uses the built-in rules, not the AI.", "각 줄에서 카드를 하나씩 고르세요. 이 게임은 AI가 아닌 내장 규칙을 사용합니다."]), "fine");
  CARDS.forEach((group, row) => {
    el("strong", L([group[0], group[1]]));
    const box = el("div", undefined, "coverage");
    group[2].forEach((card, i) => {
      const selected = picked[row] === i;
      const id = "card-" + row + "-" + i;
      const node = button(L([card[0], card[1]]), () => { picked[row] = i; render(); $(id).focus(); });
      node.id = id;
      node.setAttribute("aria-pressed", String(selected));
      if (selected) node.textContent += L([" (selected)", " (선택됨)"]);
      box.append(node);
    });
  });
  if (picked.every(p => p !== null)) {
    el("div", build(picked), "answer");
    const attack = button(L(["Check this example", "예시 검사하기"]), async () => {
      attack.disabled = true;
      error.hidden = true;
      const mine = ticket;
      try {
        // Remove one card at a time to show what each card contributes.
        const without = CARDS.map((_, row) => picked.map((p, i) => i === row ? null : p));
        const [full, ...rest] = await Promise.all([picked, ...without].map(c => check(build(c))));
        if (mine !== ticket) return;
        const verdict = el("div", L(LEVEL[full.level]), "verdict " + full.level);
        verdict.setAttribute("role", "status");
        full.indicators.forEach(item => el("p", "• " + item.detail));
        if (!full.indicators.length) el("p", L(["The local rules found no warning signs in this example.", "이 예시에서 기본 검사 규칙이 위험 신호를 찾지 못했어요."]));
        el("strong", L(["Remove one card and…", "카드를 하나 빼면…"]));
        rest.forEach((r, row) => el("p", L([CARDS[row][0], CARDS[row][1]]) + " ✕ → " + L(LEVEL[r.level])));
      } catch (_) {
        if (mine !== ticket) return;
        attack.disabled = false;
        error.textContent = L(["The check couldn’t finish. Try again.", "검사를 끝내지 못했어요. 다시 시도해 주세요."]);
        error.hidden = false;
      }
    }, "primary");
    const error = el("p", "", "error");
    error.setAttribute("role", "alert");
    error.hidden = true;
  }
  button(L(["Finish: take-home tips", "마치기: 기억할 점"]), () => { step = "tips"; render(); $("stage").focus(); });
}
function tips() {
  el("h2", L(["If something feels wrong", "이상하다고 느껴지면"]));
  [["Do not tap the link, reply or send money.", "링크를 누르거나 답장하거나 송금하지 마세요."],
   ["Contact the organization or person through a number or app you already trust.", "이미 알고 있는 번호나 공식 앱으로 확인하세요."],
   ["If you already paid or shared a code, call your bank or the service right away.", "이미 송금했거나 인증번호를 알려줬다면 즉시 은행이나 해당 서비스에 연락하세요."]]
    .forEach((tip, i) => el("div", (i + 1) + ". " + L(tip), "answer"));
  el("p", L(["Take a photo of this screen.", "이 화면을 사진으로 남기세요."]), "fine");
  button(L(["Next player", "다음 참가자"]), () => { restart(); $("stage").focus(); }, "primary");
}
function arm() { clearTimeout(idle); idle = setTimeout(restart, 120000); }
$("language").addEventListener("click", () => { lang = lang === "ko" ? "en" : "ko"; render(); });
$("reset").addEventListener("click", restart);
["pointerdown", "keydown"].forEach(event => document.addEventListener(event, arm, {passive: true}));
restart();
arm();
