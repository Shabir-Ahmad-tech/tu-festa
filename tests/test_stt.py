import base64
import json
import os
import unittest
from unittest.mock import patch

import stt
from api_common import evaluate_stt


class FakeResponse:
    def __init__(self, data):
        self.data = data

    def read(self, n=-1):
        return json.dumps(self.data).encode()

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        return False


class SpeechToText(unittest.TestCase):
    def setUp(self):
        p = patch.dict(os.environ, {"ELEVENLABS_API_KEY": "secret", "CYBERGUARD_STT": "elevenlabs", "ELEVENLABS_STT_MODEL": ""})
        p.start()
        self.addCleanup(p.stop)
        self.audio = base64.b64encode(b"\x1a\x45\xdf\xa3" + b"0" * 4000).decode()

    def test_sends_multipart_with_model_language_and_key(self):
        with patch.object(stt, "urlopen", return_value=FakeResponse({"text": "  안녕하세요   여러분 "})) as call:
            text = stt.transcribe({"audio": self.audio, "mime": "audio/webm;codecs=opus", "language": "ko"})
        self.assertEqual(text, "안녕하세요 여러분")
        request = call.call_args.args[0]
        self.assertEqual(request.full_url, stt.ENDPOINT)
        self.assertEqual(request.get_header("Xi-api-key"), "secret")
        self.assertIn(b'name="model_id"\r\n\r\nscribe_v2', request.data)
        self.assertIn(b'name="language_code"\r\n\r\nko', request.data)
        self.assertIn(b'filename="speech.webm"', request.data)

    def test_rejects_bad_input(self):
        for payload in ({"audio": "not base64!!"}, {"audio": self.audio, "mime": "video/mp4"},
                        {"audio": base64.b64encode(b"tiny").decode()}, []):
            code, body = evaluate_stt(json.dumps(payload).encode())
            self.assertEqual(code, 422, payload)

    def test_unconfigured_or_failing_service_is_503(self):
        with patch.dict(os.environ, {"ELEVENLABS_API_KEY": ""}):
            code, _ = evaluate_stt(json.dumps({"audio": self.audio}).encode())
        self.assertEqual(code, 503)
        with patch.object(stt, "urlopen", side_effect=OSError("down")):
            code, body = evaluate_stt(json.dumps({"audio": self.audio}).encode())
        self.assertEqual((code, body["error"]), (503, "Speech-to-text service unreachable."))


if __name__ == "__main__":
    unittest.main()
