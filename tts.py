"""Optional neural TTS adapter supporting ElevenLabs, OpenRouter free TTS, Fish Audio, Kokoro, and Edge TTS."""
import asyncio
import json
import os
from urllib.error import HTTPError, URLError
from urllib.parse import quote
from urllib.request import Request, urlopen

try:
    import edge_tts
except ImportError:
    edge_tts = None

OPENROUTER_TTS_MODELS = (
    "fish-audio/s3-pro:free",
    "deepgram/flux-tts:free",
    "heygen/heygen-voice-1-turbo:free",
)
# ElevenLabs premade voice "George" (warm, clear narrator); override with ELEVENLABS_VOICE_ID.
ELEVENLABS_DEFAULT_VOICE = "JBFqnCBsd6RMkjVDRZzb"
# Flash v2.5: lowest latency, speaks English and Korean, and costs fewer credits per character.
ELEVENLABS_DEFAULT_MODEL = "eleven_flash_v2_5"


def provider():
    value = os.environ.get("CYBERGUARD_TTS", "").strip().lower()
    if value in ("elevenlabs", "openrouter", "edge", "kokoro", "fish"):
        return value
    if os.environ.get("ELEVENLABS_API_KEY"):
        return "elevenlabs"
    if os.environ.get("OPENROUTER_API_KEY"):
        return "openrouter"
    if os.environ.get("FISH_AUDIO_API_KEY") or os.environ.get("FISH_AUDIO_URL"):
        return "fish"
    if os.environ.get("KOKORO_URL"):
        return "kokoro"
    if edge_tts is not None:
        return "edge"
    return None


def enabled():
    prov = provider()
    if prov == "elevenlabs":
        return bool(os.environ.get("ELEVENLABS_API_KEY", "").strip())
    if prov == "openrouter":
        return bool(os.environ.get("OPENROUTER_API_KEY", "").strip())
    if prov == "edge":
        return edge_tts is not None
    if prov == "fish":
        return bool(os.environ.get("FISH_AUDIO_API_KEY") or os.environ.get("FISH_AUDIO_URL"))
    if prov == "kokoro":
        return True
    return False


def synthesize(text, language="en"):
    """Return (audio_bytes, content_type) from the configured TTS provider."""
    clean = " ".join(str(text or "").split())[:1000]
    if not clean:
        raise ValueError("text is required.")
    prov = provider()
    if not prov:
        raise RuntimeError("TTS is not configured.")

    if prov == "elevenlabs":
        key = os.environ.get("ELEVENLABS_API_KEY", "").strip()
        if not key:
            raise RuntimeError("ELEVENLABS_API_KEY is missing.")
        lang = "ko" if language == "ko" else "en"
        voice = (os.environ.get("ELEVENLABS_VOICE_ID_KO") if lang == "ko" else os.environ.get("ELEVENLABS_VOICE_ID_EN")) \
            or os.environ.get("ELEVENLABS_VOICE_ID") or ELEVENLABS_DEFAULT_VOICE
        model = os.environ.get("ELEVENLABS_MODEL", ELEVENLABS_DEFAULT_MODEL).strip() or ELEVENLABS_DEFAULT_MODEL
        payload = {"text": clean, "model_id": model,
                   "voice_settings": {"stability": 0.5, "similarity_boost": 0.75}}
        if "v2_5" in model:  # only the v2.5 models accept a language hint
            payload["language_code"] = lang
        url = ("https://api.elevenlabs.io/v1/text-to-speech/" + quote(voice, safe="")
               + "?output_format=mp3_44100_128")
        headers = {"xi-api-key": key, "Content-Type": "application/json", "Accept": "audio/mpeg"}
        return _post_audio(url, headers, payload, "audio/mpeg")

    if prov == "openrouter":
        key = os.environ.get("OPENROUTER_API_KEY", "").strip()
        if not key:
            raise RuntimeError("OPENROUTER_API_KEY is missing.")
        override = os.environ.get("CYBERGUARD_OPENROUTER_TTS_MODEL", "").strip()
        models = (override,) if override else OPENROUTER_TTS_MODELS
        headers = {"Authorization": "Bearer " + key, "Content-Type": "application/json"}
        last_err = None
        for model in models:
            payload = {"model": model, "input": clean, "response_format": "mp3"}
            if model == "fish-audio/s3-pro:free":
                payload["provider"] = {"only": ["fish-audio"]}
            try:
                return _post_audio("https://openrouter.ai/api/v1/audio/speech", headers, payload, "audio/mpeg")
            except RuntimeError as exc:
                last_err = exc
        raise last_err or RuntimeError("OpenRouter TTS failed.")

    if prov == "edge":
        if edge_tts is None:
            raise RuntimeError("edge-tts is not installed.")
        voice = os.environ.get("EDGE_TTS_VOICE_KO", "ko-KR-InJoonNeural") if language == "ko" else os.environ.get("EDGE_TTS_VOICE_EN", "en-US-AndrewNeural")
        return _edge_synthesize(clean, voice), "audio/mpeg"

    if prov == "kokoro":
        base = os.environ.get("KOKORO_URL", "http://127.0.0.1:8880").rstrip("/")
        url = base if base.endswith("/audio/speech") else base + "/v1/audio/speech"
        voice = os.environ.get("KOKORO_VOICE", "am_adam")
        model = os.environ.get("KOKORO_MODEL", "kokoro")
        payload = {"model": model, "input": clean, "voice": voice, "response_format": "mp3"}
        headers = {"Content-Type": "application/json"}
        return _post_audio(url, headers, payload, "audio/mpeg")

    if prov == "fish":
        base = os.environ.get("FISH_AUDIO_URL", "").strip().rstrip("/")
        url = (base + "/v1/tts") if base else "https://api.fish.audio/v1/tts"
        headers = {"Content-Type": "application/json"}
        key = os.environ.get("FISH_AUDIO_API_KEY", "").strip()
        if key:
            headers["Authorization"] = "Bearer " + key
        payload = {"text": clean, "format": "mp3"}
        ref_id = os.environ.get("FISH_AUDIO_REFERENCE_ID", "").strip()
        if ref_id:
            payload["reference_id"] = ref_id
        return _post_audio(url, headers, payload, "audio/mpeg")

    raise RuntimeError("Unsupported TTS provider.")


def _edge_synthesize(text, voice):
    async def _run():
        communicate = edge_tts.Communicate(text, voice)
        chunks = bytearray()
        async for chunk in communicate.stream():
            if chunk.get("type") == "audio":
                chunks.extend(chunk["data"])
        return bytes(chunks)

    return asyncio.run(_run())


def _post_audio(url, headers, payload, default_mime):
    req = Request(url, data=json.dumps(payload).encode("utf-8"), headers={"User-Agent": "cyberguard-booth/1.0", **headers}, method="POST")
    try:
        with urlopen(req, timeout=20) as resp:
            ctype = (resp.headers.get("Content-Type") or default_mime).split(";")[0].strip()
            return resp.read(), ctype
    except (HTTPError, URLError, TimeoutError, OSError) as exc:
        raise RuntimeError("TTS request failed: " + str(exc)) from exc
