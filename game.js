"use strict";
let lang = "en", sets, step, index, scores, picked, idle, ticket = 0;
const $ = id => document.getElementById(id);
const L = pair => pair[lang === "ko" ? 1 : 0];

// [is it a scam, [English, Korean], [clue EN, clue KO]]. All senders and links are made up.
const SETS = [
  [
    [true, ["Hanbit Parcel: delivery on hold. Pay the 1,500 won fee within 30 minutes.", "[한빛택배] 배송이 보류되었습니다. 30분 내에 수수료 1,500원을 결제하세요."], ["Time pressure and a surprise payment.", "시간 압박과 갑작스러운 결제 요구입니다."]],
    [false, ["Study group moved to 3 PM in library room 2. Bring your notes.", "스터디가 오후 3시 도서관 2실로 바뀌었어요. 노트 챙겨 오세요."], ["It asks for no money, code or login.", "돈, 인증번호, 로그인을 요구하지 않습니다."]],
    [true, ["Mom, my phone broke. Buy gift cards now and send me the numbers.", "엄마 나 폰 고장났어. 지금 상품권 사서 번호 좀 보내줘."], ["New number, urgency and gift card numbers.", "낯선 번호, 재촉, 상품권 번호 요구입니다."]],
    [false, ["Your library book is due Friday. You can return it at the front desk.", "대출하신 도서의 반납일은 금요일입니다. 안내 데스크에 반납해 주세요."], ["A plain reminder with nothing secret requested.", "비밀 정보를 요구하지 않는 단순 안내입니다."]]
  ],
  [
    [true, ["Security alert: reply with your verification code or your account closes today.", "[보안 알림] 인증번호를 회신하지 않으면 오늘 계정이 정지됩니다."], ["Never give a verification code in a reply.", "인증번호는 답장으로 알려주면 안 됩니다."]],
    [false, ["I paid for lunch yesterday. Send me your half whenever you see me.", "어제 점심값 내가 냈어. 다음에 만날 때 반만 줘."], ["No pressure; you can settle it in person.", "재촉이 없고 직접 만나 정산할 수 있습니다."]],
    [true, ["Earn 200,000 won a day watching videos. Pay a 30,000 won joining fee first.", "영상만 보면 일 20만원! 먼저 가입비 3만원을 입금하세요."], ["Easy money that asks you to pay first.", "쉬운 돈벌이라며 선입금을 요구합니다."]],
    [false, ["Club meeting is cancelled today. See you next week.", "오늘 동아리 모임은 취소됐어요. 다음 주에 봐요."], ["It asks you to do nothing risky.", "위험한 행동을 요구하지 않습니다."]]
  ],
  [
    [true, ["You won a free laptop! Send your card number to cover shipping.", "무료 노트북에 당첨! 배송비 결제를 위해 카드번호를 보내주세요."], ["An unexpected prize that asks for card details.", "예상 못 한 당첨과 카드 정보 요구입니다."]],
    [false, ["Class starts 10 minutes late today. The room is the same.", "오늘 수업은 10분 늦게 시작합니다. 강의실은 같습니다."], ["Information only.", "정보 전달만 합니다."]],
    [true, ["Campus office: log in at https://campus-login.example now to keep your scholarship.", "[학교 행정실] 장학금 유지를 위해 지금 https://campus-login.example 에서 로그인하세요."], ["Pressure to log in through a link in a message.", "메시지 링크로 로그인을 재촉합니다."]],
    [false, ["Can you pick up some water on your way to the booth?", "부스 오는 길에 물 좀 사다 줄래?"], ["An ordinary request between people who know each other.", "아는 사이의 평범한 부탁입니다."]]
  ]
];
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
  // Shuffle which set is used before, during and after, so one hard set does not skew every result.
  sets = SETS.map(s => [Math.random(), s]).sort((a, b) => a[0] - b[0]).map(x => x[1]);
  step = "start"; index = 0; scores = [0, 0, 0]; picked = [null, null, null];
  render();
}
function render() {
  ticket++;
  $("stage").replaceChildren();
  document.documentElement.lang = lang;
  $("language").textContent = lang === "ko" ? "English" : "한국어";
  $("reset").textContent = L(["New player", "처음부터"]);
  $("heading").textContent = L(["Can you spot a scam?", "사기를 알아챌 수 있나요?"]);
  if (step === "start") {
    el("p", L(["1) Quick test  2) Practice with clues  3) Test again  4) Try to fool our detector. Only your screen keeps the score.", "1) 간단 테스트  2) 단서 연습  3) 다시 테스트  4) 탐지기 속이기. 점수는 화면에만 남습니다."]));
    button(L(["Start", "시작"]), () => { step = 0; render(); }, "primary");
  } else if (typeof step === "number") quiz();
  else if (step === "result") result();
  else if (step === "builder") builder();
  else tips();
}
function quiz() {
  const [isScam, message, clue] = sets[step][index];
  el("p", L([["Test 1", "Practice", "Test 2"][step], ["1차 테스트", "연습", "2차 테스트"][step]]) + " · " + (index + 1) + "/4", "badge");
  el("div", L(message), "verdict").setAttribute("role", "status");
  const choices = [];
  const answer = guess => {
    choices.forEach(c => { c.disabled = true; });
    const right = guess === isScam;
    if (right) scores[step]++;
    const next = () => {
      index++;
      if (index === 4) { index = 0; step = step === 2 ? "result" : step + 1; }
      render();
    };
    if (step !== 1) return next();
    el("div", (right ? L(["Correct. ", "정답. "]) : L(["Not quite. ", "아쉬워요. "])) + (isScam ? L(["Scam: ", "사기: "]) : L(["No warning signs: ", "위험 신호 없음: "])) + L(clue), "answer");
    button(L(["Next", "다음"]), next, "primary");
  };
  choices.push(button(L(["Scam", "사기"]), () => answer(true)), button(L(["Looks OK", "괜찮아 보임"]), () => answer(false)));
}
function result() {
  el("div", L(["Before practice: ", "연습 전: "]) + scores[0] + "/4  →  " + L(["After: ", "연습 후: "]) + scores[2] + "/4", "verdict low");
  el("p", L(["A short quiz is a snapshot, not proof of lasting skill.", "짧은 퀴즈 결과이며 실력이 오래 유지된다는 증거는 아닙니다."]), "fine");
  button(L(["Now try to fool our detector", "이제 탐지기 속이기"]), () => { step = "builder"; render(); }, "primary");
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
      const node = button(L([card[0], card[1]]), () => { picked[row] = i; render(); });
      if (picked[row] === i) { node.textContent = "✓ " + node.textContent; node.setAttribute("aria-pressed", "true"); }
      box.append(node);
    });
  });
  if (picked.every(p => p !== null)) {
    el("div", build(picked), "answer");
    const attack = button(L(["Attack the detector", "탐지기 공격하기"]), async () => {
      attack.disabled = true;
      const mine = ticket;
      try {
        // Remove one card at a time to show what each card contributes.
        const without = CARDS.map((_, row) => picked.map((p, i) => i === row ? null : p));
        const [full, ...rest] = await Promise.all([picked, ...without].map(c => check(build(c))));
        if (mine !== ticket) return;
        el("div", L(LEVEL[full.level]), "verdict " + full.level);
        full.indicators.forEach(item => el("p", "• " + item.detail));
        el("strong", L(["Remove one card and…", "카드를 하나 빼면…"]));
        rest.forEach((r, row) => el("p", L([CARDS[row][0], CARDS[row][1]]) + " ✕ → " + L(LEVEL[r.level])));
      } catch (_) {
        if (mine !== ticket) return;
        attack.disabled = false;
        el("p", L(["Could not reach the booth server. Try again.", "서버에 연결할 수 없습니다. 다시 시도하세요."]), "error");
      }
    }, "primary");
  }
  button(L(["Finish: take-home tips", "마치기: 기억할 점"]), () => { step = "tips"; render(); });
}
function tips() {
  el("h2", L(["If something feels wrong", "이상하다고 느껴지면"]));
  [["Do not tap the link, reply or send money.", "링크를 누르거나 답장하거나 송금하지 마세요."],
   ["Contact the organization or person through a number or app you already trust.", "이미 알고 있는 번호나 공식 앱으로 확인하세요."],
   ["If you already paid or shared a code, call your bank or the service right away.", "이미 송금했거나 인증번호를 알려줬다면 즉시 은행이나 해당 서비스에 연락하세요."]]
    .forEach((tip, i) => el("div", (i + 1) + ". " + L(tip), "answer"));
  el("p", L(["Take a photo of this screen.", "이 화면을 사진으로 남기세요."]), "fine");
  button(L(["Next player", "다음 참가자"]), restart, "primary");
}
function arm() { clearTimeout(idle); idle = setTimeout(restart, 120000); }
$("language").addEventListener("click", () => { lang = lang === "ko" ? "en" : "ko"; render(); });
$("reset").addEventListener("click", restart);
["pointerdown", "keydown"].forEach(event => document.addEventListener(event, arm, {passive: true}));
restart();
arm();
