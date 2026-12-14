from __future__ import annotations

import asyncio
import json
import logging
import time
from dataclasses import dataclass

from livekit import rtc
from livekit.agents import stt, utils

from .clauses import EagerClauseBuffer
from .languages import (
    CAPTION_TOPIC,
    LANGUAGE_ATTRIBUTE,
    LANGUAGES,
    LATENCY_TOPIC,
    Language,
    language_of,
    translated_track_name,
)
from .models import create_stt, create_tts
from .settings import PipelineSettings, settings_from_attributes
from .translate import Translator

logger = logging.getLogger("beside.pipeline")

_TTS_RATE = 24000
_ROOM_RATE = 48000


@dataclass
class Latency:
    stt_ms: int
    translate_ms: int
    tts_ms: int
    ttft_ms: int


class OutputVoice:
    def __init__(
        self,
        *,
        room: rtc.Room,
        speaker_identity: str,
        target: Language,
        settings: PipelineSettings,
    ) -> None:
        self._room = room
        self._speaker_identity = speaker_identity
        self._target = target
        self._tts = create_tts(target, settings)
        in_rate = getattr(self._tts, "sample_rate", _TTS_RATE) or _TTS_RATE
        self._source = rtc.AudioSource(_ROOM_RATE, 1, queue_size_ms=4000)
        self._resampler = (
            rtc.AudioResampler(in_rate, _ROOM_RATE) if in_rate != _ROOM_RATE else None
        )
        self._track: rtc.LocalAudioTrack | None = None
        self._play_lock = asyncio.Lock()

    async def start(self) -> None:
        track = rtc.LocalAudioTrack.create_audio_track(
            translated_track_name(self._speaker_identity, self._target.code),
            self._source,
        )
        options = rtc.TrackPublishOptions()
        options.source = rtc.TrackSource.SOURCE_MICROPHONE
        await self._room.local_participant.publish_track(track, options)
        self._track = track

    async def speak(self, text: str) -> int:
        if not text:
            return 0
        t0 = time.perf_counter()
        first_audio_ms = 0
        async with self._play_lock:
            stream = self._tts.synthesize(text)
            async for audio in stream:
                if first_audio_ms == 0:
                    first_audio_ms = int((time.perf_counter() - t0) * 1000)
                frame = audio.frame
                if self._resampler is None:
                    await self._source.capture_frame(frame)
                    continue
                for resampled in self._resampler.push(frame):
                    await self._source.capture_frame(resampled)
            if self._resampler is not None:
                for resampled in self._resampler.flush():
                    await self._source.capture_frame(resampled)
            await stream.aclose()
        return first_audio_ms

    async def aclose(self) -> None:
        if self._track is not None:
            await self._room.local_participant.unpublish_track(self._track.sid)
            self._track = None
        await self._source.aclose()
        await self._tts.aclose()


