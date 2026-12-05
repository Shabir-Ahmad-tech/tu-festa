"use strict";

(function (root) {
  const ACTIONS = Object.freeze(["trust", "ignore", "investigate", "report"]);
  const SCORE_VALUES = Object.freeze([-2, -1, 0, 1, 2]);
  const SCORE_VALUE_SET = new Set(SCORE_VALUES);
  const b = (en, ko) => ({en, ko});
  const line = (sender, text) => ({sender, text});
  const choice = (points, feedback, reply, consequence) => ({points, feedback, reply, consequence});

  function makeScenario(spec) {
    const nodes = {
      opening: {
        type: "decision",
        messages: spec.opening.messages,
        prompt: spec.opening.prompt,
        clues: spec.opening.clues,
        choices: {}
      },
      followup: {
        type: "decision",
        messages: spec.followup.messages,
        prompt: spec.followup.prompt,
        clues: spec.followup.clues,
        choices: {}
      }
    };

    for (const action of ACTIONS) {
      const first = spec.opening.choices[action];
      const second = spec.followup.choices[action];
      nodes.opening.choices[action] = {
        id: action,
        points: first.points,
        feedback: first.feedback,
        reply: first.reply,
        next: "response_" + action
      };
      nodes["response_" + action] = {
        type: "interlude",
        messages: [line(b("Simulation", "시뮬레이션"), first.consequence)],
        next: "followup"
      };
      nodes.followup.choices[action] = {
        id: action,
        points: second.points,
        feedback: second.feedback,
        reply: second.reply,
        next: "ending_" + action
      };
      nodes["ending_" + action] = {
        type: "ending",
        messages: [line(b("Simulation", "시뮬레이션"), second.consequence)],
        next: null
      };
    }

    return {
      id: spec.id,
      category: spec.category,
      title: spec.title,
      startNode: "opening",
      nodes
    };
  }

  const scenarios = [
    makeScenario({
      id: "parcel-reroute",
      category: b("Delivery notice", "배송 안내"),
      title: b("A parcel needs a reroute", "배송 경로를 변경해야 하는 택배"),
      opening: {
        messages: [
          line(b("Mira Courier", "미라 택배"), b("Delivery update: your parcel cannot be delivered. Pay a small redelivery fee at mira-route.example within 20 minutes.", "배송 안내: 택배를 전달하지 못했습니다. 20분 안에 mira-route.example에서 소액의 재배송비를 결제해 주세요.")),
          line(b("Mira Courier", "미라 택배"), b("Reply with the six-digit code we send to confirm the new address.", "새 주소를 확인할 수 있도록 보내 드리는 6자리 코드를 답장으로 보내 주세요."))
        ],
        prompt: b("What would you do before responding?", "답장하기 전에 어떻게 하시겠어요?"),
        clues: [
          b("A short deadline creates pressure.", "짧은 기한으로 행동을 재촉합니다."),
          b("A delivery service should not ask you to send a sign-in code by reply.", "배송 서비스가 로그인 코드를 답장으로 요구해서는 안 됩니다.")
        ],
        choices: {
          trust: choice(-2, b("Paying through the message and sharing a code could expose both money and an account.", "메시지에서 결제하고 코드를 알려 주면 돈과 계정이 모두 위험해질 수 있습니다."), b("I will pay the fee and send the code.", "비용을 결제하고 코드를 보내겠습니다."), b("The page asks for a card number and a one-time code before showing any parcel details.", "택배 정보를 보여 주기 전에 카드 번호와 일회용 코드를 요구합니다.")),
          ignore: choice(0, b("Not replying avoids the immediate risk. You can still check for a real delivery through a trusted channel.", "답장하지 않아 당장의 위험은 피했습니다. 신뢰하는 경로로 실제 배송 여부를 확인할 수 있습니다."), b("I will not reply to this message.", "이 메시지에는 답장하지 않겠습니다."), b("No more messages arrive, but the delivery status remains unknown.", "추가 메시지는 오지 않지만 배송 상태도 확인되지 않았습니다.")),
          investigate: choice(2, b("Checking the order in the courier's official app avoids the message link and confirms whether a fee is due.", "택배사의 공식 앱에서 주문을 확인하면 메시지 링크를 피하고 비용 여부도 확인할 수 있습니다."), b("I will open the courier app I already use and check the tracking number.", "평소 사용하는 택배 앱을 직접 열어 운송장 번호를 확인하겠습니다."), b("The official tracking page shows no delivery fee and no request for a code.", "공식 배송 조회에는 추가 요금이나 코드 요청이 없습니다.")),
          report: choice(1, b("A code request combined with a rushed fee is worth reporting through the courier's official channel.", "인증 코드 요구와 급한 결제 요청이 함께 있으므로 택배사의 공식 신고 경로로 알리는 것이 좋습니다."), b("I will report the message through the courier's official app.", "택배사의 공식 앱을 통해 이 메시지를 신고하겠습니다."), b("The message is reported without opening its link or contacting its sender.", "링크를 열거나 발신자에게 연락하지 않고 메시지를 신고했습니다."))
        }
      },
      followup: {
        messages: [
          line(b("Mira Courier", "미라 택배"), b("Your parcel is waiting. The page now says the address must be confirmed before delivery.", "택배가 대기 중입니다. 이제 배송 전에 주소를 확인해야 한다고 페이지에 표시됩니다."))
        ],
        prompt: b("How will you verify the delivery now?", "이제 배송을 어떻게 확인하시겠어요?"),
        clues: [
          b("The new message repeats the pressure but still gives no verifiable tracking reference.", "새 메시지도 재촉하지만 확인 가능한 운송장 정보는 제공하지 않습니다.")
        ],
        choices: {
          trust: choice(-2, b("Continuing to follow the sender's instructions increases exposure without proving a parcel exists.", "발신자 안내를 계속 따르면 택배가 실제로 있는지 확인하지 못한 채 위험만 커집니다."), b("I will follow the page's instructions.", "페이지의 안내를 따르겠습니다."), b("The page requests more personal details, so stop and close it.", "페이지가 추가 개인정보를 요구하므로 중단하고 닫으세요.")),
          ignore: choice(0, b("Stopping contact is safe. For a parcel you expect, verify it independently rather than leaving the question open.", "연락을 멈춘 것은 안전합니다. 기다리는 택배가 있다면 별도로 확인해 보세요."), b("I will close the message and leave it alone.", "메시지를 닫고 더 이상 대응하지 않겠습니다."), b("The suspicious request stops, and no information is shared.", "수상한 요청은 여기서 멈추며 정보도 전달되지 않았습니다.")),
          investigate: choice(2, b("A known app, saved receipt, or tracking number from the original order is an independent way to check.", "주문 당시 받은 영수증이나 운송장 번호를 평소 사용하는 앱에서 확인하는 것이 독립적인 방법입니다."), b("I will check the tracking number from my original order confirmation.", "처음 받은 주문 확인서의 운송장 번호를 확인하겠습니다."), b("The original order shows a normal delivery window and no fee.", "원래 주문 정보에는 정상 배송 기간만 있고 추가 요금은 없습니다.")),
          report: choice(2, b("Reporting the impersonation helps the service investigate while you avoid the unverified page.", "사칭 메시지를 신고하면 확인되지 않은 페이지를 피하면서 서비스의 조사에도 도움이 됩니다."), b("I will report it and block the sender.", "신고한 뒤 발신자를 차단하겠습니다."), b("The report is filed; you can safely check the real parcel through a trusted route.", "신고가 접수되었습니다. 신뢰하는 경로로 실제 택배를 확인할 수 있습니다."))
        }
      }
    }),
    makeScenario({
      id: "campus-access",
      category: b("Campus account", "학교 계정"),
      title: b("A campus account warning", "학교 계정 경고"),
      opening: {
        messages: [
          line(b("Northbridge IT", "노스브리지 IT"), b("Your student account will be paused today. Re-activate it at northbridge-access.example.", "오늘 학생 계정이 일시 중지됩니다. northbridge-access.example에서 다시 활성화하세요.")),
          line(b("Northbridge IT", "노스브리지 IT"), b("Enter your password, then read the sign-in code to our technician so we can keep your files.", "파일을 보존하려면 비밀번호를 입력하고 로그인 코드를 담당자에게 알려 주세요."))
        ],
        prompt: b("How do you handle the account warning?", "계정 경고에 어떻게 대응하시겠어요?"),
        clues: [
          b("An unexpected threat of account suspension is being used to rush action.", "예고 없는 계정 중지를 내세워 급하게 행동하도록 유도합니다."),
          b("A real support team should never ask you to disclose a sign-in code.", "정식 지원팀은 로그인 코드를 알려 달라고 해서는 안 됩니다.")
        ],
        choices: {
          trust: choice(-2, b("Sharing a password or sign-in code can hand over the account, even if the request uses campus language.", "학교 안내처럼 보여도 비밀번호나 로그인 코드를 알려 주면 계정을 넘겨주는 결과가 될 수 있습니다."), b("I will sign in and read the code to the technician.", "로그인한 뒤 담당자에게 코드를 읽어 주겠습니다."), b("The page asks for another verification code. Stop before entering anything else.", "페이지가 추가 인증 코드를 요구합니다. 더 입력하기 전에 멈추세요.")),
          ignore: choice(0, b("Ignoring the message avoids disclosure. Check your account through the campus portal in case there is a real notice.", "메시지를 무시하면 정보 노출은 피할 수 있습니다. 실제 안내가 있는지 학교 포털에서 확인하세요."), b("I will not use the link or reply.", "링크를 사용하거나 답장하지 않겠습니다."), b("The sender gets no code, but the account status remains unchecked.", "발신자는 코드를 받지 못했지만 계정 상태도 확인되지 않았습니다.")),
          investigate: choice(2, b("Going to the portal from a saved bookmark or campus site checks the claim without trusting this message.", "저장된 북마크나 학교 사이트에서 포털에 접속하면 메시지를 믿지 않고도 사실을 확인할 수 있습니다."), b("I will open the campus portal from my bookmark and check account notices.", "북마크에서 학교 포털을 열어 계정 안내를 확인하겠습니다."), b("The official portal has no suspension notice. Its help desk says it never asks for codes.", "공식 포털에는 계정 중지 안내가 없습니다. 헬프데스크는 코드를 요구하지 않는다고 안내합니다.")),
          report: choice(2, b("A password and code request can be reported to campus IT using its published contact details.", "비밀번호와 코드 요구는 학교 IT 부서의 공식 연락처를 통해 신고할 수 있습니다."), b("I will forward the message to the campus security desk.", "학교 보안 담당 부서에 이 메시지를 전달하겠습니다."), b("The report is sent through the campus directory, not by replying to the sender.", "발신자에게 답장하지 않고 학교 연락처 안내를 통해 신고했습니다."))
        }
      },
      followup: {
        messages: [
          line(b("Northbridge IT", "노스브리지 IT"), b("A second notice says your cloud files will be removed unless you confirm within five minutes.", "5분 안에 확인하지 않으면 클라우드 파일이 삭제된다는 두 번째 안내가 왔습니다."))
        ],
        prompt: b("What is the safest next step?", "가장 안전한 다음 단계는 무엇인가요?"),
        clues: [
          b("The countdown and threat escalate, but urgency is not proof of an official request.", "카운트다운과 위협이 커졌지만, 긴급하다는 이유만으로 공식 요청이 되지는 않습니다.")
        ],
        choices: {
          trust: choice(-1, b("The threat is designed to make you bypass normal verification; do not enter credentials.", "정상적인 확인 절차를 건너뛰게 하려는 위협입니다. 로그인 정보를 입력하지 마세요."), b("I will confirm before the countdown ends.", "카운트다운이 끝나기 전에 확인하겠습니다."), b("The page requests a recovery code. Close it and use the official portal.", "페이지가 복구 코드를 요구합니다. 닫고 공식 포털을 이용하세요.")),
          ignore: choice(0, b("Not engaging is safe. An independent portal check can confirm whether any action is needed.", "대응하지 않는 것은 안전합니다. 포털에서 별도로 확인하면 필요한 조치가 있는지 알 수 있습니다."), b("I will close both notices.", "두 안내를 모두 닫겠습니다."), b("Nothing is shared; account status is still unverified.", "정보는 전달되지 않았지만 계정 상태는 아직 확인되지 않았습니다.")),
          investigate: choice(2, b("Use the campus portal or call a directory-listed help desk number, not any contact in the message.", "메시지에 적힌 연락처가 아닌 학교 포털이나 공식 안내에 등록된 헬프데스크 번호를 이용하세요."), b("I will contact the help desk using the campus directory.", "학교 연락처 안내에서 헬프데스크 번호를 찾아 문의하겠습니다."), b("IT confirms the notices are not theirs and your account is active.", "IT 부서에서 해당 안내는 발신하지 않았고 계정은 정상이라고 확인했습니다.")),
          report: choice(1, b("Reporting both notices with their headers gives campus staff useful evidence.", "두 안내의 발신 정보를 함께 신고하면 학교 담당자가 조사하는 데 도움이 됩니다."), b("I will report both notices and keep their original copies.", "두 안내를 원본 그대로 보관해 함께 신고하겠습니다."), b("The notices are reported and your account remains safe.", "안내가 신고되었고 계정도 안전하게 유지됩니다."))
        }
      }
    }),
    makeScenario({
      id: "scholarship-fee",
      category: b("Scholarship offer", "장학금 제안"),
      title: b("A scholarship with an upfront fee", "선입금을 요구하는 장학금"),
      opening: {
        messages: [
          line(b("Brightpath Student Fund", "브라이트패스 학생 기금"), b("Congratulations! You have been selected for a 2,400,000 won study award. Reply today to reserve it.", "축하합니다! 학업 지원금 240만 원 대상자로 선정되었습니다. 오늘 답장해 수령권을 확보하세요.")),
          line(b("Brightpath Student Fund", "브라이트패스 학생 기금"), b("A refundable 35,000 won processing fee is required before the award can be released.", "지원금을 지급하기 전에 환불 가능한 처리 수수료 3만 5천 원이 필요합니다."))
        ],
        prompt: b("What do you do with the award offer?", "이 지원금 제안을 어떻게 하시겠어요?"),
        clues: [
          b("An unexpected award is paired with an upfront payment.", "예상하지 못한 지원금 제안에 선입금 요구가 따라옵니다."),
          b("A same-day deadline discourages checking the school or fund.", "당일 마감은 학교나 기금에 확인할 시간을 빼앗습니다.")
        ],
        choices: {
          trust: choice(-2, b("Paying to unlock a promised award risks losing money and does not verify the scholarship.", "약속된 지원금을 받기 위해 결제하면 돈을 잃을 수 있고 장학금도 확인되지 않습니다."), b("I will pay the 35,000 won processing fee.", "처리 수수료 3만 5천 원을 내겠습니다."), b("The payment page asks for a bank transfer to an individual account.", "결제 페이지는 개인 계좌로 송금하라고 요구합니다.")),
          ignore: choice(1, b("Declining to pay protects you. If you applied, verify the result through the institution that accepted your application.", "결제하지 않으면 금전 피해를 피할 수 있습니다. 지원했다면 접수한 기관에서 결과를 확인하세요."), b("I will not pay or reply.", "결제하거나 답장하지 않겠습니다."), b("The offer expires, but no money or personal details are shared.", "제안은 만료되지만 돈이나 개인정보는 전달되지 않았습니다.")),
          investigate: choice(2, b("Check the scholarship through your school financial-aid office or the fund's independently found official site.", "학교 장학 담당 부서나 직접 찾아간 기금의 공식 사이트에서 확인하세요."), b("I will ask my school's financial-aid office whether this award is real.", "학교 장학 담당 부서에 이 지원금이 실제인지 문의하겠습니다."), b("The office has no record of the award and says legitimate applications do not require a release fee.", "담당 부서에는 해당 지원금 기록이 없고 정식 신청은 지급 수수료를 요구하지 않는다고 합니다.")),
          report: choice(1, b("A fee-first award can be reported to the school and the platform where the message arrived.", "선입금을 요구하는 장학금은 학교와 메시지를 받은 플랫폼에 신고할 수 있습니다."), b("I will report the offer to the school and message platform.", "학교와 메시지 플랫폼에 이 제안을 신고하겠습니다."), b("The offer is reported without paying or sending application documents.", "수수료를 내거나 신청 서류를 보내지 않고 제안을 신고했습니다."))
        }
      },
      followup: {
        messages: [
          line(b("Brightpath Student Fund", "브라이트패스 학생 기금"), b("The award is almost full. Pay now and send a photo of your student card to hold your place.", "지원금이 거의 마감됩니다. 지금 결제하고 학생증 사진을 보내 자리를 확보하세요."))
        ],
        prompt: b("How do you respond to the added pressure?", "더해진 압박에 어떻게 대응하시겠어요?"),
        clues: [
          b("The request now adds identity documents to the upfront payment.", "이제 선입금 요구에 신분 확인 서류까지 추가되었습니다.")
        ],
        choices: {
          trust: choice(-2, b("A payment plus an identity document can create financial and identity-theft risks.", "결제와 신분증 제출을 함께 하면 금전 피해와 신원 도용 위험이 생깁니다."), b("I will pay and send my student card.", "결제하고 학생증을 보내겠습니다."), b("The recipient asks for both sides of the card. Stop and do not send an image.", "상대가 학생증 앞뒷면을 요구합니다. 사진을 보내지 말고 멈추세요.")),
          ignore: choice(0, b("Not responding is safe. Keep a copy in case the institution asks for evidence.", "답장하지 않는 것은 안전합니다. 기관에서 증거를 요청할 수 있으니 사본을 보관하세요."), b("I will stop replying and keep the message.", "답장을 멈추고 메시지를 보관하겠습니다."), b("The sender receives nothing further.", "발신자는 추가 정보를 받지 못했습니다.")),
          investigate: choice(2, b("Verify through a school contact you find independently, and do not send documents while checking.", "직접 확인한 학교 연락처로 문의하고 확인 중에는 서류를 보내지 마세요."), b("I will verify the award with the financial-aid office before sharing anything.", "어떤 정보도 보내기 전에 장학 담당 부서에 확인하겠습니다."), b("The school confirms no student-card image or release payment is part of its award process.", "학교는 지원금 절차에서 학생증 사진이나 지급 수수료를 요구하지 않는다고 확인합니다.")),
          report: choice(1, b("Include the new document request in your report; it helps explain the risk.", "새로 추가된 신분증 요구도 신고 내용에 포함하면 위험을 설명하는 데 도움이 됩니다."), b("I will report the new request and block the sender.", "새 요청을 신고하고 발신자를 차단하겠습니다."), b("The report includes the payment and identity-document demand.", "결제와 신분 서류 요구가 모두 신고되었습니다."))
        }
      }
    }),
    makeScenario({
      id: "marketplace-release",
      category: b("Marketplace sale", "중고 거래"),
      title: b("A buyer says payment is waiting", "구매자가 결제가 대기 중이라고 합니다"),
      opening: {
        messages: [
          line(b("Rowan, buyer", "구매자 로언"), b("I paid for the headphones. A marketplace agent will release your money after you verify the seller account.", "헤드폰 값을 결제했어요. 판매자 계정을 확인하면 마켓 담당자가 돈을 지급할 거예요.")),
          line(b("Rowan, buyer", "구매자 로언"), b("The agent needs the code sent to your phone. Use rowan-release.example so the sale does not expire.", "휴대폰으로 받은 코드를 담당자에게 알려 주세요. 거래가 만료되지 않게 rowan-release.example을 이용하세요."))
        ],
        prompt: b("What should happen before you hand over the item?", "물건을 전달하기 전에 무엇을 확인해야 할까요?"),
        clues: [
          b("A buyer is moving the transaction away from the marketplace's own checkout.", "구매자가 거래를 마켓의 공식 결제 절차 밖으로 옮기려 합니다."),
          b("A seller verification code should not be shared with a buyer or agent.", "판매자 인증 코드를 구매자나 담당자에게 알려 주면 안 됩니다.")
        ],
        choices: {
          trust: choice(-2, b("A code can authorize account access or a transaction; the buyer's message is not proof of payment.", "인증 코드는 계정 접근이나 거래를 승인할 수 있습니다. 구매자 메시지는 결제 증거가 아닙니다."), b("I will send the code so the money can be released.", "돈을 받을 수 있도록 코드를 보내겠습니다."), b("A sign-in alert appears for a new device. Do not approve it.", "새 기기 로그인 알림이 나타납니다. 승인하지 마세요.")),
          ignore: choice(1, b("Keeping the item and not sharing a code is safe. Check the transaction inside the marketplace.", "물건을 보류하고 코드를 알려 주지 않은 것은 안전합니다. 마켓 앱에서 거래를 확인하세요."), b("I will pause the sale and stop replying.", "판매를 보류하고 답장을 멈추겠습니다."), b("No code is shared, but payment status is still unchecked.", "코드는 전달되지 않았지만 결제 상태도 확인되지 않았습니다.")),
          investigate: choice(2, b("Only the order status shown inside the marketplace account can confirm a platform payment.", "플랫폼 결제 여부는 마켓 계정 안의 주문 상태로 확인해야 합니다."), b("I will check the order in the marketplace app, not the buyer's link.", "구매자가 보낸 링크가 아니라 마켓 앱에서 주문을 확인하겠습니다."), b("The order is unpaid and the marketplace warns sellers not to share verification codes.", "주문은 미결제 상태이며 마켓은 인증 코드를 공유하지 말라고 안내합니다.")),
          report: choice(2, b("Report the buyer through the platform and preserve the chat; do not continue on the outside page.", "플랫폼에 구매자를 신고하고 대화를 보관하세요. 외부 페이지에서 계속 진행하지 마세요."), b("I will report the buyer in the marketplace app.", "마켓 앱에서 구매자를 신고하겠습니다."), b("The listing stays paused while the platform reviews the conversation.", "플랫폼이 대화를 확인하는 동안 판매글은 보류됩니다."))
        }
      },
      followup: {
        messages: [
          line(b("Rowan, buyer", "구매자 로언"), b("I have a screenshot marked PAID. The platform says you must pay a refundable seller activation charge to withdraw.", "결제 완료라고 적힌 화면을 캡처했어요. 출금하려면 환불 가능한 판매자 활성화 비용을 내야 한대요."))
        ],
        prompt: b("Which evidence do you trust?", "어떤 증거를 믿으시겠어요?"),
        clues: [
          b("A screenshot can be fabricated; a real order record is visible in your own account.", "화면 캡처는 조작될 수 있지만 실제 주문 내역은 본인 계정에서 확인할 수 있습니다.")
        ],
        choices: {
          trust: choice(-2, b("Do not pay a buyer's claimed platform fee. The screenshot does not prove funds reached your account.", "구매자가 말하는 플랫폼 수수료를 내지 마세요. 캡처 화면은 계좌에 돈이 들어왔다는 증거가 아닙니다."), b("I will pay the activation charge to withdraw.", "출금하려고 활성화 비용을 내겠습니다."), b("The page requests a bank card and account password. Close it immediately.", "페이지가 카드 정보와 계정 비밀번호를 요구합니다. 즉시 닫으세요.")),
          ignore: choice(0, b("Pausing protects you. Verify the payment status before shipping anything.", "거래를 멈춘 것은 안전합니다. 물건을 보내기 전에 결제 상태를 확인하세요."), b("I will not ship until the order is visible in my account.", "계정에서 주문이 확인될 때까지 배송하지 않겠습니다."), b("The buyer keeps messaging, but the item remains with you.", "구매자가 계속 연락하지만 물건은 아직 본인에게 있습니다.")),
          investigate: choice(2, b("Check the order and payout status in the platform app or its published seller help center.", "플랫폼 앱의 주문·정산 상태나 공식 판매자 도움말에서 확인하세요."), b("I will verify the order and any fee in the platform's own help center.", "플랫폼의 공식 도움말에서 주문과 수수료 여부를 확인하겠습니다."), b("The platform confirms there is no payment and no seller activation charge.", "플랫폼은 결제가 없고 판매자 활성화 비용도 없다고 확인합니다.")),
          report: choice(2, b("Report both the fake payment claim and fee request; keep the screenshot and chat as evidence.", "가짜 결제 주장과 수수료 요구를 모두 신고하고 캡처와 대화를 증거로 보관하세요."), b("I will report the buyer and attach the conversation.", "구매자를 신고하고 대화 내용을 첨부하겠습니다."), b("The platform has the evidence and the sale remains safely paused.", "플랫폼에 증거가 전달되었고 거래는 안전하게 보류되었습니다."))
        }
      }
    }),
    makeScenario({
      id: "task-deposit",
      category: b("Part-time job", "아르바이트"),
      title: b("A remote job asks for a deposit", "재택 일자리가 보증금을 요구합니다"),
      opening: {
        messages: [
          line(b("Atlas Task Desk", "아틀라스 태스크 데스크"), b("Earn 180,000 won each day rating products from home. No interview needed.", "집에서 상품을 평가하고 하루 18만 원을 받으세요. 면접은 필요 없습니다.")),
          line(b("Atlas Task Desk", "아틀라스 태스크 데스크"), b("Deposit 60,000 won to unlock your first task batch; it will be returned with your wages.", "첫 업무를 받으려면 6만 원을 예치하세요. 급여와 함께 돌려드립니다."))
        ],
        prompt: b("How do you assess the job offer?", "이 일자리 제안을 어떻게 판단하시겠어요?"),
        clues: [
          b("Guaranteed high pay with no interview is unusual.", "면접 없이 높은 수익을 보장한다는 점이 이례적입니다."),
          b("A worker should not need to pay a deposit to receive work.", "일을 받기 위해 근로자가 보증금을 내야 하는 것은 정상적이지 않습니다.")
        ],
        choices: {
          trust: choice(-2, b("Sending a deposit can lead to escalating fees and lost money, not a job.", "보증금을 보내면 일자리가 아니라 추가 비용 요구와 금전 손실로 이어질 수 있습니다."), b("I will send the deposit and start today.", "보증금을 보내고 오늘 시작하겠습니다."), b("The recruiter asks for another top-up before the first task appears.", "첫 업무가 나타나기도 전에 담당자가 추가 입금을 요구합니다.")),
          ignore: choice(1, b("Declining to pay is the right protection. If you want the role, check the employer independently.", "결제하지 않는 것은 올바른 보호 조치입니다. 관심이 있다면 고용주를 별도로 확인하세요."), b("I will not pay to apply for a job.", "일자리에 지원하려고 돈을 내지는 않겠습니다."), b("The recruiter stops sending tasks; no deposit was sent.", "담당자는 업무 안내를 멈췄고 보증금도 보내지 않았습니다.")),
          investigate: choice(2, b("Look up the employer and vacancy independently, and check official labor guidance on recruitment fees.", "고용주와 채용 공고를 직접 찾아보고 채용 수수료에 관한 공식 안내를 확인하세요."), b("I will search for the employer's official careers page and verify the vacancy.", "고용주의 공식 채용 페이지를 찾아 공고를 확인하겠습니다."), b("The employer has no matching vacancy and its careers page warns about deposit scams.", "해당 고용주에게는 같은 공고가 없고 채용 페이지는 보증금 사기를 경고합니다.")),
          report: choice(1, b("Report the deposit demand to the job platform and keep the offer for review.", "구인 플랫폼에 보증금 요구를 신고하고 검토를 위해 제안을 보관하세요."), b("I will report the listing to the job platform.", "구인 플랫폼에 공고를 신고하겠습니다."), b("The platform removes the listing for review; you have not paid.", "플랫폼이 검토를 위해 공고를 내렸고 결제는 이루어지지 않았습니다."))
        }
      },
      followup: {
        messages: [
          line(b("Atlas Task Desk", "아틀라스 태스크 데스크"), b("Your first rating earned 240,000 won. Pay a tax-release charge of 30,000 won to withdraw it.", "첫 평가로 24만 원을 벌었습니다. 출금하려면 세금 처리비 3만 원을 내세요."))
        ],
        prompt: b("What would you do about the displayed balance?", "화면에 표시된 잔액에 어떻게 하시겠어요?"),
        clues: [
          b("A balance shown inside a recruiter-controlled page is not proof of wages.", "담당자가 운영하는 페이지의 잔액 표시는 급여 지급 증거가 아닙니다.")
        ],
        choices: {
          trust: choice(-2, b("Paying another fee can deepen the loss. Do not send money to withdraw fictional earnings.", "추가 비용을 내면 손실이 커질 수 있습니다. 화면상의 수익을 출금하려고 돈을 보내지 마세요."), b("I will pay the release charge.", "출금 비용을 내겠습니다."), b("A second charge appears after payment. Stop and contact your bank if you paid.", "결제 후 또 다른 비용이 나타납니다. 이미 냈다면 은행에 문의하세요.")),
          ignore: choice(0, b("Not paying prevents further loss. Save the offer and report it if it came through a job service.", "결제하지 않으면 추가 손실을 막을 수 있습니다. 구인 서비스를 통해 받았다면 제안을 신고하세요."), b("I will close the page and keep a copy of the offer.", "페이지를 닫고 제안 내용을 보관하겠습니다."), b("No fee is paid, and the displayed balance remains only on the recruiter's page.", "비용은 지불되지 않았고 표시된 잔액은 담당자 페이지에만 남아 있습니다.")),
          investigate: choice(1, b("Verify the employer independently; never use the recruiter's page to prove its own balance.", "고용주를 직접 확인하세요. 담당자 페이지의 잔액을 그 페이지 자체로 증명할 수는 없습니다."), b("I will contact the employer through a number on its official site.", "공식 사이트에 공개된 번호로 고용주에게 문의하겠습니다."), b("The employer confirms it does not run this task program or charge withdrawal fees.", "고용주는 이 업무 프로그램을 운영하지 않으며 출금 비용도 받지 않는다고 확인합니다.")),
          report: choice(2, b("Report the new fee and prior deposit request together so reviewers can see the pattern.", "검토자가 반복되는 수법을 볼 수 있도록 새 비용과 앞선 보증금 요구를 함께 신고하세요."), b("I will report the full conversation and block the recruiter.", "대화 전체를 신고하고 담당자를 차단하겠습니다."), b("The job platform receives the evidence and the recruiter cannot request more payments.", "구인 플랫폼에 증거가 전달되어 담당자가 추가 결제를 요구할 수 없게 됩니다."))
        }
      }
    }),
    makeScenario({
      id: "friend-emergency",
      category: b("A friend in trouble", "곤경에 처한 친구"),
      title: b("A familiar name, an unfamiliar number", "익숙한 이름, 낯선 번호"),
      opening: {
        messages: [
          line(b("Daeun (new number)", "다은 (새 번호)"), b("I dropped my phone and cannot call. Please send 300,000 won for a taxi, I will explain later.", "휴대폰을 떨어뜨려 전화를 못 해. 택시비 30만 원만 보내 줘. 나중에 설명할게.")),
          line(b("Daeun (new number)", "다은 (새 번호)"), b("Please do not call my usual number; it is being repaired. I need it in the next ten minutes.", "평소 번호로는 전화하지 마. 수리 중이야. 10분 안에 필요해."))
        ],
        prompt: b("How can you help without assuming who sent this?", "발신자를 단정하지 않고 어떻게 도울 수 있을까요?"),
        clues: [
          b("A new number claims a known identity and blocks the usual callback route.", "새 번호가 아는 사람을 사칭하면서 평소 연락 경로를 막습니다."),
          b("Urgency and secrecy are being used to prevent verification.", "긴급함과 비밀 유지를 내세워 확인을 막으려 합니다.")
        ],
        choices: {
          trust: choice(-2, b("A familiar name is not identity proof. A transfer may be difficult to recover.", "익숙한 이름만으로는 신원을 확인할 수 없습니다. 송금한 돈은 되찾기 어려울 수 있습니다."), b("I will send the money to help right away.", "바로 도울 수 있도록 돈을 보내겠습니다."), b("The sender gives a different account name and asks for another transfer.", "발신자는 다른 예금주 이름을 알려 주며 추가 송금을 요구합니다.")),
          ignore: choice(0, b("Pausing the transfer is safe. You can still help by checking through a known contact.", "송금을 멈춘 것은 안전합니다. 평소 연락처로 확인하면 계속 도울 수 있습니다."), b("I will wait until I can verify who this is.", "누구인지 확인할 때까지 기다리겠습니다."), b("No money is sent, though the friend's situation is still unknown.", "송금은 이루어지지 않았지만 친구의 상황은 아직 확인되지 않았습니다.")),
          investigate: choice(2, b("Call the saved number or ask a trusted mutual contact a question only your friend would know.", "저장된 번호로 전화하거나 친구만 알 수 있는 질문을 공통 지인에게 확인하세요."), b("I will call the number already saved in my contacts.", "연락처에 저장된 기존 번호로 전화하겠습니다."), b("Your friend answers the saved number and confirms they did not send the request.", "저장된 번호로 친구가 전화를 받아 본인이 보낸 요청이 아니라고 확인합니다.")),
          report: choice(2, b("If this arrived on a messaging service, report the impersonation there and alert your friend through a known route.", "메신저로 받은 요청이라면 해당 서비스에 사칭을 신고하고 평소 경로로 친구에게 알리세요."), b("I will report the account and warn my friend using the saved contact.", "계정을 신고하고 저장된 연락처로 친구에게 알리겠습니다."), b("The account is flagged while your friend confirms they are safe.", "친구가 안전하다고 확인했고 해당 계정은 신고되었습니다."))
        }
      },
      followup: {
        messages: [
          line(b("Daeun (new number)", "다은 (새 번호)"), b("I am embarrassed to ask anyone else. Send it as a gift transfer so it arrives instantly.", "다른 사람에게 부탁하기 부끄러워. 바로 도착하도록 선물 송금으로 보내 줘."))
        ],
        prompt: b("What changes about the request?", "요청에서 달라진 점은 무엇인가요?"),
        clues: [
          b("The sender now specifies a hard-to-reverse payment method and adds secrecy.", "발신자가 취소하기 어려운 결제 방식을 지정하고 비밀 유지도 요구합니다.")
        ],
        choices: {
          trust: choice(-2, b("An irreversible transfer to an unverified person makes recovery harder.", "확인되지 않은 사람에게 취소하기 어려운 송금을 하면 회수가 더 어려워집니다."), b("I will send it as a gift transfer.", "선물 송금으로 보내겠습니다."), b("The recipient cannot be verified. Do not send another payment.", "수취인을 확인할 수 없습니다. 추가 송금을 보내지 마세요.")),
          ignore: choice(1, b("Refusing the requested transfer is protective. Verify through the saved contact before deciding whether help is needed.", "요청한 송금을 거절한 것은 안전합니다. 도울 일이 있는지는 저장된 연락처로 확인하세요."), b("I will not send money to an unverified account.", "확인되지 않은 계좌에는 돈을 보내지 않겠습니다."), b("The new number receives no money.", "새 번호로 돈이 전달되지 않았습니다.")),
          investigate: choice(2, b("A direct voice call or in-person check through a known route is safer than continuing the chat.", "채팅을 이어 가기보다 평소 연락 경로로 직접 통화하거나 만나 확인하는 편이 안전합니다."), b("I will verify with my friend on the saved number before offering help.", "도움을 주기 전에 저장된 번호로 친구에게 확인하겠습니다."), b("Your friend confirms they are safe and asks you to report the impersonation.", "친구는 안전하다고 확인하고 사칭 계정을 신고해 달라고 합니다.")),
          report: choice(2, b("Report the account and keep the conversation; do not confront the sender or send money.", "계정을 신고하고 대화를 보관하세요. 발신자와 대치하거나 돈을 보내지 마세요."), b("I will report the account and keep the messages as evidence.", "계정을 신고하고 메시지를 증거로 보관하겠습니다."), b("The service has the report and your friend has been alerted safely.", "서비스에 신고가 접수되었고 친구에게도 안전하게 알렸습니다."))
        }
      }
    }),
    makeScenario({
      id: "bank-alert",
      category: b("Bank activity alert", "은행 거래 알림"),
      title: b("An unfamiliar sign-in alert", "낯선 로그인 알림"),
      opening: {
        messages: [
          line(b("Harbor Union Alerts", "하버 유니언 알림"), b("We blocked a sign-in from a new device. Review it now at harbor-review.example to keep your account open.", "새 기기의 로그인을 차단했습니다. 계정을 계속 사용하려면 harbor-review.example에서 지금 확인하세요.")),
          line(b("Harbor Union Alerts", "하버 유니언 알림"), b("A representative can secure your account if you share the one-time code you receive.", "받은 일회용 코드를 알려 주시면 담당자가 계정을 보호해 드립니다."))
        ],
        prompt: b("What is the safest way to check the alert?", "이 알림을 확인하는 가장 안전한 방법은 무엇인가요?"),
        clues: [
          b("The message creates fear about account access and links to an unfamiliar address.", "계정 접근을 걱정하게 만들고 낯선 주소로 연결합니다."),
          b("A bank employee should not ask you to disclose a one-time code.", "은행 직원은 일회용 코드를 알려 달라고 해서는 안 됩니다.")
        ],
        choices: {
          trust: choice(-2, b("Using the link or sharing the code could let someone access your account.", "링크를 사용하거나 코드를 알려 주면 다른 사람이 계정에 접근할 수 있습니다."), b("I will open the link and give the representative the code.", "링크를 열고 담당자에게 코드를 알려 주겠습니다."), b("A new transfer approval appears. Decline it and close the page.", "새 송금 승인 요청이 나타납니다. 거절하고 페이지를 닫으세요.")),
          ignore: choice(1, b("Not using the message is safe. Check the account through the official app in case the alert is real.", "메시지를 사용하지 않는 것은 안전합니다. 알림이 실제인지 공식 앱에서 확인하세요."), b("I will not use the link or share a code.", "링크를 사용하거나 코드를 알려 주지 않겠습니다."), b("No code is shared, but the account activity is not yet checked.", "코드는 전달되지 않았지만 계정 활동은 아직 확인되지 않았습니다.")),
          investigate: choice(2, b("Open the bank app yourself or call the number printed on your card; do not use message contact details.", "은행 앱을 직접 열거나 카드에 적힌 번호로 전화하세요. 메시지의 연락처는 사용하지 마세요."), b("I will check recent activity in the bank app I already use.", "평소 사용하는 은행 앱에서 최근 거래를 확인하겠습니다."), b("The bank app shows no blocked sign-in and no representative is waiting for a code.", "은행 앱에는 차단된 로그인이 없고 코드를 기다리는 담당자도 없습니다.")),
          report: choice(2, b("Report the message to the bank through its official app or published fraud number.", "은행 공식 앱이나 공개된 사기 신고 번호로 메시지를 신고하세요."), b("I will report this message using the bank's official contact details.", "은행의 공식 연락처로 이 메시지를 신고하겠습니다."), b("The bank confirms it did not send the alert and records the report.", "은행은 알림을 보내지 않았다고 확인하고 신고를 접수합니다."))
        }
      },
      followup: {
        messages: [
          line(b("Harbor Union Alerts", "하버 유니언 알림"), b("A second text says a transfer is pending and asks you to call a number in the message to cancel it.", "두 번째 문자에서 송금이 대기 중이라며 취소하려면 메시지 속 번호로 전화하라고 합니다."))
        ],
        prompt: b("How do you respond to the transfer claim?", "송금 주장에 어떻게 대응하시겠어요?"),
        clues: [
          b("A message can invent a transaction and provide a fake number to keep you inside the scam.", "메시지는 거래를 꾸며 내고 가짜 번호를 제공해 사기 상황 안에 붙잡아 둘 수 있습니다.")
        ],
        choices: {
          trust: choice(-2, b("Calling the supplied number may connect you to the impersonator, not the bank.", "안내된 번호로 전화하면 은행이 아니라 사칭범에게 연결될 수 있습니다."), b("I will call the number in the text to stop the transfer.", "송금을 막으려고 문자에 적힌 번호로 전화하겠습니다."), b("The caller asks you to move funds to a 'safe account'. End the call.", "상대가 '안전 계좌'로 돈을 옮기라고 합니다. 통화를 끊으세요.")),
          ignore: choice(0, b("Avoiding the message number is good. Check for an actual transfer in your bank app.", "문자 속 번호를 피한 것은 좋습니다. 은행 앱에서 실제 송금이 있는지 확인하세요."), b("I will not call the number in the text.", "문자에 적힌 번호로 전화하지 않겠습니다."), b("No call is made; transaction status remains unchecked.", "전화는 걸지 않았지만 거래 상태도 확인되지 않았습니다.")),
          investigate: choice(2, b("Use the bank's official app or the number on your card to check and report the claim.", "은행 공식 앱이나 카드에 적힌 번호로 거래를 확인하고 신고하세요."), b("I will check the transaction list and contact the bank from my card.", "거래 내역을 확인하고 카드에 적힌 번호로 은행에 연락하겠습니다."), b("The bank confirms there is no pending transfer and blocks the sender's number.", "은행은 대기 중인 송금이 없다고 확인하고 해당 번호를 차단합니다.")),
          report: choice(2, b("Report both messages through the bank's official fraud channel, especially the fake cancellation number.", "가짜 취소 번호를 포함해 두 메시지를 은행의 공식 사기 신고 경로로 알리세요."), b("I will send both messages to the bank's fraud team.", "두 메시지를 은행 사기 대응팀에 전달하겠습니다."), b("The bank has the messages and confirms no transfer needs cancellation.", "은행에 메시지가 전달되었고 취소할 송금은 없다고 확인되었습니다."))
        }
      }
    }),
    makeScenario({
      id: "event-ticket",
      category: b("Event ticket", "행사 티켓"),
      title: b("A ticket QR code will not scan", "티켓 QR 코드가 인식되지 않습니다"),
      opening: {
        messages: [
          line(b("Nightwave Festival Desk", "나이트웨이브 페스티벌 데스크"), b("Your ticket QR code is inactive. Scan the support QR on this flyer to restore it before the gates open.", "티켓 QR 코드가 비활성화되었습니다. 입장 전 전단의 지원 QR을 스캔해 복구하세요.")),
          line(b("Nightwave Festival Desk", "나이트웨이브 페스티벌 데스크"), b("The support page requests a small card verification charge to prevent duplicate tickets.", "중복 티켓 방지를 위해 지원 페이지에서 소액의 카드 확인 비용을 요구합니다."))
        ],
        prompt: b("How do you check whether your ticket is valid?", "티켓이 유효한지 어떻게 확인하시겠어요?"),
        clues: [
          b("A QR code can hide its destination until scanned.", "QR 코드는 스캔하기 전까지 연결 주소를 숨길 수 있습니다."),
          b("A new fee is introduced to solve a problem the message itself claims exists.", "메시지가 주장한 문제를 해결한다며 새로운 비용을 요구합니다.")
        ],
        choices: {
          trust: choice(-2, b("The flyer QR and payment page are unverified; scanning them could expose payment details.", "전단의 QR과 결제 페이지는 확인되지 않았습니다. 스캔하면 결제 정보가 노출될 수 있습니다."), b("I will scan the QR and pay the verification charge.", "QR을 스캔하고 확인 비용을 내겠습니다."), b("The page asks for the ticket account password. Do not enter it.", "페이지가 티켓 계정 비밀번호를 요구합니다. 입력하지 마세요.")),
          ignore: choice(1, b("Avoiding the unknown QR is safe. You can verify the ticket at the official event app or desk.", "알 수 없는 QR을 피한 것은 안전합니다. 공식 행사 앱이나 안내 데스크에서 확인하세요."), b("I will not scan the flyer.", "전단의 QR을 스캔하지 않겠습니다."), b("The flyer is ignored, but ticket status is still unchecked.", "전단은 무시했지만 티켓 상태는 아직 확인하지 않았습니다.")),
          investigate: choice(2, b("Open the event app from your device or use contact details from the original ticket receipt.", "기기에서 행사 앱을 직접 열거나 원래 티켓 영수증의 연락처를 이용하세요."), b("I will check the ticket in the official event app.", "공식 행사 앱에서 티켓을 확인하겠습니다."), b("The ticket is active; the flyer QR is not part of the event's support process.", "티켓은 유효하며 전단의 QR은 행사 지원 절차와 무관합니다.")),
          report: choice(2, b("Tell event staff about the flyer through the venue's official help desk.", "행사장의 공식 안내 데스크를 통해 전단 내용을 직원에게 알리세요."), b("I will show the flyer to event staff without scanning it.", "QR을 스캔하지 않고 전단을 행사 직원에게 보여 주겠습니다."), b("Staff confirm the flyer is unauthorized and remove it from the entrance.", "직원은 전단이 승인되지 않았다고 확인하고 입구에서 제거합니다."))
        }
      },
      followup: {
        messages: [
          line(b("Nightwave Festival Desk", "나이트웨이브 페스티벌 데스크"), b("The page says your seat will be released unless you upload the ticket email and payment receipt.", "티켓 이메일과 결제 영수증을 올리지 않으면 좌석이 취소된다고 페이지에 표시됩니다."))
        ],
        prompt: b("What is the safest way to protect your ticket?", "티켓을 보호하는 가장 안전한 방법은 무엇인가요?"),
        clues: [
          b("A request for the original receipt can expose personal and purchase information.", "원본 영수증을 요구하면 개인정보와 구매 정보가 노출될 수 있습니다.")
        ],
        choices: {
          trust: choice(-2, b("Do not upload an email or receipt to an unverified page; it can contain personal details and order codes.", "확인되지 않은 페이지에 이메일이나 영수증을 올리지 마세요. 개인정보와 주문 코드가 들어 있을 수 있습니다."), b("I will upload my ticket email and receipt.", "티켓 이메일과 영수증을 올리겠습니다."), b("The page requests the email password as well. Close it.", "페이지가 이메일 비밀번호까지 요구합니다. 닫으세요.")),
          ignore: choice(0, b("Not uploading documents is safe. Verify the seat status with the event app or staff.", "서류를 올리지 않는 것은 안전합니다. 행사 앱이나 직원에게 좌석 상태를 확인하세요."), b("I will close the page and keep my ticket details private.", "페이지를 닫고 티켓 정보를 비공개로 두겠습니다."), b("No ticket details are shared.", "티켓 정보는 전달되지 않았습니다.")),
          investigate: choice(2, b("Use the event app or venue desk listed on the original ticket confirmation.", "원래 티켓 확인서에 적힌 행사 앱이나 행사장 안내 데스크를 이용하세요."), b("I will confirm my seat using the original ticket confirmation.", "원래 티켓 확인서를 이용해 좌석을 확인하겠습니다."), b("The original confirmation shows the seat is reserved and requires no document upload.", "원래 확인서에는 좌석이 예약되어 있고 서류 업로드가 필요 없다고 나옵니다.")),
          report: choice(1, b("Report the unauthorized page or flyer to the event organizers without sending it more data.", "추가 정보를 보내지 말고 승인되지 않은 페이지나 전단을 주최 측에 신고하세요."), b("I will report the page to the venue's official help desk.", "행사장의 공식 안내 데스크에 페이지를 신고하겠습니다."), b("The organizer records the report and protects other ticket holders.", "주최 측이 신고를 접수해 다른 티켓 소지자를 보호합니다."))
        }
      }
    }),
    makeScenario({
      id: "transit-fine",
      category: b("Official-looking fine", "공식 기관을 사칭한 과태료"),
      title: b("A transit fine with a short deadline", "기한이 짧은 교통 과태료"),
      opening: {
        messages: [
          line(b("Metro Services Office", "메트로 서비스 사무소"), b("An unpaid fare notice is attached to your travel card. Pay 18,000 won today at metro-settle.example to avoid a larger penalty.", "교통카드에 미납 요금이 등록되었습니다. 더 큰 벌금을 피하려면 오늘 metro-settle.example에서 1만 8천 원을 납부하세요.")),
          line(b("Metro Services Office", "메트로 서비스 사무소"), b("Use the reference number in this text; do not visit a station because the case is online-only.", "문자에 있는 참조 번호를 사용하세요. 사건은 온라인 전용이므로 역에 방문하지 마세요."))
        ],
        prompt: b("How do you verify the notice?", "이 안내를 어떻게 확인하시겠어요?"),
        clues: [
          b("A deadline and a threatened penalty pressure you to pay quickly.", "마감과 벌금 위협으로 빠른 결제를 압박합니다."),
          b("The message discourages checking through an in-person or official route.", "직접 방문하거나 공식 경로로 확인하지 못하게 합니다.")
        ],
        choices: {
          trust: choice(-2, b("Paying through the message does not establish that the fine or reference number is real.", "메시지에서 결제해도 과태료나 참조 번호가 실제라는 사실은 확인되지 않습니다."), b("I will pay the fine through the link.", "링크에서 과태료를 내겠습니다."), b("The page asks for a card and identity number before showing a case record.", "페이지가 사건 기록을 보여 주기 전에 카드와 신분 번호를 요구합니다.")),
          ignore: choice(0, b("Do not pay through the message. If a fine is possible, verify it through the transit authority directly.", "메시지에서 결제하지 마세요. 과태료가 있을 수 있다면 교통 기관에 직접 확인하세요."), b("I will not use the payment link.", "결제 링크를 사용하지 않겠습니다."), b("No payment is made; the notice itself remains unverified.", "결제는 이루어지지 않았지만 안내의 진위도 확인되지 않았습니다.")),
          investigate: choice(2, b("Enter the transit authority's official site yourself or ask at a staffed station.", "교통 기관의 공식 사이트에 직접 접속하거나 직원이 있는 역에서 문의하세요."), b("I will check my travel-card account through the official transit app.", "공식 교통 앱에서 교통카드 계정을 확인하겠습니다."), b("The app shows no fine and the reference number is not recognized.", "앱에는 과태료가 없고 참조 번호도 확인되지 않습니다.")),
          report: choice(1, b("Report the message to the transit authority using contact information from its official site.", "공식 사이트의 연락처를 이용해 교통 기관에 메시지를 신고하세요."), b("I will report it through the transit authority's official fraud channel.", "교통 기관의 공식 사기 신고 경로로 신고하겠습니다."), b("The authority confirms the text is not an official notice.", "기관은 해당 문자가 공식 안내가 아니라고 확인합니다."))
        }
      },
      followup: {
        messages: [
          line(b("Metro Services Office", "메트로 서비스 사무소"), b("A final reminder says the amount doubles tonight and asks you to keep the notice confidential.", "마지막 안내라며 오늘 밤 금액이 두 배가 된다고 하고 이 내용을 비밀로 해 달라고 합니다."))
        ],
        prompt: b("What do the new details suggest?", "새로운 내용은 무엇을 시사하나요?"),
        clues: [
          b("A secrecy request and escalating penalty are additional pressure, not evidence.", "비밀 유지 요구와 벌금 증가는 압박 수단이지 증거가 아닙니다.")
        ],
        choices: {
          trust: choice(-2, b("Keeping a payment request secret prevents you from getting an independent second opinion.", "결제 요청을 비밀로 하면 독립적인 확인을 받기 어려워집니다."), b("I will pay before the amount doubles.", "금액이 두 배가 되기 전에 내겠습니다."), b("The page offers another discount if you provide bank login details. Stop.", "페이지가 은행 로그인 정보를 주면 추가 할인을 제안합니다. 멈추세요.")),
          ignore: choice(0, b("Do not engage with the pressure. Verify through the transit authority if you need to rule out a real fine.", "압박에 대응하지 마세요. 실제 과태료인지 확인하려면 교통 기관을 통해 확인하세요."), b("I will stop reading the reminders.", "안내 메시지를 더 이상 읽지 않겠습니다."), b("No money or personal information is shared.", "돈이나 개인정보는 전달되지 않았습니다.")),
          investigate: choice(1, b("A trusted official channel can confirm the case without using the sender's link or number.", "신뢰할 수 있는 공식 경로에서는 발신자의 링크나 번호를 쓰지 않고도 사건을 확인할 수 있습니다."), b("I will call the number listed on the transit authority's official site.", "교통 기관 공식 사이트에 적힌 번호로 전화하겠습니다."), b("The authority finds no case and asks you to forward the notice for review.", "기관은 해당 사건이 없다고 확인하고 검토를 위해 안내를 전달해 달라고 합니다.")),
          report: choice(2, b("Preserve and report the full sequence; the escalating threats may help investigators.", "협박이 커지는 흐름이 조사에 도움이 될 수 있으니 전체 대화를 보관해 신고하세요."), b("I will report both messages and keep their timestamps.", "두 메시지를 신고하고 받은 시각도 보관하겠습니다."), b("The authority records the report and advises you to delete the payment link.", "기관이 신고를 접수하고 결제 링크를 삭제하라고 안내합니다."))
        }
      }
    }),
    makeScenario({
      id: "remote-support",
      category: b("Unexpected tech support", "예상하지 못한 기술 지원"),
      title: b("A pop-up says your device is infected", "기기가 감염되었다는 팝업"),
      opening: {
        messages: [
          line(b("DeskCare Support", "데스크케어 지원팀"), b("Your device sent us an infection alert. Call 02-555-0148 now; do not shut down or you may lose your files.", "기기에서 감염 알림이 왔습니다. 파일을 잃을 수 있으니 끄지 말고 지금 02-555-0148로 전화하세요.")),
          line(b("DeskCare Support", "데스크케어 지원팀"), b("Our technician can fix it remotely. Install the support tool and read the access code aloud.", "담당자가 원격으로 해결해 드립니다. 지원 프로그램을 설치하고 접속 코드를 읽어 주세요."))
        ],
        prompt: b("How do you handle the warning?", "경고에 어떻게 대응하시겠어요?"),
        clues: [
          b("Unexpected infection warnings create fear and discourage you from stopping.", "예상하지 못한 감염 경고로 불안감을 조성하고 멈추지 못하게 합니다."),
          b("Remote access and an access code can give a stranger control of your device.", "원격 접속과 코드는 낯선 사람에게 기기 제어 권한을 줄 수 있습니다.")
        ],
        choices: {
          trust: choice(-2, b("Do not install remote tools or reveal access codes to an unsolicited caller.", "요청하지 않은 전화에 원격 프로그램을 설치하거나 접속 코드를 알려 주지 마세요."), b("I will install the tool and read the code.", "프로그램을 설치하고 코드를 읽어 주겠습니다."), b("The caller asks you to open online banking while sharing the screen. End the session.", "상대가 화면을 공유한 채 인터넷 뱅킹을 열라고 합니다. 원격 연결을 끊으세요.")),
          ignore: choice(2, b("Closing the warning avoids engagement. Run a check using security software you already trust.", "경고를 닫으면 상대와 접촉하지 않게 됩니다. 평소 신뢰하는 보안 프로그램으로 검사하세요."), b("I will close the pop-up and not call its number.", "팝업을 닫고 안내된 번호로 전화하지 않겠습니다."), b("No remote access is granted, but the device has not been checked.", "원격 접속은 허용되지 않았지만 기기는 아직 검사하지 않았습니다.")),
          investigate: choice(2, b("Use the device maker's built-in security tools or contact support from its official site.", "기기 제조사의 기본 보안 도구를 사용하거나 공식 사이트에서 지원팀에 문의하세요."), b("I will run my installed security scan and check the device maker's support page.", "설치된 보안 검사로 확인하고 제조사의 지원 페이지를 살펴보겠습니다."), b("The scan finds no infection; the maker confirms it does not display this pop-up.", "검사에서 감염은 발견되지 않았고 제조사는 이런 팝업을 띄우지 않는다고 확인합니다.")),
          report: choice(1, b("Report the pop-up to the browser or device support channel and do not call its number.", "팝업을 브라우저나 기기 지원 경로로 신고하고 안내된 번호로 전화하지 마세요."), b("I will report the pop-up through the browser's safety controls.", "브라우저의 안전 기능을 통해 팝업을 신고하겠습니다."), b("The report is filed and the fake support page is blocked.", "신고가 접수되고 가짜 지원 페이지가 차단되었습니다."))
        }
      },
      followup: {
        messages: [
          line(b("DeskCare Support", "데스크케어 지원팀"), b("The technician says you must buy a 90,000 won security voucher to finish the repair.", "수리를 마치려면 보안 바우처 9만 원을 구매해야 한다고 담당자가 말합니다."))
        ],
        prompt: b("What should you do about the requested voucher?", "요구받은 바우처에 어떻게 대응해야 할까요?"),
        clues: [
          b("A voucher is an unusual payment method for legitimate device support and can be hard to recover.", "바우처는 정식 기기 지원에서 이례적인 결제 방식이며 환불받기 어려울 수 있습니다.")
        ],
        choices: {
          trust: choice(-2, b("Do not buy a voucher or send its code; the recipient can redeem it immediately.", "바우처를 사거나 코드를 보내지 마세요. 상대가 즉시 사용할 수 있습니다."), b("I will buy the voucher and read its code to the technician.", "바우처를 사서 담당자에게 코드를 읽어 주겠습니다."), b("The caller asks for a second voucher. Stop contact and notify your payment provider if needed.", "상대가 두 번째 바우처를 요구합니다. 연락을 끊고 필요하면 결제사에 알리세요.")),
          ignore: choice(1, b("Refusing the purchase avoids loss. Verify device health using trusted tools.", "구매를 거절하면 금전 피해를 피할 수 있습니다. 신뢰하는 도구로 기기 상태를 확인하세요."), b("I will end the call and not buy anything.", "통화를 끝내고 아무것도 구매하지 않겠습니다."), b("No voucher code is shared.", "바우처 코드는 전달되지 않았습니다.")),
          investigate: choice(2, b("Contact support through the maker's official site and ask it to verify the warning.", "제조사의 공식 사이트로 지원팀에 연락해 경고가 실제인지 확인하세요."), b("I will contact the device maker using its published support page.", "공개된 지원 페이지를 이용해 기기 제조사에 문의하겠습니다."), b("The maker confirms it does not sell repairs through vouchers or unsolicited calls.", "제조사는 바우처나 갑작스러운 전화로 수리 서비스를 판매하지 않는다고 확인합니다.")),
          report: choice(2, b("Report the caller and pop-up; if you installed software, ask trusted support how to remove it safely.", "전화와 팝업을 신고하세요. 프로그램을 설치했다면 신뢰할 수 있는 지원팀에 안전한 삭제 방법을 문의하세요."), b("I will report the caller and ask trusted support to check the device.", "전화를 신고하고 신뢰할 수 있는 지원팀에 기기 확인을 요청하겠습니다."), b("The report is filed and trusted support helps secure the device.", "신고가 접수되고 신뢰할 수 있는 지원팀이 기기를 보호합니다."))
        }
      }
    }),
    makeScenario({
      id: "account-recovery",
      category: b("Account recovery", "계정 복구"),
      title: b("A creator account needs recovery", "크리에이터 계정 복구 요청"),
      opening: {
        messages: [
          line(b("Creator Help Team", "크리에이터 도움팀"), b("Your public account may be removed for a copyright complaint. Appeal at creator-appeal.example within one hour.", "저작권 신고로 공개 계정이 삭제될 수 있습니다. 한 시간 안에 creator-appeal.example에서 이의를 제기하세요.")),
          line(b("Creator Help Team", "크리에이터 도움팀"), b("To prove ownership, enter your password and the recovery code sent to your email.", "소유자임을 증명하려면 비밀번호와 이메일로 받은 복구 코드를 입력하세요."))
        ],
        prompt: b("How do you protect the account while checking?", "확인하는 동안 계정을 어떻게 보호하시겠어요?"),
        clues: [
          b("The threat of losing an account is paired with a very short appeal window.", "계정 상실 위협과 매우 짧은 이의 제기 시간이 함께 제시됩니다."),
          b("A recovery code can let someone take over the account.", "복구 코드를 알려 주면 다른 사람이 계정을 탈취할 수 있습니다.")
        ],
        choices: {
          trust: choice(-2, b("Entering a password and recovery code on an unverified page could surrender the account.", "확인되지 않은 페이지에 비밀번호와 복구 코드를 입력하면 계정을 넘겨줄 수 있습니다."), b("I will enter my password and recovery code.", "비밀번호와 복구 코드를 입력하겠습니다."), b("A new recovery email is added. Revoke the session from the official app if possible.", "새 복구 이메일이 추가됩니다. 가능하면 공식 앱에서 해당 세션을 해제하세요.")),
          ignore: choice(1, b("Not using the link protects the account. Check notifications inside the official app.", "링크를 사용하지 않으면 계정을 보호할 수 있습니다. 공식 앱 안의 알림을 확인하세요."), b("I will not enter any codes from this message.", "이 메시지에서 받은 코드는 입력하지 않겠습니다."), b("No code is disclosed, but the complaint status is not checked.", "코드는 노출되지 않았지만 신고 상태도 확인되지 않았습니다.")),
          investigate: choice(2, b("Open the platform app yourself and review account notices or its published appeal process.", "플랫폼 앱을 직접 열어 계정 알림이나 공식 이의 제기 절차를 확인하세요."), b("I will check the notice in the platform app and use its official appeal flow.", "플랫폼 앱에서 알림을 확인하고 공식 이의 제기 절차를 이용하겠습니다."), b("The platform shows no complaint and says it never requests recovery codes.", "플랫폼에는 신고가 없으며 복구 코드를 요구하지 않는다고 안내합니다.")),
          report: choice(2, b("Report the impersonation to the platform using its in-app safety controls.", "앱 내 안전 기능을 이용해 플랫폼에 사칭을 신고하세요."), b("I will report the page through the platform's official safety tools.", "플랫폼의 공식 안전 도구로 페이지를 신고하겠습니다."), b("The platform receives the report and your account remains unchanged.", "플랫폼에 신고가 접수되었고 계정에는 변경 사항이 없습니다."))
        }
      },
      followup: {
        messages: [
          line(b("Creator Help Team", "크리에이터 도움팀"), b("A follow-up says the appeal is approved, but you must disable two-step verification for the review.", "후속 안내에서 이의 제기가 승인되었다며 검토를 위해 2단계 인증을 끄라고 합니다."))
        ],
        prompt: b("What would you do with the security setting request?", "보안 설정을 끄라는 요청에 어떻게 하시겠어요?"),
        clues: [
          b("Turning off an account's extra protection is not a normal identity check.", "계정의 추가 보호를 끄는 것은 정상적인 신원 확인 절차가 아닙니다.")
        ],
        choices: {
          trust: choice(-2, b("Disabling account protection makes takeover easier and does not verify the appeal.", "계정 보호를 끄면 탈취가 쉬워지고 이의 제기도 확인되지 않습니다."), b("I will turn off two-step verification for the review.", "검토를 위해 2단계 인증을 끄겠습니다."), b("The page asks you to disable alerts too. Keep protections on and leave.", "페이지가 알림도 끄라고 합니다. 보호 기능을 유지하고 나가세요.")),
          ignore: choice(1, b("Keeping protection enabled is safe. Check the appeal status through the official account page.", "보호 기능을 켜 둔 것은 안전합니다. 공식 계정 페이지에서 이의 제기 상태를 확인하세요."), b("I will leave two-step verification on.", "2단계 인증을 켜 두겠습니다."), b("The account remains protected; the appeal is still unchecked.", "계정은 보호되지만 이의 제기는 아직 확인되지 않았습니다.")),
          investigate: choice(2, b("Use account settings reached from the official app and review the platform's security guidance.", "공식 앱에서 계정 설정에 들어가 플랫폼의 보안 안내를 확인하세요."), b("I will check security notices in the official app without changing settings.", "설정을 바꾸지 않고 공식 앱의 보안 알림을 확인하겠습니다."), b("The platform says it never asks users to disable two-step verification for an appeal.", "플랫폼은 이의 제기를 위해 2단계 인증을 끄라고 요구하지 않는다고 안내합니다.")),
          report: choice(1, b("Report the request as an account-takeover attempt and keep your recovery options protected.", "계정 탈취 시도로 신고하고 복구 수단을 안전하게 유지하세요."), b("I will report the follow-up and keep my security settings unchanged.", "후속 안내를 신고하고 보안 설정은 바꾸지 않겠습니다."), b("The platform records the report; your sign-in protections stay enabled.", "플랫폼에 신고가 접수되고 로그인 보호 기능은 계속 켜져 있습니다."))
        }
      }
    }),
    makeScenario({
      id: "community-donation",
      category: b("Community fundraiser", "지역 모금"),
      title: b("A fundraiser requests a quick transfer", "빠른 송금을 요구하는 모금"),
      opening: {
        messages: [
          line(b("Rivergate Neighbors", "리버게이트 이웃 모임"), b("A family in our building lost their home in a fire. Please send any amount to this personal account tonight.", "우리 건물의 한 가족이 화재로 집을 잃었습니다. 오늘 밤 개인 계좌로 원하는 금액을 보내 주세요.")),
          line(b("Rivergate Neighbors", "리버게이트 이웃 모임"), b("Do not ask the family or building office; they are overwhelmed. Forward this to everyone you know.", "가족이나 관리사무소에는 묻지 마세요. 정신이 없습니다. 아는 사람 모두에게 전달해 주세요."))
        ],
        prompt: b("How can you respond compassionately and safely?", "따뜻하면서도 안전하게 어떻게 대응할 수 있을까요?"),
        clues: [
          b("A personal account and a request not to verify make the recipient uncertain.", "개인 계좌와 확인하지 말라는 요청으로 수취인을 확인하기 어렵습니다."),
          b("Pressure to forward the message can spread an unverified claim.", "메시지를 전달하라는 압박은 확인되지 않은 주장을 퍼뜨릴 수 있습니다.")
        ],
        choices: {
          trust: choice(-2, b("A moving story can still be unverified; a transfer to an unknown account may not reach the family.", "감동적인 사연도 확인되지 않을 수 있습니다. 모르는 계좌로 보낸 돈이 가족에게 전달되지 않을 수 있습니다."), b("I will send money and forward the message.", "돈을 보내고 메시지도 전달하겠습니다."), b("The organizer asks for another contribution and says there is no receipt.", "주최자가 영수증은 없다며 추가 기부를 요구합니다.")),
          ignore: choice(1, b("Not sending money yet is safe. You can look for a verified local support route if you want to help.", "아직 송금하지 않는 것은 안전합니다. 돕고 싶다면 확인된 지역 지원 경로를 찾아보세요."), b("I will pause before donating or forwarding it.", "기부하거나 전달하기 전에 잠시 멈추겠습니다."), b("The message is not forwarded and no money is sent.", "메시지는 전달되지 않았고 돈도 송금되지 않았습니다.")),
          investigate: choice(2, b("Ask the building office or a known community organization independently, without using the message's account details.", "메시지의 계좌 정보를 사용하지 말고 관리사무소나 아는 지역 단체에 별도로 확인하세요."), b("I will check with the building office using its usual contact route.", "평소 연락 경로로 관리사무소에 확인하겠습니다."), b("The office confirms there was no fire and no fundraiser was authorized.", "관리사무소는 화재가 없었고 모금도 승인되지 않았다고 확인합니다.")),
          report: choice(2, b("Report the fundraiser to the group moderators and ask them to verify before it spreads further.", "그룹 관리자에게 모금을 신고하고 더 퍼지기 전에 확인을 요청하세요."), b("I will alert the group moderators and avoid forwarding it.", "그룹 관리자에게 알리고 메시지는 전달하지 않겠습니다."), b("Moderators remove the unverified request and check on the community.", "관리자가 확인되지 않은 요청을 삭제하고 지역 상황을 확인합니다."))
        }
      },
      followup: {
        messages: [
          line(b("Rivergate Neighbors", "리버게이트 이웃 모임"), b("Someone says they donated already and asks you to match the amount so the family gets help faster.", "누군가 이미 기부했다며 가족을 빨리 도우려면 같은 금액을 내라고 합니다."))
        ],
        prompt: b("What is the responsible next step?", "책임감 있는 다음 단계는 무엇인가요?"),
        clues: [
          b("Social proof and matching pressure do not verify a fundraiser.", "다른 사람도 참여했다는 말과 매칭 압박은 모금을 확인해 주지 않습니다.")
        ],
        choices: {
          trust: choice(-2, b("Matching an unverified payment compounds the risk; do not let social pressure choose for you.", "확인되지 않은 송금에 동참하면 위험이 커집니다. 다른 사람의 압박에 따라 결정하지 마세요."), b("I will match the donation now.", "지금 같은 금액을 기부하겠습니다."), b("The account asks for more money to unlock a promised receipt.", "계좌가 약속된 영수증을 받으려면 추가 송금이 필요하다고 합니다.")),
          ignore: choice(1, b("Taking time before donating is reasonable. A verified charity can provide a safe way to help.", "기부 전에 시간을 갖는 것은 합리적입니다. 확인된 자선 단체를 통해 안전하게 도울 수 있습니다."), b("I will not match a transfer until the fundraiser is verified.", "모금이 확인될 때까지 송금에 동참하지 않겠습니다."), b("No matching transfer is made.", "추가 송금은 이루어지지 않았습니다.")),
          investigate: choice(2, b("Check a known community organization or official local notice for a verified collection.", "아는 지역 단체나 공식 지역 공지를 통해 확인된 모금인지 확인하세요."), b("I will look for a verified relief fund through a known local organization.", "아는 지역 단체를 통해 확인된 구호 기금을 찾아보겠습니다."), b("The local organization confirms there is no authorized collection for this story.", "지역 단체는 해당 사연에 대해 승인된 모금이 없다고 확인합니다.")),
          report: choice(2, b("Send moderators the follow-up too; repeated pressure can help them assess the account.", "반복된 압박을 관리자가 판단할 수 있도록 후속 메시지도 전달하세요."), b("I will report the follow-up and ask moderators to post a verified update.", "후속 메시지를 신고하고 확인된 안내를 게시해 달라고 관리자에게 요청하겠습니다."), b("Moderators post a verified update and stop the payment request from spreading.", "관리자가 확인된 안내를 게시해 결제 요청이 퍼지지 않도록 합니다."))
        }
      }
    })
  ];

  function fail(message) {
    throw new TypeError("Invalid simulator scenario: " + message);
  }

  function requireBilingual(value, label) {
    if (!value || typeof value.en !== "string" || !value.en.trim() ||
        typeof value.ko !== "string" || !value.ko.trim()) {
      fail(label + " must contain non-empty English and Korean text");
    }
  }

  function validateScenarios(items) {
    if (!Array.isArray(items) || items.length < 10) fail("at least 10 scenarios are required");
    const scenarioIds = new Set();
    const metadata = Object.create(null);
    for (const scenario of items) {
      if (!scenario || typeof scenario.id !== "string" || !/^[a-z0-9-]+$/.test(scenario.id) ||
          scenarioIds.has(scenario.id)) fail("scenario IDs must be unique slugs");
      scenarioIds.add(scenario.id);
      requireBilingual(scenario.title, scenario.id + " title");
      requireBilingual(scenario.category, scenario.id + " category");
      if (!scenario.nodes || typeof scenario.nodes !== "object" || Array.isArray(scenario.nodes) ||
          !scenario.nodes[scenario.startNode]) fail(scenario.id + " has no valid start node");

      const nodeIds = Object.keys(scenario.nodes);
      for (const nodeId of nodeIds) {
        const node = scenario.nodes[nodeId];
        if (!node || !["decision", "interlude", "ending"].includes(node.type) ||
            !Array.isArray(node.messages) || node.messages.length === 0) {
          fail(scenario.id + " node " + nodeId + " has an invalid type or no messages");
        }
        for (const [index, message] of node.messages.entries()) {
          requireBilingual(message.sender, scenario.id + " " + nodeId + " sender " + index);
          requireBilingual(message.text, scenario.id + " " + nodeId + " message " + index);
        }

        if (node.type === "decision") {
          requireBilingual(node.prompt, scenario.id + " " + nodeId + " prompt");
          if (!Array.isArray(node.clues) || node.clues.length === 0) fail(scenario.id + " " + nodeId + " needs warning clues");
          node.clues.forEach((clue, index) => requireBilingual(clue, scenario.id + " " + nodeId + " clue " + index));
          if (!node.choices || Object.keys(node.choices).length !== ACTIONS.length ||
              ACTIONS.some(action => !node.choices[action])) fail(scenario.id + " " + nodeId + " must offer all four actions");
          for (const action of ACTIONS) {
            const option = node.choices[action];
            if (option.id !== action || !SCORE_VALUE_SET.has(option.points)) {
              fail(scenario.id + " " + nodeId + " has an invalid choice or score");
            }
            requireBilingual(option.feedback, scenario.id + " " + nodeId + " " + action + " feedback");
            requireBilingual(option.reply, scenario.id + " " + nodeId + " " + action + " reply");
            if (typeof option.next !== "string" || !scenario.nodes[option.next]) fail(scenario.id + " " + nodeId + " has an invalid branch target");
          }
        } else if (node.type === "interlude") {
          if (typeof node.next !== "string" || !scenario.nodes[node.next]) fail(scenario.id + " " + nodeId + " has an invalid continuation");
        } else if (node.next !== null) {
          fail(scenario.id + " ending " + nodeId + " must be terminal");
        }
      }

      const marks = new Map();
      const nodeMetrics = Object.create(null);
      function measure(nodeId) {
        const mark = marks.get(nodeId);
        if (mark === "visiting") fail(scenario.id + " contains a cycle at " + nodeId);
        if (mark === "visited") return nodeMetrics[nodeId];
        marks.set(nodeId, "visiting");
        const node = scenario.nodes[nodeId];
        let metrics;
        if (node.type === "ending") {
          metrics = {minDecisions: 0, maxDecisions: 0, minScore: 0, maxScore: 0};
        } else if (node.type === "interlude") {
          metrics = measure(node.next);
        } else {
          const branches = ACTIONS.map(action => {
            const option = node.choices[action];
            const child = measure(option.next);
            return {
              minDecisions: child.minDecisions + 1,
              maxDecisions: child.maxDecisions + 1,
              minScore: child.minScore + option.points,
              maxScore: child.maxScore + option.points
            };
          });
          metrics = {
            minDecisions: Math.min(...branches.map(branch => branch.minDecisions)),
            maxDecisions: Math.max(...branches.map(branch => branch.maxDecisions)),
            minScore: Math.min(...branches.map(branch => branch.minScore)),
            maxScore: Math.max(...branches.map(branch => branch.maxScore))
          };
        }
        if (Object.values(metrics).some(value => !Number.isSafeInteger(value))) {
          fail(scenario.id + " has unsafe path metrics");
        }
        nodeMetrics[nodeId] = Object.freeze(metrics);
        marks.set(nodeId, "visited");
        return nodeMetrics[nodeId];
      }
      nodeIds.forEach(measure);

      const reachable = new Set();
      function markReachable(nodeId) {
        if (reachable.has(nodeId)) return;
        reachable.add(nodeId);
        const node = scenario.nodes[nodeId];
        const targets = node.type === "decision"
          ? Object.values(node.choices).map(option => option.next)
          : node.type === "interlude" ? [node.next] : [];
        targets.forEach(markReachable);
      }
      markReachable(scenario.startNode);
      if (reachable.size !== nodeIds.length) fail(scenario.id + " contains unreachable nodes");

      const terminalCount = Array.from(reachable).filter(nodeId => scenario.nodes[nodeId].type === "ending").length;
      const startMetrics = nodeMetrics[scenario.startNode];
      if (terminalCount === 0 || startMetrics.minDecisions < 1) {
        fail(scenario.id + " must have decisions and reachable terminal outcomes");
      }
      metadata[scenario.id] = Object.freeze({
        decisionBounds: Object.freeze({min: startMetrics.minDecisions, max: startMetrics.maxDecisions}),
        scoreBounds: Object.freeze({min: startMetrics.minScore, max: startMetrics.maxScore}),
        terminalCount,
        nodes: Object.freeze(nodeMetrics)
      });
    }
    return Object.freeze(metadata);
  }

  function freezeDeep(value) {
    Object.freeze(value);
    Object.values(value).forEach(item => {
      if (item && typeof item === "object" && !Object.isFrozen(item)) freezeDeep(item);
    });
    return value;
  }

  const scenarioMetadata = validateScenarios(scenarios);
  scenarios.forEach(freezeDeep);

  function getScenario(id) {
    const scenario = scenarios.find(item => item.id === id);
    if (!scenario) throw new RangeError("Unknown simulator scenario: " + id);
    return scenario;
  }

  function getScenarioMetadata(id) {
    const metadata = scenarioMetadata[id];
    if (!metadata) throw new RangeError("Unknown simulator scenario metadata: " + id);
    return metadata;
  }

  function createSession(scenarioId) {
    const scenario = getScenario(scenarioId);
    getScenarioMetadata(scenarioId);
    const node = scenario.nodes[scenario.startNode];
    return {
      scenarioId,
      nodeId: scenario.startNode,
      score: 0,
      status: "playing",
      decisions: [],
      visitedNodes: [],
      history: node.messages.slice()
    };
  }

  function selectChoice(session, actionId) {
    if (!session || session.status !== "playing") throw new RangeError("This simulator session is not accepting choices");
    const scenario = getScenario(session.scenarioId);
    const metadata = getScenarioMetadata(session.scenarioId);
    const node = scenario.nodes[session.nodeId];
    if (!node || node.type !== "decision" || session.visitedNodes.includes(session.nodeId)) {
      throw new RangeError("This decision has already been completed");
    }
    const option = node.choices[actionId];
    if (!option) throw new RangeError("Invalid simulator choice");
    const nextNode = scenario.nodes[option.next];
    const nextScore = session.score + option.points;
    const continuation = metadata.nodes[option.next];
    const possibleMinimum = nextScore + continuation.minScore;
    const possibleMaximum = nextScore + continuation.maxScore;
    if (!Number.isSafeInteger(session.score) || !Number.isSafeInteger(nextScore) ||
        possibleMinimum < metadata.scoreBounds.min || possibleMaximum > metadata.scoreBounds.max) {
      throw new RangeError("Simulator score is outside the validated bounds");
    }

    session.visitedNodes.push(session.nodeId);
    session.decisions.push({
      nodeId: session.nodeId,
      actionId,
      points: option.points,
      feedback: option.feedback,
      clues: node.clues
    });
    session.score = nextScore;
    session.history.push({sender: b("Your choice", "내 선택"), text: option.reply});
    session.history.push(...nextNode.messages);
    session.nodeId = option.next;
    if (nextNode.type === "ending") session.status = "complete";
    return session;
  }

  function advance(session) {
    if (!session || session.status !== "playing") throw new RangeError("This simulator session cannot continue");
    const scenario = getScenario(session.scenarioId);
    const node = scenario.nodes[session.nodeId];
    if (!node || node.type !== "interlude") throw new RangeError("There is no continuation at this step");
    const nextNode = scenario.nodes[node.next];
    session.history.push(...nextNode.messages);
    session.nodeId = node.next;
    if (nextNode.type === "ending") session.status = "complete";
    return session;
  }

  const api = Object.freeze({
    actions: ACTIONS,
    scoreValues: SCORE_VALUES,
    scenarios: Object.freeze(scenarios),
    validateScenarios,
    getScenario,
    getScenarioMetadata,
    createSession,
    selectChoice,
    advance
  });
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) root.CYBERGUARD_SIMULATOR = api;
})(typeof globalThis === "undefined" ? this : globalThis);
