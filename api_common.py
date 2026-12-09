import gzip
import hashlib
import json
import mimetypes
import os
import re
import threading
import time
from collections import OrderedDict
from pathlib import Path

from engine import process, FETCH
import llm
import stt
import tts

ROOT = Path(__file__).resolve().parent
ASSETS = {
    "": "static/index.html",
    "app.js": "static/app.js",
    "boot.js": "static/boot.js",
    "simulator.js": "static/simulator.js",
    "style.css": "static/style.css",
    "logo.png": "static/logo.png",
    "SVG.svg": "static/SVG.svg",
    "phishing-feed.json": "data/phishing-feed.json",
    "join": "static/join.html",
    "join.js": "static/join.js",
    "qrcode.js": "static/qrcode.js",
}
ROUTES = ("checks/url", "checks/message", "assistant")
LIMIT = 20000
STT_LIMIT = 2_100_000  # base64 audio for the microphone button
NO_STORE = "no-store"  # API answers: never cached
HEADERS = {
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "Content-Security-Policy": "default-src 'self'; img-src 'self' data:; media-src 'self' blob:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'",
}
_assets = {}
_REF = re.compile(rb'((?:src|href)=")/([\w.-]+)(")')


def _asset(name):
    """Load a static file once (reloaded when it changes on disk), with a content hash and a gzip copy."""
    rel = ASSETS[name]
    file = ROOT / rel
    stamp = file.stat().st_mtime_ns
    hit = _assets.get(name)
    if hit and hit["stamp"] == stamp:
        return hit
    body = file.read_bytes()
    mime = mimetypes.guess_type(rel)[0] or "application/octet-stream"
    if rel.endswith(".js"):
        mime = "text/javascript"
    textual = mime.startswith("text/") or mime in ("application/json", "image/svg+xml")
    hit = {"stamp": stamp, "body": body, "version": hashlib.sha256(body).hexdigest()[:10],
           "mime": mime + ("; charset=utf-8" if textual else ""),
           "gzip": gzip.compress(body, 6, mtime=0) if textual and len(body) > 1024 else None}
    _assets[name] = hit
    return hit


def _versioned_html(body):
    # /app.js -> /app.js?v=<hash>: the page always names the current files, so they can be cached for a year.
    def tag(match):
        dep = match.group(2).decode()
        if dep not in ASSETS or ASSETS[dep].endswith(".html"):
            return match.group(0)
        return match.group(1) + ("/%s?v=%s" % (dep, _asset(dep)["version"])).encode() + match.group(3)
    return _REF.sub(tag, body)


def asset_response(name, query="", accept_encoding=""):
    """Static file for the frontend -> (body, headers), or None for an unknown path."""
    if name not in ASSETS:
        return None
    hit = _asset(name)
    if ASSETS[name].endswith(".html"):
        body = _versioned_html(hit["body"])
        packed = gzip.compress(body, 6, mtime=0) if "gzip" in accept_encoding else None
        cache = "public, max-age=0, must-revalidate"  # the page itself is always checked, so updates show at once
    else:
        body, packed = hit["body"], hit["gzip"] if "gzip" in accept_encoding else None
        fresh = ("v=" + hit["version"]) in query
        cache = "public, max-age=31536000, immutable" if fresh else "public, max-age=300"
    headers = {"Content-Type": hit["mime"], "Cache-Control": cache, "Vary": "Accept-Encoding"}
    if packed is not None:
        body = packed
        headers["Content-Encoding"] = "gzip"
    return body, headers


clients = OrderedDict()
lock = threading.Lock()


def allowed(client):
    minute = int(time.monotonic() // 60)
    with lock:
        key, count = clients.pop(client, (minute, 0))
        count = count + 1 if key == minute else 1
        clients[client] = (minute, count)
        if len(clients) > 2048:
            clients.popitem(last=False)
        return count <= 90


def evaluate(route, raw):
    try:
        payload = json.loads(raw.decode("utf-8"))
        result = process(route, payload)
        analysis = result["analysis"]
        if payload.get("require_ai") is True and analysis["mode"] != "ai":
            return 503, {"error": "Live AI review unavailable.", "reason": analysis["offline_reason"],
                         "evidence": result.get("evidence", [])}
        return 200, result
    except (ValueError, RecursionError) as exc:
        return 422, {"error": str(exc) if type(exc) is ValueError else "Invalid JSON."}


def evaluate_tts(raw):
    try:
        payload = json.loads(raw.decode("utf-8"))
        if not isinstance(payload, dict):
            raise ValueError("JSON object required.")
        audio, mime = tts.synthesize(payload.get("text", ""), payload.get("language", "en"))
        return 200, audio, mime
    except ValueError as exc:
        return 422, {"error": str(exc)}, "application/json"
    except RuntimeError as exc:
        return 503, {"error": str(exc)}, "application/json"


def evaluate_stt(raw):
    try:
        return 200, {"text": stt.transcribe(json.loads(raw.decode("utf-8")))}
    except (ValueError, RecursionError) as exc:
        return 422, {"error": str(exc) if type(exc) is ValueError else "Invalid JSON."}
    except RuntimeError as exc:
        return 503, {"error": str(exc)}


def status():
    return {"status": "ok", "ai": llm.enabled(), "provider": llm.provider(),
            "model": llm.configured_model(), "backups": llm.providers()[1:], "link_scan": FETCH,
            "remote_rendering": FETCH and bool(os.environ.get("FIRECRAWL_API_KEY")),
            "tts": tts.enabled(), "tts_provider": tts.provider(), "stt": stt.enabled()}
