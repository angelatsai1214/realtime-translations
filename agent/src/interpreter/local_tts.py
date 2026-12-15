from __future__ import annotations

import asyncio
import logging
from typing import Any

from livekit.agents import tts, utils
from livekit.agents.types import DEFAULT_API_CONNECT_OPTIONS, APIConnectOptions

from .languages import Language
from .model_cache import ensure_piper_voice, piper_voice_id

logger = logging.getLogger("beside.models")

_voices: dict[str, Any] = {}


def create_piper_tts(language: Language) -> tts.TTS:
    return PiperTTS(language)


class PiperTTS(tts.TTS):
    def __init__(self, language: Language) -> None:
        voice_id = piper_voice_id(language.code)
        voice = _load_piper(voice_id)
        sample_rate = int(getattr(getattr(voice, "config", None), "sample_rate", 22050) or 22050)
        super().__init__(
            capabilities=tts.TTSCapabilities(streaming=False),
            sample_rate=sample_rate,
            num_channels=1,
        )
        self._language = language
        self._voice_id = voice_id
        self._voice = voice

    @property
    def model(self) -> str:
        return self._voice_id

    @property
    def provider(self) -> str:
        return "piper"

    def synthesize(
        self, text: str, *, conn_options: APIConnectOptions = DEFAULT_API_CONNECT_OPTIONS
    ) -> tts.ChunkedStream:
        return _PiperStream(tts=self, input_text=text, conn_options=conn_options)

    def render(self, text: str) -> bytes:
        return _piper_pcm(self._voice, text)


class _PiperStream(tts.ChunkedStream):
    async def _run(self, output_emitter: tts.AudioEmitter) -> None:
        piper = self._tts
        assert isinstance(piper, PiperTTS)
        output_emitter.initialize(
            request_id=utils.shortuuid(),
            sample_rate=piper.sample_rate,
            num_channels=1,
            mime_type="audio/pcm",
        )
        pcm = await asyncio.to_thread(piper.render, self._input_text)
        if pcm:
            output_emitter.push(pcm)
        output_emitter.flush()


def _load_piper(voice_id: str) -> Any:
    cached = _voices.get(voice_id)
    if cached is not None:
        return cached
    try:
        from piper import PiperVoice
    except ImportError as exc:
        raise RuntimeError("piper-tts is not installed. From agent/: uv sync --extra oss") from exc
    path = ensure_piper_voice(voice_id)
    logger.info("loading Piper voice %s", path)
    voice = PiperVoice.load(str(path))
    _voices[voice_id] = voice
    return voice


def _piper_pcm(voice: Any, text: str) -> bytes:
    if not text.strip():
        return b""
    chunks: list[bytes] = []
    synthesize = getattr(voice, "synthesize", None)
    if synthesize is not None:
        for chunk in synthesize(text):
            raw = getattr(chunk, "audio_int16_bytes", None)
            if raw:
                chunks.append(bytes(raw))
                continue
            array = getattr(chunk, "audio_int16", None)
            if array is not None:
                chunks.append(bytes(array))
        if chunks:
            return b"".join(chunks)
    raw_stream = getattr(voice, "synthesize_stream_raw", None)
    if raw_stream is not None:
        return b"".join(bytes(part) for part in raw_stream(text))
    raise RuntimeError("This piper-tts version cannot synthesize PCM")
