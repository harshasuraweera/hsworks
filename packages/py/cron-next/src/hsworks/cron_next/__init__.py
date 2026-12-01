"""Parse standard 5-field cron expressions and compute next and previous run times."""

from __future__ import annotations

from dataclasses import dataclass

__all__ = ["CronSchedule", "matches", "next_run", "parse_cron", "prev_run"]

_MS_PER_MINUTE = 60_000
_MINUTES_PER_DAY = 1_440
_MS_PER_DAY = 86_400_000
_MAX_INSTANT = 8_640_000_000_000_000
_MAX_OFFSET_MINUTES = 1_439
_SEARCH_DAYS = 3_000

_MACROS: dict[str, str] = {
    "@yearly": "0 0 1 1 *",
    "@annually": "0 0 1 1 *",
    "@monthly": "0 0 1 * *",
    "@weekly": "0 0 * * 0",
    "@daily": "0 0 * * *",
    "@midnight": "0 0 * * *",
    "@hourly": "0 * * * *",
}

_MONTH_NAMES: dict[str, int] = {
    "jan": 1,
    "feb": 2,
    "mar": 3,
    "apr": 4,
    "may": 5,
    "jun": 6,
    "jul": 7,
    "aug": 8,
    "sep": 9,
    "oct": 10,
    "nov": 11,
    "dec": 12,
}

_DOW_NAMES: dict[str, int] = {
    "sun": 0,
    "mon": 1,
    "tue": 2,
    "wed": 3,
    "thu": 4,
    "fri": 5,
    "sat": 6,
}


@dataclass(frozen=True)
class CronSchedule:
    """Parsed representation of a 5-field cron expression."""

    minutes: tuple[int, ...]
    hours: tuple[int, ...]
    days_of_month: tuple[int, ...]
    months: tuple[int, ...]
    days_of_week: tuple[int, ...]
    dom_restricted: bool
    dow_restricted: bool


@dataclass(frozen=True)
class _InternalSchedule:
    public: CronSchedule
    month_mask: tuple[bool, ...]
    dom_mask: tuple[bool, ...]
    dow_mask: tuple[bool, ...]


def _ascii_lower(text: str) -> str:
    chars: list[str] | None = None
    for idx, ch in enumerate(text):
        code = ord(ch)
        if 65 <= code <= 90:
            if chars is None:
                chars = list(text[:idx])
            chars.append(chr(code + 32))
        elif chars is not None:
            chars.append(ch)
    return "".join(chars) if chars is not None else text


def _trim_spaces_and_tabs(text: str) -> str:
    start = 0
    end = len(text)
    while start < end and text[start] in (" ", "\t"):
        start += 1
    while end > start and text[end - 1] in (" ", "\t"):
        end -= 1
    return text[start:end]


def _split_on_spaces_and_tabs(text: str) -> list[str]:
    fields: list[str] = []
    i = 0
    length = len(text)
    while i < length:
        while i < length and text[i] in (" ", "\t"):
            i += 1
        if i >= length:
            break
        start = i
        while i < length and text[i] not in (" ", "\t"):
            i += 1
        fields.append(text[start:i])
    return fields


def _parse_ascii_digits(token: str, minimum: int, maximum: int, label: str) -> int:
    if not (1 <= len(token) <= 2):
        raise ValueError(f"cron-next: invalid {label} number {token!r}")
    value = 0
    for ch in token:
        code = ord(ch)
        if code < 48 or code > 57:
            raise ValueError(f"cron-next: invalid {label} token {token!r}")
        value = value * 10 + (code - 48)
    if value < minimum or value > maximum:
        raise ValueError(f"cron-next: {label} value {value} out of range ({minimum}..{maximum})")
    return value


def _parse_field_value(
    token: str,
    minimum: int,
    maximum: int,
    names: dict[str, int] | None,
    label: str,
) -> int:
    if not token:
        raise ValueError(f"cron-next: empty {label} value")
    first_code = ord(token[0])
    if 48 <= first_code <= 57:
        return _parse_ascii_digits(token, minimum, maximum, label)
    if names is not None and len(token) == 3:
        mapped = names.get(_ascii_lower(token))
        if mapped is not None:
            return mapped
    raise ValueError(f"cron-next: invalid {label} value {token!r}")


