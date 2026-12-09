import re
import json
import threading
import unittest
from http.client import HTTPConnection
from http.server import HTTPServer
from server import Handler
from reputation import HOSTS


class ApiTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.server = HTTPServer(("127.0.0.1", 0), Handler)
        cls.worker = threading.Thread(target=cls.server.serve_forever)
        cls.worker.start()

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.worker.join()
        cls.server.server_close()

    def request(self, route, body=None, media="application/json"):
        conn = HTTPConnection("127.0.0.1", self.server.server_port, timeout=3)
        try:
            conn.request("GET" if body is None else "POST", route, body, {"Content-Type": media})
            result = conn.getresponse()
            return result.status, result.read()
        finally:
            conn.close()

    def check(self, route, payload):
        code, raw = self.request("/api/v1/" + route, json.dumps(payload).encode())
        self.assertEqual(code, 200)
        return json.loads(raw)

    def test_frontend_and_health(self):
        for path in ("/", "/app.js", "/simulator.js", "/style.css", "/join", "/join.js", "/qrcode.js", "/api/v1/health"):
            self.assertEqual(self.request(path)[0], 200)
        self.assertEqual(self.request("/engine.py")[0], 404)
        status, raw = self.request("/api/v1/health")
        self.assertEqual(status, 200)
        health = json.loads(raw)
        from llm import provider, configured_model
        self.assertEqual(health["provider"], provider())
        self.assertEqual(health["model"], configured_model())

    def test_online_is_optional_and_off_by_default_in_schema(self):
        code, raw = self.request("/openapi.json")
        self.assertEqual(code, 200)
        paths = json.loads(raw)["paths"]
        for route in ("checks/url", "checks/message", "assistant"):
            schema = paths["/api/v1/" + route]["post"]["requestBody"]["content"]["application/json"]["schema"]
            self.assertNotIn("online", schema["required"])
            self.assertEqual(schema["properties"]["online"]["type"], "boolean")
            self.assertIs(schema["properties"]["online"]["default"], False)

    def test_checkers(self):
        result = self.check("checks/message", {"text":"긴급 재배송비", "language":"ko"})
        self.assertEqual({x["code"] for x in result["indicators"]}, {"urgency","payment"})
        self.assertEqual(self.check("checks/message", {"text":"Club meets Monday"})["assessment"], "inconclusive")
        result = self.check("checks/url", {"text":"http://127.0.0.1/"})
        self.assertEqual({x["code"] for x in result["indicators"]}, {"ip","http"})
        self.assertIn("answer", self.check("assistant", {"text":"I clicked a link"}))

    def test_learned_signal_and_grounded_answer(self):
        novel = "Confirm your identity to unlock access"
        message = self.check("checks/message", {"text": novel})
        self.assertEqual(message["classifier"]["signal"], "review")
        self.assertIn("learned_pattern", [f["code"] for f in message["indicators"]])
        answer = self.check("assistant", {"text": novel})
        self.assertEqual(answer["indicators"], message["indicators"])
        self.assertIn("transaction", self.check("assistant", {"text":"I already paid"})["answer"])
        ordinary = self.check("checks/message", {"text":"The seminar meets in the library"})
        self.assertEqual(ordinary["assessment"], "inconclusive")

    def test_reputation_and_embedded_links(self):
        # Parse a listed host locally. These calls go only to the loopback API.
        listed = next(host for host in sorted(HOSTS) if re.fullmatch(r"[a-z0-9]+\.[a-z]{2,}", host))
        for route, text in (("checks/url", "https://"+listed+"/"), ("checks/message", "See https://"+listed+"/")):
            result = self.check(route, {"text": text})
            self.assertIn("listed_host", [f["code"] for f in result["indicators"]])
        unknown = self.check("checks/url", {"text":"https://festival.example.invalid/"})
        self.assertEqual(unknown["assessment"], "inconclusive")

    def test_validation(self):
        url = "/api/v1/checks/url"
        for payload in ({}, [], {"text":"file:///example"}, {"text":"https://a b"}, {"text":" "}, {"text":"x"*4001}):
            self.assertEqual(self.request(url, json.dumps(payload).encode())[0], 422)
        self.assertEqual(self.request(url,b"{")[0], 422)
        self.assertEqual(self.request(url,b"x","text/plain")[0], 415)
        self.assertEqual(self.request(url,b"x"*20001)[0], 413)


if __name__ == "__main__":
    unittest.main()
