"""Evidence gathering for a submitted link.

Unlike the first release, this module *does* open the link, because a URL string alone
cannot show a fake login page. That is only acceptable with SSRF protection, so every
network hop here follows the same rules:

  * resolve DNS ourselves and refuse the hop if ANY answer is not a public address
  * connect to that exact IP (DNS pinning), so a second lookup cannot rebind to 127.0.0.1
  * re-validate every redirect target the same way
  * ports 80/443 only, hard caps on hops, bytes and wall-clock time
  * no cookies, no credentials, no JavaScript execution, GET only, no decompression

Nothing is stored. Results are cached in memory for a few minutes to protect the booth.
"""
import hashlib
import http.client
import ipaddress
import json
import os
import re
import socket
import ssl
import threading
import time
from collections import OrderedDict
from datetime import datetime, timezone
from html.parser import HTMLParser
from urllib.parse import quote, urljoin, urlsplit
from urllib.request import Request, urlopen

from reputation import HOSTS
import page_reader

MAX_HOPS = 5
MAX_BYTES = 400_000
HOP_TIMEOUT = 4.0
TOTAL_BUDGET = 10.0
ALLOWED_PORTS = {80, 443}
UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36 CyberGuardScan/1.0"
FETCH_SLOTS = threading.BoundedSemaphore(int(os.environ.get("CYBERGUARD_FETCH_SLOTS", "6")))

# ---------------------------------------------------------------- brands
# brand -> official registrable domains. Extend freely; this is the "who is allowed to
# ask for a login" list that makes brand-impersonation detection possible.
BRANDS = {
    "paypal": {"paypal.com", "paypal.me"},
    "apple": {"apple.com", "icloud.com"},
    "microsoft": {"microsoft.com", "live.com", "office.com", "microsoftonline.com", "outlook.com"},
    "google": {"google.com", "gmail.com", "youtube.com", "google.co.kr"},
    "amazon": {"amazon.com", "amazon.co.jp", "amazon.co.uk", "amazon.de"},
    "facebook": {"facebook.com", "fb.com", "meta.com", "messenger.com"},
    "instagram": {"instagram.com"},
    "netflix": {"netflix.com"},
    "naver": {"naver.com", "naver.me", "naver.net"},
    "kakao": {"kakao.com", "kakaocorp.com", "kakaobank.com", "kakaopay.com", "kakaocdn.net"},
    "toss": {"toss.im", "tosspayments.com", "toss.me"},
    "shinhan": {"shinhan.com", "shinhancard.com"},
    "kbstar": {"kbstar.com", "kbcard.com"},
    "woori": {"wooribank.com", "wooricard.com"},
    "hana": {"hanabank.com", "hanacard.co.kr", "hanafn.com"},
    "nonghyup": {"nonghyup.com", "nhbank.com"},
    "coupang": {"coupang.com", "coupangcdn.com"},
    "cjlogistics": {"cjlogistics.com", "cj.net", "doortodoor.co.kr"},
    "hanjin": {"hanjin.com", "hanjin.co.kr"},
    "dhl": {"dhl.com", "dhl.de"},
    "fedex": {"fedex.com"},
    "ups": {"ups.com"},
    "usps": {"usps.com"},
    "epost": {"epost.go.kr", "koreapost.go.kr"},
    "hometax": {"hometax.go.kr", "nts.go.kr"},
    "gov24": {"gov.kr", "go.kr"},
    "binance": {"binance.com"},
    "coinbase": {"coinbase.com"},
    "upbit": {"upbit.com", "dunamu.com"},
    "metamask": {"metamask.io"},
    "steam": {"steampowered.com", "steamcommunity.com"},
    "discord": {"discord.com", "discord.gg", "discordapp.com"},
    "linkedin": {"linkedin.com"},
    "dropbox": {"dropbox.com"},
    "nhis": {"nhis.or.kr"},
    "hipass": {"hipass.co.kr", "ex.co.kr"},
}
BRAND_TEXT = {  # extra names used in page text / titles -> brand key
    "네이버": "naver", "카카오": "kakao", "토스": "toss", "신한": "shinhan", "국민은행": "kbstar",
    "우리은행": "woori", "하나은행": "hana", "농협": "nonghyup", "쿠팡": "coupang", "우체국": "epost", "건강보험": "nhis", "하이패스": "hipass", "도로공사": "hipass",
    "한진택배": "hanjin", "대한통운": "cjlogistics", "국세청": "hometax", "홈택스": "hometax",
    "정부24": "gov24", "업비트": "upbit",
}
SHORTENERS = {"bit.ly", "tinyurl.com", "t.co", "goo.gl", "is.gd", "cutt.ly", "rb.gy", "ow.ly", "buff.ly", "shorturl.at",
              "me2.do", "naver.me", "han.gl", "buly.kr", "vo.la", "url.kr", "tiny.cc", "rebrand.ly", "t.ly", "lnkd.in"}
