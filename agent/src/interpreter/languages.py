from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class Language:
    code: str
    stt: str
    tts: str
    name: str
    native: str


LANGUAGES: dict[str, Language] = {
    lang.code: lang
    for lang in (
        Language("zh", "zh-TW", "zh", "Traditional Chinese", "繁體中文"),
        Language("en", "en", "en", "English", "English"),
        Language("es", "es", "es", "Spanish", "Español"),
        Language("vi", "vi", "vi", "Vietnamese", "Tiếng Việt"),
        Language("ko", "ko", "ko", "Korean", "한국어"),
        Language("ja", "ja", "ja", "Japanese", "日本語"),
        Language("fr", "fr", "fr", "French", "Français"),
    )
}

LANGUAGE_ATTRIBUTE = "language"
AGENT_NAME = "interpreter"
AGENT_IDENTITY = "interpreter"
CAPTION_TOPIC = "lk.captions"
LATENCY_TOPIC = "lk.latency"


def language_of(code: str | None) -> Language | None:
    if not code:
        return None
    return LANGUAGES.get(code)


def translated_track_name(speaker_identity: str, target_lang: str) -> str:
    return f"tx:{speaker_identity}:{target_lang}"
