"""Convert strings between camelCase, PascalCase, snake_case, kebab-case and more."""

from __future__ import annotations

import unicodedata

__all__ = [
    "camel_case",
    "constant_case",
    "kebab_case",
    "pascal_case",
    "snake_case",
    "title_case",
    "words",
]


def _check(fn: str, text: object) -> None:
    if not isinstance(text, str):
        raise TypeError(f"{fn}: expected a string, got {type(text).__name__}")


def _is_letter(ch: str) -> bool:
    if not ch:
        return False
    return unicodedata.category(ch).startswith("L")


def _is_upper(ch: str) -> bool:
    return _is_letter(ch) and ch.lower() != ch


def _is_lower(ch: str) -> bool:
    return _is_letter(ch) and ch.upper() != ch


def _is_digit(ch: str) -> bool:
    return unicodedata.category(ch).startswith("N")


def _capitalize(word: str) -> str:
    return word[:1].upper() + word[1:].lower()


def words(text: str) -> list[str]:
    """Split ``text`` into words, preserving their original casing.

    Any character that is not a Unicode letter, mark or number is a separator (space,
    ``-``, ``_``, ``.``, ``/``, punctuation, emoji). Word breaks are also inserted at camel
    humps (``fooBar``), after acronyms (``XMLHttp`` -> ``XML``, ``Http``) and before an
    uppercase letter that follows a digit (``version2Beta`` -> ``version2``, ``Beta``).
    Digits stay attached to the preceding word (``v1.2`` -> ``v1``, ``2``).

    Raises:
        TypeError: If ``text`` is not a string.
    """
    _check("words", text)
    result: list[str] = []
    current = ""
    base = ""  # last non-mark character of ``current``
    for i, ch in enumerate(text):
        is_mark = unicodedata.category(ch).startswith("M")
        if not (_is_letter(ch) or _is_digit(ch) or is_mark):
            if current:
                result.append(current)
            current = ""
            base = ""
            continue
        if is_mark:
            current += ch
            continue
        # Combining marks belong to the character they follow, so look past them.
        prev = base
        j = i + 1
        while j < len(text) and unicodedata.category(text[j]).startswith("M"):
            j += 1
        nxt = text[j] if j < len(text) else ""
        if (
            prev
            and _is_upper(ch)
            and (_is_lower(prev) or _is_digit(prev) or (_is_upper(prev) and _is_lower(nxt)))
        ):
            result.append(current)
            current = ""
        current += ch
        base = ch
    if current:
        result.append(current)
    return result


def camel_case(text: str) -> str:
    """Convert ``text`` to ``camelCase``.

    Raises:
        TypeError: If ``text`` is not a string.
    """
    _check("camel_case", text)
    return "".join(w.lower() if i == 0 else _capitalize(w) for i, w in enumerate(words(text)))


def pascal_case(text: str) -> str:
    """Convert ``text`` to ``PascalCase``.

    Raises:
        TypeError: If ``text`` is not a string.
    """
    _check("pascal_case", text)
    return "".join(_capitalize(w) for w in words(text))


def snake_case(text: str) -> str:
    """Convert ``text`` to ``snake_case``.

    Raises:
        TypeError: If ``text`` is not a string.
    """
    _check("snake_case", text)
    return "_".join(w.lower() for w in words(text))


def kebab_case(text: str) -> str:
    """Convert ``text`` to ``kebab-case``.

    Raises:
        TypeError: If ``text`` is not a string.
    """
    _check("kebab_case", text)
    return "-".join(w.lower() for w in words(text))


def constant_case(text: str) -> str:
    """Convert ``text`` to ``CONSTANT_CASE``.

    Raises:
        TypeError: If ``text`` is not a string.
    """
    _check("constant_case", text)
    return "_".join(w.upper() for w in words(text))


def title_case(text: str) -> str:
    """Convert ``text`` to ``Title Case`` (space separated, each word capitalized).

    Raises:
        TypeError: If ``text`` is not a string.
    """
    _check("title_case", text)
    return " ".join(_capitalize(w) for w in words(text))
