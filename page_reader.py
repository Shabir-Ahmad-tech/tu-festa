"""Read-only Firecrawl adapter. Returned markup is data for the local parser."""
import ipaddress
import json
import os
import re
import ssl
import threading
from urllib.parse import urlsplit
from urllib.request import HTTPRedirectHandler, HTTPSHandler, Request, build_opener


_slots = threading.BoundedSemaphore(2)
_endpoint = "https://api.firecrawl.dev/v2/scrape"
_path = re.compile(r"^/[a-zA-Z0-9._~/-]{0,200}$")
_private = re.compile(r"reset|password|recover|invite|magic|token|session|oauth|callback|auth|account|unsubscribe|confirm", re.I)


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def eligible(url):
    try:
        p = urlsplit(url)
        host = p.hostname or ""
        try:
            ipaddress.ip_address(host)
            return False
        except ValueError:
            pass
        return (p.scheme == "https" and p.port in (None, 443) and "." in host
                and not (p.query or p.fragment or p.username is not None or p.password is not None)
                and not host.rstrip(".").endswith((".localhost", ".local", ".test", ".example", ".invalid", ".internal", ".onion"))
                and bool(_path.fullmatch(p.path or "/")) and not _private.search(p.path)
                and all(len(segment) <= 48 for segment in p.path.split("/")))
    except ValueError:
        return False


def read(url, validate_host):
    """Return (final URL, status, HTML bytes), or None when rendering is unavailable."""
    key = os.environ.get("FIRECRAWL_API_KEY")
    if not key or not eligible(url) or not _slots.acquire(blocking=False):
        return None
    try:
        validate_host(urlsplit(url).hostname, 443)
        request = Request(_endpoint, json.dumps({
            "url": url, "formats": ["html"], "onlyMainContent": False,
            "timeout": 6500, "proxy": "basic", "storeInCache": False, "parsers": [],
        }).encode("utf-8"), {"Content-Type": "application/json", "Authorization": "Bearer " + key})
        opener = build_opener(NoRedirect(), HTTPSHandler(context=ssl.create_default_context()))
        with opener.open(request, timeout=8) as response:
            result = json.loads(response.read(1_500_000).decode("utf-8"))
        data = result["data"]
        metadata = data["metadata"]
        end = metadata.get("url")
        status = metadata.get("statusCode")
        html = data.get("html")
        if not result.get("success") or not end or not eligible(end) or not isinstance(status, int):
            return None
        if not 200 <= status < 300 or not isinstance(html, str) or not html.strip():
            return None
        validate_host(urlsplit(end).hostname, 443)
        return end, status, html.encode("utf-8")[:400_000]
    except (OSError, ValueError, KeyError, AttributeError, TypeError):
        return None
    finally:
        _slots.release()
