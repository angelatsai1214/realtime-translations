from __future__ import annotations

import asyncio
import json
import logging
import os
from typing import Any

import numpy as np
from livekit import rtc
from livekit.agents import stt, utils
from livekit.agents.types import (
    DEFAULT_API_CONNECT_OPTIONS,
    NOT_GIVEN,
    APIConnectOptions,
    NotGivenOr,
)
from livekit.agents.utils import is_given

from .languages import Language
from .model_cache import ensure_vosk_model, whisper_language

logger = logging.getLogger("beside.models")

_whisper: dict[str, Any] = {}
_vosk: dict[str, Any] = {}


def create_faster_whisper_stt(language: Language) -> stt.STT:
    try:
        from livekit.plugins import silero
    except ImportError as exc:
        raise RuntimeError(
            "faster-whisper needs Silero VAD. From agent/: uv sync --extra oss"
        ) from exc
    inner = FasterWhisperSTT(language)
    return stt.StreamAdapter(stt=inner, vad=silero.VAD.load())


def create_vosk_stt(language: Language) -> stt.STT:
    return VoskSTT(language)


class FasterWhisperSTT(stt.STT):
    def __init__(self, language: Language) -> None:
        super().__init__(
            capabilities=stt.STTCapabilities(streaming=False, interim_results=False)
        )
        self._language = language
        self._model_name = os.getenv("FASTER_WHISPER_MODEL", "base")

    @property
    def model(self) -> str:
        return self._model_name

    @property
    def provider(self) -> str:
        return "faster-whisper"

    def _load(self) -> Any:
        cached = _whisper.get(self._model_name)
        if cached is not None:
            return cached
        try:
            from faster_whisper import WhisperModel
        except ImportError as exc:
            raise RuntimeError(
                "faster-whisper is not installed. From agent/: uv sync --extra oss"
            ) from exc
        logger.info(
            "loading Faster-Whisper model=%s (first run downloads weights)",
            self._model_name,
        )
        loaded = WhisperModel(
            self._model_name,
            device=os.getenv("FASTER_WHISPER_DEVICE", "cpu"),
            compute_type=os.getenv("FASTER_WHISPER_COMPUTE", "int8"),
        )
        _whisper[self._model_name] = loaded
        return loaded

    async def _recognize_impl(
        self,
        buffer: utils.AudioBuffer,
        *,
        language: NotGivenOr[str] = NOT_GIVEN,
        conn_options: APIConnectOptions,
    ) -> stt.SpeechEvent:
        audio, _rate = _float32_mono(buffer, 16000)
        lang = whisper_language(str(language) if is_given(language) else self._language.code)

        def _run() -> str:
            model = self._load()
            segments, _info = model.transcribe(audio, language=lang, vad_filter=True)
            return " ".join(segment.text.strip() for segment in segments).strip()

        text = await asyncio.to_thread(_run)
        return stt.SpeechEvent(
            type=stt.SpeechEventType.FINAL_TRANSCRIPT,
            request_id=utils.shortuuid(),
            alternatives=[stt.SpeechData(language=lang, text=text)],
        )


class VoskSTT(stt.STT):
    def __init__(self, language: Language) -> None:
        super().__init__(
            capabilities=stt.STTCapabilities(streaming=True, interim_results=True)
        )
        self._language = language

    @property
    def model(self) -> str:
        return f"vosk-{self._language.code}"

    @property
    def provider(self) -> str:
        return "vosk"

    def load_model(self) -> Any:
        key = self._language.code
        cached = _vosk.get(key)
        if cached is not None:
            return cached
        try:
            from vosk import Model
        except ImportError as exc:
            raise RuntimeError(
                "vosk is not installed. It has no macOS wheel; on Apple Silicon use "
                "Faster-Whisper. On Linux/Windows: cd agent && uv sync --extra oss"
            ) from exc
        path = ensure_vosk_model(key)
        logger.info("loading Vosk model %s", path)
        loaded = Model(str(path))
        _vosk[key] = loaded
        return loaded

    async def _recognize_impl(
        self,
        buffer: utils.AudioBuffer,
        *,
        language: NotGivenOr[str] = NOT_GIVEN,
        conn_options: APIConnectOptions,
    ) -> stt.SpeechEvent:
        pcm, _rate = _pcm16_mono(buffer, 16000)
        model = self.load_model()

        def _run() -> str:
            from vosk import KaldiRecognizer

            rec = KaldiRecognizer(model, 16000)
            rec.AcceptWaveform(pcm)
            payload = json.loads(rec.FinalResult())
            return str(payload.get("text") or "").strip()

        text = await asyncio.to_thread(_run)
        lang = str(language) if is_given(language) else self._language.code
        return stt.SpeechEvent(
            type=stt.SpeechEventType.FINAL_TRANSCRIPT,
            request_id=utils.shortuuid(),
            alternatives=[stt.SpeechData(language=lang, text=text)],
        )

    def stream(
        self,
        *,
        language: NotGivenOr[str] = NOT_GIVEN,
        conn_options: APIConnectOptions = DEFAULT_API_CONNECT_OPTIONS,
    ) -> stt.RecognizeStream:
        return VoskStream(stt=self, language=language, conn_options=conn_options)