RISKY_TLDS = {"xyz", "top", "click", "buzz", "icu", "cfd", "sbs", "cyou", "rest", "monster", "quest", "shop", "live",
              "work", "support", "zip", "mov", "tk", "ml", "ga", "cf", "gq", "bond", "vip", "lol"}
SECOND_LEVEL = {"co", "com", "or", "go", "ac", "ne", "org", "net", "gov", "edu", "re", "pe", "ma"}
SENSITIVE_FIELD = re.compile(
    r"card|cvv|cvc|ccnum|expir|otp|one.?time|verification|sms.?code|auth.?code|pin\b|ssn|resident|jumin|rrn|"
    r"account.?n|iban|routing|seed|mnemonic|recovery.?phrase|private.?key|인증|카드|계좌|주민|비밀", re.I)
LOGIN_WORDS = re.compile(r"sign.?in|log.?in|verify your|confirm your|update your (payment|account)|"
                         r"account (suspended|locked|limited)|로그인|본인\s?인증|계정.{0,6}(정지|잠김|제한)", re.I)


# ---------------------------------------------------------------- helpers
class Blocked(ValueError):
    """The destination is not a public internet address, or violates a fetch rule."""


def registrable(host):
    """Approximate registrable domain (no public-suffix list; handles co.kr, go.kr, co.uk...)."""
    labels = host.lower().rstrip(".").split(".")
    if len(labels) <= 2:
        return ".".join(labels)
    if len(labels[-1]) == 2 and labels[-2] in SECOND_LEVEL:
        return ".".join(labels[-3:])
    return ".".join(labels[-2:])


def is_public(ip):
    ip = ipaddress.ip_address(ip)
    if ip.version == 6:
        if ip.ipv4_mapped:
            ip = ip.ipv4_mapped
        elif ip in ipaddress.ip_network("64:ff9b::/96") or ip in ipaddress.ip_network("2002::/16"):
            return False  # NAT64 / 6to4 can smuggle IPv4 internals
    return ip.is_global and not ip.is_multicast


def _lookup(host, port, timeout=3.0):
    """getaddrinfo has no timeout of its own and can stall a worker for many seconds offline."""
    box = []

    def run():
        try:
            box.append(socket.getaddrinfo(host, port, type=socket.SOCK_STREAM))
        except OSError as exc:
            box.append(exc)
    worker = threading.Thread(target=run, daemon=True)
    worker.start()
    worker.join(timeout)
    if not box or isinstance(box[0], Exception) or not box[0]:
        raise Blocked("dns_failed")
    return box[0]


def resolve_public(host, port):
    """Return a list of public IPs for host. Raise Blocked if any answer is non-public."""
    try:
        ipaddress.ip_address(host)
        addrs = [host]
    except ValueError:
        addrs = list(dict.fromkeys(i[4][0] for i in _lookup(host, port)))
    if not addrs:
        raise Blocked("dns_failed")
    if not all(is_public(a) for a in addrs):
        raise Blocked("private_target")
    return addrs


class _Pinned(http.client.HTTPConnection):
    def __init__(self, host, port, ip, timeout):
        super().__init__(host, port, timeout=timeout)
        self._ip = ip

    def connect(self):
        self.sock = socket.create_connection((self._ip, self.port), self.timeout)


