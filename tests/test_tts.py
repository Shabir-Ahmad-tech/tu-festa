import os
import unittest
from unittest.mock import patch

import tts


class ElevenLabs(unittest.TestCase):
    def env(self, **values):
        clean = {k: "" for k in ("CYBERGUARD_TTS", "ELEVENLABS_API_KEY", "ELEVENLABS_VOICE_ID",
                                 "ELEVENLABS_VOICE_ID_KO", "ELEVENLABS_VOICE_ID_EN", "ELEVENLABS_MODEL")}
        clean.update(values)
        return patch.dict(os.environ, clean)

    def test_key_selects_elevenlabs_automatically(self):
        with self.env(ELEVENLABS_API_KEY="k"):
            self.assertEqual(tts.provider(), "elevenlabs")
            self.assertTrue(tts.enabled())

    def test_request_shape_and_korean_voice(self):
        with self.env(ELEVENLABS_API_KEY="secret", ELEVENLABS_VOICE_ID_KO="ko-voice"), \
             patch.object(tts, "_post_audio", return_value=(b"mp3", "audio/mpeg")) as post:
            self.assertEqual(tts.synthesize("  안녕하세요  ", "ko"), (b"mp3", "audio/mpeg"))
        url, headers, payload, _ = post.call_args.args
        self.assertTrue(url.startswith("https://api.elevenlabs.io/v1/text-to-speech/ko-voice?"))
        self.assertEqual(headers["xi-api-key"], "secret")
        self.assertEqual(payload["text"], "안녕하세요")
        self.assertEqual(payload["model_id"], "eleven_flash_v2_5")
        self.assertEqual(payload["language_code"], "ko")

    def test_missing_key_reports_unavailable(self):
        with self.env(CYBERGUARD_TTS="elevenlabs"):
            self.assertFalse(tts.enabled())
            with self.assertRaises(RuntimeError):
                tts.synthesize("hello")


if __name__ == "__main__":
    unittest.main()
