from __future__ import annotations

import asyncio
import logging
import os
import time
from dataclasses import dataclass, field
from typing import Any

from .clauses import EagerClauseBuffer
from .languages import LANGUAGES, Language, language_of
from .settings import STT_DEEPGRAM, TTS_CARTESIA, PipelineSettings
from .translate import Translator

logger = logging.getLogger("beside.pipecat")

CARTESIA_VOICES = {
    "en": os.getenv("CARTESIA_VOICE_EN", "79a125e8-cd45-4c13-8a67-188112f4dd22"),
    "zh": os.getenv("CARTESIA_VOICE_ZH", "c2ac25eb-ed36-44a9-8a50-6ec29711d643"),
}


@dataclass
class Peer:
    identity: str
    name: str
    language: Language
    connection: Any
    transport: Any
    tts: Any | None = None
    task: Any | None = None
    buffer: EagerClauseBuffer = field(init=False)

    def __post_init__(self) -> None:
        self.buffer = EagerClauseBuffer(self.language.code)


class TranslationRoom:
    def __init__(self, code: str, settings: PipelineSettings) -> None:
        self.code = code
        self.settings = settings
        self.translator = Translator(prefer=settings.translate)
        self.peers: dict[str, Peer] = {}
        self._lock = asyncio.Lock()

    async def add(self, peer: Peer) -> None:
        async with self._lock:
            if len(self.peers) >= 2:
                raise RoomFullError(f"room {self.code} already has two people")
            self.peers[peer.identity] = peer
        await self.broadcast_peers()

    async def remove(self, identity: str) -> None:
        async with self._lock:
            self.peers.pop(identity, None)
        await self.broadcast_peers()

    async def handle_text(self, peer: Peer, text: str, *, final: bool) -> None:
        await self.broadcast(
            {
                "type": "caption",
                "speakerName": peer.name,
                "original": text,
                "translated": "",
                "final": False,
            }
        )
        if not final:
            return
        started = time.perf_counter()
        for clause in peer.buffer.push(text):
            await self._speak_clause(peer, clause, started)

    async def flush(self, peer: Peer) -> None:
        started = time.perf_counter()
        for clause in peer.buffer.flush():
            await self._speak_clause(peer, clause, started)

    async def _speak_clause(self, peer: Peer, clause: str, started: float) -> None:
        others = [item for item in self.peers.values() if item.identity != peer.identity]
        if not others:
            await self.broadcast(
                {
                    "type": "caption",
                    "speakerName": peer.name,
                    "original": clause,
                    "translated": "",
                    "final": True,
                }
            )
            return
        for other in others:
            try:
                translated = await self.translator.translate(
                    clause, source=peer.language, target=other.language
                )
            except Exception:
                logger.exception("pipecat translate failed")
                continue
            ttft_ms = int((time.perf_counter() - started) * 1000)
            await self.broadcast(
                {
                    "type": "caption",
                    "speakerName": peer.name,
                    "original": clause,
                    "translated": translated,
                    "final": True,
                    "ttftMs": ttft_ms,
                }
            )
            await self.broadcast({"type": "latency", "ttftMs": ttft_ms})
            await play_translation(other, translated)

    async def broadcast(self, payload: dict[str, Any]) -> None:
        for peer in list(self.peers.values()):
            send = getattr(peer.connection, "send_app_message", None) or getattr(
                peer.connection, "send_message", None
            )
            if send is None:
                continue
            try:
                result = send(payload)
                if asyncio.iscoroutine(result):
                    await result
            except Exception:
                logger.debug("peer message dropped", exc_info=True)

    async def broadcast_peers(self) -> None:
        people = [
            {
                "identity": peer.identity,
                "name": peer.name,
                "language": peer.language.code,
                "self": False,
            }
            for peer in self.peers.values()
        ]
        await self.broadcast({"type": "peers", "people": people})


class RoomFullError(RuntimeError):
    pass


rooms: dict[str, TranslationRoom] = {}


async def play_translation(peer: Peer, text: str) -> None:
    if not text:
        return
    tts = peer.tts
    output = peer.transport.output() if peer.transport else None
    if tts is None or output is None:
        return
    try:
        from pipecat.processors.frame_processor import FrameDirection

        run_tts = getattr(tts, "run_tts", None)
        if run_tts is None:
            return
        async for frame in run_tts(text):
            await output.process_frame(frame, FrameDirection.DOWNSTREAM)
    except Exception:
        logger.exception("pipecat tts play failed")


def room_for(code: str, settings: PipelineSettings) -> TranslationRoom:
    existing = rooms.get(code)
    if existing:
        return existing
    room = TranslationRoom(code, settings)
    rooms[code] = room
    return room


def build_stt(language: Language, settings: PipelineSettings):
    from pipecat.services.deepgram.stt import DeepgramSTTService
    from pipecat.transcriptions.language import Language as PLanguage

    if settings.stt == "faster-whisper":
        from .pipecat_local import pipecat_faster_whisper

        return pipecat_faster_whisper(language)
    if settings.stt == "vosk":
        from .pipecat_local import pipecat_vosk

        return pipecat_vosk(language)
    if settings.stt == "whisper-local":
        from pipecat.services.openai.stt import OpenAISTTService

        return OpenAISTTService(
            api_key=os.getenv("STT_API_KEY") or os.getenv("OPENAI_API_KEY") or "not-needed",
            base_url=os.getenv("STT_BASE_URL", "http://127.0.0.1:8000/v1"),
            settings=OpenAISTTService.Settings(model="whisper-1", language=language.stt),
        )
    lang = getattr(PLanguage, language.code.upper(), language.stt)
    return DeepgramSTTService(
        api_key=os.getenv("DEEPGRAM_API_KEY", ""),
        settings=DeepgramSTTService.Settings(
            model=STT_DEEPGRAM.get(settings.stt, "nova-3"),
            language=lang,
            interim_results=True,
            punctuate=True,
            smart_format=True,
            endpointing=250,
        ),
    )


def build_tts(language: Language, settings: PipelineSettings):
    from pipecat.services.cartesia.tts import CartesiaTTSService
    from pipecat.transcriptions.language import Language as PLanguage

    if settings.tts == "piper":
        from .pipecat_local import pipecat_piper

        return pipecat_piper(language)
    if settings.tts == "kokoro-local":
        from pipecat.services.openai.tts import OpenAITTSService

        return OpenAITTSService(
            api_key=os.getenv("TTS_API_KEY") or os.getenv("OPENAI_API_KEY") or "not-needed",
            base_url=os.getenv("TTS_BASE_URL", "http://127.0.0.1:8880/v1"),
            settings=OpenAITTSService.Settings(
                model="kokoro",
                voice=os.getenv("TTS_VOICE_ZH", "zf_xiaoni")
                if language.code == "zh"
                else os.getenv("TTS_VOICE_EN", "af_alloy"),
            ),
        )
    lang = getattr(PLanguage, language.code.upper(), language.tts)
    return CartesiaTTSService(
        api_key=os.getenv("CARTESIA_API_KEY", ""),
        settings=CartesiaTTSService.Settings(
            model=TTS_CARTESIA.get(settings.tts, "sonic-3"),
            voice=CARTESIA_VOICES.get(language.code, CARTESIA_VOICES["en"]),
            language=lang,
        ),
    )


def language_from_code(code: str | None) -> Language:
    return language_of(code) or LANGUAGES["en"]
