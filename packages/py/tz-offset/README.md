# hsworks-tz-offset

[![PyPI](https://img.shields.io/pypi/v/hsworks-tz-offset.svg)](https://pypi.org/project/hsworks-tz-offset/)
[![Python](https://img.shields.io/pypi/pyversions/hsworks-tz-offset.svg)](https://pypi.org/project/hsworks-tz-offset/)
[![CI](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml/badge.svg)](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml)
[![license](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

Time zone offset helpers using the platform time zone database.

Zero dependencies. Fully typed. Python 3.9+. Instants are integer epoch milliseconds.

## Install

```sh
pip install hsworks-tz-offset
```

## Usage

```python
from hsworks.tz_offset import (
    format_offset,
    from_local,
    get_offset,
    is_valid_time_zone,
    to_local,
)

is_valid_time_zone("Europe/Paris")                      # True
get_offset(1721044800000, "America/New_York")           # -240
format_offset(330)                                      # '+05:30'
to_local(1710054000000, "America/New_York")
# LocalTime(year=2024, month=3, day=10, hour=3, minute=0, second=0, millisecond=0, weekday=0, offset_minutes=-240)
from_local({"year": 2024, "month": 11, "day": 3, "hour": 1, "minute": 30}, "America/New_York", disambiguation="earlier")
# 1730611800000 (2024-11-03T05:30:00Z)
```

## API

Instants are integer epoch milliseconds in `[-2_208_988_800_000, 7_258_118_400_000)` (`1900-01-01T00:00:00Z` inclusive to `2200-01-01T00:00:00Z` exclusive). East of UTC is positive.

### `is_valid_time_zone(time_zone: object) -> bool`

Returns `True` if `time_zone` is a `str` of at most 64 characters matching `^[A-Za-z][A-Za-z0-9_+/-]*$` and accepted by `zoneinfo.ZoneInfo`, or `"UTC"`. Returns `False` for non-strings, malformed names, offset-style names such as `"+05:00"`, and unknown zones instead of raising.

### `get_offset(instant: int, time_zone: str) -> int`

Returns the UTC offset in whole minutes (truncated toward zero from whole seconds) of `time_zone` at `instant`.

Raises:

- `TypeError` if `instant` is not an `int` (or is a `bool`), or `time_zone` is not a `str`.
- `ValueError` if `instant` is outside `[1900-01-01, 2200-01-01)` or `time_zone` is invalid, unknown, or the tz database is unavailable.

### `to_local(instant: int, time_zone: str) -> LocalTime`

Converts `instant` to local calendar fields in `time_zone`, returning a frozen `LocalTime` dataclass:

- `year: int`, `month: int` (1-12), `day: int` (1-31)
- `hour: int` (0-23), `minute: int` (0-59), `second: int` (0-59), `millisecond: int` (0-999)
- `weekday: int` (`0` = Sunday .. `6` = Saturday)
- `offset_minutes: int` (equals `get_offset(instant, time_zone)`)

Raises:

- `TypeError` if `instant` is not an `int` (or is a `bool`), or `time_zone` is not a `str`.
- `ValueError` if `instant` is outside `[1900-01-01, 2200-01-01)` or `time_zone` is invalid, unknown, or the tz database is unavailable.

### `from_local(parts: Mapping[str, int] | LocalTime, time_zone: str, *, disambiguation: str = "compatible") -> int`

Converts local calendar fields back to an epoch millisecond instant. Accepts a `LocalTime` or a mapping with required integer keys `"year"` (1-9999), `"month"` (1-12), `"day"` (1-31) and optional keys `"hour"` (0-23), `"minute"` (0-59), `"second"` (0-59), `"millisecond"` (0-999) defaulting to `0`. Extra keys (such as `"weekday"`) are ignored.

| Parameter | Type | Default | Description |
| --- | --- | --- | --- |
| `disambiguation` | `str` | `"compatible"` | `"compatible"`, `"earlier"`, `"later"`, or `"reject"` (Temporal semantics). |

- On a DST overlap (two valid instants): `"compatible"` and `"earlier"` return the earlier instant, `"later"` returns the later instant, and `"reject"` raises `ValueError`.
- On a DST gap (zero valid instants): `"compatible"` and `"later"` advance by the gap length, `"earlier"` steps back by the gap length, and `"reject"` raises `ValueError`.

Raises:

- `TypeError` if `parts` is not a mapping or `LocalTime`, a required part is missing, any part is not an `int` (or is a `bool`), `time_zone` is not a `str`, or `disambiguation` is not a `str`.
- `ValueError` if any part is out of range, the Gregorian date does not exist, `time_zone` or `disambiguation` is invalid, `disambiguation` is `"reject"` on a gap or overlap, the tz database is unavailable, or the resulting instant lies outside `[1900-01-01, 2200-01-01)`.

### `format_offset(minutes: int, *, colon: bool = True) -> str`

Formats an integer offset in `-1439..1439` as `+HH:MM` / `-HH:MM` (or `+HHMM` / `-HHMM` when `colon=False`).

Raises:

- `TypeError` if `minutes` is not an `int` (or is a `bool`), or `colon` is not a `bool`.
- `ValueError` if `minutes` is outside `-1439..1439`.

## Platform notes

Zone aliases, letter casing, and historical or far-future rules follow the system's `zoneinfo` database. On platforms without a system tz database (such as Windows without the `tzdata` package), only `"UTC"` is valid and lookups for other zones raise `ValueError` indicating the database is unavailable.

## JavaScript

A JavaScript/TypeScript version with the same behaviour is available: `npm install @hsworks/tz-offset` ([source](https://github.com/harshasuraweera/hsworks/tree/main/packages/js/tz-offset)).

## License

MIT
