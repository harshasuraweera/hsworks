"""Format dates relative to now: "3 days ago", "in 2 hours"."""

from __future__ import annotations

import math
import time
from datetime import datetime, timezone

__all__ = ["relative_time"]

_MAX_EPOCH_MS = 8_640_000_000_000_000
_MAX_SAFE_DIFF = 2**53 - 1
_EPOCH = datetime(1970, 1, 1, tzinfo=timezone.utc)

_SECOND = 1_000
_MINUTE = 60 * _SECOND
_HOUR = 60 * _MINUTE
_DAY = 24 * _HOUR

# (short name, size in ms, long name) matching hsworks-humanize-duration.
_UNITS: tuple[tuple[str, int, str], ...] = (
    ("y", 365 * _DAY, "year"),
    ("mo", 30 * _DAY, "month"),
    ("w", 7 * _DAY, "week"),
    ("d", _DAY, "day"),
    ("h", _HOUR, "hour"),
    ("m", _MINUTE, "minute"),
    ("s", _SECOND, "second"),
)


def _to_epoch_ms(value: object, label: str) -> int:
    if isinstance(value, datetime):
        if value.tzinfo is None or value.utcoffset() is None:
            raise ValueError(f"relative_time: {label} datetime must be timezone-aware")
        delta = value - _EPOCH
        total_us = (delta.days * 86_400 + delta.seconds) * 1_000_000 + delta.microseconds
        ms = total_us // 1_000
    elif isinstance(value, bool) or not isinstance(value, (int, float)):
        raise TypeError(f"relative_time: {label} must be a datetime, int, or float")
    elif isinstance(value, int):
        ms = value
    else:
        if not math.isfinite(value):
            raise ValueError(f"relative_time: {label} must be finite")
        ms = math.floor(value)

    if abs(ms) > _MAX_EPOCH_MS:
        raise ValueError(f"relative_time: {label} must be within ±{_MAX_EPOCH_MS} ms")
    return ms


def _compute_count(abs_diff: int, size: int, round_mode: bool) -> int:
    count, remainder = divmod(abs_diff, size)
    if round_mode and 2 * remainder >= size:
        count += 1
    return count


def relative_time(
    date: datetime | int | float,
    *,
    now: datetime | int | float | None = None,
    long: bool = False,
    round: bool = False,
    now_text: str = "just now",
) -> str:
    """Format ``date`` relative to ``now`` (defaulting to the current time).

    Uses fixed unit sizes (``y`` = 365 days, ``mo`` = 30 days) matching
    ``hsworks-humanize-duration``.

    Args:
        date: Target instant as a timezone-aware ``datetime`` or epoch milliseconds.
        now: Reference instant as a timezone-aware ``datetime`` or epoch milliseconds.
            Defaults to the current time.
        long: Use full unit names (``"3 days ago"`` instead of ``"3d ago"``).
        round: Round to the nearest unit (halves round up) instead of truncating.
        now_text: Text returned when the difference is within the "now" threshold.

    Returns:
        A relative time string such as ``"3d ago"``, ``"in 2 hours"``, or ``"just now"``.

    Raises:
        TypeError: If ``date`` or ``now`` is not a ``datetime``/``int``/``float`` (or is a
            ``bool``), ``long`` or ``round`` is not a ``bool``, or ``now_text`` is not a ``str``.
        ValueError: If a ``datetime`` is naive, a number is non-finite or outside
            ``±8_640_000_000_000_000`` ms, or ``abs(date - now)`` exceeds ``2**53 - 1``.
    """
    date_ms = _to_epoch_ms(date, "date")

    if not isinstance(long, bool):
        raise TypeError("relative_time: long must be a bool")
    if not isinstance(round, bool):
        raise TypeError("relative_time: round must be a bool")
    if not isinstance(now_text, str):
        raise TypeError("relative_time: now_text must be a str")

    now_ms = time.time_ns() // 1_000_000 if now is None else _to_epoch_ms(now, "now")
    diff = date_ms - now_ms
    abs_diff = abs(diff)

    if abs_diff > _MAX_SAFE_DIFF:
        raise ValueError("relative_time: difference between date and now must not exceed 2**53 - 1")

    if abs_diff < (500 if round else 1_000):
        return now_text

    unit_index = len(_UNITS) - 1
    for i, (_, size, _) in enumerate(_UNITS):
        if size <= abs_diff:
            unit_index = i
            break

    short, size, name = _UNITS[unit_index]
    count = _compute_count(abs_diff, size, round)

    if round and unit_index > 0:
        n_short, n_size, n_name = _UNITS[unit_index - 1]
        if count * size >= n_size:
            short, size, name = n_short, n_size, n_name
            count = _compute_count(abs_diff, size, round)

    body = f"{count} {name}{'' if count == 1 else 's'}" if long else f"{count}{short}"
    return f"in {body}" if diff > 0 else f"{body} ago"
