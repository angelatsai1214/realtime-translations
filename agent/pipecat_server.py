from __future__ import annotations

import argparse
import asyncio
import logging
import sys
from pathlib import Path

from dotenv import load_dotenv

_root = Path(__file__).resolve().parent
load_dotenv(_root.parent / ".env.local")
load_dotenv(_root.parent / ".env")
load_dotenv(_root / ".env")

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("beside.pipecat_server")

_OFFER_FIELDS = frozenset({"sdp", "type", "pc_id", "restart_pc", "request_data"})


def normalize_webrtc_offer(body: dict) -> dict:
    """Map JS SmallWebRTCTransport JSON onto the Python dataclass field names."""
    data = dict(body)
    if "requestData" in data and "request_data" not in data:
        data["request_data"] = data.pop("requestData")
    return {key: data[key] for key in _OFFER_FIELDS if key in data}


def main() -> None:
    try:
        import uvicorn
        from fastapi import FastAPI, Request
        from fastapi.exceptions import RequestValidationError
        from fastapi.middleware.cors import CORSMiddleware
        from fastapi.responses import JSONResponse
        from pipecat.frames.frames import (
            Frame,
            InterimTranscriptionFrame,
            TranscriptionFrame,
            UserStoppedSpeakingFrame,
        )
        from pipecat.pipeline.pipeline import Pipeline
        from pipecat.pipeline.runner import PipelineRunner
        from pipecat.pipeline.task import PipelineParams, PipelineTask
        from pipecat.processors.frame_processor import FrameDirection, FrameProcessor
        from pipecat.transports.base_transport import TransportParams
        from pipecat.transports.smallwebrtc.connection import IceServer, SmallWebRTCConnection
        from pipecat.transports.smallwebrtc.request_handler import (
            SmallWebRTCPatchRequest,
            SmallWebRTCRequest,
            SmallWebRTCRequestHandler,
        )
        from pipecat.transports.smallwebrtc.transport import SmallWebRTCTransport
    except ImportError:
        sys.stderr.write(
            "Pipecat extra is missing. From agent/: uv sync --extra pipecat\n"
        )
        raise

    from interpreter.pipecat_hub import (
        Peer,
        RoomFullError,
        build_stt,
        build_tts,
        language_from_code,
        room_for,
    )
    from interpreter.settings import parse_settings

    parser = argparse.ArgumentParser(description="Beside Pipecat interpreter")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=7860)
    args = parser.parse_args()

    ice_servers = [IceServer(urls="stun:stun.l.google.com:19302")]
    handler = SmallWebRTCRequestHandler(ice_servers=ice_servers)
    app = FastAPI()
    app.add_middleware(
        CORSMiddleware,
        allow_origins=["*"],
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @app.exception_handler(RequestValidationError)
    async def validation_error(http_request: Request, exc: RequestValidationError):
        body = await http_request.body()
        logger.error("422 on %s: %s", http_request.url.path, exc.errors())
        logger.error("raw body: %s", body.decode(errors="replace")[:4000])
        return JSONResponse(status_code=422, content={"detail": exc.errors()})

    @app.get("/health")
    async def health() -> dict[str, str]:
        return {"ok": "beside-pipecat"}

    @app.post("/api/offer")
    async def offer(body: dict):
        # JSON body, not FastAPI Request DI. Nested imports +
        # from __future__ import annotations made Request look like a query param.
        webrtc_request = SmallWebRTCRequest(**normalize_webrtc_offer(body))

        async def on_connection(connection: SmallWebRTCConnection) -> None:
            asyncio.create_task(run_peer(connection, webrtc_request.request_data))

        return await handler.handle_web_request(webrtc_request, on_connection)

    @app.patch("/api/offer")
    async def ice(body: dict):
        await handler.handle_patch_request(SmallWebRTCPatchRequest(**body))
        return {"status": "success"}

    async def run_peer(connection: SmallWebRTCConnection, raw_body: object) -> None:
        try:
            await _run_peer(connection, raw_body)
        except asyncio.CancelledError:
            raise
        except Exception:
            logger.exception("peer pipeline failed")
            close = getattr(connection, "disconnect", None) or getattr(connection, "close", None)
            if close:
                result = close()
                if hasattr(result, "__await__"):
                    await result

    async def _run_peer(connection: SmallWebRTCConnection, raw_body: object) -> None:
        body = raw_body if isinstance(raw_body, dict) else {}
        room_code = str(body.get("room") or "lobby").lower()
        name = str(body.get("name") or "Guest")
        language = language_from_code(str(body.get("language") or "en"))
        settings = parse_settings(body.get("settings"))
        identity = f"{name}-{id(connection)}"
        room = room_for(room_code, settings)
        transport = SmallWebRTCTransport(
            webrtc_connection=connection,
            params=TransportParams(audio_in_enabled=True, audio_out_enabled=True),
        )
        logger.info("loading TTS for %s (%s)", name, settings.tts)
        tts = build_tts(language, settings)
        peer = Peer(
            identity=identity,
            name=name,
            language=language,
            connection=connection,
            transport=transport,
            tts=tts,
        )
        try:
            await room.add(peer)
        except RoomFullError:
            logger.info("room %s is full; closing extra peer", room_code)
            close = getattr(connection, "disconnect", None) or getattr(connection, "close", None)
            if close:
                result = close()
                if hasattr(result, "__await__"):
                    await result
            return

        class TranscriptSink(FrameProcessor):
            async def process_frame(self, frame: Frame, direction: FrameDirection):
                await super().process_frame(frame, direction)
                if isinstance(frame, InterimTranscriptionFrame) and frame.text:
                    await room.handle_text(peer, frame.text, final=False)
                elif isinstance(frame, TranscriptionFrame) and frame.text:
                    await room.handle_text(peer, frame.text, final=True)
                elif isinstance(frame, UserStoppedSpeakingFrame):
                    await room.flush(peer)
                await self.push_frame(frame, direction)

        logger.info("loading STT for %s (%s); first run may download models", name, settings.stt)
        stt = build_stt(language, settings)
        pipeline = Pipeline(
            [
                transport.input(),
                stt,
                TranscriptSink(),
                transport.output(),
            ]
        )
        task = PipelineTask(pipeline, params=PipelineParams(allow_interruptions=False))
        peer.task = task
        runner = PipelineRunner(handle_sigint=False)

        @connection.event_handler("closed")
        async def _closed(_conn: SmallWebRTCConnection) -> None:
            await room.remove(identity)
            await task.cancel()

        await runner.run(task)

    uvicorn.run(app, host=args.host, port=args.port)


if __name__ == "__main__":
    main()
