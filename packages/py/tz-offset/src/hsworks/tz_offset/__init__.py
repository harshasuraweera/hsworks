"""Time zone offset helpers using the platform time zone database."""

from __future__ import annotations

import re
import zoneinfo
from collections.abc import Mapping
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone

__all__ = [
    "LocalTime",
    "format_offset",
    "from_local",
    "get_offset",
    "is_valid_time_zone",
    "to_local",
]

_MIN_INSTANT = -2_208_988_800_000
_MAX_INSTANT = 7_258_118_400_000
_DAY_MS = 86_400_000
_MAX_TZ_LENGTH = 64
_TZ_NAME_RE = re.compile(r"\A[A-Za-z][A-Za-z0-9_+/-]*\Z")
_EPOCH = datetime(1970, 1, 1, tzinfo=timezone.utc)
_DAYS_IN_MONTH = (31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31)
_DISAMBIGUATIONS = frozenset({"compatible", "earlier", "later", "reject"})


@dataclass(frozen=True)
class LocalTime:
    """Local calendar fields and UTC offset at an instant."""

    year: int
    month: int
    day: int
    hour: int
    minute: int
    second: int
    millisecond: int
    weekday: int
    offset_minutes: int


def _is_int(value: object) -> bool:
    return isinstance(value, int) and not isinstance(value, bool)


def _assert_instant(instant: int) -> int:
    if not _is_int(instant):
        raise TypeError(f"tz-offset: instant must be an int, got {type(instant).__name__}")
    if instant < _MIN_INSTANT or instant >= _MAX_INSTANT:
        raise ValueError(
            f"tz-offset: instant must be in [{_MIN_INSTANT}, {_MAX_INSTANT}), got {instant}"
        )
    return instant


def _assert_time_zone_str(time_zone: str) -> None:
    if not isinstance(time_zone, str):
        raise TypeError(f"tz-offset: time_zone must be a str, got {type(time_zone).__name__}")


def _matches_tz_syntax(time_zone: str) -> bool:
    return 0 < len(time_zone) <= _MAX_TZ_LENGTH and _TZ_NAME_RE.fullmatch(time_zone) is not None


def _resolve_zone(time_zone: str) -> zoneinfo.ZoneInfo | None:
    if time_zone == "UTC":
        return None
    if not _matches_tz_syntax(time_zone):
        label = f"{time_zone[:64]}..." if len(time_zone) > 64 else time_zone
        raise ValueError(f"tz-offset: invalid time zone {label!r}")
    try:
        return zoneinfo.ZoneInfo(time_zone)
    except (zoneinfo.ZoneInfoNotFoundError, ValueError) as exc:
        if isinstance(exc, zoneinfo.ZoneInfoNotFoundError) and not zoneinfo.available_timezones():
            raise ValueError(
                f"tz-offset: time zone database is unavailable (cannot look up {time_zone!r})"
            ) from exc
        raise ValueError(f"tz-offset: unknown time zone {time_zone!r}") from exc


def _offset_seconds_at(instant: int, zone: zoneinfo.ZoneInfo | None) -> int:
    if zone is None:
        return 0
    utc_dt = _EPOCH + timedelta(milliseconds=instant)
    local_dt = utc_dt.astimezone(zone)
    offset = local_dt.utcoffset()
    if offset is None:
        return 0
    return offset.days * 86400 + offset.seconds


def _trunc_div_60(seconds: int) -> int:
    quotient = abs(seconds) // 60
    return -quotient if seconds < 0 else quotient


def _is_leap_year(year: int) -> bool:
    return (year % 4 == 0 and year % 100 != 0) or year % 400 == 0


def _days_in_month(year: int, month: int) -> int:
    if month == 2 and _is_leap_year(year):
        return 29
    return _DAYS_IN_MONTH[month - 1]


def _read_mapping_part(parts: Mapping[str, int], key: str, *, required: bool) -> int:
    if key not in parts:
        if required:
            raise TypeError(f"tz-offset: missing required part {key!r}")
        return 0
    value = parts[key]
    if not _is_int(value):
        raise TypeError(f"tz-offset: part {key!r} must be an int, got {type(value).__name__}")
    return value


def _assert_part_range(name: str, value: int, minimum: int, maximum: int) -> None:
    if value < minimum or value > maximum:
        raise ValueError(f"tz-offset: {name!r} must be in {minimum}..{maximum}, got {value}")


