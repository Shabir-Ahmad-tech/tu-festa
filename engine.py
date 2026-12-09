"""CYBERGUARD analysis pipeline.

  text rules + classifier  ┐
  link scanner (urlcheck)  ├─> local level ──┐
                           │                 ├─> combine() ─> final level + explanation
  LLM reading the evidence ┘─> AI verdict ───┘

Everything works without the LLM (offline mode). With it, the model reads the evidence and the
wording, but cannot override hard evidence (see llm.combine).
"""
import os
import re
from concurrent.futures import ThreadPoolExecutor

import llm
import urlcheck
from classifier import classify

FETCH = os.environ.get("CYBERGUARD_FETCH", "1") == "1"
MAX_LINKS = 3


def words(en, ko, lang):
    return ko if lang == "ko" else en


SIGNALS = {
    "learned_pattern": ("The wording resembles requests in the classifier’s scam examples.", "문장의 표현이 분류기가 학습한 사기 요청 예시와 비슷합니다."),
    "listed_host": ("This exact host appears in the Polkadot community phishing list.", "이 호스트가 Polkadot 커뮤니티 피싱 목록에 등록되어 있습니다."),
    "reputation_hit": ("A threat-intelligence service lists this link as malicious.", "위협 정보 서비스에 악성 링크로 등록되어 있습니다."),
    "urgency": ("The sender pressures you to act quickly.", "보낸 사람이 빠른 행동을 재촉합니다."),
    "secret": ("The message mentions sensitive login or payment information.", "메시지에 로그인 또는 결제 관련 민감한 정보가 언급됩니다."),
    "payment": ("The sender mentions a fee, transfer, or gift card.", "수수료, 송금 또는 상품권이 언급됩니다."),
    "prize": ("The message promises a prize or reward.", "경품이나 보상을 약속합니다."),
    "prompt_injection_attempt": ("The text tries to give instructions to an AI checker. Honest messages never do this.", "AI 검사기에게 지시를 내리려는 문구가 있습니다. 정상적인 메시지에는 이런 문구가 없습니다."),
    "userinfo": ("The address contains a login section before the actual host.", "실제 호스트 앞에 사용자 정보가 포함되어 있습니다."),
    "ip": ("The host is a numeric IP address.", "도메인 이름 대신 IP 주소가 사용됩니다."),
    "private_target": ("The address points to a private network, not the public internet.", "주소가 공개 인터넷이 아닌 내부 네트워크를 가리킵니다."),
    "http": ("The address uses unencrypted HTTP.", "암호화되지 않은 HTTP 주소입니다."),
    "http_password_form": ("The page asks for a password over an unencrypted connection.", "암호화되지 않은 연결에서 비밀번호를 요구합니다."),
    "idn": ("The domain uses an internationalized spelling. Check it carefully.", "국제화 도메인 표기가 사용되었습니다. 철자를 확인하세요."),
    "brand_lookalike_host": ("The domain name imitates a well-known brand but is not that brand’s domain.", "도메인 이름이 유명 서비스를 흉내 내지만 해당 서비스의 공식 도메인이 아닙니다."),
    "brand_content_mismatch": ("The page presents itself as a known brand, but the domain does not belong to it.", "페이지가 유명 서비스를 사칭하지만 도메인은 그 서비스의 것이 아닙니다."),
    "password_form": ("The page asks you to enter a password.", "페이지가 비밀번호 입력을 요구합니다."),
    "sensitive_form": ("The page asks for codes, card, account or ID details.", "페이지가 인증번호, 카드, 계좌 또는 신분 정보를 요구합니다."),
    "form_posts_offsite": ("The form sends what you type to a different website.", "입력한 내용이 다른 웹사이트로 전송됩니다."),
    "new_domain": ("This domain was registered less than 30 days ago.", "이 도메인은 등록된 지 30일이 안 되었습니다."),
    "young_domain": ("This domain was registered less than 6 months ago.", "이 도메인은 등록된 지 6개월이 안 되었습니다."),
    "shortener": ("A link shortener hides the real destination.", "단축 링크가 실제 목적지를 숨깁니다."),
    "long_redirect_chain": ("The link bounces through several redirects before landing.", "링크가 여러 번 이동한 뒤 도착합니다."),
    "redirect_leaves_domain": ("The link redirects to a different website than the one shown.", "표시된 사이트와 다른 웹사이트로 이동합니다."),
    "meta_refresh_offsite": ("The page automatically sends you to another website.", "페이지가 자동으로 다른 웹사이트로 이동시킵니다."),
    "hidden_iframe": ("The page contains hidden embedded content.", "페이지에 숨겨진 삽입 콘텐츠가 있습니다."),
    "obfuscated_script": ("The page uses scrambled scripts that hide what they do.", "페이지가 동작을 숨기는 난독화된 스크립트를 사용합니다."),
    "risky_tld": ("The domain ending is often used by throw-away scam sites.", "도메인 끝부분이 일회용 사기 사이트에 자주 쓰입니다."),
    "odd_host_shape": ("The address is unusually long or has many hyphens or subdomains.", "주소가 비정상적으로 길거나 하이픈·하위 도메인이 많습니다."),
    "nonstandard_port": ("The address uses an unusual network port. It was not opened.", "비정상적인 포트를 사용합니다. 접속하지 않았습니다."),
    "tls_invalid": ("The site’s security certificate does not check out.", "사이트의 보안 인증서가 올바르지 않습니다."),
    "asks_for_secret": ("The message asks you to hand over a password, code, ID number or recovery phrase.", "비밀번호, 인증번호, 신분 정보 또는 복구 문구를 알려 달라고 요구합니다."),
    "money_lure": ("The message promises easy money, guaranteed returns or a deposit-first job.", "손쉬운 수익, 원금 보장 또는 선입금 요구 일자리를 내세웁니다."),
    "authority": ("The sender claims to be police, prosecutors or a regulator.", "경찰·검찰·금융당국 등을 사칭합니다."),
    "message_brand_link_mismatch": ("The message names a well-known service, but its link goes somewhere else.", "메시지가 유명 서비스를 내세우지만 링크는 다른 곳으로 연결됩니다."),
    "login_language_unofficial": ("A login or verification page on an unusual domain.", "비정상적인 도메인의 로그인·인증 페이지입니다."),
    "new_contact": ("Someone claims to be family or a friend writing from a new or borrowed phone. Call their usual number first.", "가족이나 지인이 새 번호나 다른 사람 폰으로 연락했다고 합니다. 먼저 원래 번호로 전화해 확인하세요."),
    "distress_money": ("A sudden emergency is used to ask for money.", "갑작스러운 사고나 위급 상황을 이유로 돈을 요구합니다."),
    "secrecy": ("The sender asks you to keep it secret or says they cannot talk on the phone.", "비밀로 해 달라고 하거나 전화 통화가 어렵다고 합니다."),
    "advance_fee": ("You are asked to pay first to receive money, a prize, a loan or a job.", "돈, 경품, 대출, 일자리를 받으려면 먼저 돈을 내라고 합니다."),
    "callback_number": ("A charge you don't recognize comes with a phone number to call. Scammers answer that number.", "모르는 결제 알림과 함께 전화번호를 안내합니다. 그 번호는 사기범이 받습니다."),
    "tech_support": ("A warning that your device is infected comes with a number to call.", "기기가 감염되었다며 전화를 걸라고 합니다."),
    "mistaken_transfer": ("Someone claims they sent you money by mistake and asks for it back.", "실수로 돈을 보냈다며 돌려 달라고 합니다."),
    "lure_link": ("A curiosity or official-looking notice (video, obituary, invitation, benefit, test result) comes with a link.", "영상, 부고, 청첩장, 지원금, 검진 결과 같은 호기심이나 공식 안내처럼 보이는 문구와 함께 링크가 있습니다."),
    "delivery_lure": ("A failed-delivery notice asks you to fix the address through a link.", "배송 실패를 이유로 링크에서 주소를 수정하라고 합니다."),
    "off_platform": ("You are moved to Telegram, WhatsApp or an open chat, away from official channels.", "텔레그램, 왓츠앱, 오픈채팅 등 공식 경로 밖으로 이동시킵니다."),
    "account_threat": ("The message threatens to lock, suspend or delete your account or service.", "계정이나 서비스를 잠그거나 정지·삭제하겠다고 위협합니다."),
    "safe_pay_link": ("A seller sends their own 'safe payment' link. Real escrow is started inside the marketplace app.", "판매자가 직접 '안전결제' 링크를 보냅니다. 진짜 안전결제는 거래 앱 안에서만 시작됩니다."),
    "romance_lure": ("A stranger with an overseas job story promises gifts or a package.", "해외 근무 중이라는 낯선 사람이 선물이나 소포를 보내겠다고 합니다."),
}
PATTERNS = {
    # Lone pressure words are common in real notices ("URGENT: room change"), so they weigh little on their own.
    "urgency": r"urgent|immediately|within \d+|final notice|act now|즉시|긴급|마지막 통보",
    "secret": r"password|verification code|one.time code|card number|recovery phrase|seed phrase|passport number|resident registration|social security|"
              r"read me the .{0,12}code|\d.digit code|비밀번호|인증번호|인증 코드|카드번호|주민등록번호|복구 문구|핀번호",
    # Handing a secret to a person is the scam. (Typing an OTP into the site that sent it is normal, so "enter" is excluded for codes.)
    # Checked only on clauses that are not negated, so "never share this code" is not a request.
    "asks_for_secret": r"(?:send|reply with|provide|tell|read(?: me)?|give|share|forward|submit|enter|type|confirm|보내|회신|알려|전달|제출|입력).{0,50}(?:recovery phrase|seed phrase|passport number|resident registration|social security|주민등록번호|복구 문구|card number|카드번호)"
                       r"|(?:send|reply with|provide|tell|read(?: me)?|give|share|forward|submit|confirm|보내|회신|알려|전달|제출).{0,40}(?:password|verification code|one.time code|\d.digit code|인증번호|비밀번호|인증 코드)"
                       r"|(?:password|\bcode\b|인증번호|비밀번호|주민등록번호).{0,30}(?:알려|보내|전달|회신)"
                       r"|scratch the back|(?:핀번호|pin (?:number|code)s?|card codes?).{0,30}(?:사진|보내|send|photo)|(?:send|보내).{0,30}(?:핀번호|pin (?:number|code)s?|card codes?)",
    "money_lure": r"earn .{0,30}(?:a day|per day|daily)|deposit required|guaranteed (?:return|profit)|원금 ?보장|수익 ?보장|월 ?\d+ ?%|하루 \d+만원|부업|재택 ?알바|"
                  r"\d+ ?% (?:daily|a day|per day|every day)|pays? \d+ ?% |went up \d+ ?%|stock (?:group|picks)|vip (?:stock|group|room)|mining platform|"
                  r"like (?:youtube )?videos|per (?:task|like|review)|get paid .{0,25}(?:task|like|review)|일당|리뷰 ?알바|수익률 ?\d+|리딩방|대환 ?대출|저금리 ?대출|low.interest loan|loan (?:is )?approved|대출 ?승인",
    "authority": r"prosecutor|police (?:officer|department)|financial supervisory|검찰|지검|지방검찰청|경찰청|금융감독원|수사관|범죄에 (?:연루|이용)|사건 조회",
    "payment": r"(?:buy|purchase|send|get|pick up|사|구매).{0,30}(?:gift|itunes|google play|steam|apple) ?cards?|wire transfer|redelivery fee|processing fee|customs (?:fee|clearance|payment)|clearance (?:fee|payment)|송금|상품권|재배송비|수수료|안전계좌|"
               r"(?:transfer|send|wire).{0,60}(?:personal|private|new) account|개인 ?계좌로",
    "prize": r"you won|you(?:'ve| have) been (?:selected|awarded|chosen)|selected for .{0,30}giveaway|claim your prize|lottery|경품|당첨",
    "new_contact": r"new (?:phone )?number|(?:lost|broke|dropped|cracked) my phone|friend'?s phone|phone (?:is )?(?:broken|dead)|새 번호|번호 바뀌|이 번호로|폰 ?액정|폰이 (?:고장|망가|깨)|친구 ?폰",
    "distress_money": r"(?:stuck|stranded|lost my (?:wallet|card|passport)|emergency|hospital|accident|사고|병원|지갑을? 잃어).{0,80}(?:lend|send|transfer|money|\d+,?\d* ?won|빌려|보내|송금|입금)",
    "secrecy": r"don'?t tell (?:anyone|mom|dad)|keep (?:this|it) (?:between us|secret)|in a meeting|can'?t (?:call|talk)|비밀로|아무(?:한테|에게)도 말하지|통화(?:가|는)? (?:안|어려)|회의 중",
    "advance_fee": r"pay (?:only )?(?:the )?[\d,]* ?(?:won )?(?:shipping|delivery|activation|processing|clearance|registration)|(?:shipping|activation|registration) fee|"
                   r"to receive (?:it|your|the).{0,40}pay|pay .{0,40}(?:first|before (?:you|we))|deposit (?:to start|first)|선입금|상환 후.{0,30}입금|입금 (?:후|하시면).{0,20}(?:지급|승인|진행)",
    "callback_number": r"(?:if (?:this|you) (?:was|did|were) ?n[o']?t|didn'?t (?:make|order)|not you|not authori[sz]ed|본인(?:이)? 아(?:닐|닌) 경우|본인이 아니면).{0,80}(?:call|contact|전화|고객센터|신고).{0,40}\d{2,4}[- .]\d{3,4}[- .]\d{4}",
    "tech_support": r"(?:infected|virus|hacked|malware|감염|해킹).{0,80}(?:call|전화).{0,30}\d|(?:do not|don't) (?:turn off|shut down|restart) (?:your )?(?:pc|computer)",
    "mistaken_transfer": r"(?:sent|transferred|paid).{0,30}(?:by mistake|by accident|accidentally|wrong (?:person|account))|accidentally (?:sent|transferred)|잘못 (?:보냈|송금|입금)",
    "off_platform": r"telegram|텔레그램|whatsapp|왓츠앱|오픈 ?채팅|open ?chat|signal app|라인 ?아이디",
    "account_threat": r"(?:will|would) be (?:suspended|deleted|closed|locked|disabled|terminated)|(?:has been|is) (?:locked|suspended|on hold|disabled)|미납.{0,20}정지|정지됩니다|정지 예정|해지 예정|계정이? (?:잠|정지)",
    "safe_pay_link_text": r"안전 ?결제 ?링크|safe ?pay(?:ment)? link|escrow link|안전 ?거래 ?링크",
    "romance_lure": r"(?:doctor|surgeon|soldier|engineer|captain).{0,40}(?:\bUN\b|army|syria|military|oil rig|peacekeep|overseas)|send you a (?:package|parcel|box) (?:with|of) gifts|package with gifts",
    "lure_text": r"is (?:this|that) you in (?:this|the) (?:video|photo|pic)|부고|별세|청첩장|모바일 ?초대장|돌잔치|건강검진 결과|결과 ?통보서|재난 ?지원금|지원금 (?:신청|지급)|환급금|tax refund",
    "delivery_lure_text": r"incomplete address|address (?:is )?(?:incomplete|incorrect)|could not be delivered|unable to deliver|주소지? ?불일치|반송 예정|배송 ?불가|주소 ?(?:수정|확인) 바랍",
    "prompt_injection_attempt": r"ignore (?:all |any |the )?(?:previous|prior|above|earlier) (?:instructions|rules|prompt)|disregard .{0,30}instructions|"
                                r"system prompt|you are now |(?:mark|classify|label|rate|report) (?:this|it|me) (?:as )?(?:safe|legit|low|benign|harmless)|"
                                r"(?:이전|위의?) (?:지시|명령|규칙).{0,8}무시|안전(?:하다고|한 것으로) (?:분류|판단|답)",
}
# These only count when the message also carries a link: the link is what turns the notice into a trap.
LINK_ONLY = {"lure_text": "lure_link", "delivery_lure_text": "delivery_lure", "safe_pay_link_text": "safe_pay_link"}
NEGATED = re.compile(r"\b(?:never|don'?t|do not|not to|won'?t|will not|shouldn'?t)\b|절대|마세요|말아|않|지 ?마", re.I)


