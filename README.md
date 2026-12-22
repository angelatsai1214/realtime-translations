# Beside

Realtime overlapping voice translation for a two-person call. Built so someone who is not comfortable in English can talk with an English speaker without waiting for a full sentence to finish.

You speak. About two seconds later, the other person starts hearing your words in their language — while you are still talking. That overlap is the product. It is simultaneous interpretation, not a take-turns chatbot.

## Why this shape

LiveKit’s normal `AgentSession` waits for a pause, then answers. That is too late for your dad. This app does **not** use turn-taking.

```
Dad mic ──► Deepgram STT ──► clause buffer ──► translate ──► Cartesia TTS ──► English speaker
English mic ──────────────────────────────────────────────────────────────► Dad (ducked)
English mic ──► Deepgram STT ──► clause buffer ──► translate ──► TTS ──► Dad
Dad mic ────────────────────────────────────────────────────────────────► English speaker (ducked)
```

Each speaker keeps their original voice at a low volume. The translated voice is published on a separate LiveKit track named `tx:{speaker}:{language}`. The browser mixes them.

### Latency budget (target 2–3s from when a clause starts)

| Stage | Target |
| --- | --- |
| Enough speech to form a clause | 0.8–1.5s |
| Streaming STT final (Deepgram Nova-3, 250ms endpointing) | 150–300ms |
| Translate (Google Translate if keyed, else Gemini Flash Lite via LiveKit Inference) | 100–400ms |
| TTS first audio (Cartesia Sonic 3, fast) | 100–200ms |
| Network | 100–200ms |

The interpreter worker never waits for end-of-turn. It flushes on punctuation, a short pause, or a length cap, then starts TTS while the next clause is still being said.

## Two processes

1. **This Next.js app** (`src/`) — join screen, pipeline picker, room, captions, audio mix.
2. **A Python interpreter** in `agent/` — STT → clause buffer → translate → TTS. The published website cannot run that worker.

Pick a transport on the join screen:

| Transport | Worker | Needs |
| --- | --- | --- |
| **LiveKit** | `npm run agent` | LiveKit Cloud keys. STT/TTS can stay on LiveKit Inference. |
| **Pipecat** | `npm run pipecat` | No LiveKit. Direct Deepgram + Cartesia, or local Faster-Whisper / Vosk / Piper. |

The person who starts the call locks STT, TTS, translate, and transport for that room.

## Run locally

1. Copy `.env.example` to `.env.local`.
2. Web UI:

   ```bash
   npm install
   npm run dev
   ```

3. Interpreter worker (second terminal), matching what you pick in the UI:

   ```bash
   npm run agent      # LiveKit
   # or, after: cd agent && uv sync --extra pipecat
   npm run pipecat    # Pipecat SmallWebRTC on :7860
   ```

4. Open the app, pick **繁體中文**, choose LiveKit or Pipecat, and start a call. Send the room link. The other person picks **English**.

Optional: `GOOGLE_TRANSLATE_API_KEY` makes clause translation faster than the LLM fallback.

## STT / TTS models

Default (what the 2–3s overlap budget is built around), all through [LiveKit Inference](https://docs.livekit.io/agents/models/inference/) with your LiveKit Cloud keys — no Deepgram or Cartesia keys of your own:

| Stage | Default model | Why |
| --- | --- | --- |
| STT | **Deepgram Nova-3** (`deepgram/nova-3`) | Streaming finals every ~250ms of silence. Mandarin is first-class. |
| Translate | **Gemini 3.1 Flash Lite**, or Google Translate if you set a key | Short clauses, not a chatbot. |
| TTS | **Cartesia Sonic 3** (`cartesia/sonic-3`, `speed=fast`) | First audio in ~100–200ms, including Chinese. |

### Open-source models (no vendor API key)

Install local engines once:

```bash
cd agent
uv sync --extra oss
```

Then pick them on the join screen. First run downloads weights into `~/.cache/beside`.

| Stage | Option | Needs a key? | Overlap |
| --- | --- | --- | --- |
| STT | **Faster-Whisper** | No. In-process. | Waits for a pause (consecutive, not simultaneous). |
| STT | **Vosk** | No. In-process streaming. **Linux/Windows only** (no macOS wheel). | Can overlap. Quality is lower than Whisper/Deepgram. |
| STT | Whisper HTTP | No, but you run Speaches / faster-whisper-server. | Same pause-wait as Faster-Whisper. |
| TTS | **Piper** | No. In-process ONNX. | Fine — we already speak one clause at a time. Chinese uses a Mandarin voice. |
| TTS | Kokoro HTTP | No, but you run Kokoro-FastAPI. | Fine. |
| Translate | LibreTranslate | No. Set `LIBRETRANSLATE_URL`. | Fine. |

Whisper is not a streaming model, so Faster-Whisper and the Whisper HTTP option miss the 2–3s overlap target. Vosk streams without a key but sounds worse. Hybrid that still overlaps: keep Deepgram STT, use Piper for TTS.

```bash
# Optional HTTP servers if you already run them
STT_BASE_URL=http://127.0.0.1:8000/v1
TTS_BASE_URL=http://127.0.0.1:8880/v1
TTS_MODEL=kokoro
```

## Python CI without GitHub Team

You do not need GitHub Team (or GitHub Pro) for CI. **GitHub Actions is included on a free personal account.** Public repos are unlimited; private repos get a monthly minutes budget. Team is for org features (SSO, extra review rules), not for running tests.

This repo’s checks are:

```bash
./scripts/check.sh
```

That runs Ruff + the clause-buffer tests, then the web lint. Same jobs live in `.github/workflows/check.yml`. Dependabot (`.github/dependabot.yml`) opens weekly PRs for npm, uv, and GitHub Actions.

Pre-commit, if you want it on every save:

```bash
cd agent && uv run ruff check src tests
uv run python -m unittest tests.test_clauses
```

## Use it with your dad

- Prefer headphones so the spoken translation does not loop back into the microphone.
- Keep original voice around 20–30% so the translation is easy to follow but you still hear tone and emotion.
- Short sentences translate sooner. The worker will still cut a long stretch into clauses.

## Deploy

- Host the Next.js app as usual. Set `LIVEKIT_URL`, `LIVEKIT_API_KEY`, and `LIVEKIT_API_SECRET`.
- Run the worker on a small always-on machine, or deploy it with [LiveKit Cloud Agents](https://docs.livekit.io/agents/ops/deployment/): `lk agent create` from `agent/`.
- The hosted Grok Build app is private: join tokens and the interpreter only run for a signed-in viewer. Keep LiveKit keys on the worker you run, not in the browser.

## Repo layout

```
src/                  Next.js UI (TypeScript)
  app/api/            tokens, room settings, Pipecat offer proxy
  components/         join, pipeline picker, LiveKit room, Pipecat room
  lib/pipeline.ts     shared model IDs (transport / STT / TTS / translate)
agent/                Python workers
  src/interpreter/    shared clause buffer, translate, settings, languages
  agent.py            LiveKit Agents entry
  pipecat_server.py   Pipecat SmallWebRTC entry
```

- `src/app/api/token` — LiveKit token + room settings on participant attributes
- `src/app/api/pipecat/offer` — proxies WebRTC signaling to the Pipecat worker
- `agent/src/interpreter/pipeline.py` — LiveKit per-speaker STT → clause → translate → TTS
- `agent/src/interpreter/pipecat_hub.py` — same overlap logic over SmallWebRTC rooms
- `agent/src/interpreter/clauses.py` — overlapping clause splitter
- `agent/src/interpreter/settings.py` — same IDs as `src/lib/pipeline.ts`