class SpeakerPipeline:
    """One speaker's microphone: STT → clause flush → translate → TTS per target language."""

    def __init__(
        self,
        *,
        room: rtc.Room,
        track: rtc.RemoteAudioTrack,
        participant: rtc.RemoteParticipant,
        source: Language,
        translator: Translator,
        settings: PipelineSettings,
    ) -> None:
        self._room = room
        self._track = track
        self._participant = participant
        self._source = source
        self._translator = translator
        self._settings = settings
        self._buffer = EagerClauseBuffer(source.code)
        self._voices: dict[str, OutputVoice] = {}
        self._tasks: list[asyncio.Task[None]] = []
        self._stt = create_stt(source, settings)
        self._stt_stream = self._stt.stream()
        self._speech_started = time.perf_counter()
        self._closed = False
        self._work: set[asyncio.Task[None]] = set()

    def start(self) -> None:
        self._tasks.append(asyncio.create_task(self._consume_audio()))
        self._tasks.append(asyncio.create_task(self._consume_stt()))

    def set_targets(self, languages: set[str]) -> None:
        wanted = {code for code in languages if code != self._source.code and code in LANGUAGES}
        for code in list(self._voices):
            if code not in wanted:
                voice = self._voices.pop(code)
                self._spawn(voice.aclose())
        for code in wanted:
            if code in self._voices:
                continue
            target = LANGUAGES[code]
            voice = OutputVoice(
                room=self._room,
                speaker_identity=self._participant.identity,
                target=target,
                settings=self._settings,
            )
            self._voices[code] = voice
            self._spawn(self._start_voice(voice, target))

    async def _start_voice(self, voice: OutputVoice, target: Language) -> None:
        try:
            await voice.start()
            logger.info(
                "translation track ready %s → %s",
                self._participant.identity,
                target.code,
            )
        except Exception:
            logger.exception("failed to publish translation track")

    def _spawn(self, coro) -> None:
        task = asyncio.create_task(coro)
        self._work.add(task)
        task.add_done_callback(self._work.discard)

    async def aclose(self) -> None:
        self._closed = True
        pending = [*self._tasks, *self._work]
        if pending:
            await utils.aio.cancel_and_wait(*pending)
        self._tasks.clear()
        self._work.clear()
        await self._stt_stream.aclose()
        await self._stt.aclose()
        for voice in self._voices.values():
            await voice.aclose()
        self._voices.clear()

    async def _consume_audio(self) -> None:
        stream = rtc.AudioStream.from_track(track=self._track)
        try:
            async for event in stream:
                self._stt_stream.push_frame(event.frame)
        finally:
            await stream.aclose()
            self._stt_stream.end_input()

    async def _consume_stt(self) -> None:
        async for event in self._stt_stream:
            if event.type == stt.SpeechEventType.START_OF_SPEECH:
                self._speech_started = time.perf_counter()
            elif event.type == stt.SpeechEventType.INTERIM_TRANSCRIPT:
                text = _alt_text(event)
                if text:
                    await self._publish_caption(original=text, translated="", final=False)
            elif event.type == stt.SpeechEventType.FINAL_TRANSCRIPT:
                text = _alt_text(event)
                if not text:
                    continue
                for clause in self._buffer.push(text):
                    self._spawn(self._handle_clause(clause))
            elif event.type == stt.SpeechEventType.END_OF_SPEECH:
                for clause in self._buffer.flush():
                    self._spawn(self._handle_clause(clause))

    async def _handle_clause(self, clause: str) -> None:
        stt_ms = int((time.perf_counter() - self._speech_started) * 1000)
        await self._publish_caption(original=clause, translated="", final=False)
        if not self._voices:
            return
        for code, voice in list(self._voices.items()):
            target = LANGUAGES[code]
            self._spawn(self._translate_and_speak(clause, voice, target, stt_ms))

    async def _translate_and_speak(
        self,
        clause: str,
        voice: OutputVoice,
        target: Language,
        stt_ms: int,
    ) -> None:
        t0 = time.perf_counter()
        try:
            translated = await self._translator.translate(
                clause, source=self._source, target=target
            )
        except Exception:
            logger.exception("translation failed")
            return
        translate_ms = int((time.perf_counter() - t0) * 1000)
        if not translated:
            return
        tts_ms = await voice.speak(translated)
        ttft_ms = stt_ms + translate_ms + tts_ms
        logger.info(
            "clause %s→%s stt=%dms translate=%dms tts=%dms ttft=%dms | %s → %s",
            self._source.code,
            target.code,
            stt_ms,
            translate_ms,
            tts_ms,
            ttft_ms,
            clause,
            translated,
        )
        await self._publish_caption(
            original=clause,
            translated=translated,
            final=True,
            target=target,
            latency=Latency(stt_ms, translate_ms, tts_ms, ttft_ms),
        )

    async def _publish_caption(
        self,
        *,
        original: str,
        translated: str,
        final: bool,
        target: Language | None = None,
        latency: Latency | None = None,
    ) -> None:
        payload = {
            "type": "caption",
            "speaker": self._participant.identity,
            "speakerName": self._participant.name or self._participant.identity,
            "sourceLang": self._source.code,
            "targetLang": target.code if target else None,
            "original": original,
            "translated": translated,
            "final": final,
            "latency": None
            if latency is None
            else {
                "sttMs": latency.stt_ms,
                "translateMs": latency.translate_ms,
                "ttsMs": latency.tts_ms,
                "ttftMs": latency.ttft_ms,
            },
        }
        data = json.dumps(payload).encode("utf-8")
        try:
            await self._room.local_participant.publish_data(
                data, reliable=True, topic=CAPTION_TOPIC
            )
            if latency is not None:
                await self._room.local_participant.publish_data(
                    json.dumps({"type": "latency", **payload["latency"]}).encode("utf-8"),
                    reliable=True,
                    topic=LATENCY_TOPIC,
                )
        except Exception:
            logger.exception("failed to publish caption")


