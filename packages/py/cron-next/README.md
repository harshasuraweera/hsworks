# hsworks-cron-next

[![PyPI](https://img.shields.io/pypi/v/hsworks-cron-next.svg)](https://pypi.org/project/hsworks-cron-next/)
[![Python](https://img.shields.io/pypi/pyversions/hsworks-cron-next.svg)](https://pypi.org/project/hsworks-cron-next/)
[![CI](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml/badge.svg)](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml)
[![license](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

Parse standard 5-field cron expressions and compute next and previous run times.

Zero dependencies. Fully typed. Python 3.9+.

## Install

```sh
pip install hsworks-cron-next
```

## Usage

```python
from hsworks.cron_next import matches, next_run, parse_cron, prev_run

t = 1704067650000  # 2024-01-01T00:07:30Z
next_run("*/15 * * * *", t)                          # 1704068100000 (00:15:00Z)
prev_run("0 * * * *", t)                             # 1704067200000 (00:00:00Z)
next_run("0 9 * * *", t, offset_minutes=330)         # 1704079800000 (03:30:00Z)
matches("0 0 * * 7", 1704585600000)                  # True (Sunday 2024-01-07)
parse_cron("*/20 1 * * 7").minutes                   # (0, 20, 40)
```

## API

All instants are integer epoch milliseconds with `abs(instant) <= 8_640_000_000_000_000`. Evaluation uses UTC or a fixed `offset_minutes` (`-1439..1439`, default `0`) with no DST.

Supported cron syntax:

- Five fields separated by spaces or tabs: minute (`0-59`), hour (`0-23`), day of month (`1-31`), month (`1-12` or `JAN`-`DEC`), day of week (`0-7` or `SUN`-`SAT`; `0` and `7` are both Sunday).
- Items: `*`, `v`, `a-b`, `*/n`, or `a-b/n` (`1 <= n <= 99`; `a <= b`; no `v/n`).
- Macros (case-insensitive): `@yearly`, `@annually`, `@monthly`, `@weekly`, `@daily`, `@midnight`, `@hourly`.
- Vixie day rule: if both day-of-month and day-of-week are restricted (neither field starts with `*`), either matching counts; otherwise both must match.

### `parse_cron(expression: str) -> CronSchedule`

Parses `expression` into a frozen `CronSchedule` dataclass:

```python
@dataclass(frozen=True)
class CronSchedule:
    minutes: tuple[int, ...]
    hours: tuple[int, ...]
    days_of_month: tuple[int, ...]
    months: tuple[int, ...]
    days_of_week: tuple[int, ...]  # 0 = Sunday .. 6; 7 folded into 0
    dom_restricted: bool
    dow_restricted: bool
```

### `next_run(expression: str, after: int, *, offset_minutes: int = 0) -> int | None`

Returns the smallest matching whole-minute epoch millisecond strictly greater than `after`. Searches the local calendar day of `after` and the following 3,000 days, returning `None` if nothing matches or the result falls outside the valid instant range.

### `prev_run(expression: str, before: int, *, offset_minutes: int = 0) -> int | None`

Returns the largest matching whole-minute epoch millisecond strictly less than `before`. Searches the local calendar day of `before` and the preceding 3,000 days, returning `None` if nothing matches or the result is outside the valid instant range.

### `matches(expression: str, instant: int, *, offset_minutes: int = 0) -> bool`

Floors `instant` to its local minute and returns `True` if it matches `expression`.

### Parameters

| Parameter | Type | Default | Description |
| --- | --- | --- | --- |
| `offset_minutes` | `int` | `0` | Fixed UTC offset in integer minutes (`-1439..1439`). |

### Raises

- `TypeError`: `expression` is not a `str`, or an instant or `offset_minutes` is not an `int` (including `bool` and `float`).
- `ValueError`: invalid cron syntax, unsupported macro (`@reboot`, etc.), unknown name, field value out of range, instant outside `±8_640_000_000_000_000`, or `offset_minutes` outside `-1439..1439`.

## JavaScript

A JavaScript/TypeScript version with the same behaviour is available: `npm install @hsworks/cron-next` ([source](https://github.com/harshasuraweera/hsworks/tree/main/packages/js/cron-next)).

## License

MIT
