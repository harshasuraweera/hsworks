"""Estimate word count and reading time for text."""

from __future__ import annotations

import math
import re
import unicodedata
from dataclasses import dataclass

__all__ = ["ReadingTime", "reading_time", "word_count"]

# Ideographs, kana and hangul syllables, as inclusive code point ranges.
# The JavaScript port uses exactly the same table.
_CJK_RANGES = (
    (0x3041, 0x3096),  # Hiragana
    (0x309D, 0x309F),  # Hiragana iteration marks, digraph
    (0x30A1, 0x30FA),  # Katakana
    (0x30FC, 0x30FF),  # Katakana prolonged sound mark, iteration marks, digraph
    (0x31F0, 0x31FF),  # Katakana phonetic extensions
    (0x3400, 0x4DBF),  # CJK extension A
    (0x4E00, 0x9FFF),  # CJK unified ideographs
    (0xAC00, 0xD7A3),  # Hangul syllables
    (0xF900, 0xFAFF),  # CJK compatibility ideographs
    (0xFF66, 0xFF9D),  # Halfwidth katakana
    (0x20000, 0x323AF),  # CJK extensions B to H
)

_JOINERS = frozenset(("'", "\u2019", "-", "\u2010"))
_URL = re.compile(r"(?:[Hh][Tt][Tt][Pp][Ss]?://|[Ww][Ww][Ww]\.)[^ \t\r\n<>\u00a0\u3000]+")


@dataclass(frozen=True)
class ReadingTime:
    """Result of :func:`reading_time`."""

    words: int
    """Total words: space-delimited words plus one per CJK character."""
    minutes: float
    """Estimated reading time in minutes, as an unrounded float."""
    ms: int
    """Estimated reading time in milliseconds, rounded half up."""
    text: str
    """Human-readable summary such as ``"3 min read"``."""


def _is_cjk(ch: str) -> bool:
    cp = ord(ch)
    return any(lo <= cp <= hi for lo, hi in _CJK_RANGES)


def _is_ascii_letter(ch: str) -> bool:
    return "A" <= ch <= "Z" or "a" <= ch <= "z"


def _strip_html(text: str) -> str:
    """Replace HTML comments and tags with a space in linear time.

    Once no closing ``-->`` exists after a position, later comment openers cannot close either.
    """
    parts: list[str] = []
    last = 0
    comments_possible = True
    n = len(text)
    i = text.find("<")
    while i != -1:
        end = -1
        if text.startswith("<!--", i):
            if comments_possible:
                close = text.find("-->", i + 4)
                if close == -1:
                    comments_possible = False
                else:
                    end = close + 3
        else:
            j = i + 1
            if j < n and text[j] == "/":
                j += 1
            if j < n and _is_ascii_letter(text[j]):
                j += 1
                while j < n and text[j] not in "<>":
                    j += 1
                if j < n and text[j] == ">":
                    end = j + 1
        if end == -1:
            i = text.find("<", i + 1)
        else:
            parts.append(text[last:i])
            parts.append(" ")
            last = end
            i = text.find("<", end)
    parts.append(text[last:])
    return "".join(parts)


def _starts_word(ch: str) -> bool:
    # Halfwidth voiced marks (U+FF9E, U+FF9F) attach to the previous kana.
    return unicodedata.category(ch)[0] in "LN" and not _is_cjk(ch) and ch not in "\uff9e\uff9f"


def _continues_word(ch: str) -> bool:
    return unicodedata.category(ch)[0] in "LNM" and not _is_cjk(ch)


def _check_text(fn: str, text: object) -> None:
    if not isinstance(text, str):
        raise TypeError(f"{fn}: expected a str, got {type(text).__name__}")


def _check_speed(name: str, value: object) -> float:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise TypeError(f"reading_time: {name} must be a number, got {type(value).__name__}")
    try:
        speed = float(value)
    except OverflowError:
        raise ValueError(f"reading_time: {name} must be a positive finite number") from None
    if not math.isfinite(speed) or speed <= 0:
        raise ValueError(f"reading_time: {name} must be a positive finite number")
    return speed


def _count(text: str) -> tuple[int, int]:
    stripped, latin = _URL.subn(" ", _strip_html(text))
    cjk = 0
    n = len(stripped)
    i = 0
    while i < n:
        ch = stripped[i]
        if _is_cjk(ch):
            cjk += 1
            i += 1
        elif _starts_word(ch):
            latin += 1
            i += 1
            while i < n:
                c = stripped[i]
                if _continues_word(c):
                    i += 1
                elif c in _JOINERS and i + 1 < n and _starts_word(stripped[i + 1]):
                    i += 2
                else:
                    break
        else:
            i += 1
    return latin, cjk


def word_count(text: str) -> int:
    """Count the words in ``text``.

    A word is a run of Unicode letters and numbers, optionally joined by inner
    apostrophes or hyphens. Each CJK ideograph, kana or hangul syllable counts as
    one word. HTML tags and comments are ignored and each URL counts as one word.

    Raises:
        TypeError: If ``text`` is not a ``str``.
    """
    _check_text("word_count", text)
    latin, cjk = _count(text)
    return latin + cjk


def reading_time(
    text: str,
    *,
    words_per_minute: float = 200,
    cjk_chars_per_minute: float = 500,
) -> ReadingTime:
    """Estimate how long ``text`` takes to read.

    Non-CJK words are timed at ``words_per_minute`` and CJK characters at
    ``cjk_chars_per_minute``. ``text`` in the result is ``"N min read"`` with N
    rounded up, at least 1 when the text contains any word, and ``"0 min read"``
    otherwise.

    Raises:
        TypeError: If ``text`` is not a ``str``, or a speed is not a number.
        ValueError: If a speed is not a positive finite number.
    """
    _check_text("reading_time", text)
    wpm = _check_speed("words_per_minute", words_per_minute)
    cpm = _check_speed("cjk_chars_per_minute", cjk_chars_per_minute)

    latin, cjk = _count(text)
    words = latin + cjk
    minutes = latin / wpm + cjk / cpm
    if not math.isfinite(minutes * 60000):
        raise ValueError("reading_time: speed is too small, the estimate is not finite")
    ms = math.floor(minutes * 60000 + 0.5)
    rounded = 0 if words == 0 else max(1, math.ceil(minutes))
    return ReadingTime(words=words, minutes=minutes, ms=ms, text=f"{rounded} min read")
