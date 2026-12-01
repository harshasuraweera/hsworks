"""Convert any string into a URL-safe slug with Unicode transliteration."""

from __future__ import annotations

import re
import unicodedata
from collections.abc import Iterable

__all__ = ["slugify"]

# Characters that NFKD normalization does not reduce to ASCII.
_CHAR_MAP = {
    "ß": "ss", "ẞ": "SS", "æ": "ae", "Æ": "AE", "œ": "oe", "Œ": "OE", "ø": "o", "Ø": "O",
    "đ": "d", "Đ": "D", "ð": "d", "Ð": "D", "þ": "th", "Þ": "TH", "ł": "l", "Ł": "L",
    "ı": "i", "ħ": "h", "Ħ": "H", "ŋ": "n", "Ŋ": "N", "&": " and ", "@": " at ",
}  # fmt: skip

_NON_ALNUM = re.compile(r"[^A-Za-z0-9]+")


def slugify(
    text: str,
    *,
    separator: str = "-",
    lowercase: bool = True,
    max_length: int | None = None,
    replacements: Iterable[tuple[str, str]] = (),
) -> str:
    """Convert ``text`` into a URL-safe slug.

    Accented Latin letters are transliterated (``é`` -> ``e``, ``ß`` -> ``ss``); any other
    character that is not an ASCII letter or digit becomes a word break. Characters from
    other scripts are removed unless mapped with ``replacements``.

    Args:
        text: The string to convert.
        separator: String placed between words. May be empty.
        lowercase: Lowercase the result.
        max_length: Maximum length. The slug is cut at the last whole word that fits.
        replacements: Extra ``(from, to)`` pairs applied before anything else, in order.

    Raises:
        TypeError: If ``text`` or ``separator`` is not a string.
        ValueError: If ``max_length`` is not a positive integer.
    """
    if not isinstance(text, str):
        raise TypeError(f"slugify: expected a string, got {type(text).__name__}")
    if not isinstance(separator, str):
        raise TypeError("slugify: separator must be a string")
    if max_length is not None and (
        isinstance(max_length, bool) or not isinstance(max_length, int) or max_length < 1
    ):
        raise ValueError("slugify: max_length must be a positive integer")

    for old, new in replacements:
        if old:
            text = text.replace(old, new)
    text = unicodedata.normalize("NFKD", text)
    text = "".join(
        _CHAR_MAP.get(ch, ch) for ch in text if not unicodedata.category(ch).startswith("M")
    )

    words = [w.lower() if lowercase else w for w in _NON_ALNUM.split(text) if w]
    if max_length is None:
        return separator.join(words)

    # Keep whole words while they fit; a single overlong first word is hard-cut.
    slug = ""
    for word in words:
        candidate = f"{slug}{separator}{word}" if slug else word
        if len(candidate) > max_length:
            break
        slug = candidate
    return slug or (words[0][:max_length] if words else "")