def is_valid_time_zone(time_zone: object) -> bool:
    """Return whether ``time_zone`` is a valid, supported IANA time zone name.

    Returns ``False`` for non-strings, malformed names, offset-style names such as
    ``'+05:00'``, and unknown zones instead of raising. ``'UTC'`` is always valid.
    """
    if not isinstance(time_zone, str):
        return False
    if time_zone == "UTC":
        return True
    if not _matches_tz_syntax(time_zone):
        return False
    try:
        zoneinfo.ZoneInfo(time_zone)
    except (zoneinfo.ZoneInfoNotFoundError, ValueError):
        return False
    return True


def get_offset(instant: int, time_zone: str) -> int:
    """Return the UTC offset in minutes (east positive) of ``time_zone`` at ``instant``.

    Raises:
        TypeError: If ``instant`` is not an ``int`` (or is a ``bool``), or ``time_zone``
            is not a ``str``.
        ValueError: If ``instant`` is out of range ``[1900-01-01, 2200-01-01)``, or
            ``time_zone`` is unknown, invalid, or unavailable.
    """
    _assert_time_zone_str(time_zone)
    ms = _assert_instant(instant)
    zone = _resolve_zone(time_zone)
    return _trunc_div_60(_offset_seconds_at(ms, zone))


def to_local(instant: int, time_zone: str) -> LocalTime:
    """Convert ``instant`` (epoch milliseconds) to local calendar fields in ``time_zone``.

    Raises:
        TypeError: If ``instant`` is not an ``int`` (or is a ``bool``), or ``time_zone``
            is not a ``str``.
        ValueError: If ``instant`` is out of range ``[1900-01-01, 2200-01-01)``, or
            ``time_zone`` is unknown, invalid, or unavailable.
    """
    _assert_time_zone_str(time_zone)
    ms = _assert_instant(instant)
    zone = _resolve_zone(time_zone)

    utc_dt = _EPOCH + timedelta(milliseconds=ms)
    millisecond = ms % 1000

    if zone is None:
        return LocalTime(
            year=utc_dt.year,
            month=utc_dt.month,
            day=utc_dt.day,
            hour=utc_dt.hour,
            minute=utc_dt.minute,
            second=utc_dt.second,
            millisecond=millisecond,
            weekday=(utc_dt.weekday() + 1) % 7,
            offset_minutes=0,
        )

    local_dt = utc_dt.astimezone(zone)
    offset = local_dt.utcoffset()
    offset_seconds = 0 if offset is None else offset.days * 86400 + offset.seconds
    return LocalTime(
        year=local_dt.year,
        month=local_dt.month,
        day=local_dt.day,
        hour=local_dt.hour,
        minute=local_dt.minute,
        second=local_dt.second,
        millisecond=millisecond,
        weekday=(local_dt.weekday() + 1) % 7,
        offset_minutes=_trunc_div_60(offset_seconds),
    )


