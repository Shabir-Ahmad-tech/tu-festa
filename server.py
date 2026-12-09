"""Festival booth launcher with optional shared-Wi-Fi access."""
import argparse
import errno
import json
import socket
import webbrowser
from socketserver import ThreadingMixIn
from http.server import BaseHTTPRequestHandler, HTTPServer
from urllib.parse import urlsplit

from api_common import NO_STORE, HEADERS, asset_response, LIMIT, STT_LIMIT, ROUTES, allowed, evaluate, evaluate_stt, evaluate_tts, status
from api_schema import document


class BoothServer(ThreadingMixIn, HTTPServer):
    daemon_threads = True
    allow_reuse_address = False
    request_queue_size = 64


class Handler(BaseHTTPRequestHandler):
    def setup(self):
        super().setup()
        self.connection.settimeout(30)

    def log_message(self, *args):
        pass

    def reply(self, code, body, mime="application/json", extra=None):
        if mime == "application/json" and not isinstance(body, (bytes, bytearray)):
            body = json.dumps(body, ensure_ascii=False).encode("utf-8")
        elif isinstance(body, (bytes, bytearray)):
            pass  # already bytes
        else:
            body = str(body).encode("utf-8")
        self.send_response(code)
        for k, v in HEADERS.items():
            self.send_header(k, v)
        if extra:
            for k, v in extra.items():
                self.send_header(k, v)
        else:
            content_type = mime if (";" in mime or mime.startswith("audio/")) else mime + "; charset=utf-8"
            self.send_header("Content-Type", content_type)
            self.send_header("Cache-Control", NO_STORE)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        parts = urlsplit(self.path)
        path = parts.path
        if path == "/openapi.json":
            return self.reply(200, document(ROUTES))
        if path == "/api/v1/health":
            return self.reply(200, status())
        found = asset_response(path[1:], parts.query, self.headers.get("Accept-Encoding", ""))
        if found:
            return self.reply(200, found[0], extra=found[1])
        self.reply(404, {"error": "Unknown path"})

    def do_POST(self):
        if self.path not in ("/api/v1/tts", "/api/v1/stt") and self.path not in ["/api/v1/" + r for r in ROUTES]:
            return self.reply(404, {"error": "Unknown route"})
        if self.headers.get_content_type() != "application/json":
            return self.reply(415, {"error": "Send application/json"})
        try:
            length = int(self.headers["Content-Length"])
        except (ValueError, TypeError):
            return self.reply(411, {"error": "Content-Length required"})
        if not 0 <= length <= (STT_LIMIT if self.path == "/api/v1/stt" else LIMIT):
            return self.reply(413, {"error": "Request too large"})
        if not allowed(self.client_address[0]):
            return self.reply(429, {"error": "Please try again in a minute"})
        raw = self.rfile.read(length)
        if self.path == "/api/v1/stt":
            return self.reply(*evaluate_stt(raw))
        if self.path == "/api/v1/tts":
            code, body, mime = evaluate_tts(raw)
            return self.reply(code, body, mime)
        self.reply(*evaluate(self.path[len("/api/v1/"):], raw))


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--lan", action="store_true", help="Allow devices on the festival Wi-Fi to connect")
    parser.add_argument("--port", type=int, default=8765)
    parser.add_argument("--kiosk", action="store_true", help="Print the booth URL with automatic visitor reset (?kiosk)")
    parser.add_argument("--open-browser", action="store_true", help="Open CYBERGUARD in the default browser")
    args = parser.parse_args()
    host = "0.0.0.0" if args.lan else "127.0.0.1"
    try:
        booth = BoothServer((host, args.port), Handler)
    except OSError as exc:
        if not args.open_browser or exc.errno != errno.EADDRINUSE and getattr(exc, "winerror", None) != 10048:
            raise
        booth = BoothServer((host, 0), Handler)
    with booth as server:
        url = "http://127.0.0.1:{}/{}".format(server.server_port, "?kiosk" if args.kiosk else "")
        print("CYBERGUARD  {}".format(url), flush=True)
        if args.lan:
            try:
                addresses = socket.gethostbyname_ex(socket.gethostname())[2]
            except OSError:
                addresses = []
            for address in sorted(set(addresses)):
                if not address.startswith("127."):
                    print("Booth QR  http://{}:{}/join".format(address, server.server_port), flush=True)
        if args.open_browser:
            webbrowser.open(url, new=2)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