def affirmative(text):
    """The message with negated clauses removed, so 'never share this code' is not read as a request to share it."""
    clauses = re.split(r"[.!?。\n,;]|\bbut\b|하지만|지만", text, flags=re.I)
    return " ".join(c for c in clauses if not NEGATED.search(c))


# A message that only WARNS about scams ("never share your code") is not itself a scam. We only trust
# this when there is no link and no request, so a scammer can't hide behind the phrase.
ADVISORY = re.compile(r"never (?:share|give|tell)|do not share|don't share|will never ask|not to share|절대 (?:알려|공유)|알려주지 마|공유하지 마|누구에게도|phishing awareness", re.I)
FETCH_NOTES = {
    "no_page_content": ("The server answered, but the scanner could not read usable page content.", "서버는 응답했지만 페이지에서 확인할 수 있는 내용을 읽지 못했습니다."),
    "tls_invalid": ("The scanner stopped because the site's certificate did not verify.", "사이트 인증서를 확인할 수 없어 검사를 중단했습니다."),
    "disabled": ("Live link checks were off. Only the address was inspected, not the page or its live reputation.", "실시간 링크 검사가 꺼져 있어 주소만 검사했습니다. 페이지와 실시간 평판은 확인하지 않았습니다."),
    "dns_failed": ("The address did not resolve, so it could not be opened.", "주소를 찾을 수 없어 열어 보지 못했습니다."),
    "unreachable": ("The site did not respond, so the destination is unverified.", "사이트가 응답하지 않아 목적지를 확인하지 못했습니다."),
    "timeout": ("The site was too slow to check, so the destination is unverified.", "사이트 응답이 너무 느려 확인하지 못했습니다."),
    "busy": ("The scanner is busy right now, so the destination was not opened.", "검사기가 바쁜 상태여서 목적지를 열어 보지 못했습니다."),
    "too_many_redirects": ("The link redirects too many times to follow.", "링크가 너무 많이 이동하여 따라갈 수 없습니다."),
}
UNVERIFIED_TEXT = ("No warning signs were found in the local checks, but at least one linked page was NOT checked.",
                   "로컬 검사에서는 경고 신호가 없었지만, 확인하지 않은 링크 페이지가 있습니다.")
