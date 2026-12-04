"use strict";

// Each tier combines twelve different situations with ten fictional campus contexts.
// Descriptions are written from the student's point of view.
const SCENARIO_CONTEXTS = [
  ["Dorm move-in", "기숙사 입사"],
  ["Club registration", "동아리 신청"],
  ["Scholarship application", "장학금 신청"],
  ["Festival volunteer shift", "축제 봉사 일정"],
  ["Used textbook pickup", "중고 교재 거래"],
  ["Campus job application", "교내 근로 신청"],
  ["Study room booking", "스터디룸 예약"],
  ["Workshop registration", "워크숍 신청"],
  ["Lost property inquiry", "분실물 문의"],
  ["Equipment rental", "장비 대여"]
];

// [warning sign, situation in EN/KO, explanation in EN/KO]
const SCENARIO_PATTERNS = {
  easy: [
    [true, ["A message asks you to send your account password in the chat.", "메시지에서 계정 비밀번호를 채팅으로 보내 달라고 해요."], ["Keep your password private, even if the sender seems familiar.", "아는 사람이 보낸 것 같아도 비밀번호는 알려주지 마세요."]],
    [true, ["The sender asks you to read out the one-time code on your phone.", "상대가 휴대폰에 온 일회용 인증번호를 불러 달라고 해요."], ["A one-time code is for you to enter yourself.", "일회용 인증번호는 본인이 직접 입력하는 번호예요."]],
    [true, ["A stranger wants payment in gift cards and asks for the card numbers.", "모르는 사람이 상품권으로 결제하고 상품권 번호를 보내 달라고 해요."], ["Gift card codes are hard to recover once shared.", "상품권 번호는 한 번 알려주면 되돌리기 어려워요."]],
    [true, ["The sender says to pay immediately and to keep it from your friends.", "상대가 지금 당장 돈을 보내고 친구들에게는 말하지 말라고 해요."], ["Pressure and secrecy are reasons to stop and ask someone you trust.", "재촉하면서 비밀로 하라고 하면 멈추고 믿을 만한 사람에게 물어보세요."]],
    [true, ["Someone says you won a prize you never entered for and asks for card details.", "응모한 적 없는 경품에 당첨됐다며 카드 정보를 달라고 해요."], ["An unexpected prize is no reason to give out payment details.", "갑작스러운 당첨 연락에 결제 정보를 알려줄 필요는 없어요."]],
    [true, ["A stranger asks you to hand over cash to an unknown courier.", "낯선 사람이 모르는 배달원에게 현금을 건네라고 해요."], ["Confirm any payment through a trusted contact before handing over cash.", "현금을 건네기 전에 믿을 수 있는 기존 연락처로 결제 요청을 확인하세요."]],
    [false, ["A schedule notice lists the room and time. There is no link or request.", "안내에 장소와 시간만 적혀 있어요. 링크나 따로 요구하는 내용은 없어요."], ["The notice only gives information you can check elsewhere.", "다른 곳에서도 확인할 수 있는 일정 안내예요."]],
    [false, ["You check the status in the campus app you already use.", "평소 쓰던 학교 앱을 직접 열어 진행 상황을 확인해요."], ["You went to a channel you already know.", "이미 알고 있는 공식 경로를 직접 열었어요."]],
    [false, ["A classmate you know asks if the meeting is still on. They ask for nothing else.", "아는 동기가 약속이 그대로인지 물어요. 다른 부탁은 없어요."], ["A routine question asks for no money or sensitive information.", "돈이나 민감한 정보를 요구하지 않는 평범한 질문이에요."]],
    [false, ["The notice says the office is closed today and gives its normal reopening time.", "오늘은 담당 사무실이 문을 닫고 평소 시간에 다시 연다고 안내해요."], ["There is no request to pay, sign in, or share a code.", "결제나 로그인, 인증번호를 요구하지 않아요."]],
    [false, ["A reminder tells you to bring your student ID and show it in person.", "학생증을 가져와 현장에서 보여 달라는 안내가 왔어요."], ["Showing your ID at the known desk differs from sending a photo to a stranger.", "아는 장소에서 학생증을 직접 보여 주는 것과 낯선 사람에게 사진을 보내는 건 달라요."]],
    [false, ["A notice thanks you and says no further action is needed.", "확인해 줘서 고맙다며 더 할 일은 없다고 안내해요."], ["A confirmation without a request has no immediate warning sign.", "무언가를 요구하지 않는 확인 안내에는 뚜렷한 위험 신호가 없어요."]]
  ],
  medium: [
    [true, ["The message looks like a campus notice, but its link uses a different domain from the school's site.", "학교 안내처럼 보이지만 링크 주소가 학교 사이트와 달라요."], ["Check the actual domain through the official portal.", "학교 포털을 직접 열어 실제 주소를 확인하세요."]],
    [true, ["A familiar name messages from a new number and requests a transfer to an unfamiliar account.", "아는 이름으로 새 번호에서 연락이 와서 처음 보는 계좌로 송금해 달라고 해요."], ["Call the number you already had before sending money.", "송금하기 전에 원래 알던 번호로 전화해 보세요."]],
    [true, ["A fee appears after you agreed to take part. The sender claims you can only pay through a chat link.", "참여하기로 한 뒤에 없던 비용이 생겼어요. 상대는 채팅 링크로만 결제할 수 있다고 해요."], ["Check unannounced fees with the organizer directly.", "미리 안내받지 못한 비용은 담당자에게 직접 확인하세요."]],
    [true, ["A new QR sticker covers the original one and opens an unfamiliar sign-in page.", "원래 QR 코드 위에 새 스티커가 붙어 있고, 찍으면 낯선 로그인 화면이 나와요."], ["Use the official app or ask staff at the desk before signing in.", "로그인하기 전에 공식 앱을 열거나 현장 담당자에게 물어보세요."]],
    [true, ["A support account asks you to install a screen-sharing app so it can solve a simple scheduling problem.", "상담 계정이 간단한 일정 문제를 해결해 준다며 화면 공유 앱을 설치하라고 해요."], ["A routine scheduling issue doesn't require access to your screen.", "일정 문제를 해결하는 데 화면 접근 권한은 필요 없어요."]],
    [true, ["A reply asks you to forward your inbox confirmation to a new personal address to complete the request.", "절차를 마치려면 받은 확인 메일을 처음 보는 개인 주소로 전달하라고 해요."], ["A confirmation may contain private information. Ask the source why it's needed.", "확인 메일에는 개인정보가 들어 있을 수 있어요. 보낸 곳에 직접 이유를 물어보세요."]],
    [false, ["A real deadline is shown in the portal you opened from your own bookmark.", "즐겨찾기에서 직접 연 포털에 실제 마감 시간이 나와 있어요."], ["A deadline can be normal when it appears in the official channel you opened.", "직접 들어간 공식 경로에서 확인한 마감 안내는 평범할 수 있어요."]],
    [false, ["You asked about a fee. The known office confirms the amount and where it is listed in the portal.", "비용을 먼저 문의하자 기존 담당 부서에서 금액과 포털 내 확인 위치를 알려줘요."], ["You initiated contact and can verify the charge independently.", "본인이 먼저 문의했고 비용도 직접 확인할 수 있어요."]],
    [false, ["The organizer asks you to confirm a time in the same thread where you originally signed up.", "처음 신청한 대화방에서 담당자가 가능한 시간을 확인해 달라고 해요."], ["Replying with a time in the existing thread is a routine request.", "기존 대화방에서 가능한 시간을 답하는 건 평범한 요청이에요."]],
    [false, ["A notice says there was a problem but tells you to visit the usual desk instead of sending personal details.", "문제가 생겼다는 안내가 왔지만 개인정보를 보내라고 하지 않고 평소 이용하던 창구로 오라고 해요."], ["The request points to a place you can verify in person.", "직접 찾아가 확인할 수 있는 곳을 안내하고 있어요."]],
    [false, ["A reminder mentions a cancellation fee already stated when you signed up. You can confirm it in the original terms.", "신청할 때 이미 안내된 취소 수수료를 다시 알려줘요. 처음 안내문에서도 확인할 수 있어요."], ["An independently verifiable fee is different from a surprise transfer request.", "직접 확인할 수 있는 비용은 갑작스러운 송금 요구와 달라요."]],
    [false, ["A printed notice has a QR code, but you find the same instructions by navigating to the campus portal yourself.", "인쇄된 안내문에 QR 코드가 있지만, 학교 포털에 직접 들어가도 같은 내용이 나와요."], ["You can use the trusted portal and skip the QR code.", "QR 코드를 찍지 않아도 믿을 수 있는 포털에서 확인할 수 있어요."]]
  ],
  hard: [
    [true, ["A message correctly names your appointment and quotes an earlier email, but quietly changes the payment account.", "예약 정보를 정확히 알고 이전 이메일도 인용하지만 입금 계좌가 슬쩍 바뀌어 있어요."], ["Accurate details don't verify a changed payment destination. Confirm it through a known contact.", "내용이 정확해도 새 계좌가 진짜라는 뜻은 아니에요. 기존 연락처로 확인하세요."]],
    [true, ["The visible sender name matches the office. The reply address points to an unrelated personal mailbox.", "표시된 발신자 이름은 담당 부서와 같지만 답장 주소는 관련 없는 개인 메일이에요."], ["Display names can be copied. Use a contact from the official directory.", "표시 이름은 따라 할 수 있어요. 공식 안내에 있는 연락처를 이용하세요."]],
    [true, ["A conversation moves from the usual platform to a private chat just before the sender asks for payment.", "원래 쓰던 플랫폼에서 개인 채팅으로 옮긴 직후 상대가 결제를 요청해요."], ["Moving the payment off the usual platform can remove its protections.", "원래 이용하던 플랫폼 밖에서 결제하면 보호를 받기 어려울 수 있어요."]],
    [true, ["A page uses the school's logo and familiar wording, but the browser address is unrelated and the page asks you to sign in again.", "화면에 학교 로고와 익숙한 문구가 나오지만 주소는 학교와 관계없고 다시 로그인하라고 해요."], ["The browser address matters more than the design. Open the original portal yourself.", "화면 디자인보다 브라우저 주소가 중요해요. 원래 쓰던 포털을 직접 여세요."]],
    [true, ["A replacement form appears in a shared chat. Unlike the original, it requires a photo of your ID and bank details.", "공용 채팅방에 새 양식이 올라왔어요. 원래 양식과 달리 신분증 사진과 계좌 정보를 필수로 요구해요."], ["Check why the extra data is needed and who would receive it before submitting.", "제출하기 전에 추가 정보가 왜 필요한지, 누가 받는지 확인하세요."]],
    [true, ["You receive an approval request on your phone even though you haven't tried to sign in. A caller asks you to approve it.", "로그인한 적이 없는데 휴대폰에 승인 요청이 와요. 전화 상대가 승인 버튼을 누르라고 해요."], ["Deny unexpected sign-in approvals and open the account's security settings yourself.", "예상하지 못한 로그인 승인은 거절하고 계정 보안 설정을 직접 확인하세요."]],
    [false, ["A notice says your slot expires today. The same deadline appears when you open the portal yourself and your slot can be renewed there.", "오늘 예약이 만료된다는 안내가 왔어요. 포털을 직접 열어 보니 마감 시간이 같고 그곳에서 갱신할 수 있어요."], ["The urgency is backed up by the independent portal check.", "급해 보이는 내용도 포털을 직접 확인해서 사실인지 검증할 수 있어요."]],
    [false, ["The room changed unexpectedly. You confirm the change with a staff member through the number listed in the campus directory.", "장소가 갑자기 바뀌었어요. 학교 연락처 목록에 있는 번호로 담당자에게 직접 확인했어요."], ["You verified an unexpected change using a separate, trusted channel.", "뜻밖의 변경 사항을 별도의 믿을 수 있는 경로로 확인했어요."]],
    [false, ["The organizer uses a new booking service. Its exact address and purpose are also listed in the official campus portal.", "담당자가 새 예약 서비스를 이용해요. 정확한 주소와 용도가 학교 공식 포털에도 안내돼 있어요."], ["A change of service can be legitimate when its destination is published independently.", "새 서비스라도 정확한 주소를 공식 경로에서 따로 확인할 수 있다면 자연스러운 변경일 수 있어요."]],
    [false, ["A payment appears in a busy message thread, but the amount and recipient match the invoice you opened in the original platform.", "여러 메시지 사이에 결제 안내가 있어요. 금액과 받는 사람이 원래 플랫폼에서 직접 열어 본 청구서와 같아요."], ["You checked both the amount and recipient at the source.", "원래 경로에서 청구 금액과 받는 사람을 둘 다 확인했어요."]],
    [false, ["A refund notice asks for no information and tells you to check the original transaction history. You see the refund there.", "환불 안내에 개인정보를 달라는 말은 없고 원래 결제 내역을 확인하라고 해요. 실제 내역에 환불이 표시돼 있어요."], ["The refund is visible where you originally paid.", "처음 결제한 곳에서 환불을 직접 확인했어요."]],
    [false, ["You see a sign-in approval just after starting a login in the app you opened yourself. The time and device match.", "직접 연 앱에서 로그인을 시작하자마자 승인 요청이 와요. 시간과 기기가 일치해요."], ["You started this sign-in and checked its details. That differs from an unexpected approval prompt.", "본인이 시작한 로그인이고 세부 정보도 확인했어요. 갑자기 뜬 승인 요청과는 달라요."]]
  ]
};

function scenarioPool(difficulty) {
  return SCENARIO_CONTEXTS.flatMap(context =>
    SCENARIO_PATTERNS[difficulty].map(([warning, story, clue], patternIndex) => ({
      context, warning, story, clue, patternIndex
    }))
  );
}
