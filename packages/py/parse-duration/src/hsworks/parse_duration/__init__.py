"""Parse human duration strings ("1h30m", "2 days", "PT1H30M") into milliseconds.

The inverse of ``hsworks.humanize_duration``, with the same unit sizes.
"""

from __future__ import annotations

import json
from typing import NoReturn

__all__ = ["parse_duration"]

_MS = {
    "ms": 1,
    "s": 1000,
    "m": 60000,
    "h": 3600000,
    "d": 86400000,
    "w": 604800000,
    "mo": 2592000000,
    "y": 31536000000,
}

_ALIASES = {
    "ms": "ms",
    "msec": "ms",
    "msecs": "ms",
    "millisecond": "ms",
    "milliseconds": "ms",
    "s": "s",
    "sec": "s",
    "secs": "s",
    "second": "s",
    "seconds": "s",
    "m": "m",
    "min": "m",
    "mins": "m",
    "minute": "m",
    "minutes": "m",
    "h": "h",
    "hr": "h",
    "hrs": "h",
    "hour": "h",
    "hours": "h",
    "d": "d",
    "day": "d",
    "days": "d",
    "w": "w",
    "wk": "w",
    "wks": "w",
    "week": "w",
    "weeks": "w",
    "mo": "mo",
    "mos": "mo",
    "month": "mo",
    "months": "mo",
    "y": "y",
    "yr": "y",
    "yrs": "y",
    "year": "y",
    "years": "y",
}

_MAX_SAFE_INTEGER = 9007199254740991
_MAX_FRACTION_DIGITS = 12
_MAX_INT_DIGITS = 16  # 10**16 > MAX_SAFE_INTEGER
_ISO_ORDER = ("Y", "M", "W", "D", "H", "M", "S")
_ISO_UNITS = {
    "Y": _MS["y"],
    "W": _MS["w"],
    "D": _MS["d"],
    "H": _MS["h"],
    "S": _MS["s"],
}

# Terms are tuples of (digits of the number without the decimal point,
# fraction digit count, unit size in ms).


class _Scanner:
    def __init__(self, s: str) -> None:
        self.s = s
        self.pos = 0
        self.too_big = False

    def fail(self, message: str, at: int | None = None) -> NoReturn:
        if at is None:
            at = self.pos
        shown = self.s[:40] + "..." if len(self.s) > 40 else self.s
        raise ValueError(f"parse_duration: {message} at index {at} in {_quote(shown)}")

    def is_digit(self, i: int) -> bool:
        return "0" <= self.s[i] <= "9"

    def is_space(self, i: int) -> bool:
        return self.s[i] in " \t\n\v\f\r"

    def skip_space(self) -> None:
        while self.pos < len(self.s) and self.is_space(self.pos):
            self.pos += 1

    def number(self, marks: str) -> tuple[int, int] | None:
        """Read ``digits[.digits]`` (or ``.digits``); None if no number starts here."""
        s = self.s
        start = self.pos
        i = start
        while i < len(s) and self.is_digit(i):
            i += 1
        int_end = i
        frac_start = frac_end = i
        if i < len(s) and s[i] in marks:
            frac_start = i + 1
            frac_end = frac_start
            while frac_end < len(s) and self.is_digit(frac_end):
                frac_end += 1
            if frac_end == frac_start:
                self.fail("expected digits after decimal point", frac_start)
            i = frac_end
        if int_end == start and frac_end == frac_start:
            return None
        int_part = s[start:int_end].lstrip("0")
        if len(int_part) > _MAX_INT_DIGITS:
            self.too_big = True
            int_part = "0"
        frac = s[frac_start : min(frac_end, frac_start + _MAX_FRACTION_DIGITS)]
        self.pos = i
        return int((int_part + frac) or "0"), len(frac)


def _quote(text: str) -> str:
    return json.dumps(text, ensure_ascii=False)


def _unexpected(sc: _Scanner) -> NoReturn:
    sc.fail(f"unexpected character {_quote(sc.s[sc.pos])}")


def _parse_iso(sc: _Scanner, terms: list[tuple[int, int, int]]) -> None:
    s = sc.s
    sc.pos += 1  # P
    stage = 0
    in_time = False
    time_items = 0
    items = 0
    while sc.pos < len(s):
        c = s[sc.pos]
        if c in "Tt" and not in_time:
            in_time = True
            sc.pos += 1
            stage = 4
            continue
        num = sc.number(".,")
        if num is None:
            _unexpected(sc)
        at = sc.pos
        d = s[sc.pos].upper() if sc.pos < len(s) and s[sc.pos].isascii() else ""
        idx = -1
        for j in range(stage, len(_ISO_ORDER)):
            if _ISO_ORDER[j] == d and (j >= 4) == in_time:
                idx = j
                break
        if idx < 0:
            if sc.pos >= len(s):
                sc.fail("missing designator", at)
            sc.fail(f"unexpected or out-of-order designator {_quote(s[sc.pos])}", at)
        sc.pos += 1
        stage = idx + 1
        unit = _MS["mo"] if idx == 1 else _MS["m"] if idx == 5 else _ISO_UNITS[d]
        terms.append((num[0], num[1], unit))
        items += 1
        if in_time:
            time_items += 1
    if in_time and time_items == 0:
        sc.fail('expected a value after "T"', len(s))
    if items == 0:
        sc.fail("expected at least one component", len(s))