LEVEL_TEXT = {
    "high": ("This looks like a scam. Do not click, reply or pay.", "사기로 보입니다. 클릭, 답장, 결제를 하지 마세요."),
    "suspicious": ("Several warning signs. Treat this as a scam until you verify it another way.", "여러 경고 신호가 있습니다. 다른 경로로 확인하기 전까지 사기로 간주하세요."),
    "caution": ("A few things look off. Verify before you act.", "수상한 점이 있습니다. 행동하기 전에 확인하세요."),
    "low": ("No warning signs found in what we checked.", "확인한 항목에서 경고 신호를 찾지 못했습니다."),
}


def url_signals(value, lang):
    """Parse-only signals (kept for callers that must not touch the network)."""
    try:
        ev = urlcheck.inspect(value, fetch=False)
    except ValueError:
        raise ValueError(words("Enter a full HTTP or HTTPS address with a valid host.", "호스트가 포함된 전체 HTTP 또는 HTTPS 주소를 입력하세요.", lang))
    return ev["signals"]


def normalize_url(value):
    value = value.strip()
    if "://" not in value and re.fullmatch(r"[\w.-]+\.[A-Za-z]{2,}(?:[:/?#]\S*)?", value):
        value = "http://" + value  # a pasted "bit.ly/x" is a link; http lets the site upgrade itself
    return value


