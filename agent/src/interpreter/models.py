from __future__ import annotations

import logging
import os

from livekit.agents import inference
from livekit.agents import stt as stt_mod
from livekit.agents import tts as tts_mod

from .languages import Language
from .settings import STT_INFERENCE, TTS_INFERENCE, PipelineSettings

logger = logging.getLogger("beside.models")


def create_stt(language: Language, settings: PipelineSettings | None = None) -> stt_mod.STT:
    """Build STT. Default is streaming Deepgram via LiveKit Inference.

    Local options that need no vendor API key:
    - faster-whisper: in-process, VAD-wrapped (waits for a pause)
    - vosk: in-process streaming
    - whisper-local: OpenAI-compatible HTTP server
    """
    settings = settings or PipelineSettings()
    backend = os.getenv("STT_BACKEND", "").strip().lower()
    if settings.stt == "faster-whisper" or backend in {"faster-whisper"}:
        from .local_stt import create_faster_whisper_stt

        return create_faster_whisper_stt(language)
    if settings.stt == "vosk" or backend in {"vosk"}:
        from .local_stt import create_vosk_stt

        return create_vosk_stt(language)
    if settings.stt == "whisper-local" or backend in {"openai", "whisper", "local"}:
        return _openai_stt(language)
    model = STT_INFERENCE.get(settings.stt) or os.getenv("STT_MODEL", "deepgram/nova-3")
    logger.info("STT backend=inference model=%s lang=%s", model, language.stt)
    return inference.STT(
        model=model,
        language=language.stt,
        extra_kwargs={
            "interim_results": True,
            "endpointing": 250,
            "punctuate": True,
            "smart_format": True,
            "no_delay": True,
            "utterance_end_ms": 1000,
        },
    )


def create_tts(language: Language, settings: PipelineSettings | None = None) -> tts_mod.TTS:
    """Build TTS. Default is Cartesia Sonic 3 via LiveKit Inference.

    Local options that need no vendor API key:
    - piper: in-process ONNX, downloads the voice on first use
    - kokoro-local: Kokoro-FastAPI over HTTP
    """
    settings = settings or PipelineSettings()
    backend = os.getenv("TTS_BACKEND", "").strip().lower()
    if settings.tts == "piper" or backend == "piper":
        from .local_tts import create_piper_tts

        return create_piper_tts(language)
    if settings.tts == "kokoro-local" or backend in {"openai", "kokoro", "local"}:
        return _openai_tts(language)
    model = TTS_INFERENCE.get(settings.tts) or os.getenv("TTS_MODEL", "cartesia/sonic-3")
    logger.info("TTS backend=inference model=%s lang=%s", model, language.tts)
    return inference.TTS(
        model=model,
        language=language.tts,
        extra_kwargs={"speed": "fast"},
    )


def _openai_stt(language: Language) -> stt_mod.STT:
    try:
        from livekit.plugins import openai
    except ImportError as exc:
        raise RuntimeError(
            "STT_BACKEND=openai needs the OpenAI plugin. From agent/: "
            "uv sync --extra oss"
        ) from exc

    base_url = os.getenv("STT_BASE_URL", "http://127.0.0.1:8000/v1")
    model = os.getenv("STT_MODEL", "whisper-1")
    streaming = os.getenv("STT_STREAMING", "0") == "1"
    stt = openai.STT(
        model=model,
        language=language.stt,
        base_url=base_url,
        api_key=os.getenv("STT_API_KEY", "not-needed"),
    )
    if streaming:
        logger.info("STT backend=openai streaming model=%s url=%s", model, base_url)
        return stt

    try:
        from livekit.plugins import silero
    except ImportError as exc:
        raise RuntimeError(
            "Local Whisper is not streaming; install silero VAD with: uv sync --extra oss"
        ) from exc

    logger.warning(
        "STT backend=openai wrapping Whisper with VAD. This waits for a pause, "
        "so translation will not overlap speech. Prefer Deepgram (STT_BACKEND=inference) "
        "for the 2–3s simultaneous target. url=%s model=%s",
        base_url,
        model,
    )
    return stt_mod.StreamAdapter(stt=stt, vad=silero.VAD.load())


def _openai_tts(language: Language) -> tts_mod.TTS:
    try:
        from livekit.plugins import openai
    except ImportError as exc:
        raise RuntimeError(
            "TTS_BACKEND=openai needs the OpenAI plugin. From agent/: "
            "uv sync --extra oss"
        ) from exc

    base_url = os.getenv("TTS_BASE_URL", "http://127.0.0.1:8880/v1")
    model = os.getenv("TTS_MODEL", "kokoro")
    voice = os.getenv("TTS_VOICE", _default_oss_voice(language))
    logger.info("TTS backend=openai model=%s voice=%s url=%s", model, voice, base_url)
    return openai.TTS(
        model=model,
        voice=voice,
        api_key=os.getenv("TTS_API_KEY", "not-needed"),
        base_url=base_url,
        response_format=os.getenv("TTS_RESPONSE_FORMAT", "wav"),
    )


def _default_oss_voice(language: Language) -> str:
    # Kokoro-FastAPI voice names. Piper servers ignore this or map it themselves.
    if language.code == "zh":
        return os.getenv("TTS_VOICE_ZH", "zf_xiaoni")
    return os.getenv("TTS_VOICE_EN", "af_alloy")