def _parse_text(sc: _Scanner, terms: list[tuple[int, int, int]]) -> None:
    s = sc.s
    seen: set[str] = set()
    while True:
        sc.skip_space()
        num = sc.number(".")
        if num is None:
            if sc.pos >= len(s):
                sc.fail("expected a number")
            _unexpected(sc)
        after_num = sc.pos
        sc.skip_space()
        u_start = sc.pos
        while sc.pos < len(s) and ("a" <= s[sc.pos] <= "z" or "A" <= s[sc.pos] <= "Z"):
            sc.pos += 1
        word = s[u_start : sc.pos].lower()
        if word == "":
            if terms:
                sc.fail("missing unit", after_num)
            terms.append((num[0], num[1], 1))
            sc.skip_space()
            if sc.pos < len(s):
                _unexpected(sc)
            return
        unit = _ALIASES.get(word)
        if unit is None:
            sc.fail(f"unknown unit {_quote(word)}", u_start)
        if unit in seen:
            sc.fail(f"duplicate unit {_quote(word)}", u_start)
        seen.add(unit)
        terms.append((num[0], num[1], _MS[unit]))
        sc.skip_space()
        if sc.pos < len(s) and s[sc.pos] == ",":
            sc.pos += 1
            sc.skip_space()
            if sc.pos >= len(s):
                sc.fail("trailing comma")
        if sc.pos >= len(s):
            return


def parse_duration(text: str, *, unit: str = "ms") -> int | float:
    """Parse a human duration string into a number of ``unit`` (milliseconds by default).

    Accepts compact and spaced forms (``"1h30m"``, ``"1h 30m"``,
    ``"3 hours, 15 minutes"``), decimals (``"1.5h"``), an optional leading sign and
    ISO 8601 durations (``"PT1H30M"``, ``"P1Y2M3DT4H5M6.5S"``). Units are ``y``
    (365 days), ``mo`` (30 days), ``w``, ``d``, ``h``, ``m``, ``s`` and ``ms``,
    case-insensitive, with long, plural and common abbreviated names. A bare number is
    milliseconds. A unit may appear only once per string.

    Fraction digits beyond the twelfth are ignored. Only ASCII digits, letters and
    whitespace are recognised. Error indexes count Python characters (code points), while
    the JavaScript version counts UTF-16 units; they differ only after non-BMP characters.

    Returns an ``int`` when the result is exact, otherwise a ``float``; negative for a
    leading ``-``.

    Raises:
        TypeError: If ``text`` is not a string or ``unit`` is not a string.
        ValueError: If ``text`` is empty or malformed, has an unknown or duplicate unit,
            exceeds 9007199254740991 milliseconds in absolute value, or ``unit`` is not
            a known unit.
    """
    if not isinstance(text, str):
        raise TypeError(f"parse_duration: text must be a string, got {type(text).__name__}")
    if not isinstance(unit, str):
        raise TypeError("parse_duration: unit must be a string")
    if unit not in _MS:
        raise ValueError(f"parse_duration: unknown unit {_quote(unit)}")

    sc = _Scanner(text)
    sc.skip_space()
    if sc.pos >= len(text):
        sc.fail("empty input", 0)
    negative = False
    if text[sc.pos] in "+-":
        negative = text[sc.pos] == "-"
        sc.pos += 1
    terms: list[tuple[int, int, int]] = []
    if sc.pos < len(text) and text[sc.pos] in "Pp":
        _parse_iso(sc, terms)
    else:
        _parse_text(sc, terms)
    if sc.too_big:
        raise ValueError("parse_duration: duration exceeds 9007199254740991 milliseconds")

    digits = max(k for _, k, _ in terms)
    scale = 10**digits
    total = sum(n * size * 10 ** (digits - k) for n, k, size in terms)
    if total > _MAX_SAFE_INTEGER * scale:
        raise ValueError("parse_duration: duration exceeds 9007199254740991 milliseconds")

    den = scale * _MS[unit]
    q, r = divmod(total, den)
    value: int | float = q if r == 0 else total / den
    return -value if negative and value != 0 else value