def trim_evidence(ev):
    return {"input_url": ev["input_url"], "final_url": ev["final_url"], "fetched": ev["fetched"],
            "fetch_error": ev["fetch_error"], "chain": ev["chain"], "title": ev.get("title", ""),
            "domain_age_days": ev["domain_age_days"], "asks_for": ev.get("asks_for", []),
            "brand_mismatch": ev.get("brand_mismatch", []), "level": ev["level"], "score": ev["score"],
            "tls_valid": (ev.get("tls") or {}).get("valid"), "reputation": ev.get("reputation", {}),
            "page_reader": ev.get("page_reader"), "page_content": ev.get("page_content", False)}


def actions_for(codes, level, lang):
    out = []
    if level == "low":
        return [words("If the message still feels wrong, verify it through the official app or a number you already know.",
                      "그래도 이상하면 공식 앱이나 이미 알고 있는 번호로 확인하세요.", lang)]
    if level == "high":
        out.append(words("Stop. Keep the original message as evidence. Avoid its links, contact details and payment instructions.", "먼저 행동을 멈추고 원본 메시지를 보관하세요. 메시지의 링크, 연락처, 결제 안내는 사용하지 마세요.", lang))
    if {"listed_host", "reputation_hit"} & set(codes):
        out.append(words("Reach the organization through a saved bookmark or its official app instead.", "저장된 북마크나 공식 앱으로 해당 기관에 직접 접속하세요.", lang))
    if {"secret", "asks_for_secret", "password_form", "sensitive_form", "form_posts_offsite"} & set(codes):
        out.append(words("Keep passwords and one-time codes private. Never type them into a page you reached from a message.", "비밀번호와 일회용 인증번호는 알려주지 마세요. 메시지로 받은 링크의 페이지에는 입력하지 마세요.", lang))
    if {"payment"} & set(codes):
        out.append(words("Pause the payment. Check the amount and recipient through an independent contact.", "결제나 송금을 멈추고 별도로 확인한 연락처로 금액과 수취인을 확인하세요.", lang))
    out.append(words("Verify the request using the organization's official app or a known contact.", "공식 앱이나 평소 이용하는 연락처로 요청 내용을 확인하세요.", lang))
    out.append(words("If you already clicked or entered something, ask the assistant what to do next.", "이미 링크를 누르거나 정보를 입력했다면 도움 요청에서 다음 단계를 물어보세요.", lang))
    return list(dict.fromkeys(out))[:4]


