"""Speech-to-text for the microphone button, through ElevenLabs Scribe.

The browser records a short clip and sends it here; the clip is forwarded to ElevenLabs once,
transcribed, and never stored by this app.
"""
import base64
import binascii
import json
import os
import uuid
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

ENDPOINT = "https://api.elevenlabs.io/v1/speech-to-text"
DEFAULT_MODEL = "scribe_v2"
MAX_AUDIO = 1_500_000  # bytes: about a minute of compressed browser audio
TYPES = {"audio/webm": "webm", "audio/ogg": "ogg", "audio/mp4": "m4a", "audio/mpeg": "mp3", "audio/wav": "wav"}


def _key():
    return os.environ.get("ELEVENLABS_API_KEY", "").strip().strip("\"'")


def enabled():
    return bool(_key()) and os.environ.get("CYBERGUARD_STT", "elevenlabs").strip().lower() == "elevenlabs"


def _multipart(fields, filename, mime, data):
    boundary = uuid.uuid4().hex
    body = bytearray()
    for name, value in fields.items():
        body += ("--%s\r\nContent-Disposition: form-data; name=\"%s\"\r\n\r\n%s\r\n" % (boundary, name, value)).encode()
    body += ("--%s\r\nContent-Disposition: form-data; name=\"file\"; filename=\"%s\"\r\nContent-Type: %s\r\n\r\n"
             % (boundary, filename, mime)).encode() + data + b"\r\n"
    body += ("--%s--\r\n" % boundary).encode()
    return bytes(body), "multipart/form-data; boundary=" + boundary


def transcribe(payload):
    """payload: {"audio": base64 string, "mime": "audio/webm", "language": "en"|"ko"} -> text.

    Raises ValueError for bad input and RuntimeError when the service is unavailable."""
    if not isinstance(payload, dict):
        raise ValueError("JSON object required.")
    if not enabled():
        raise RuntimeError("Speech-to-text is not configured.")
    mime = str(payload.get("mime") or "audio/webm").split(";")[0].strip().lower()
    if mime not in TYPES:
        raise ValueError("Unsupported audio type.")
    try:
        audio = base64.b64decode(str(payload.get("audio") or ""), validate=True)
    except (binascii.Error, ValueError):
        raise ValueError("audio must be base64.")
    if not 1_000 <= len(audio) <= MAX_AUDIO:
        raise ValueError("Recording is empty or too long.")
    fields = {"model_id": os.environ.get("ELEVENLABS_STT_MODEL", DEFAULT_MODEL).strip() or DEFAULT_MODEL,
              "tag_audio_events": "false"}
    # The visitor's selected language is a hint, not a lock: Scribe still detects a switch to the other one.
    if payload.get("language") in ("en", "ko"):
        fields["language_code"] = payload["language"]
    body, content_type = _multipart(fields, "speech." + TYPES[mime], mime, audio)
    request = Request(ENDPOINT, body, {"xi-api-key": _key(), "Content-Type": content_type,
                                       "User-Agent": "cyberguard-booth/1.0"})
    try:
        with urlopen(request, timeout=30) as response:
            data = json.loads(response.read(200_000).decode("utf-8", "replace"))
    except HTTPError as exc:
        raise RuntimeError("Speech-to-text failed (%d)." % exc.code) from exc
    except (URLError, TimeoutError, OSError, ValueError) as exc:
        raise RuntimeError("Speech-to-text service unreachable.") from exc
    text = " ".join(str(data.get("text") or "").split())
    return text[:4000]
