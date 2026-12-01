"""Add and count business days on calendar dates (YYYY-MM-DD) with custom weekends and holidays."""

from __future__ import annotations

import re
from bisect import bisect_left
from collections.abc import Iterable

__all__ = ["add_business_days", "business_days_between", "is_business_day"]

_MIN_DAY = -719162  # 0001-01-01
_MAX_DAY = 2932896  # 9999-12-31
_MAX_DAYS_OFFSET = 1_000_000
_ALL_WEEKEND_MASK = 0b1111111
_DAYS_IN_MONTH = (0, 31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31)
_DATE_RE = re.compile(r"[0-9]{4}-[0-9]{2}-[0-9]{2}")
_DIRECT_STEP_THRESHOLD = 100


def _days_from_civil(year: int, month: int, day: int) -> int:
    y = year - (1 if month <= 2 else 0)
    era = y // 400
    yoe = y - era * 400
    doy = (153 * (month + (-3 if month > 2 else 9)) + 2) // 5 + day - 1
    doe = yoe * 365 + yoe // 4 - yoe // 100 + doy
    return era * 146097 + doe - 719468


def _civil_from_days(day_number: int) -> tuple[int, int, int]:
    z = day_number + 719468
    era = z // 146097
    doe = z - era * 146097
    yoe = (doe - doe // 1460 + doe // 36524 - doe // 146096) // 365
    y = yoe + era * 400
    doy = doe - (365 * yoe + yoe // 4 - yoe // 100)
    mp = (5 * doy + 2) // 153
    d = doy - (153 * mp + 2) // 5 + 1
    m = mp + (3 if mp < 10 else -9)
    if m <= 2:
        y += 1
    return y, m, d


def _format_date(day_number: int) -> str:
    y, m, d = _civil_from_days(day_number)
    return f"{y:04d}-{m:02d}-{d:02d}"


def _parse_date(value: object, context: str) -> int:
    if not isinstance(value, str):
        raise TypeError(f"{context} must be a str, got {type(value).__name__}")
    if len(value) != 10 or _DATE_RE.fullmatch(value) is None:
        raise ValueError(f"{context} must be a valid YYYY-MM-DD date string")
    year = int(value[0:4])
    month = int(value[5:7])
    day = int(value[8:10])
    if year < 1 or year > 9999 or month < 1 or month > 12:
        raise ValueError(f"{context} has out-of-range year or month: {value}")
    is_leap = year % 4 == 0 and (year % 100 != 0 or year % 400 == 0)
    max_day = 29 if month == 2 and is_leap else _DAYS_IN_MONTH[month]
    if day < 1 or day > max_day:
        raise ValueError(f"{context} is not a real calendar date: {value}")
    return _days_from_civil(year, month, day)


def _is_weekend_day(day_number: int, weekend_mask: int) -> bool:
    return (weekend_mask & (1 << ((day_number + 4) % 7))) != 0


def _parse_options(
    weekend: Iterable[int],
    holidays: Iterable[str],
    fn_name: str,
) -> tuple[int, int, set[int]]:
    if isinstance(weekend, (str, bytes, bytearray)) or not isinstance(weekend, Iterable):
        raise TypeError(f"{fn_name}: weekend must be an iterable of integers")
    weekend_mask = 0
    weekend_count = 0
    for entry in weekend:
        if isinstance(entry, bool) or not isinstance(entry, int):
            raise TypeError(f"{fn_name}: weekend entries must be integers")
        if entry < 0 or entry > 6:
            raise ValueError(f"{fn_name}: weekend entries must be integers from 0 to 6")
        bit = 1 << entry
        if (weekend_mask & bit) == 0:
            weekend_mask |= bit
            weekend_count += 1
    if weekend_mask == _ALL_WEEKEND_MASK:
        raise ValueError(f"{fn_name}: weekend cannot contain all 7 days")

    if isinstance(holidays, (str, bytes, bytearray)) or not isinstance(holidays, Iterable):
        raise TypeError(f"{fn_name}: holidays must be an iterable of date strings")
    holiday_set: set[int] = set()
    for h in holidays:
        holiday_set.add(_parse_date(h, f"{fn_name}: holiday"))

    return weekend_mask, weekend_count, holiday_set


def _count_non_weekend(lo: int, hi: int, weekend_mask: int, weekend_count: int) -> int:
    total = hi - lo
    full_weeks = total // 7
    rem = total - full_weeks * 7
    count = full_weeks * (7 - weekend_count)
    for i in range(rem):
        if not _is_weekend_day(lo + i, weekend_mask):
            count += 1
    return count


def _count_business_range(
    lo: int,
    hi: int,
    weekend_mask: int,
    weekend_count: int,
    holiday_set: set[int],
) -> int:
    if lo >= hi:
        return 0
    total = hi - lo
    if total <= len(holiday_set):
        count = 0
        for d in range(lo, hi):
            if not _is_weekend_day(d, weekend_mask) and d not in holiday_set:
                count += 1
        return count
    count = _count_non_weekend(lo, hi, weekend_mask, weekend_count)
    for h in holiday_set:
        if lo <= h < hi and not _is_weekend_day(h, weekend_mask):
            count -= 1
    return count


def is_business_day(
    date: str,
    *,
    weekend: Iterable[int] = (0, 6),
    holidays: Iterable[str] = (),
) -> bool:
    """Return ``True`` if ``date`` is a business day (not in ``weekend`` or ``holidays``).

    Args:
        date: Calendar date as ``YYYY-MM-DD``.
        weekend: Weekday numbers treated as weekend (``0`` = Sunday .. ``6`` = Saturday).
        holidays: Holiday dates as ``YYYY-MM-DD`` strings.

    Raises:
        TypeError: If ``date`` or a holiday is not a ``str``, or options have invalid types.
        ValueError: If any date is malformed or out of range, or ``weekend`` is invalid.
    """
    day_number = _parse_date(date, "is_business_day: date")
    weekend_mask, _, holiday_set = _parse_options(weekend, holidays, "is_business_day")
    return not _is_weekend_day(day_number, weekend_mask) and day_number not in holiday_set


def add_business_days(
    date: str,
    days: int,
    *,
    weekend: Iterable[int] = (0, 6),
    holidays: Iterable[str] = (),
) -> str:
    """Add (or subtract, if negative) ``days`` business days to ``date``.

    When ``days`` is ``0``, ``date`` is returned unchanged even if it falls on a weekend
    or holiday.

    Args:
        date: Start calendar date as ``YYYY-MM-DD``.
        days: Integer business day offset with ``abs(days) <= 1_000_000``.
        weekend: Weekday numbers treated as weekend (``0`` = Sunday .. ``6`` = Saturday).
        holidays: Holiday dates as ``YYYY-MM-DD`` strings.

    Raises:
        TypeError: If ``date`` or a holiday is not a ``str``, ``days`` is not an ``int``
            (or is a ``bool``), or options have invalid types.
        ValueError: If any date is invalid, ``abs(days) > 1_000_000``, ``weekend`` is invalid,
            or the result leaves years ``0001``..``9999``.
    """
    start_day = _parse_date(date, "add_business_days: date")
    if isinstance(days, bool) or not isinstance(days, int):
        raise TypeError("add_business_days: days must be an int")
    if abs(days) > _MAX_DAYS_OFFSET:
        raise ValueError("add_business_days: days must have absolute value at most 1000000")
    weekend_mask, weekend_count, holiday_set = _parse_options(
        weekend, holidays, "add_business_days"
    )

    if days == 0:
        return date

    if abs(days) <= _DIRECT_STEP_THRESHOLD:
        step = 1 if days > 0 else -1
        remaining = abs(days)
        cur = start_day
        while remaining > 0:
            cur += step
            if cur < _MIN_DAY or cur > _MAX_DAY:
                raise ValueError("add_business_days: resulting date leaves range 0001..9999")
            if not _is_weekend_day(cur, weekend_mask) and cur not in holiday_set:
                remaining -= 1
        return _format_date(cur)

    sorted_holidays = sorted(h for h in holiday_set if not _is_weekend_day(h, weekend_mask))

    def count_fast(lo: int, hi: int) -> int:
        return _count_non_weekend(lo, hi, weekend_mask, weekend_count) - (
            bisect_left(sorted_holidays, hi) - bisect_left(sorted_holidays, lo)
        )

    if days > 0:
        if start_day >= _MAX_DAY or count_fast(start_day + 1, _MAX_DAY + 1) < days:
            raise ValueError("add_business_days: resulting date leaves range 0001..9999")
        lo = start_day + 1
        hi = _MAX_DAY
        while lo < hi:
            mid = (lo + hi) // 2
            if count_fast(start_day + 1, mid + 1) >= days:
                hi = mid
            else:
                lo = mid + 1
        return _format_date(lo)

    target = -days
    if start_day <= _MIN_DAY or count_fast(_MIN_DAY, start_day) < target:
        raise ValueError("add_business_days: resulting date leaves range 0001..9999")
    lo = _MIN_DAY
    hi = start_day - 1
    while lo < hi:
        mid = (lo + hi + 1) // 2
        if count_fast(mid, start_day) >= target:
            lo = mid
        else:
            hi = mid - 1
    return _format_date(lo)


def business_days_between(
    start: str,
    end: str,
    *,
    weekend: Iterable[int] = (0, 6),
    holidays: Iterable[str] = (),
) -> int:
    """Count business days ``d`` with ``start <= d < end`` (or negative count for ``[end, start)``).

    Args:
        start: Start calendar date as ``YYYY-MM-DD``.
        end: End calendar date as ``YYYY-MM-DD``.
        weekend: Weekday numbers treated as weekend (``0`` = Sunday .. ``6`` = Saturday).
        holidays: Holiday dates as ``YYYY-MM-DD`` strings.

    Raises:
        TypeError: If ``start``, ``end``, or a holiday is not a ``str``, or options have invalid
            types.
        ValueError: If any date is invalid or ``weekend`` is invalid.
    """
    start_day = _parse_date(start, "business_days_between: start")
    end_day = _parse_date(end, "business_days_between: end")
    weekend_mask, weekend_count, holiday_set = _parse_options(
        weekend, holidays, "business_days_between"
    )

    if start_day == end_day:
        return 0
    if start_day < end_day:
        return _count_business_range(start_day, end_day, weekend_mask, weekend_count, holiday_set)
    return -_count_business_range(end_day, start_day, weekend_mask, weekend_count, holiday_set)
