from __future__ import annotations

import json
import logging
import os

from .languages import Language
from .model_cache import ensure_vosk_model, piper_voice_id, whisper_language

logger = logging.getLogger("beside.pipecat")


def pipecat_faster_whisper(language: Language):
    from pipecat.services.whisper.stt import WhisperSTTService
    from pipecat.transcriptions.language import Language as PLanguage

    model = os.getenv("FASTER_WHISPER_MODEL", "base")
    lang = _pipecat_lang(language, PLanguage)
    return WhisperSTTService(
        settings=WhisperSTTService.Settings(model=model, language=lang),
        device=os.getenv("FASTER_WHISPER_DEVICE", "cpu"),
        compute_type=os.getenv("FASTER_WHISPER_COMPUTE", "int8"),
    )


def pipecat_piper(language: Language):
    from pipecat.services.piper.tts import PiperTTSService

    return PiperTTSService(
        settings=PiperTTSService.Settings(voice=piper_voice_id(language.code)),
    )


def pipecat_vosk(language: Language):
    from pipecat.frames.frames import (
        Frame,
        InputAudioRawFrame,
        InterimTranscriptionFrame,
        TranscriptionFrame,
        UserStoppedSpeakingFrame,
    )
    from pipecat.processors.frame_processor import FrameDirection, FrameProcessor

    try:
        from vosk import KaldiRecognizer, Model
    except ImportError as exc:
        raise RuntimeError(
            "vosk is not installed. It has no macOS wheel; on Apple Silicon use "
            "Faster-Whisper. On Linux/Windows: cd agent && uv sync --extra oss"
        ) from exc

    model = Model(str(ensure_vosk_model(language.code)))
    rec = KaldiRecognizer(model, 16000)
    rec.SetWords(True)
    lang = whisper_language(language.code)

    class VoskSTT(FrameProcessor):
        async def process_frame(self, frame: Frame, direction: FrameDirection):
            await super().process_frame(frame, direction)
            if isinstance(frame, InputAudioRawFrame) and frame.audio:
                pcm = _pcm16_16k(bytes(frame.audio), getattr(frame, "sample_rate", 16000))
                if rec.AcceptWaveform(pcm):
                    text = str(json.loads(rec.Result()).get("text") or "").strip()
                    if text:
                        await self.push_frame(TranscriptionFrame(text, "", lang), direction)
                else:
                    partial = str(json.loads(rec.PartialResult()).get("partial") or "").strip()
                    if partial:
                        await self.push_frame(
                            InterimTranscriptionFrame(partial, "", lang), direction
                        )
                return
            if isinstance(frame, UserStoppedSpeakingFrame):
                text = str(json.loads(rec.FinalResult()).get("text") or "").strip()
                reset = getattr(rec, "Reset", None)
                if reset:
                    reset()
                if text:
                    await self.push_frame(TranscriptionFrame(text, "", lang), direction)
            await self.push_frame(frame, direction)

    return VoskSTT()


def _pcm16_16k(pcm: bytes, sample_rate: int) -> bytes:
    if sample_rate == 16000:
        return pcm
    import audioop

    converted, _state = audioop.ratecv(pcm, 2, 1, sample_rate, 16000, None)
    return converted


def _pipecat_lang(language: Language, enum) -> object:
    code = language.code.upper()
    if hasattr(enum, code):
        return getattr(enum, code)
    if language.code == "zh" and hasattr(enum, "ZH"):
        return enum.ZH
    return whisper_language(language.code)
