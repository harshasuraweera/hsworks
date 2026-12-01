"""Remove ANSI escape codes from terminal output.

Implemented as a hand-written scanner rather than one large regular expression,
so run time is linear in the input length even for hostile input.
"""

from __future__ import annotations

import re
from typing import Any

__all__ = ["has_ansi", "strip_ansi"]

_CANDIDATE = re.compile("[\x1b\x9b]")


def _csi_end(s: str, start: int) -> int:
    n = len(s)
    j = start
    while j < n and "0" <= s[j] <= "?":
        j += 1
    while j < n and " " <= s[j] <= "/":
        j += 1
    if j < n and "@" <= s[j] <= "~":
        return j + 1
    return -1


def _sequence_end(s: str, i: int, state: list[bool]) -> int:
    """Return the index past the escape sequence at ``i``, or -1 if none.

    ``state[0]`` is set once an OSC scan found no terminator, so later OSC scans
    are skipped and total work stays linear.
    """
    n = len(s)
    if s[i] == "\x9b":
        return _csi_end(s, i + 1)
    if i + 1 >= n:
        return -1
    nxt = s[i + 1]
    if nxt == "[":
        return _csi_end(s, i + 2)
    if nxt == "]":
        if state[0]:
            return -1
        for j in range(i + 2, n):
            c = s[j]
            if c == "\x07":
                return j + 1
            if c == "\x1b" and j + 1 < n and s[j + 1] == "\\":
                return j + 2
        state[0] = True
        return -1
    j = i + 1
    while j < n and " " <= s[j] <= "/":
        j += 1
    if j < n and "0" <= s[j] <= "~":
        return j + 1
    return -1


def _check(fn: str, text: Any) -> None:
    if not isinstance(text, str):
        raise TypeError(f"{fn}: expected a str, got {type(text).__name__}")


def strip_ansi(text: str) -> str:
    """Remove ANSI/VT escape sequences from ``text``.

    Removes CSI sequences (including private modes such as ``ESC[?25l`` and the
    8-bit ``\\u009b`` form), OSC sequences ended by BEL or ``ESC \\`` (OSC 8
    hyperlinks keep their visible text) and simple two-character escapes such as
    ``ESC c``. Incomplete or malformed sequences are left untouched.

    Raises:
        TypeError: If ``text`` is not a string.
    """
    _check("strip_ansi", text)
    state = [False]
    parts: list[str] = []
    copied = 0
    pos = 0
    while True:
        m = _CANDIDATE.search(text, pos)
        if m is None:
            break
        end = _sequence_end(text, m.start(), state)
        if end < 0:
            pos = m.start() + 1
            continue
        parts.append(text[copied : m.start()])
        copied = end
        pos = end
    if copied == 0:
        return text
    parts.append(text[copied:])
    return "".join(parts)


def has_ansi(text: str) -> bool:
    """Return ``True`` if ``text`` contains an escape sequence ``strip_ansi`` removes.

    Raises:
        TypeError: If ``text`` is not a string.
    """
    _check("has_ansi", text)
    return strip_ansi(text) != text