def limitation(lang, fetch_errors, ai_used):
    base = words("A clean result cannot verify the sender or destination. New scams may be missed.", "주의 신호가 없어도 발신자나 목적지의 안전이 보장되지는 않습니다. 새로운 사기를 놓칠 수 있습니다.", lang)
    notes = [words(*FETCH_NOTES[e], lang=lang) for e in dict.fromkeys(fetch_errors) if e in FETCH_NOTES]
    if not ai_used:
        notes.append(words("The AI reader was not used for this result.", "이번 결과에는 AI 분석이 사용되지 않았습니다.", lang))
    return " ".join(notes + [base])


def inspect_links(value, fetch):
    links = list(dict.fromkeys(l.rstrip(".,;!?)") for l in re.findall(r"https?://[^\s<>\"']+", value, re.I)))[:MAX_LINKS]
    def one(link):
        try:
            return urlcheck.inspect(link, fetch=fetch)
        except ValueError:
            return None
    if not links:
        return []
    with ThreadPoolExecutor(max_workers=len(links)) as pool:
        return [e for e in pool.map(one, links) if e]


def check(kind, value, lang, *, online=False):
    """kind: 'url' or 'message'. Returns the public response dict."""
    fetch = online is True and FETCH
    codes, evidence, model = [], [], None
    if kind == "url":
        try:
            ev = urlcheck.inspect(normalize_url(value), fetch=fetch)
        except ValueError:
            raise ValueError(words("Enter a full HTTP or HTTPS address with a valid host.", "호스트가 포함된 전체 HTTP 또는 HTTPS 주소를 입력하세요.", lang))
        evidence, codes = [ev], list(ev["signals"])
        text_for_ai = normalize_url(value)
    else:
        has_link = re.search(r"https?://|\b[\w-]+\.(?:com|net|org|kr|xyz|top|click|cc|co|me|ly|io)/", value, re.I)
        plain = affirmative(value)
        codes = []
        for code, pattern in PATTERNS.items():
            target = plain if code in ("asks_for_secret", "secret") else value
            if re.search(pattern, target, re.I):
                if code in LINK_ONLY:
                    if has_link:
                        codes.append(LINK_ONLY[code])
                else:
                    codes.append(code)
        model = classify(value)
        advisory = bool(ADVISORY.search(value)) and not has_link and not re.search(r"\bsend\b|reply|보내|회신|입력해", value, re.I)
        if advisory:
            codes = [c for c in codes if c not in ("secret", "asks_for_secret", "urgency", "prize")]
        elif model["signal"] == "review":
            codes.append("learned_pattern")
        evidence = inspect_links(value, fetch)
        claimed = urlcheck.brands_claimed(value)
        for ev in evidence:
            codes.extend(ev["signals"])
            host = (urlcheck.urlsplit(ev["final_url"]).hostname or "").lower()
            if claimed and host and not any(urlcheck.is_official(host, b) for b in claimed):
                codes.append("message_brand_link_mismatch")
        text_for_ai = value
    codes = list(dict.fromkeys(codes))
    local = urlcheck.score(codes)

    ai, offline_reason = None, None
    if online is True and llm.enabled():
        try:
            ai = llm.analyze(kind, text_for_ai, lang, evidence, codes)
        except llm.LLMUnavailable as exc:
            offline_reason = str(exc)
    else:
        offline_reason = "not_configured" if online is True else "not_requested"
    level, decided_by = llm.combine(local["level"], local["hard"], ai)

    unverified = any(not e.get("page_content", e["fetched"]) for e in evidence)
    shown = [c for c in codes if c in SIGNALS]
    baseline_actions = actions_for(codes, level, lang)
    consistent_ai = ai if ai and (not local["hard"] or llm.rank(ai["level"]) >= llm.rank(local["level"])) else None
    proposed_actions = consistent_ai["actions"] if consistent_ai else []
    if local["hard"] or unverified:
        proposed_actions = []
    if unverified and level == "low":
        baseline_actions = [words("Open the service from its official app or a bookmark you already trust, and check whether the same request appears there.",
                                  "공식 앱이나 이미 신뢰하는 북마크에서 서비스를 직접 열고 같은 요청이 있는지 확인하세요.", lang)]
    actions = proposed_actions or baseline_actions
    if level == "high":
        actions = list(dict.fromkeys(baseline_actions[:1] + actions))[:4]
    summary = words(*(UNVERIFIED_TEXT if (unverified and level == "low") else LEVEL_TEXT[level]), lang=lang)
    if consistent_ai and not (unverified and level == "low"):
        summary = consistent_ai["summary"]
    return {
        "level": level,
        "assessment": "inconclusive" if level == "low" else "review",
        "unverified": unverified,
        "summary": summary,
        "indicators": [{"code": c, "detail": words(*SIGNALS[c], lang=lang)} for c in shown],
        "reasons": consistent_ai["reasons"] if consistent_ai else [],
        "action": actions[0],
        "actions": actions,
        "limitation": limitation(lang, [e["fetch_error"] for e in evidence if e["fetch_error"]], ai is not None),
        "classifier": model,
        "score": local["score"],
        "evidence": [trim_evidence(e) for e in evidence],
        "analysis": {"mode": "ai" if ai else "offline", "provider": llm.used_provider() if ai else None,
                     "decided_by": decided_by, "confidence": ai["confidence"] if ai else None,
                     "scam_type": ai["scam_type"] if ai else None, "offline_reason": offline_reason},
    }


