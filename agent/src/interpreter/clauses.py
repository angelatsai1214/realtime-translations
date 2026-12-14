from __future__ import annotations

import re

_CJK = {"zh", "ja", "ko"}
_SENTENCE_END = re.compile(r"[.!?。！？…]+[\"'”’)\]]*$")
_CLAUSE_BREAK = re.compile(r"[,;:，、；]$")
_FILLER = re.compile(
    r"^(um+|uh+|erm+|ah+|hmm+|mm+|yeah|ok|okay|那个|那個|嗯+|啊+|呃+|唔+)$",
    re.IGNORECASE,
)
class EagerClauseBuffer:
    """Flush speech as soon as a clause is usable for translation.

    Waiting for a full turn would miss the 2–3s overlap target. This buffer
    emits on sentence punctuation, a mid-clause pause marker, a length cap,
    or an explicit end-of-speech flush.
    """

    def __init__(self, language: str) -> None:
        self.language = language.split("-")[0]
        self._buf = ""
        if self.language in _CJK:
            self.min_chars = 8
            self.max_chars = 42
        else:
            self.min_chars = 18
            self.max_chars = 88

    def push(self, text: str) -> list[str]:
        piece = (text or "").strip()
        if not piece:
            return []
        joiner = "" if self.language in _CJK or not self._buf else " "
        self._buf = f"{self._buf}{joiner}{piece}".strip()
        return self._extract(force=False)

    def flush(self) -> list[str]:
        return self._extract(force=True)

    def _extract(self, *, force: bool) -> list[str]:
        out: list[str] = []
        while self._buf:
            match = _SENTENCE_END.search(self._buf)
            if match and match.end() >= min(self.min_chars, 4):
                clause = self._buf[: match.end()].strip()
                self._buf = self._buf[match.end() :].strip()
                if usable(clause):
                    out.append(clause)
                continue

            if len(self._buf) >= self.max_chars:
                cut = self._last_break(self._buf)
                clause = self._buf[:cut].strip()
                self._buf = self._buf[cut:].strip()
                if usable(clause):
                    out.append(clause)
                continue

            clause_match = _CLAUSE_BREAK.search(self._buf)
            if clause_match and clause_match.end() >= self.min_chars:
                clause = self._buf[: clause_match.end()].strip()
                self._buf = self._buf[clause_match.end() :].strip()
                if usable(clause):
                    out.append(clause)
                continue

            if force:
                clause = self._buf.strip()
                self._buf = ""
                if usable(clause):
                    out.append(clause)
            break
        return out

    def _last_break(self, text: str) -> int:
        for index in range(len(text) - 1, max(self.min_chars - 1, 0), -1):
            ch = text[index]
            if ch in " ,;:，、；":
                return index + 1
        return min(self.max_chars, len(text))


def usable(text: str) -> bool:
    stripped = text.strip()
    if len(stripped) < 2:
        return False
    if _FILLER.match(stripped):
        return False
    letters = re.sub(r"[\s\W_]+", "", stripped, flags=re.UNICODE)
    return bool(letters)
