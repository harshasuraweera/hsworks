"""Pluralize and singularize English words, with irregulars."""

from __future__ import annotations

import re
from typing import Callable

from ._data import COMPOUND_TAILS, ES_O, IRREGULAR, MEN_SINGULARS, REGULAR_TAILS, UNCOUNTABLE

__all__ = ["is_plural", "is_singular", "plural", "pluralize", "singular"]

_TO_PLURAL: dict[str, str] = dict(IRREGULAR)
_TO_SINGULAR: dict[str, str] = {p: s for s, p in IRREGULAR}

# Unicode White_Space, spelled out so JS and Python agree (their `\s` classes differ).
_WHITESPACE = frozenset(
    "\u0009\u000a\u000b\u000c\u000d\u0020\u0085\u00a0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200a\u2028\u2029\u202f\u205f\u3000"
)
_PLURAL_ES = re.compile(r"(?:ss|us|is|x|z|ch|sh)\Z")
_CONSONANT_Y = re.compile(r"[b-df-hj-np-tv-xz]y\Z")
_CONSONANT_IES = re.compile(r"[b-df-hj-np-tv-xz]ies\Z")
_SINGULAR_ES = re.compile(r"(?:ss|zz|x|ch|sh)es\Z")
_KEEP_S = re.compile(r"(?:ss|us|is)\Z")


_MAX_SAFE = 2**53 - 1


def _check_word(fn: str, word: object) -> None:
    if not isinstance(word, str):
        raise TypeError(f"{fn}: expected a string, got {type(word).__name__}")


def _check_count(fn: str, count: object) -> None:
    if isinstance(count, bool) or not isinstance(count, int) or abs(count) > _MAX_SAFE:
        raise TypeError(f"{fn}: count must be a safe integer")


def _capitalize(s: str) -> str:
    return s[:1].upper() + s[1:]


def _match_case(token: str, result: str) -> str:
    lower = token.lower()
    if len(token) > 1 and token == token.upper() and token != lower:
        return result.upper()
    if token == _capitalize(lower):
        return _capitalize(result)
    # Mixed case (``iPhone``): keep the original letters for the unchanged stem.
    n = 0
    while n < len(lower) and n < len(result) and lower[n] == result[n]:
        n += 1
    if n == 0 and token[0] != token[0].lower():
        return _capitalize(result)
    return token[:n] + result[n:]


def _split_last(text: str) -> tuple[str, str, str] | None:
    """Split into (head, last word, trailing whitespace) with a single scan from the end."""
    end = len(text)
    while end > 0 and text[end - 1] in _WHITESPACE:
        end -= 1
    if end == 0:
        return None
    start = end
    while start > 0 and text[start - 1] not in _WHITESPACE:
        start -= 1
    return text[:start], text[start:end], text[end:]


def _on_last_word(word: str, rule: Callable[[str], str]) -> str:
    parts = _split_last(word)
    if parts is None:
        return word
    head, token, tail = parts
    return head + _match_case(token, rule(token.lower())) + tail


def _compound(w: str, is_plural_tail: bool) -> tuple[str, str] | None:
    """Find the compound tail pair ``(singular_tail, plural_tail)`` that ``w`` ends with."""
    for pair in COMPOUND_TAILS:
        tail = pair[1] if is_plural_tail else pair[0]
        if len(w) <= len(tail) or not w.endswith(tail):
            continue
        if is_plural_tail:
            if w not in MEN_SINGULARS:
                return pair
        elif not any(w.endswith(t) for t in REGULAR_TAILS):
            return pair
    return None


def _plural_rule(w: str) -> str:
    if w in UNCOUNTABLE:
        return w
    irregular = _TO_PLURAL.get(w)
    if irregular is not None:
        return irregular
    if w in _TO_SINGULAR:
        return w
    if _compound(w, True):
        return w
    tail = _compound(w, False)
    if tail:
        return w[: -len(tail[0])] + tail[1]
    if _PLURAL_ES.search(w):
        return w + "es"
    if _CONSONANT_Y.search(w):
        return w[:-1] + "ies"
    if w.endswith("s"):
        return w
    if w in ES_O:
        return w + "es"
    return w + "s"


def _singular_rule(w: str) -> str:
    if w in UNCOUNTABLE:
        return w
    irregular = _TO_SINGULAR.get(w)
    if irregular is not None:
        return irregular
    if w in _TO_PLURAL:
        return w
    tail = _compound(w, True)
    if tail:
        return w[: -len(tail[1])] + tail[0]
    if _compound(w, False):
        return w
    if _CONSONANT_IES.search(w):
        return w[:-3] + "y"
    if _SINGULAR_ES.search(w):
        return w[:-2]
    if w.endswith("oes"):
        return w[:-2] if w[:-2] in ES_O else w[:-1]
    if len(w) > 1 and w.endswith("s") and not _KEEP_S.search(w):
        return w[:-1]
    return w


def plural(word: str, count: int | None = None) -> str:
    """Return the plural form of ``word``.

    Only the last whitespace-delimited word is changed, and its casing
    (``person``, ``Person``, ``PERSON``) is preserved. If ``count`` is given and
    is ``1`` or ``-1``, the singular form is returned instead.

    Raises:
        TypeError: If ``word`` is not a string, or ``count`` is given and is not a safe
            integer (absolute value at most 2**53 - 1).
    """
    _check_word("plural", word)
    if count is not None:
        _check_count("plural", count)
        if count in (1, -1):
            return singular(word)
    return _on_last_word(word, _plural_rule)


def singular(word: str) -> str:
    """Return the singular form of ``word``.

    Only the last whitespace-delimited word is changed and casing is preserved.
    Words that are already singular are returned unchanged.

    Raises:
        TypeError: If ``word`` is not a string.
    """
    _check_word("singular", word)
    return _on_last_word(word, _singular_rule)


def _last_word(word: str) -> str:
    parts = _split_last(word)
    return parts[1].lower() if parts else ""


def is_plural(word: str) -> bool:
    """Return whether ``word`` is plural.

    Uncountable words (``sheep``, ``news``) are both plural and singular. Empty or
    blank input is neither.

    Raises:
        TypeError: If ``word`` is not a string.
    """
    _check_word("is_plural", word)
    w = _last_word(word)
    return w != "" and (w in UNCOUNTABLE or _singular_rule(w) != w)


def is_singular(word: str) -> bool:
    """Return whether ``word`` is singular.

    Uncountable words (``sheep``, ``news``) are both plural and singular. Empty or
    blank input is neither.

    Raises:
        TypeError: If ``word`` is not a string.
    """
    _check_word("is_singular", word)
    w = _last_word(word)
    return w != "" and (w in UNCOUNTABLE or _singular_rule(w) == w)


def pluralize(word: str, count: int, *, inclusive: bool = False) -> str:
    """Pluralize ``word`` according to ``count``.

    Returns the singular for ``1`` and ``-1`` and the plural otherwise (including
    ``0``). With ``inclusive=True`` the count is prefixed: ``pluralize("apple", 3,
    inclusive=True)`` is ``"3 apples"``.

    Raises:
        TypeError: If ``word`` is not a string, or ``count`` is not a safe integer.
    """
    _check_word("pluralize", word)
    _check_count("pluralize", count)
    form = singular(word) if count in (1, -1) else plural(word)
    return f"{count} {form}" if inclusive else form
