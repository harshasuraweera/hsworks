# hsworks-relative-time

[![PyPI](https://img.shields.io/pypi/v/hsworks-relative-time.svg)](https://pypi.org/project/hsworks-relative-time/)
[![Python](https://img.shields.io/pypi/pyversions/hsworks-relative-time.svg)](https://pypi.org/project/hsworks-relative-time/)
[![CI](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml/badge.svg)](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml)
[![license](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

Format dates relative to now: "3 days ago", "in 2 hours".

Zero dependencies. Fully typed. Python 3.9+.

## Install

```sh
pip install hsworks-relative-time
```

## Usage

```python
from datetime import datetime, timezone
from hsworks.relative_time import relative_time

a = datetime(2024, 1, 1, tzinfo=timezone.utc)
b = datetime(2024, 1, 4, tzinfo=timezone.utc)
relative_time(a, now=b)                 # '3d ago'
relative_time(a, now=b, long=True)      # '3 days ago'
relative_time(1704326400000 + 5400000, now=1704326400000)              # 'in 1h'
relative_time(1704326400000 + 5400000, now=1704326400000, round=True)  # 'in 2h'
relative_time(1704326400200, now=1704326400000, now_text="now")        # 'now'
```

## API

### `relative_time(date, *, now=None, long=False, round=False, now_text="just now") -> str`

Formats `date` relative to `now` (defaulting to the current time) using a single unit.

- Positive `date - now` produces future strings (`"in 2h"`, `"in 2 hours"`); negative values produce past strings (`"3d ago"`, `"3 days ago"`).
- Within the "now" threshold (`abs(date - now) < 1000` ms when truncating, or `< 500` ms when rounding), returns `now_text`.
- Uses fixed unit sizes matching `hsworks-humanize-duration`: `s` (1,000 ms), `m` (60s), `h` (60m), `d` (24h), `w` (7d), `mo` (30 days), `y` (365 days). Months and years are not calendar-aware (364 days is `"12mo"`, 365 days is `"1y"`).
- Timezone-aware `datetime` values have microseconds floored to whole milliseconds; `int` and `float` inputs are floored epoch milliseconds.

| Parameter | Type | Default | Description |
| --- | --- | --- | --- |
| `date` | `datetime \| int \| float` | required | Target instant (timezone-aware `datetime` or epoch ms). |
| `now` | `datetime \| int \| float \| None` | `None` | Reference instant (defaults to current time). |
| `long` | `bool` | `False` | Use full unit names (`"3 days ago"` instead of `"3d ago"`). |
| `round` | `bool` | `False` | Round to the nearest unit (halves round up) instead of truncating, promoting to the next unit if rounded up to its size. |
| `now_text` | `str` | `"just now"` | Text returned when within the "now" threshold. May be empty. |

Raises:

- `TypeError` if `date` or `now` is not a `datetime`/`int`/`float` (or is a `bool`), `long` or `round` is not a `bool`, or `now_text` is not a `str`.
- `ValueError` if a `datetime` is naive, a number is non-finite or outside `±8_640_000_000_000_000` ms, or `abs(date - now)` exceeds `2**53 - 1`.

## JavaScript

A JavaScript/TypeScript version with the same behaviour is available: `npm install @hsworks/relative-time` ([source](https://github.com/harshasuraweera/hsworks/tree/main/packages/js/relative-time)).

In JavaScript, `date` and `now` accept `Date` objects or epoch-millisecond numbers, and options are passed as `{ now, long, round, nowText }`. Note that Python's `round` keyword parameter shadows the built-in `round()` only inside the function signature to match `hsworks-humanize-duration`.

## License

MIT
