# hsworks-business-days

[![PyPI](https://img.shields.io/pypi/v/hsworks-business-days.svg)](https://pypi.org/project/hsworks-business-days/)
[![Python](https://img.shields.io/pypi/pyversions/hsworks-business-days.svg)](https://pypi.org/project/hsworks-business-days/)
[![CI](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml/badge.svg)](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml)
[![license](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

Add and count business days with custom weekends and holidays.

Zero dependencies. Fully typed. Python 3.9+.

## Install

```sh
pip install hsworks-business-days
```

## Usage

```python
from hsworks.business_days import is_business_day, add_business_days, business_days_between

is_business_day("2024-01-06")                                  # False (Saturday)
add_business_days("2024-01-05", 1)                             # '2024-01-08'
add_business_days("2024-01-04", 2, holidays=["2024-01-05"])    # '2024-01-09'
add_business_days("2024-01-10", -3)                            # '2024-01-05'
business_days_between("2024-01-01", "2024-01-08")              # 5
business_days_between("2024-01-01", "2024-01-08", weekend=[0]) # 6
```

## API

All dates are plain `YYYY-MM-DD` strings in the proleptic Gregorian calendar (`0001-01-01` to `9999-12-31`), with no time zone or DST dependence.

### `is_business_day(date, *, weekend=(0, 6), holidays=()) -> bool`

Returns `True` if `date` is neither a weekend day nor listed in `holidays`.

### `add_business_days(date, days, *, weekend=(0, 6), holidays=()) -> str`

Returns the date reached by stepping `days` business days forward (`days > 0`) or backward (`days < 0`) from `date`. When `days` is `0`, `date` is returned unchanged even if it is a weekend or holiday. `days` must be an `int` (not `bool`) with `abs(days) <= 1_000_000`.

### `business_days_between(start, end, *, weekend=(0, 6), holidays=()) -> int`

Counts business days `d` with `start <= d < end` (start inclusive, end exclusive). If `end < start`, returns the negated count for `[end, start)`. Returns `0` when `start == end`.

| Parameter | Type | Default | Description |
| --- | --- | --- | --- |
| `weekend` | `Iterable[int]` | `(0, 6)` | Weekday numbers treated as weekend (`0` = Sunday .. `6` = Saturday). May be empty; cannot list all 7 days. |
| `holidays` | `Iterable[str]` | `()` | Holiday dates in `YYYY-MM-DD` format. Duplicates and weekend dates are harmless. |

Raises:

- `TypeError` if `date`, `start`, `end`, or any holiday is not a `str`; if `days` is not an `int` or is a `bool`; or if `weekend` or `holidays` is not an iterable of integers / strings (including passing a `str` or `bytes` directly).
- `ValueError` if any date string is malformed, not a real calendar date, or outside `0001`..`9999`; if `abs(days) > 1_000_000`; if a `weekend` entry is outside `0..6` or all 7 days are listed; or if the resulting date leaves `0001`..`9999`.

Note: Unlike JavaScript (where non-integer numbers such as `1.5` raise `RangeError`), any `float` for `days` or `weekend` entries raises `TypeError` in Python. Python accepts any iterable (list, tuple, set, frozenset, generator) for `weekend` and `holidays`.

## JavaScript

A JavaScript/TypeScript version with the same behaviour is available: `npm install @hsworks/business-days` ([source](https://github.com/harshasuraweera/hsworks/tree/main/packages/js/business-days)).

## License

MIT
