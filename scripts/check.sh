#!/usr/bin/env bash
# Local CI for a personal repo. GitHub Team is not required.
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"

echo "== Python tests =="
cd "$root/agent"
uv sync --python 3.14 --group dev
uv run ruff check src tests pipecat_server.py
uv run python -m unittest tests.test_clauses tests.test_settings tests.test_model_cache tests.test_webrtc_offer

echo "== Web lint, typecheck, and build =="
cd "$root"
npm run lint
npx tsc --noEmit
npm run build