def from_local(
    parts: Mapping[str, int] | LocalTime,
    time_zone: str,
    *,
    disambiguation: str = "compatible",
) -> int:
    """Convert local calendar ``parts`` in ``time_zone`` back to an epoch millisecond instant.

    Resolves DST gaps and overlaps according to ``disambiguation`` (default ``"compatible"``).
    Extra mapping keys (such as ``"weekday"``) are ignored.

    Raises:
        TypeError: If ``parts`` is not a mapping or ``LocalTime``, is missing a required part,
            has a non-integer part, ``time_zone`` is not a ``str``, or ``disambiguation`` is
            not a ``str``.
        ValueError: If any part is out of range, the date does not exist in the Gregorian
            calendar, ``time_zone`` or ``disambiguation`` is invalid, ``disambiguation`` is
            ``"reject"`` on a gap or overlap, or the resulting instant lies outside
            ``[1900-01-01, 2200-01-01)``.
    """
    if isinstance(parts, LocalTime):
        year = parts.year
        month = parts.month
        day = parts.day
        hour = parts.hour
        minute = parts.minute
        second = parts.second
        millisecond = parts.millisecond
        for key, val in (
            ("year", year),
            ("month", month),
            ("day", day),
            ("hour", hour),
            ("minute", minute),
            ("second", second),
            ("millisecond", millisecond),
        ):
            if not _is_int(val):
                raise TypeError(f"tz-offset: part {key!r} must be an int, got {type(val).__name__}")
    elif isinstance(parts, Mapping):
        year = _read_mapping_part(parts, "year", required=True)
        month = _read_mapping_part(parts, "month", required=True)
        day = _read_mapping_part(parts, "day", required=True)
        hour = _read_mapping_part(parts, "hour", required=False)
        minute = _read_mapping_part(parts, "minute", required=False)
        second = _read_mapping_part(parts, "second", required=False)
        millisecond = _read_mapping_part(parts, "millisecond", required=False)
    else:
        raise TypeError(
            f"tz-offset: parts must be a mapping or LocalTime, got {type(parts).__name__}"
        )

    _assert_time_zone_str(time_zone)
    if not isinstance(disambiguation, str):
        raise TypeError(
            f"tz-offset: disambiguation must be a str, got {type(disambiguation).__name__}"
        )

    _assert_part_range("year", year, 1, 9999)
    _assert_part_range("month", month, 1, 12)
    _assert_part_range("day", day, 1, _days_in_month(year, month))
    _assert_part_range("hour", hour, 0, 23)
    _assert_part_range("minute", minute, 0, 59)
    _assert_part_range("second", second, 0, 59)
    _assert_part_range("millisecond", millisecond, 0, 999)

    if disambiguation not in _DISAMBIGUATIONS:
        raise ValueError(f"tz-offset: unknown disambiguation {disambiguation!r}")

    zone = _resolve_zone(time_zone)

    local_delta = (
        datetime(year, month, day, hour, minute, second, millisecond * 1000, tzinfo=timezone.utc)
        - _EPOCH
    )
    local_as_utc = (
        local_delta.days * 86_400_000
        + local_delta.seconds * 1000
        + local_delta.microseconds // 1000
    )

    if local_as_utc < _MIN_INSTANT - 2 * _DAY_MS or local_as_utc >= _MAX_INSTANT + 2 * _DAY_MS:
        raise ValueError("tz-offset: resulting instant is out of range")

    if zone is None:
        result = local_as_utc
    else:
        offset_a = _offset_seconds_at(local_as_utc - _DAY_MS, zone)
        offset_b = _offset_seconds_at(local_as_utc + _DAY_MS, zone)
        cand_a = local_as_utc - offset_a * 1000
        cand_b = local_as_utc - offset_b * 1000

        candidates: list[int] = []
        if _offset_seconds_at(cand_a, zone) == offset_a:
            candidates.append(cand_a)
        if cand_b != cand_a and _offset_seconds_at(cand_b, zone) == offset_b:
            candidates.append(cand_b)

        if len(candidates) == 1:
            result = candidates[0]
        elif len(candidates) == 2:
            if disambiguation == "reject":
                raise ValueError("tz-offset: ambiguous local time (DST overlap)")
            result = max(candidates) if disambiguation == "later" else min(candidates)
        else:
            if disambiguation == "reject":
                raise ValueError("tz-offset: nonexistent local time (DST gap)")
            result = cand_b if disambiguation == "earlier" else cand_a

    if result < _MIN_INSTANT or result >= _MAX_INSTANT:
        raise ValueError("tz-offset: resulting instant is out of range")
    return result


def format_offset(minutes: int, *, colon: bool = True) -> str:
    """Format a UTC offset in minutes as ``+HH:MM`` / ``-HH:MM`` (or ``+HHMM`` / ``-HHMM``).

    Raises:
        TypeError: If ``minutes`` is not an ``int`` (or is a ``bool``), or ``colon`` is
            not a ``bool``.
        ValueError: If ``minutes`` is not in ``-1439..1439``.
    """
    if not _is_int(minutes):
        raise TypeError(f"tz-offset: minutes must be an int, got {type(minutes).__name__}")
    if minutes < -1439 or minutes > 1439:
        raise ValueError(f"tz-offset: minutes must be in -1439..1439, got {minutes}")
    if not isinstance(colon, bool):
        raise TypeError(f"tz-offset: colon must be a bool, got {type(colon).__name__}")

    sign = "-" if minutes < 0 else "+"
    abs_minutes = abs(minutes)
    hours = abs_minutes // 60
    mins = abs_minutes % 60
    sep = ":" if colon else ""
    return f"{sign}{hours:02d}{sep}{mins:02d}"