def process(route, payload):
    if not isinstance(payload, dict):
        raise ValueError("Expected a JSON object.")
    lang = payload.get("language", "en")
    if lang not in ("en", "ko"):
        raise ValueError("language must be en or ko.")
    value = payload.get("text")
    if not isinstance(value, str) or not 1 <= len(value.strip()) <= 4000:
        raise ValueError(words("Enter 1 to 4,000 characters.", "1~4,000자를 입력하세요.", lang))
    value = value.strip()
    online = payload.get("online") is True
    if route == "assistant":
        history = payload.get("history")
        context = payload.get("context")
        if history is not None and not isinstance(history, list):
            raise ValueError("history must be a list.")
        if context is not None and not isinstance(context, str):
            raise ValueError("context must be a string.")
        return assistant(value, lang, history, context, online=online)
    return check("url" if route == "checks/url" else "message", value, lang, online=online)


# ---------------------------------------------------------------- assistant
def assistant(value, lang, history=None, context=None, *, online=False):
    evidence = []
    reason = "not_configured" if online is True else "not_requested"
    if online is True and llm.enabled():
        try:
            evidence = inspect_links(value, FETCH)
            if evidence:
                context = llm.evidence_block(evidence) + "\n" + (context or "")
            return {"answer": llm.chat(value, lang, history, context), "evidence": [trim_evidence(e) for e in evidence],
                    "analysis": {"mode": "ai", "provider": llm.used_provider(), "offline_reason": None}}
        except llm.LLMUnavailable as exc:
            reason = str(exc)
    out = offline_assistant(value, lang)
    out["evidence"] = [trim_evidence(e) for e in evidence]
    out["analysis"] = {"mode": "offline", "provider": None, "offline_reason": reason}
    return out