class RoomInterpreter:
    def __init__(self, room: rtc.Room) -> None:
        self._room = room
        self._settings = PipelineSettings()
        self._translator = Translator(prefer=self._settings.translate)
        self._pipelines: dict[str, SpeakerPipeline] = {}
        self._background: set[asyncio.Task[None]] = set()

    def start(self) -> None:
        self._room.on("participant_connected", lambda _: self._reconcile())
        self._room.on("participant_disconnected", lambda _: self._reconcile())
        self._room.on("participant_attributes_changed", lambda *_: self._reconcile())
        self._room.on("track_subscribed", self._on_track_subscribed)
        self._room.on("track_unsubscribed", self._on_track_unsubscribed)
        self._reconcile()
        for participant in self._room.remote_participants.values():
            for publication in participant.track_publications.values():
                track = publication.track
                if (
                    track
                    and publication.kind == rtc.TrackKind.KIND_AUDIO
                    and track.sid not in self._pipelines
                ):
                    self._on_track_subscribed(track, publication, participant)

    def _on_track_subscribed(
        self,
        track: rtc.Track,
        publication: rtc.TrackPublication,
        participant: rtc.RemoteParticipant,
    ) -> None:
        if track.kind != rtc.TrackKind.KIND_AUDIO:
            return
        if participant.identity == self._room.local_participant.identity:
            return
        if getattr(participant, "kind", None) == rtc.ParticipantKind.PARTICIPANT_KIND_AGENT:
            return
        language = language_of(participant.attributes.get(LANGUAGE_ATTRIBUTE))
        if language is None:
            language = LANGUAGES["en"]
        self._settings = settings_from_attributes(participant.attributes)
        self._translator = Translator(prefer=self._settings.translate)
        pipeline = SpeakerPipeline(
            room=self._room,
            track=track,  # type: ignore[arg-type]
            participant=participant,
            source=language,
            translator=self._translator,
            settings=self._settings,
        )
        pipeline.start()
        self._pipelines[track.sid] = pipeline
        self._reconcile()

    def _on_track_unsubscribed(
        self,
        track: rtc.Track,
        publication: rtc.TrackPublication,
        participant: rtc.RemoteParticipant,
    ) -> None:
        pipeline = self._pipelines.pop(track.sid, None)
        if pipeline:
            task = asyncio.create_task(pipeline.aclose())
            self._background.add(task)
            task.add_done_callback(self._background.discard)

    def _reconcile(self) -> None:
        needed: set[str] = set()
        for participant in self._room.remote_participants.values():
            code = participant.attributes.get(LANGUAGE_ATTRIBUTE)
            if code in LANGUAGES:
                needed.add(code)
        for pipeline in self._pipelines.values():
            pipeline.set_targets(needed)


def _alt_text(event: stt.SpeechEvent) -> str:
    if not event.alternatives:
        return ""
    return (event.alternatives[0].text or "").strip()
