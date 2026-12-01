"""Format milliseconds as human-readable durations like "2h 5m"."""

from __future__ import annotations

import math
from collections.abc import Iterable
from datetime import timedelta

__all__ = ["humanize_duration"]

_MAX_SAFE = 2**53 - 1
_SECOND = 1000
_MINUTE = 60 * _SECOND
_HOUR = 60 * _MINUTE
_DAY = 24 * _HOUR

# (short name, size in ms, long name)
_SIZES = [
    ("y", 365 * _DAY, "year"),
    ("mo", 30 * _DAY, "month"),
    ("w", 7 * _DAY, "week"),
    ("d", _DAY, "day"),
    ("h", _HOUR, "hour"),
    ("m", _MINUTE, "minute"),
    ("s", _SECOND, "second"),
    ("ms", 1, "millisecond"),
]
_NAMES = {s[0] for s in _SIZES}
_DEFAULT = {"y", "mo", "w", "d", "h", "m", "s"}


def _decompose(total: float, active: list[int]) -> list[int]:
    rest = total
    out = []
    for i in active:
        size = _SIZES[i][1]
        v = math.floor(rest / size)
        rest -= v * size
        out.append(v)
    return out


def humanize_duration(
    ms: int | float | timedelta,
    *,
    largest: int | None = None,
    units: Iterable[str] | None = None,
    long: bool = False,
    delimiter: str | None = None,
    round: bool = False,
) -> str:
    """Format a duration in milliseconds as human-readable text such as ``"2h 5m"``.

    Units are ``y`` (365 days), ``mo`` (30 days), ``w``, ``d``, ``h``, ``m``, ``s``
    and ``ms``. Zero-valued units are skipped. Negative durations get a leading ``-``.

    Args:
        ms: Duration in milliseconds (finite, fractions allowed) or a ``timedelta``.
        largest: Maximum number of non-zero units to show (positive integer).
        units: Units allowed in the output. Default ``y, mo, w, d, h, m, s`` (plus
            ``ms`` below one second).
        long: Use full unit names ("2 hours, 5 minutes").
        delimiter: Separator between units. Default ``" "`` (short) or ``", "`` (long).
        round: Round the smallest shown unit instead of truncating.

    Returns:
        The formatted duration.

    Raises:
        TypeError: If ``ms`` is not a number or ``timedelta``, ``units`` is not an
            iterable of strings, ``largest`` is not an integer, or ``delimiter`` is
            not a string.
        ValueError: If ``ms`` is NaN or infinite, its absolute value exceeds
            ``2**53 - 1``, a unit name is unknown, ``units`` is empty, or ``largest``
            is less than 1.
    """
    if isinstance(ms, timedelta):
        value = float(ms.days * 86_400_000 + ms.seconds * 1000 + ms.microseconds / 1000)
    elif isinstance(ms, bool) or not isinstance(ms, (int, float)):
        raise TypeError("ms must be a number")
    else:
        try:
            value = float(ms)
        except OverflowError:
            raise ValueError("ms must be a finite number") from None
    if not math.isfinite(value):
        raise ValueError("ms must be a finite number")
    if abs(value) > _MAX_SAFE:
        raise ValueError("ms must not exceed 2**53 - 1 in absolute value")
    if largest is not None:
        if isinstance(largest, bool) or not isinstance(largest, int):
            raise TypeError("largest must be an integer")
        if largest < 1:
            raise ValueError("largest must be a positive integer")
    if delimiter is not None and not isinstance(delimiter, str):
        raise TypeError("delimiter must be a string")

    absval = abs(value)
    if units is None:
        wanted = _DEFAULT | {"ms"} if 0 < absval < _SECOND else _DEFAULT
    else:
        if isinstance(units, str):
            raise TypeError("units must be an iterable of strings")
        try:
            names = list(units)
        except TypeError:
            raise TypeError("units must be an iterable of strings") from None
        if not names:
            raise ValueError("units must not be empty")
        for u in names:
            if not isinstance(u, str):
                raise TypeError("units must be an iterable of strings")
            if u not in _NAMES:
                raise ValueError(f"unknown unit: {u}")
        wanted = set(names)

    active = [i for i, s in enumerate(_SIZES) if s[0] in wanted]
    values = _decompose(absval, active)
    non_zero = [k for k, v in enumerate(values) if v > 0]
    if largest is not None and len(non_zero) > largest:
        cut = non_zero[largest - 1]
    else:
        cut = len(active) - 1

    if round:
        size = _SIZES[active[cut]][1]
        higher = sum(values[k] * _SIZES[active[k]][1] for k in range(cut))
        bump = 1 if absval - higher - values[cut] * size >= size / 2 else 0
        values = _decompose(higher + (values[cut] + bump) * size, active)
    for k in range(cut + 1, len(values)):
        values[k] = 0

    parts: list[str] = []
    for k, v in enumerate(values):
        if v == 0 or (largest is not None and len(parts) >= largest):
            continue
        short, _, name = _SIZES[active[k]]
        parts.append(f"{v} {name}{'' if v == 1 else 's'}" if long else f"{v}{short}")
    if not parts:
        short, _, name = _SIZES[active[-1]]
        return f"0 {name}s" if long else f"0{short}"
    sep = delimiter if delimiter is not None else (", " if long else " ")
    return ("-" if value < 0 else "") + sep.join(parts)