def _parse_field(
    raw_field: str,
    minimum: int,
    star_max: int,
    value_max: int,
    names: dict[str, int] | None,
    fold_seven_to_zero: bool,
    label: str,
) -> tuple[tuple[int, ...], tuple[bool, ...]]:
    mask_size = (star_max if fold_seven_to_zero else value_max) + 1
    mask = [False] * mask_size

    item_start = 0
    length = len(raw_field)
    while item_start <= length:
        comma_idx = raw_field.find(",", item_start)
        if comma_idx == -1:
            comma_idx = length
        item = raw_field[item_start:comma_idx]
        if not item:
            raise ValueError(f"cron-next: empty item in {label} field {raw_field!r}")

        slash_idx = item.find("/")
        range_part = item
        step = 1
        has_step = slash_idx != -1
        if has_step:
            if item.find("/", slash_idx + 1) != -1:
                raise ValueError(f"cron-next: multiple slashes in {label} item {item!r}")
            range_part = item[:slash_idx]
            step_str = item[slash_idx + 1 :]
            step = _parse_ascii_digits(step_str, 1, 99, f"{label} step")

        if range_part == "*":
            range_start = minimum
            range_end = star_max
        else:
            dash_idx = range_part.find("-")
            if dash_idx != -1:
                if range_part.find("-", dash_idx + 1) != -1:
                    raise ValueError(f"cron-next: invalid range in {label} item {item!r}")
                a_str = range_part[:dash_idx]
                b_str = range_part[dash_idx + 1 :]
                if not a_str or not b_str:
                    raise ValueError(f"cron-next: invalid range in {label} item {item!r}")
                range_start = _parse_field_value(a_str, minimum, value_max, names, label)
                range_end = _parse_field_value(b_str, minimum, value_max, names, label)
                if range_start > range_end:
                    raise ValueError(
                        f"cron-next: range start {range_start} exceeds end {range_end} in {label}"
                    )
            else:
                if has_step:
                    raise ValueError(
                        f"cron-next: step requires '*' or range in {label} item {item!r}"
                    )
                single = _parse_field_value(range_part, minimum, value_max, names, label)
                range_start = single
                range_end = single

        for v in range(range_start, range_end + 1, step):
            stored = 0 if (fold_seven_to_zero and v == 7) else v
            mask[stored] = True

        if comma_idx == length:
            break
        item_start = comma_idx + 1

    values = tuple(i for i in range(minimum, len(mask)) if mask[i])
    return values, tuple(mask)


def _parse_internal(expression: str) -> _InternalSchedule:
    if not isinstance(expression, str):
        raise TypeError(f"cron-next: expression must be a str, got {type(expression).__name__}")

    trimmed = _trim_spaces_and_tabs(expression)
    if not trimmed:
        raise ValueError("cron-next: expression must not be empty")

    if trimmed[0] == "@":
        expanded = _MACROS.get(_ascii_lower(trimmed))
        if expanded is None:
            raise ValueError(f"cron-next: unsupported macro {trimmed!r}")
        trimmed = expanded

    fields = _split_on_spaces_and_tabs(trimmed)
    if len(fields) != 5:
        raise ValueError(f"cron-next: expected 5 fields, got {len(fields)}")

    min_field, hour_field, dom_field, month_field, dow_field = fields
    minutes, _ = _parse_field(min_field, 0, 59, 59, None, False, "minute")
    hours, _ = _parse_field(hour_field, 0, 23, 23, None, False, "hour")
    doms, dom_mask = _parse_field(dom_field, 1, 31, 31, None, False, "day-of-month")
    months, month_mask = _parse_field(month_field, 1, 12, 12, _MONTH_NAMES, False, "month")
    dows, dow_mask = _parse_field(dow_field, 0, 6, 7, _DOW_NAMES, True, "day-of-week")

    dom_restricted = dom_field[0] != "*"
    dow_restricted = dow_field[0] != "*"

    public = CronSchedule(
        minutes=minutes,
        hours=hours,
        days_of_month=doms,
        months=months,
        days_of_week=dows,
        dom_restricted=dom_restricted,
        dow_restricted=dow_restricted,
    )
    return _InternalSchedule(
        public=public,
        month_mask=month_mask,
        dom_mask=dom_mask,
        dow_mask=dow_mask,
    )


