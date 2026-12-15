from __future__ import annotations

from dataclasses import dataclass
from typing import Any

TRANSPORTS = ("livekit", "pipecat")
STT_MODELS = (
    "deepgram-nova-3",
    "deepgram-nova-2",
    "faster-whisper",
    "vosk",
    "whisper-local",
)
TTS_MODELS = ("cartesia-sonic-3", "cartesia-sonic-2", "piper", "kokoro-local")
TRANSLATE_MODELS = ("gemini-flash-lite", "google", "libretranslate")
LOCAL_STT = frozenset({"faster-whisper", "vosk", "whisper-local"})
LOCAL_TTS = frozenset({"piper", "kokoro-local"})

STT_INFERENCE = {
    "deepgram-nova-3": "deepgram/nova-3",
    "deepgram-nova-2": "deepgram/nova-2",
}
TTS_INFERENCE = {
    "cartesia-sonic-3": "cartesia/sonic-3",
    "cartesia-sonic-2": "cartesia/sonic-2",
}
STT_DEEPGRAM = {
    "deepgram-nova-3": "nova-3",
    "deepgram-nova-2": "nova-2",
}
TTS_CARTESIA = {
    "cartesia-sonic-3": "sonic-3",
    "cartesia-sonic-2": "sonic-2",
}


@dataclass(frozen=True)
class PipelineSettings:
    transport: str = "livekit"
    stt: str = "deepgram-nova-3"
    tts: str = "cartesia-sonic-3"
    translate: str = "gemini-flash-lite"

    @property
    def stt_is_local(self) -> bool:
        return self.stt in LOCAL_STT

    @property
    def tts_is_local(self) -> bool:
        return self.tts in LOCAL_TTS


def parse_settings(raw: Any) -> PipelineSettings:
    data = raw if isinstance(raw, dict) else {}
    return PipelineSettings(
        transport=_pick(data.get("transport"), TRANSPORTS, "livekit"),
        stt=_pick(data.get("stt"), STT_MODELS, "deepgram-nova-3"),
        tts=_pick(data.get("tts"), TTS_MODELS, "cartesia-sonic-3"),
        translate=_pick(data.get("translate"), TRANSLATE_MODELS, "gemini-flash-lite"),
    )


def settings_from_attributes(attributes: dict[str, str] | None) -> PipelineSettings:
    attrs = attributes or {}
    return parse_settings(
        {
            "transport": attrs.get("transport"),
            "stt": attrs.get("stt"),
            "tts": attrs.get("tts"),
            "translate": attrs.get("translate"),
        }
    )


def _pick(value: Any, allowed: tuple[str, ...], default: str) -> str:
    text = str(value or "").strip()
    return text if text in allowed else default
