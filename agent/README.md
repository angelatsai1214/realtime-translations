# Interpreter worker

Python LiveKit agent for Beside. Run it from the repo root with `npm run agent`, or:

```bash
cd agent
uv sync
uv run python agent.py dev
```

It loads `../.env.local`. See the root README for the STT → translate → TTS pipeline.

```bash
uv sync --group dev          # ruff + tests
uv sync --extra oss          # Faster-Whisper, Piper; Vosk on Linux/Windows only
uv sync --extra pipecat      # Pipecat SmallWebRTC worker
uv run python -m unittest tests.test_clauses tests.test_settings tests.test_model_cache
uv run python pipecat_server.py --host 127.0.0.1 --port 7860
```
