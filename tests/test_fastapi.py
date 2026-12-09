import asyncio
import unittest

from main import app


async def request_asgi(path):
    sent = []
    incoming = [{"type": "http.request", "body": b"", "more_body": False}]

    async def receive():
        if incoming:
            return incoming.pop(0)
        await asyncio.Future()

    async def send(message):
        sent.append(message)

    scope = {
        "type": "http",
        "asgi": {"version": "3.0", "spec_version": "2.3"},
        "http_version": "1.1",
        "method": "GET",
        "scheme": "http",
        "path": path,
        "raw_path": path.encode("ascii"),
        "query_string": b"",
        "headers": [(b"host", b"testserver")],
        "client": ("127.0.0.1", 12345),
        "server": ("127.0.0.1", 8765),
    }
    await app(scope, receive, send)
    start = next(message for message in sent if message["type"] == "http.response.start")
    body = b"".join(message.get("body", b"") for message in sent if message["type"] == "http.response.body")
    return start, body


class FastApiAssetTests(unittest.TestCase):
    def test_simulator_asset_is_served_and_backend_sources_remain_hidden(self):
        start, body = asyncio.run(request_asgi("/simulator.js"))
        self.assertEqual(start["status"], 200)
        self.assertIn(b"javascript", dict(start["headers"])[b"content-type"])
        self.assertIn(b"CYBERGUARD_SIMULATOR", body)

        hidden, _ = asyncio.run(request_asgi("/engine.py"))
        self.assertEqual(hidden["status"], 404)


if __name__ == "__main__":
    unittest.main()