def _validate_instant(value: int, name: str) -> int:
    if isinstance(value, bool) or not isinstance(value, int):
        raise TypeError(f"cron-next: {name} must be an int, got {type(value).__name__}")
    if abs(value) > _MAX_INSTANT:
        raise ValueError(f"cron-next: {name} must be within -{_MAX_INSTANT}..{_MAX_INSTANT}")
    return value


def _validate_offset(offset_minutes: int) -> int:
    if isinstance(offset_minutes, bool) or not isinstance(offset_minutes, int):
        raise TypeError(
            f"cron-next: offset_minutes must be an int, got {type(offset_minutes).__name__}"
        )
    if offset_minutes < -_MAX_OFFSET_MINUTES or offset_minutes > _MAX_OFFSET_MINUTES:
        raise ValueError(
            "cron-next: offset_minutes must be an int in "
            f"-{_MAX_OFFSET_MINUTES}..{_MAX_OFFSET_MINUTES}"
        )
    return offset_minutes


def _month_and_day_from_days(days: int) -> tuple[int, int]:
    """Return (month 1..12, day_of_month 1..31) via Hinnant's civil-from-days algorithm."""
    z = days + 719468
    era = z // 146097
    doe = z - era * 146097
    yoe = (doe - doe // 1460 + doe // 36524 - doe // 146096) // 365
    doy = doe - (365 * yoe + yoe // 4 - yoe // 100)
    mp = (5 * doy + 2) // 153
    dom = doy - (153 * mp + 2) // 5 + 1
    month = mp + (3 if mp < 10 else -9)
    return month, dom


def _day_matches(schedule: _InternalSchedule, days: int) -> bool:
    month, dom = _month_and_day_from_days(days)
    if not schedule.month_mask[month]:
        return False
    dow = (days + 4) % 7
    dom_ok = schedule.dom_mask[dom]
    dow_ok = schedule.dow_mask[dow]
    if schedule.public.dom_restricted and schedule.public.dow_restricted:
        return dom_ok or dow_ok
    return dom_ok and dow_ok


def parse_cron(expression: str) -> CronSchedule:
    """Parse a standard 5-field cron expression or supported `@` macro.

    Raises:
        TypeError: If `expression` is not a `str`.
        ValueError: If `expression` has invalid syntax, unknown names, or out-of-range values.
    """
    return _parse_internal(expression).public


def next_run(expression: str, after: int, *, offset_minutes: int = 0) -> int | None:
    """Compute the smallest matching whole-minute epoch ms strictly greater than `after`.

    Searches the local calendar day of `after` and the following 3,000 days.
    Returns `None` if nothing matches in that window or the result is outside
    `±8_640_000_000_000_000`.

    Raises:
        TypeError: If `expression` is not a `str`, or `after` / `offset_minutes` is not an `int`.
        ValueError: If `expression` is invalid, `after` is out of range, or
            `offset_minutes` is outside `-1439..1439`.
    """
    schedule = _parse_internal(expression)
    valid_after = _validate_instant(after, "after")
    valid_offset = _validate_offset(offset_minutes)
    offset_ms = valid_offset * _MS_PER_MINUTE

    local = valid_after + offset_ms
    start_minute = local // _MS_PER_MINUTE + 1
    start_day = local // _MS_PER_DAY

    hours = schedule.public.hours
    minutes = schedule.public.minutes
    for offset in range(_SEARCH_DAYS + 1):
        day = start_day + offset
        day_start_utc = day * _MS_PER_DAY - offset_ms
        if day_start_utc > _MAX_INSTANT:
            return None
        if not _day_matches(schedule, day):
            continue

        day_base_minute = day * _MINUTES_PER_DAY
        min_minute_of_day = start_minute - day_base_minute if start_minute > day_base_minute else 0
        if min_minute_of_day >= _MINUTES_PER_DAY:
            continue

        min_hour = min_minute_of_day // 60
        min_minute = min_minute_of_day % 60

        for h in hours:
            if h < min_hour:
                continue
            if h > min_hour:
                candidate = (day_base_minute + h * 60 + minutes[0]) * _MS_PER_MINUTE - offset_ms
                return candidate if abs(candidate) <= _MAX_INSTANT else None
            for m in minutes:
                if m >= min_minute:
                    candidate = (day_base_minute + h * 60 + m) * _MS_PER_MINUTE - offset_ms
                    return candidate if abs(candidate) <= _MAX_INSTANT else None

    return None


def prev_run(expression: str, before: int, *, offset_minutes: int = 0) -> int | None:
    """Compute the largest matching whole-minute epoch ms strictly less than `before`.

    Searches the local calendar day of `before` and the preceding 3,000 days.
    Returns `None` if nothing matches in that window or the result is outside
    `±8_640_000_000_000_000`.

    Raises:
        TypeError: If `expression` is not a `str`, or `before` / `offset_minutes` is not an `int`.
        ValueError: If `expression` is invalid, `before` is out of range, or
            `offset_minutes` is outside `-1439..1439`.
    """
    schedule = _parse_internal(expression)
    valid_before = _validate_instant(before, "before")
    valid_offset = _validate_offset(offset_minutes)
    offset_ms = valid_offset * _MS_PER_MINUTE

    local = valid_before + offset_ms
    end_minute = (local - 1) // _MS_PER_MINUTE
    start_day = local // _MS_PER_DAY

    hours = schedule.public.hours
    minutes = schedule.public.minutes
    for offset in range(_SEARCH_DAYS + 1):
        day = start_day - offset
        day_end_utc = (day * _MINUTES_PER_DAY + (_MINUTES_PER_DAY - 1)) * _MS_PER_MINUTE - offset_ms
        if day_end_utc < -_MAX_INSTANT:
            return None
        if not _day_matches(schedule, day):
            continue

        day_base_minute = day * _MINUTES_PER_DAY
        max_minute_of_day = (
            end_minute - day_base_minute if day == start_day else _MINUTES_PER_DAY - 1
        )
        if max_minute_of_day < 0:
            continue

        max_hour = max_minute_of_day // 60
        max_minute = max_minute_of_day % 60

        for h in reversed(hours):
            if h > max_hour:
                continue
            if h < max_hour:
                candidate = (day_base_minute + h * 60 + minutes[-1]) * _MS_PER_MINUTE - offset_ms
                return candidate if abs(candidate) <= _MAX_INSTANT else None
            for m in reversed(minutes):
                if m <= max_minute:
                    candidate = (day_base_minute + h * 60 + m) * _MS_PER_MINUTE - offset_ms
                    return candidate if abs(candidate) <= _MAX_INSTANT else None

    return None


def matches(expression: str, instant: int, *, offset_minutes: int = 0) -> bool:
    """Return `True` if `instant` (floored to its local minute) matches `expression`.

    Raises:
        TypeError: If `expression` is not a `str`, or `instant` / `offset_minutes` is not an `int`.
        ValueError: If `expression` is invalid, `instant` is out of range, or
            `offset_minutes` is outside `-1439..1439`.
    """
    schedule = _parse_internal(expression)
    valid_instant = _validate_instant(instant, "instant")
    valid_offset = _validate_offset(offset_minutes)

    local = valid_instant + valid_offset * _MS_PER_MINUTE
    total_minutes = local // _MS_PER_MINUTE
    day = total_minutes // _MINUTES_PER_DAY
    if not _day_matches(schedule, day):
        return False

    minute_of_day = total_minutes - day * _MINUTES_PER_DAY
    hour = minute_of_day // 60
    minute = minute_of_day % 60
    return hour in schedule.public.hours and minute in schedule.public.minutes
