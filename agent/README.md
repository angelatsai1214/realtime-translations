# Interpreter worker

Python LiveKit agent for Beside. Run it from the repo root with `npm run agent`, or:

Python **3.12–3.14** only. 3.15 cannot install `onnxruntime` (Piper / Faster-Whisper). `uv` reads `.python-version` and will download 3.14 if your default is 3.15:

```bash
cd agent
uv python pin 3.14
uv sync --python 3.14 --extra oss --extra pipecat
uv run python agent.py dev
```

It loads `../.env.local`. See the root README for the STT → translate → TTS pipeline.

```bash
uv sync --group dev          # ruff + tests
uv sync --extra oss          # Faster-Whisper, Vosk, Piper (no vendor API keys)
uv sync --extra pipecat      # Pipecat SmallWebRTC worker
uv run python -m unittest tests.test_clauses tests.test_settings tests.test_model_cache
uv run python pipecat_server.py --host 127.0.0.1 --port 7860
```
