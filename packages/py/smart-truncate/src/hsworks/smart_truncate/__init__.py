"""Truncate text at word boundaries with a configurable ellipsis."""

from __future__ import annotations

__all__ = ["truncate"]

_WHITESPACE = "".join(
    chr(c)
    for c in (
        *range(9, 14),
        0x20,
        0x85,
        0xA0,
        0x1680,
        *range(0x2000, 0x200B),
        0x2028,
        0x2029,
        0x202F,
        0x205F,
        0x3000,
    )
)
_PUNCTUATION = ",.;:!?-–—…/\\()[]{}\"'«»“”‘’、。，！？"  # noqa: RUF001
_TRIM = _WHITESPACE + _PUNCTUATION


def _take_head(text: str, n: int, word_boundary: bool) -> str:
    hard = text[:n]
    if not word_boundary:
        return hard
    cut = (
        n
        if text[n] in _WHITESPACE
        else max((i for i in range(n - 1, -1, -1) if text[i] in _WHITESPACE), default=-1)
    )
    candidate = text[:cut].rstrip(_TRIM) if cut >= 0 else ""
    return candidate or hard.rstrip(_TRIM)


def _take_tail(text: str, n: int, word_boundary: bool) -> str:
    start = len(text) - n
    hard = text[start:]
    if not word_boundary:
        return hard
    cut = 0
    if text[start - 1] not in _WHITESPACE:
        cut = next((i + 1 for i, ch in enumerate(hard) if ch in _WHITESPACE), -1)
    candidate = hard[cut:].lstrip(_TRIM) if cut >= 0 else ""
    return candidate or hard.lstrip(_TRIM)


def truncate(
    text: str,
    max_length: int,
    *,
    ellipsis: str = "…",
    position: str = "end",
    word_boundary: bool = True,
) -> str:
    """Shorten ``text`` to at most ``max_length`` code points, ellipsis included.

    Text that already fits is returned unchanged. With ``word_boundary`` the cut falls on the
    last whitespace that fits and trailing whitespace and punctuation are dropped before the
    ellipsis; if no boundary fits, the text is cut mid-word. If the ellipsis alone is longer
    than ``max_length``, the ellipsis truncated to ``max_length`` is returned.

    Args:
        text: The text to shorten.
        max_length: Maximum result length in code points. A non-negative integer.
        ellipsis: Marker inserted where text was removed.
        position: Where to remove text from: ``"end"``, ``"start"`` or ``"middle"``.
        word_boundary: Cut at whitespace instead of mid-word when possible.

    Returns:
        The truncated text.

    Raises:
        TypeError: If ``text`` or ``ellipsis`` is not a string.
        ValueError: If ``max_length`` is not a non-negative integer or ``position`` is invalid.
    """
    if not isinstance(text, str):
        raise TypeError(f"text must be a string, got {type(text).__name__}")
    if not isinstance(max_length, int) or isinstance(max_length, bool) or max_length < 0:
        raise ValueError(f"max_length must be a non-negative integer, got {max_length!r}")
    if not isinstance(ellipsis, str):
        raise TypeError(f"ellipsis must be a string, got {type(ellipsis).__name__}")
    if position not in ("end", "start", "middle"):
        raise ValueError(f"position must be 'end', 'start' or 'middle', got {position!r}")

    if len(text) <= max_length:
        return text
    if len(ellipsis) >= max_length:
        return ellipsis[:max_length]

    budget = max_length - len(ellipsis)
    if position == "end":
        return _take_head(text, budget, word_boundary) + ellipsis
    if position == "start":
        return ellipsis + _take_tail(text, budget, word_boundary)
    head_budget = (budget + 1) // 2
    tail_budget = budget - head_budget
    head = _take_head(text, head_budget, word_boundary) if head_budget else ""
    tail = _take_tail(text, tail_budget, word_boundary) if tail_budget else ""
    return head + ellipsis + tail
