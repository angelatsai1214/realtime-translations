from __future__ import annotations

import logging
import os
import urllib.request
import zipfile
from pathlib import Path

logger = logging.getLogger("beside.models")

HF_PIPER = "https://huggingface.co/rhasspy/piper-voices/resolve/main"

# Hugging Face path (no extension) for each Piper voice id.
PIPER_HF_PATHS = {
    "en_US-lessac-medium": "en/en_US/lessac/medium/en_US-lessac-medium",
    "zh_CN-huayan-medium": "zh/zh_CN/huayan/medium/zh_CN-huayan-medium",
    "es_ES-davefx-medium": "es/es_ES/davefx/medium/es_ES-davefx-medium",
    "fr_FR-siwis-medium": "fr/fr_FR/siwis/medium/fr_FR-siwis-medium",
    "vi_VN-vais1000-medium": "vi/vi_VN/vais1000/medium/vi_VN-vais1000-medium",
    "ko_KR-kss-medium": "ko/ko_KR/kss/medium/ko_KR-kss-medium",
    "ja_JP-hi_fi_captain-medium": "ja/ja_JP/hi_fi_captain/medium/ja_JP-hi_fi_captain-medium",
}

PIPER_VOICE_FOR_LANG = {
    "en": "en_US-lessac-medium",
    "zh": "zh_CN-huayan-medium",
    "es": "es_ES-davefx-medium",
    "fr": "fr_FR-siwis-medium",
    "vi": "vi_VN-vais1000-medium",
    "ko": "ko_KR-kss-medium",
    "ja": "ja_JP-hi_fi_captain-medium",
}

VOSK_MODELS = {
    "en": (
        "vosk-model-small-en-us-0.15",
        "https://alphacephei.com/vosk/models/vosk-model-small-en-us-0.15.zip",
    ),
    "zh": (
        "vosk-model-small-cn-0.22",
        "https://alphacephei.com/vosk/models/vosk-model-small-cn-0.22.zip",
    ),
    "es": (
        "vosk-model-small-es-0.42",
        "https://alphacephei.com/vosk/models/vosk-model-small-es-0.42.zip",
    ),
    "fr": (
        "vosk-model-small-fr-0.22",
        "https://alphacephei.com/vosk/models/vosk-model-small-fr-0.22.zip",
    ),
    "ja": (
        "vosk-model-small-ja-0.22",
        "https://alphacephei.com/vosk/models/vosk-model-small-ja-0.22.zip",
    ),
    "ko": (
        "vosk-model-small-ko-0.22",
        "https://alphacephei.com/vosk/models/vosk-model-small-ko-0.22.zip",
    ),
    "vi": (
        "vosk-model-vn-0.4",
        "https://alphacephei.com/vosk/models/vosk-model-vn-0.4.zip",
    ),
}


def cache_dir() -> Path:
    return Path(os.getenv("BESIDE_MODEL_DIR", Path.home() / ".cache" / "beside")).expanduser()


def piper_voice_id(language_code: str) -> str:
    env = os.getenv("PIPER_VOICE", "").strip()
    if env:
        return env
    return PIPER_VOICE_FOR_LANG.get(language_code, PIPER_VOICE_FOR_LANG["en"])


def whisper_language(language_code: str) -> str:
    if language_code == "zh":
        return "zh"
    return language_code


def download(url: str, dest: Path) -> Path:
    dest.parent.mkdir(parents=True, exist_ok=True)
    if dest.exists() and dest.stat().st_size > 0:
        return dest
    tmp = dest.with_suffix(dest.suffix + ".part")
    logger.info("downloading %s → %s", url, dest)
    req = urllib.request.Request(url, headers={"User-Agent": "beside-interpreter"})
    with urllib.request.urlopen(req, timeout=120) as response, tmp.open("wb") as handle:
        while True:
            chunk = response.read(1024 * 256)
            if not chunk:
                break
            handle.write(chunk)
    tmp.replace(dest)
    return dest


def ensure_piper_voice(voice_id: str) -> Path:
    rel = PIPER_HF_PATHS.get(voice_id)
    if rel is None:
        raise RuntimeError(
            f"No bundled download path for Piper voice {voice_id}. "
            "Set PIPER_VOICE to a known voice id."
        )
    onnx = cache_dir() / "piper" / f"{voice_id}.onnx"
    sidecar = Path(str(onnx) + ".json")
    download(f"{HF_PIPER}/{rel}.onnx", onnx)
    download(f"{HF_PIPER}/{rel}.onnx.json", sidecar)
    return onnx


def ensure_vosk_model(language_code: str) -> Path:
    name, url = VOSK_MODELS.get(language_code, VOSK_MODELS["en"])
    folder = cache_dir() / "vosk" / name
    marker = folder / "am" / "final.mdl"
    if marker.exists() or (folder / "conf" / "model.conf").exists():
        return folder
    archive = cache_dir() / "vosk" / f"{name}.zip"
    download(url, archive)
    folder.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(archive) as zipped:
        zipped.extractall(folder.parent)
    if not folder.exists():
        raise RuntimeError(f"Vosk zip did not contain {name}")
    return folder