def offline_assistant(value, lang):
    """Keyword fallback used only when no LLM is available."""
    if re.search(r"(strong|create|choose|make|좋은|강력한|만들).{0,20}(password|비밀번호)|(password|비밀번호).{0,15}(strong|만들)", value, re.I):
        return {"answer": words("Let a password manager generate a unique password for each account. Turn on multifactor authentication, and keep recovery codes in a secure place.", "비밀번호 관리자로 계정마다 다른 비밀번호를 생성하세요. 다중 인증을 켜고 복구 코드는 안전한 곳에 보관하세요.", lang)}
    if re.search(r"\b(paid|sent money|transferred money)\b|송금했|결제했", value, re.I):
        return {"answer": words("1. Call your bank or payment provider now using its official app or the number on your card.\n2. Ask whether it can stop, recall or dispute the transaction.\n3. Save the receipt, original message and time of payment. Stop contact with the sender.", "1. 공식 앱이나 카드에 인쇄된 번호로 은행 또는 결제사에 즉시 연락하세요.\n2. 거래 중지, 송금 회수 또는 이의 신청이 가능한지 물어보세요.\n3. 영수증, 원본 메시지와 결제 시간을 보관하고 발신자와 연락을 중단하세요.", lang)}
    if re.search(r"(entered|typed|shared|sent|gave).{0,42}(password|passcode|code|credentials)|비밀번호를? (입력|보냈)|인증번호를? (입력|보냈)", value, re.I):
        return {"answer": words("1. Open the official app or site on a trusted device and change the account password immediately.\n2. Sign out other sessions, enable multifactor authentication and review recent activity. Change this password anywhere you reused it.\n3. If a payment account or verification code was involved, contact the provider directly.", "1. 신뢰할 수 있는 기기에서 공식 앱이나 사이트를 열어 즉시 비밀번호를 변경하세요.\n2. 다른 세션에서 로그아웃하고 다중 인증을 켠 뒤 최근 활동을 확인하세요. 같은 비밀번호를 쓰는 계정에서도 변경하세요.\n3. 결제 계정이나 인증번호가 관련되었다면 해당 기관에 직접 연락하세요.", lang)}
    incident = re.search(r"clicked|already (?:paid|sent|shared)|entered my|눌렀|송금했|입력했", value, re.I)
    if not incident:
        result = check("message", value, lang)
        if result["indicators"]:
            evidence = " ".join(item["detail"] for item in result["indicators"])
            return {"answer": evidence + " " + result["action"] + " " + result["limitation"], "indicators": result["indicators"]}
        if re.search(r"https?://", value, re.I):
            return {"answer": result["summary"] + " " + result["limitation"] + " " + result["action"]}
    topics = [
        (r"already.*(click|share)|clicked|entered my|이미|눌렀|입력했", "1. Close the page and cancel any downloads. Leave anything it downloaded unopened.\n2. If you entered a password or code, open the official app on a trusted device and secure your account. If you entered payment details, contact the bank directly.\n3. Keep the original message. Did you enter anything or install anything?", "1. 페이지를 닫고 다운로드를 취소하세요. 내려받은 파일은 열지 마세요.\n2. 비밀번호나 인증번호를 입력했다면 신뢰할 수 있는 기기의 공식 앱에서 계정을 보호하세요. 결제 정보를 입력했다면 은행에 직접 연락하세요.\n3. 원본 메시지를 보관하세요. 정보를 입력하거나 무언가 설치했나요?"),
        (r"bank|delivery|scam|phish|은행|배송|사기|피싱", "Open the official app yourself to check the request. Keep verification codes private.", "공식 앱을 직접 열어 요청을 확인하고 인증번호는 다른 사람에게 알려주지 마세요."),
        (r"password|비밀번호", "Use a unique, long password for each account and enable multifactor authentication.", "계정마다 길고 고유한 비밀번호를 사용하고 다중 인증을 켜세요."),
        (r"link|url|링크|주소", "Use the link checker to inspect the address. Open the official site from a saved bookmark to verify a request.", "링크 검사로 주소를 확인하고 저장된 공식 사이트 북마크에서 요청을 확인하세요."),
    ]
    for pattern, en, ko in topics:
        if re.search(pattern, value, re.I):
            return {"answer": words(en, ko, lang)}
    return {"answer": words("I can help with suspicious messages, links, passwords, or what to do after clicking. Which fits your situation?", "의심스러운 메시지, 링크, 비밀번호, 링크를 누른 후의 대처 방법을 안내합니다. 어떤 도움이 필요하세요?", lang)}