class VoskStream(stt.RecognizeStream):
    def __init__(
        self,
        *,
        stt: VoskSTT,
        language: NotGivenOr[str],
        conn_options: APIConnectOptions,
    ) -> None:
        super().__init__(stt=stt, conn_options=conn_options, sample_rate=16000)
        self._vosk = stt
        self._language = str(language) if is_given(language) else stt._language.code

    async def _run(self) -> None:
        from vosk import KaldiRecognizer

        model = self._vosk.load_model()
        rec = KaldiRecognizer(model, 16000)
        rec.SetWords(True)
        request_id = utils.shortuuid()
        speaking = False

        async for item in self._input_ch:
            if isinstance(item, self._FlushSentinel):
                text = str(json.loads(rec.FinalResult()).get("text") or "").strip()
                if text:
                    self._event_ch.send_nowait(
                        _final_event(self._language, text, request_id)
                    )
                if speaking:
                    self._event_ch.send_nowait(
                        stt.SpeechEvent(
                            type=stt.SpeechEventType.END_OF_SPEECH,
                            request_id=request_id,
                        )
                    )
                    speaking = False
                rec = KaldiRecognizer(model, 16000)
                rec.SetWords(True)
                request_id = utils.shortuuid()
                continue

            pcm = bytes(item.data)
            if rec.AcceptWaveform(pcm):
                text = str(json.loads(rec.Result()).get("text") or "").strip()
                if text:
                    if not speaking:
                        speaking = True
                        self._event_ch.send_nowait(
                            stt.SpeechEvent(
                                type=stt.SpeechEventType.START_OF_SPEECH, request_id=request_id
                            )
                        )
                    self._event_ch.send_nowait(_final_event(self._language, text, request_id))
            else:
                partial = str(json.loads(rec.PartialResult()).get("partial") or "").strip()
                if partial:
                    if not speaking:
                        speaking = True
                        self._event_ch.send_nowait(
                            stt.SpeechEvent(
                                type=stt.SpeechEventType.START_OF_SPEECH, request_id=request_id
                            )
                        )
                    self._event_ch.send_nowait(
                        stt.SpeechEvent(
                            type=stt.SpeechEventType.INTERIM_TRANSCRIPT,
                            request_id=request_id,
                            alternatives=[stt.SpeechData(language=self._language, text=partial)],
                        )
                    )

        text = str(json.loads(rec.FinalResult()).get("text") or "").strip()
        if text:
            self._event_ch.send_nowait(_final_event(self._language, text, request_id))
        if speaking:
            self._event_ch.send_nowait(
                stt.SpeechEvent(
                    type=stt.SpeechEventType.END_OF_SPEECH,
                    request_id=request_id,
                )
            )


def _final_event(language: str, text: str, request_id: str) -> stt.SpeechEvent:
    return stt.SpeechEvent(
        type=stt.SpeechEventType.FINAL_TRANSCRIPT,
        request_id=request_id,
        alternatives=[stt.SpeechData(language=language, text=text)],
    )


def _pcm16_mono(buffer: utils.AudioBuffer, sample_rate: int) -> tuple[bytes, int]:
    frame = rtc.combine_audio_frames(buffer)
    if frame.sample_rate != sample_rate:
        resampler = rtc.AudioResampler(frame.sample_rate, sample_rate)
        frames = [*resampler.push(frame), *resampler.flush()]
        if frames:
            frame = rtc.combine_audio_frames(frames)
    return bytes(frame.data), sample_rate


def _float32_mono(buffer: utils.AudioBuffer, sample_rate: int) -> tuple[np.ndarray, int]:
    pcm, rate = _pcm16_mono(buffer, sample_rate)
    audio = np.frombuffer(pcm, dtype=np.int16).astype(np.float32) / 32768.0
    return audio, rate
