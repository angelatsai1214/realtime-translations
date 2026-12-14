from __future__ import annotations

import logging
import os
from urllib.parse import urlencode

import aiohttp
from livekit.agents import inference, llm

from .languages import Language

logger = logging.getLogger("beside.translate")

_SYSTEM = (
    "You are a simultaneous interpreter. Translate the user's text into {target}. "
    "Return only the translation, with no quotes, labels, or explanations. "
    "Keep names, numbers, and short answers intact. "
    "If the text is a fragment, translate the fragment; do not finish the speaker's thought. "
    "If the target is Traditional Chinese, use Traditional characters (Taiwan), never Simplified."
)


class Translator:
    def __init__(self) -> None:
        self._google_key = os.getenv("GOOGLE_TRANSLATE_API_KEY", "").strip()
        self._libre_url = os.getenv("LIBRETRANSLATE_URL", "").strip().rstrip("/")
        model = os.getenv("TRANSLATE_LLM_MODEL", "google/gemini-3.1-flash-lite")
        self._llm = inference.LLM(model=model)

    async def translate(self, text: str, *, source: Language, target: Language) -> str:
        if source.code == target.code:
            return text
        if self._google_key:
            try:
                return await self._google_translate(text, source=source, target=target)
            except Exception:
                logger.exception("Google Translate failed; trying the next backend")
        if self._libre_url:
            try:
                return await self._libre_translate(text, source=source, target=target)
            except Exception:
                logger.exception("LibreTranslate failed; falling back to LLM")
        return await self._llm_translate(text, source=source, target=target)

    async def _google_translate(
        self, text: str, *, source: Language, target: Language
    ) -> str:
        params = urlencode({"key": self._google_key})
        url = f"https://translation.googleapis.com/language/translate/v2?{params}"
        payload = {
            "q": text,
            "source": _google_lang(source),
            "target": _google_lang(target),
            "format": "text",
        }
        timeout = aiohttp.ClientTimeout(total=4)
        async with aiohttp.ClientSession(timeout=timeout) as session:
            async with session.post(url, json=payload) as response:
                response.raise_for_status()
                data = await response.json()
        translated = data["data"]["translations"][0]["translatedText"]
        return str(translated).strip()

    async def _libre_translate(
        self, text: str, *, source: Language, target: Language
    ) -> str:
        url = f"{self._libre_url}/translate"
        payload = {
            "q": text,
            "source": source.code,
            "target": target.code,
            "format": "text",
        }
        timeout = aiohttp.ClientTimeout(total=4)
        async with aiohttp.ClientSession(timeout=timeout) as session:
            async with session.post(url, json=payload) as response:
                response.raise_for_status()
                data = await response.json()
        return str(data.get("translatedText") or "").strip()

    async def _llm_translate(self, text: str, *, source: Language, target: Language) -> str:
        context = llm.ChatContext()
        context.add_message(
            role="system",
            content=_SYSTEM.format(target=target.name),
        )
        context.add_message(
            role="user",
            content=f"Source language: {source.name}\nText:\n{text}",
        )
        stream = self._llm.chat(chat_ctx=context)
        parts: list[str] = []
        async for chunk in stream:
            delta = getattr(chunk, "delta", None)
            content = getattr(delta, "content", None) if delta is not None else None
            if content:
                parts.append(content)
        return "".join(parts).strip()


def _google_lang(language: Language) -> str:
    if language.code == "zh":
        return "zh-TW"
    return language.stt.split("-")[0]
