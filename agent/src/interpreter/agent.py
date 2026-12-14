from __future__ import annotations

import logging
from pathlib import Path

from dotenv import load_dotenv
from livekit.agents import AgentServer, AutoSubscribe, JobContext, JobRequest, cli

from .languages import AGENT_IDENTITY, AGENT_NAME
from .pipeline import RoomInterpreter

_root = Path(__file__).resolve().parents[2]
load_dotenv(_root.parent / ".env.local")
load_dotenv(_root.parent / ".env")
load_dotenv(_root / ".env")

logger = logging.getLogger("beside")
logging.basicConfig(level=logging.INFO)

server = AgentServer()


async def _accept(request: JobRequest) -> None:
    await request.accept(name="Beside", identity=AGENT_IDENTITY)


@server.rtc_session(agent_name=AGENT_NAME, on_request=_accept)
async def entrypoint(ctx: JobContext) -> None:
    await ctx.connect(auto_subscribe=AutoSubscribe.AUDIO_ONLY)
    await ctx.room.local_participant.set_attributes({"lk.agent.state": "listening"})
    logger.info("interpreter joined room %s", ctx.room.name)
    interpreter = RoomInterpreter(ctx.room)
    interpreter.start()


def main() -> None:
    cli.run_app(server)


if __name__ == "__main__":
    main()
