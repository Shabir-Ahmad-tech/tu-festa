import json
import os
import threading
import time
from collections import OrderedDict
from pathlib import Path

from engine import process, FETCH
import llm

ROOT = Path(__file__).resolve().parent
ASSETS = {"": "index.html", "app.js": "app.js", "style.css": "style.css", "phishing-feed.json": "phishing-feed.json"}
ASSETS.update({"join": "join.html", "join.js": "join.js", "qrcode.js": "qrcode.js"})
ASSETS.update({"game": "game.html", "game.js": "game.js", "game-scenarios.js": "game-scenarios.js"})
ASSETS.update({"password-checkup": "index.html", "password-checkup.js": "password-checkup.js"})
ROUTES = ("checks/url", "checks/message", "assistant")
LIMIT = 20000
HEADERS = {
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "Content-Security-Policy": "default-src 'self'; img-src 'self' data:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'",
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


def status():
    return {"status": "ok", "ai": llm.enabled(), "provider": llm.provider(),
            "model": llm.configured_model(), "link_scan": FETCH,
            "remote_rendering": FETCH and bool(os.environ.get("FIRECRAWL_API_KEY"))}