class _PinnedTLS(http.client.HTTPSConnection):
    def __init__(self, host, port, ip, timeout, context):
        super().__init__(host, port, timeout=timeout, context=context)
        self._ip = ip

    def connect(self):
        raw = socket.create_connection((self._ip, self.port), self.timeout)
        self.sock = self._context.wrap_socket(raw, server_hostname=self.host)


def _hop(url, deadline):
    """One GET with a pinned, verified-public IP. Returns (status, headers, body_bytes, tls_info)."""
    parts = urlsplit(url)
    if parts.scheme not in ("https", "http") or not parts.hostname or parts.username is not None:
        raise Blocked("bad_redirect")
    host = parts.hostname.encode("idna").decode("ascii")
    port = parts.port or (443 if parts.scheme == "https" else 80)
    if port not in ALLOWED_PORTS:
        raise Blocked("nonstandard_port")
    left = deadline - time.monotonic()
    if left <= 0:
        raise Blocked("timeout")
    tls = {"valid": None}
    for ip in resolve_public(host, port)[:2]:
        remaining = deadline - time.monotonic()
        if remaining <= 0:
            raise Blocked("timeout")
        timeout = min(HOP_TIMEOUT, remaining)
        conn = None
        try:
            if parts.scheme == "https":
                conn = _PinnedTLS(host, port, ip, timeout, ssl.create_default_context())
            else:
                conn = _Pinned(host, port, ip, timeout)
            path = (parts.path or "/") + ("?" + parts.query if parts.query else "")
            conn.request("GET", path, headers={"Host": host,
                                                   "User-Agent": UA, "Accept": "text/html,*/*;q=0.5",
                                                   "Accept-Encoding": "identity", "Connection": "close"})
            cert = conn.sock.getpeercert() if parts.scheme == "https" else None
            resp = conn.getresponse()
            if cert:
                tls["valid"] = True
                tls["issuer"] = next((v for rdn in cert.get("issuer", ()) for k, v in rdn if k == "organizationName"), None)
                try:
                    nb = datetime.strptime(cert["notBefore"], "%b %d %H:%M:%S %Y %Z").replace(tzinfo=timezone.utc)
                    tls["age_days"] = (datetime.now(timezone.utc) - nb).days
                except (KeyError, ValueError):
                    pass
            ctype = (resp.getheader("Content-Type") or "").lower()
            body = bytearray()
            if (resp.status < 300 or resp.status >= 400) and (not ctype or "html" in ctype or "text/plain" in ctype):
                while len(body) < MAX_BYTES:
                    if time.monotonic() >= deadline:
                        raise Blocked("timeout")
                    chunk = resp.read1(min(16_384, MAX_BYTES - len(body)))
                    if not chunk:
                        break
                    body.extend(chunk)
            return resp.status, {"location": resp.getheader("Location"), "content-type": ctype}, bytes(body), tls
        except ssl.SSLCertVerificationError:
            raise Blocked("tls_invalid")
        except (OSError, http.client.HTTPException):
            continue
        finally:
            if conn:
                conn.close()
    raise Blocked("unreachable")


