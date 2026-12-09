import json
import os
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
HEADERS = {
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "Content-Security-Policy": "default-src 'self'; img-src 'self' data:; media-src 'self' blob:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'",
}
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