# ---------------------------------------------------------------- html analysis
class _Page(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.title, self._in_title, self._skip = "", False, 0
        self.text, self.forms, self.links = [], [], []
        self.refresh, self.hidden_iframes, self.scripts_obf = None, 0, 0
        self._form = None

    def handle_starttag(self, tag, attrs):
        a = {k: (v or "") for k, v in attrs}
        if tag == "title":
            self._in_title = True
        elif tag in ("script", "style", "noscript"):
            self._skip += 1
        elif tag == "form":
            self._form = {"action": a.get("action", ""), "method": a.get("method", "get").lower()}
            self.forms.append(self._form)
        elif tag == "a" and a.get("href"):
            self.links.append(a["href"])
        elif tag == "meta" and a.get("http-equiv", "").lower() == "refresh":
            m = re.search(r"url\s*=\s*['\"]?([^'\";]+)", a.get("content", ""), re.I)
            if m:
                self.refresh = m.group(1).strip()
        elif tag == "iframe":
            style = a.get("style", "").replace(" ", "").lower()
            if a.get("width") in ("0", "1") or a.get("height") in ("0", "1") or "display:none" in style or "visibility:hidden" in style:
                self.hidden_iframes += 1

    def handle_endtag(self, tag):
        if tag == "title":
            self._in_title = False
        elif tag in ("script", "style", "noscript") and self._skip:
            self._skip -= 1
        elif tag == "form":
            self._form = None

    def handle_data(self, data):
        if self._in_title:
            self.title += data
        elif not self._skip and data.strip():
            self.text.append(data.strip())


def _analyze_html(raw, base_url):
    html = raw.decode("utf-8", errors="replace")
    page = _Page()
    try:
        page.feed(html)
    except Exception:
        pass
    # Inputs: re-scan simply, so inputs outside <form> (JS-driven logins) are still seen.
    kinds, inputs = set(), re.findall(r"<input\b[^>]*>", html, re.I)
    has_password = False
    for tag in inputs:
        t = re.search(r"type\s*=\s*['\"]?(\w+)", tag, re.I)
        t = t.group(1).lower() if t else "text"
        if t == "password":
            has_password = True
            kinds.add("password")
        elif t in ("hidden", "submit", "button", "checkbox", "radio", "search"):
            continue
        elif SENSITIVE_FIELD.search(tag):
            kinds.add("otp" if re.search(r"otp|one.?time|verification|sms|auth.?code|인증", tag, re.I) else "financial_or_id")
    base_reg = registrable(urlsplit(base_url).hostname or "")
    cross = False
    for f in page.forms:
        act = urljoin(base_url, f["action"]) if f["action"] else base_url
        ah = urlsplit(act).hostname
        if f["method"] == "post" and ah and registrable(ah) != base_reg:
            cross = True
    text = " ".join(page.text)
    external = sum(1 for h in page.links if urlsplit(urljoin(base_url, h)).hostname and registrable(urlsplit(urljoin(base_url, h)).hostname) != base_reg)
    refresh = urljoin(base_url, page.refresh) if page.refresh else None
    js_redirect = re.search(r"(?:window\.|document\.)?location(?:\.href)?\s*=\s*['\"](https?://[^'\"]+)", html, re.I)
    obf = len(re.findall(r"eval\(|atob\(|unescape\(|fromCharCode", html))
    return {
        "title": re.sub(r"\s+", " ", page.title).strip()[:200],
        "text_excerpt": re.sub(r"\s+", " ", text)[:1200],
        "has_password_field": has_password,
        "asks_for": sorted(kinds),
        "form_posts_offsite": cross,
        "meta_refresh": refresh,
        "js_redirect": js_redirect.group(1) if js_redirect else None,
        "hidden_iframes": page.hidden_iframes,
        "obfuscated_scripts": obf,
        "link_count": len(page.links),
        "external_link_count": external,
        "login_language": bool(LOGIN_WORDS.search(text + " " + page.title)),
    }


# ---------------------------------------------------------------- host analysis
def _norm_lookalike(s):
    return s.lower().replace("0", "o").replace("1", "l").replace("3", "e").replace("5", "s").replace("rn", "m").replace("vv", "w")


def _edit_distance(a, b):
    prev = list(range(len(b) + 1))
    for i, ca in enumerate(a, 1):
        cur = [i]
        for j, cb in enumerate(b, 1):
            cur.append(min(prev[j] + 1, cur[-1] + 1, prev[j - 1] + (ca != cb)))
        prev = cur
    return prev[-1]


def brand_in_host(host):
    """Return brand keys that the host *imitates* (contains / near-matches the name) without being official."""
    reg = registrable(host)
    labels = re.split(r"[.\-]", host.lower())
    flat = _norm_lookalike(host.replace("-", "").replace(".", ""))
    hits = []
    for brand, official in BRANDS.items():
        if reg in official or any(host.lower() == o or host.lower().endswith("." + o) for o in official):
            continue
        near = any(_norm_lookalike(l) == brand or (len(brand) >= 5 and 0 < _edit_distance(_norm_lookalike(l), brand) <= 1) for l in labels)
        contains = len(brand) >= 5 and brand in flat
        if near or contains:
            hits.append(brand)
    return hits


def host_signals(parts, host):
    codes = []
    try:
        ipaddress.ip_address(host)
        codes.append("ip")
    except ValueError:
        pass
    if parts.username is not None:
        codes.append("userinfo")
    if parts.scheme == "http":
        codes.append("http")
    labels = host.lower().split(".")
    if any(l.startswith("xn--") for l in labels):
        codes.append("idn")
    if labels[-1] in RISKY_TLDS:
        codes.append("risky_tld")
    if len(labels) >= 5 or host.count("-") >= 3 or len(host) > 50:
        codes.append("odd_host_shape")
    if registrable(host) in SHORTENERS or host.lower() in SHORTENERS:
        codes.append("shortener")
    if parts.port is not None and parts.port not in ALLOWED_PORTS:
        codes.append("nonstandard_port")
    if host.lower() in HOSTS:
        codes.append("listed_host")
    if brand_in_host(host):
        codes.append("brand_lookalike_host")
    return codes


_age_cache = {}


def domain_age_days(host):
    """Registration age via RDAP (sends only the registrable domain). None when unknown."""
    dom = registrable(host)
    if dom in _age_cache:
        return _age_cache[dom]
    age = None
    if re.fullmatch(r"[a-z0-9.-]+", dom) and not dom.replace(".", "").isdigit() and os.environ.get("CYBERGUARD_RDAP", "1") == "1":
        try:
            with urlopen(Request("https://rdap.org/domain/" + quote(dom), headers={"Accept": "application/rdap+json", "User-Agent": UA}), timeout=4) as r:
                data = json.loads(r.read(300_000).decode("utf-8", "replace"))
            for ev in data.get("events", []):
                if ev.get("eventAction") == "registration":
                    reg = datetime.fromisoformat(ev["eventDate"].replace("Z", "+00:00"))
                    age = max(0, (datetime.now(timezone.utc) - reg).days)
        except Exception:
            age = None
    _age_cache[dom] = age
    return age


def reputation_lookup(url):
    """Optional live reputation services. Each needs its own free key in the environment."""
    out = {}
    key = os.environ.get("GSB_API_KEY")
    if key:
        try:
            body = json.dumps({"client": {"clientId": "cyberguard", "clientVersion": "1.0"}, "threatInfo": {
                "threatTypes": ["MALWARE", "SOCIAL_ENGINEERING", "UNWANTED_SOFTWARE"], "platformTypes": ["ANY_PLATFORM"],
                "threatEntryTypes": ["URL"], "threatEntries": [{"url": url}]}}).encode()
            req = Request("https://safebrowsing.googleapis.com/v4/threatMatches:find?key=" + quote(key), body,
                          {"Content-Type": "application/json"})
            with urlopen(req, timeout=4) as r:
                out["google_safe_browsing"] = bool(json.loads(r.read(100_000)).get("matches"))
        except Exception:
            pass
    key = os.environ.get("URLHAUS_AUTH_KEY")
    if key:
        try:
            req = Request("https://urlhaus-api.abuse.ch/v1/url/", ("url=" + quote(url, safe="")).encode(),
                          {"Auth-Key": key, "Content-Type": "application/x-www-form-urlencoded"})
            with urlopen(req, timeout=4) as r:
                out["urlhaus"] = json.loads(r.read(100_000)).get("query_status") == "ok"
        except Exception:
            pass
    return out


def brands_claimed(text):
    """Brands a piece of text names (used to compare what a message claims with where its link goes)."""
    low = text.lower()
    found = {b for b in BRANDS if len(b) >= 4 and re.search(r"(?<![a-z0-9])" + re.escape(b) + r"(?![a-z0-9])", low)}
    found.update(brand for word, brand in BRAND_TEXT.items() if word in low)
    return found


def is_official(host, brand):
    host = host.lower()
    return any(host == o or host.endswith("." + o) for o in BRANDS[brand])


# ---------------------------------------------------------------- scoring
WEIGHTS = {
    "listed_host": 100, "reputation_hit": 100, "prompt_injection_attempt": 40,
    "userinfo": 45, "ip": 40, "private_target": 40, "http": 0, "http_password_form": 35, "idn": 25,
    "brand_lookalike_host": 55, "brand_content_mismatch": 50,
    "password_form": 14, "sensitive_form": 30, "form_posts_offsite": 30,
    "new_domain": 45, "young_domain": 15, "shortener": 12, "long_redirect_chain": 14,
    "redirect_leaves_domain": 12, "meta_refresh_offsite": 20, "hidden_iframe": 15, "obfuscated_script": 12,
    "risky_tld": 10, "odd_host_shape": 10, "nonstandard_port": 20, "tls_invalid": 30,
    "login_language_unofficial": 20, "learned_pattern": 15,
    "money_lure": 25, "authority": 40, "asks_for_secret": 45, "message_brand_link_mismatch": 45,
    # Single words that real notices use too stay below the caution line (12) on their own.
    "urgency": 10, "secret": 10, "payment": 25, "prize": 15,
    "new_contact": 35, "distress_money": 30, "secrecy": 15, "advance_fee": 35, "callback_number": 40,
    "tech_support": 40, "mistaken_transfer": 40, "lure_link": 35, "delivery_lure": 30, "off_platform": 15,
    "account_threat": 25, "safe_pay_link": 40, "romance_lure": 25,
}
HARD = 40  # a single signal at or above this weight counts as hard evidence


def score(codes):
    s = sum(WEIGHTS.get(c, 0) for c in set(codes))
    hard = any(WEIGHTS.get(c, 0) >= HARD for c in codes)
    level = "high" if s >= 70 else "suspicious" if s >= 35 else "caution" if s >= 12 else "low"
    return {"score": min(s, 100), "level": level, "hard": hard}


# ---------------------------------------------------------------- main entry
_cache = OrderedDict()
_cache_lock = threading.Lock()


def inspect(raw_url, fetch=False):
    """Inspect locally unless fetch is enabled for page, RDAP and reputation lookups."""
    parts = urlsplit(raw_url)
    host = parts.hostname or ""
    try:
        ascii_host = host.encode("idna").decode("ascii").rstrip(".").lower()
        _ = parts.port
    except (UnicodeError, ValueError):
        raise ValueError("bad_url")
    if (parts.scheme not in ("http", "https") or not ascii_host or re.search(r"[\s\\\x00-\x1f\x7f]", raw_url)
            or len(ascii_host) > 253):
        raise ValueError("bad_url")
    try:
        ipaddress.ip_address(ascii_host)
    except ValueError:
        if not all(re.fullmatch(r"[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?", l) for l in ascii_host.split(".")):
            raise ValueError("bad_url")

    key = hashlib.sha256((raw_url + str(fetch)).encode()).hexdigest()
    with _cache_lock:
        if key in _cache and time.monotonic() - _cache[key][0] < 300:
            return _cache[key][1]

    codes = host_signals(parts, ascii_host)
    ev = {"input_url": raw_url, "host": ascii_host, "registrable": registrable(ascii_host), "fetched": False,
          "fetch_error": None if fetch else "disabled", "final_url": raw_url, "chain": [], "title": "", "text_excerpt": "",
          "asks_for": [], "domain_age_days": None, "tls": None, "reputation": {}}
    ev["page_reader"], ev["page_content"] = None, False
    brand_hits = brand_in_host(ascii_host)

    if fetch and "nonstandard_port" not in codes and "ip" not in codes and "userinfo" not in codes:
        acquired = FETCH_SLOTS.acquire(timeout=3)
        if not acquired:
            ev["fetch_error"] = "busy"
        else:
            try:
                url, page = raw_url, None
                rendered = page_reader.read(url, resolve_public)
                deadline = time.monotonic() + TOTAL_BUDGET
                for hop in range(MAX_HOPS + 1):
                    if rendered:
                        url, status, body = rendered
                        hdr, tls = {}, None
                    else:
                        status, hdr, body, tls = _hop(url, deadline)
                    ev["chain"].append({"url": url, "status": status})
                    ev["tls"] = tls
                    loc = hdr.get("location")
                    if 300 <= status < 400 and loc:
                        nxt = urljoin(url, loc)
                        np = urlsplit(nxt)
                        if np.scheme not in ("http", "https") or not np.hostname:
                            raise Blocked("bad_redirect")
                        url = nxt
                        continue
                    ev["fetched"], ev["final_url"] = True, url
                    if body:
                        page = _analyze_html(body, url)
                        if 200 <= status < 300 and (page["text_excerpt"].strip() or page["has_password_field"] or page["asks_for"]):
                            ev["page_reader"] = "firecrawl" if rendered else "static"
                            ev["page_content"] = True
                    if not ev["page_content"]:
                        ev["fetch_error"] = "no_page_content"
                    break
                else:
                    raise Blocked("too_many_redirects")
                if page:
                    ev.update(page)
            except Blocked as exc:
                ev["fetch_error"] = str(exc)
                if str(exc) == "private_target":
                    codes.append("private_target")
                if str(exc) == "tls_invalid":
                    codes.append("tls_invalid")
            except Exception:
                ev["fetch_error"] = "fetch_failed"
            finally:
                FETCH_SLOTS.release()
    elif fetch:
        ev["fetch_error"] = "skipped_unsafe_host"
        # Numeric or credential-bearing hosts are never fetched: we would rather warn than touch them.

    # ---- derive signals from what was observed
    final_host = (urlsplit(ev["final_url"]).hostname or ascii_host).lower()
    final_reg = registrable(final_host)
    if ev["chain"]:
        if len(ev["chain"]) >= 4:
            codes.append("long_redirect_chain")
        if final_reg != registrable(ascii_host):
            codes.append("redirect_leaves_domain")
            codes.extend(c for c in host_signals(urlsplit(ev["final_url"]), final_host) if c not in codes and c != "http")
            brand_hits = list(dict.fromkeys(brand_hits + brand_in_host(final_host)))
    tls = ev.get("tls") or {}
    if tls.get("valid") is False:
        codes.append("tls_invalid")
    if ev.get("has_password_field"):
        codes.append("password_form")
        if urlsplit(ev["final_url"]).scheme == "http":
            codes.append("http_password_form")
    if set(ev.get("asks_for", [])) - {"password"}:
        codes.append("sensitive_form")
    if ev.get("form_posts_offsite"):
        codes.append("form_posts_offsite")
    if ev.get("hidden_iframes"):
        codes.append("hidden_iframe")
    if ev.get("obfuscated_scripts", 0) >= 3:
        codes.append("obfuscated_script")
    mr = ev.get("meta_refresh") or ev.get("js_redirect")
    if mr and registrable(urlsplit(mr).hostname or final_host) != final_reg:
        codes.append("meta_refresh_offsite")
    # content claims a brand the domain is not allowed to speak for
    claimed = set()
    blob = (ev.get("title", "") + " " + ev.get("text_excerpt", "")).lower()
    for brand, official in BRANDS.items():
        if len(brand) >= 4 and re.search(r"\b" + re.escape(brand) + r"\b", blob):
            claimed.add(brand)
    for word, brand in BRAND_TEXT.items():
        if word in blob:
            claimed.add(brand)
    mismatch = [b for b in claimed if not any(final_host == o or final_host.endswith("." + o) for o in BRANDS[b])]
    ev["brand_claims"], ev["brand_mismatch"] = sorted(claimed), sorted(mismatch)
    if mismatch and (ev.get("has_password_field") or ev.get("asks_for") or ev.get("login_language")):
        codes.append("brand_content_mismatch")
    if ev.get("login_language") and not mismatch and ev.get("fetched") and ("risky_tld" in codes or "odd_host_shape" in codes):
        codes.append("login_language_unofficial")
    if fetch and "ip" not in codes:
        age = domain_age_days(final_host)
        ev["domain_age_days"] = age
        if age is not None and age < 180:
            codes.append("new_domain" if age < 30 else "young_domain")
    if fetch:
        ev["reputation"] = reputation_lookup(raw_url)
        if any(ev["reputation"].values()):
            codes.append("reputation_hit")
    ev["brand_lookalike"] = brand_hits
    ev["signals"] = list(dict.fromkeys(codes))
    ev.update(score(ev["signals"]))
    with _cache_lock:
        _cache[key] = (time.monotonic(), ev)
        while len(_cache) > 256:
            _cache.popitem(last=False)
    return ev
