# business-days

Status: specified, not built. npm `@hsworks/business-days`, PyPI `hsworks-business-days`, import `hsworks.business_days`.

## Purpose

Add and count business days on calendar dates, with a configurable weekend and a holiday list. Dates are plain `YYYY-MM-DD` strings, so there are no time zone or DST pitfalls and both languages behave identically. It is a small alternative to `date-fns` `addBusinessDays`, `business-days-js` and Python `numpy.busday_offset` or `workalendar`, none of which share semantics across languages.

## Draft README

Add and count business days with custom weekends and holidays. Zero dependencies, fully typed.

```sh
npm install @hsworks/business-days
pip install hsworks-business-days
```

```ts
import { isBusinessDay, addBusinessDays, businessDaysBetween } from '@hsworks/business-days';

isBusinessDay('2024-01-06');                           // false (Saturday)
addBusinessDays('2024-01-05', 1);                      // '2024-01-08'
addBusinessDays('2024-01-04', 2, { holidays: ['2024-01-05'] }); // '2024-01-09'
addBusinessDays('2024-01-10', -3);                     // '2024-01-05'
businessDaysBetween('2024-01-01', '2024-01-08');       // 5
businessDaysBetween('2024-01-01', '2024-01-08', { weekend: [0] }); // 6
```

```python
from hsworks.business_days import is_business_day, add_business_days, business_days_between

add_business_days("2024-01-05", 1)                                 # "2024-01-08"
business_days_between("2024-01-01", "2024-01-08", weekend=[0])     # 6
```

## API

### JavaScript

```ts
export interface BusinessDayOptions {
  weekend?: readonly number[];    // 0 = Sunday .. 6 = Saturday; default [0, 6]
  holidays?: readonly string[];   // 'YYYY-MM-DD'; default []
}
export function isBusinessDay(date: string, options?: BusinessDayOptions): boolean;
export function addBusinessDays(date: string, days: number, options?: BusinessDayOptions): string;
export function businessDaysBetween(start: string, end: string, options?: BusinessDayOptions): number;
```

### Python

```python
def is_business_day(date: str, *, weekend: Iterable[int] = (0, 6), holidays: Iterable[str] = ()) -> bool: ...
def add_business_days(date: str, days: int, *, weekend: Iterable[int] = (0, 6), holidays: Iterable[str] = ()) -> str: ...
def business_days_between(start: str, end: str, *, weekend: Iterable[int] = (0, 6), holidays: Iterable[str] = ()) -> int: ...
```

## Behaviour

1. A date string must match exactly `[0-9]{4}-[0-9]{2}-[0-9]{2}` (ASCII digits, no whitespace, no time part) and be a real date in the proleptic Gregorian calendar, with year from `0001` to `9999`. Leap years: divisible by 4, except centuries not divisible by 400. Outputs use the same zero-padded format.
2. Weekday: convert the date to a day number (days since `1970-01-01`) and use `(days + 4) mod 7` with a floor modulo, so 0 is Sunday and 4 is Thursday (`1970-01-01` was a Thursday). Implementations must not use the platform date types for this, so results do not depend on time zones.
3. `weekend` lists weekday numbers 0 to 6 (integers, duplicates ignored). It may be empty. If all seven days are listed, throw (no business day would exist).
4. `holidays` are validated dates in the same format; duplicates and weekend dates are harmless. A date is a business day if its weekday is not in `weekend` and it is not in `holidays`.
5. `isBusinessDay(date)` returns that predicate.
6. `addBusinessDays(date, n)`: if `n` is 0, return `date` unchanged (even when it is not a business day). If `n > 0`, step forward one calendar day at a time and count each business day reached, stopping at the n-th. If `n < 0`, step backward the same way and stop at the `|n|`-th business day. The start date itself is never counted. So adding 1 to a Saturday gives the next Monday and subtracting 1 from a Saturday gives the previous Friday (both default weekend).
7. `businessDaysBetween(start, end)` counts business days `d` with `start <= d < end` (start inclusive, end exclusive). If `end < start` the result is the negative of the count for `[end, start)`. If equal, 0. Consequently, when `end` is a business day, `addBusinessDays(start, businessDaysBetween(start, end))` equals `end`.
8. `days` is an integer with absolute value at most `1_000_000`. Stepping that leaves years `0001` to `9999` throws. Implementations may use week-based arithmetic as an optimisation, but results must equal day stepping.
9. Inputs are never mutated; options are optional, and unknown option names are ignored in JS (and a `TypeError` in Python because options are keyword-only).
10. Time is linear in the number of calendar days stepped.

## Errors

| Condition | JS | Python |
| --- | --- | --- |
| date, start or end not a string; holiday not a string | `TypeError` | `TypeError` |
| bad format, impossible date (`2024-02-30`), year out of range | `RangeError` | `ValueError` |
| `days` not a number (JS) / not an `int` or is a `bool` (Python) | `TypeError` | `TypeError` |
| `days` not an integer (JS), or `abs(days) > 1_000_000` | `RangeError` | `ValueError` |
| `weekend` not an array / iterable of integers | `TypeError` | `TypeError` |
| weekend entry outside 0..6 (or not an integer, JS) or all 7 days listed | `RangeError` | `ValueError` |
| `holidays` not an array / iterable of strings, or an invalid holiday date | `TypeError` / `RangeError` | `TypeError` / `ValueError` |
| result year outside `0001`..`9999` | `RangeError` | `ValueError` |

## Edge cases

- Start on a weekend or holiday, with `n = 0`: unchanged. With `n = 1`: next business day.
- Holidays that fall on weekends do not double-skip.
- A holiday list of 100,000 entries works through a hash set, not a linear scan per day.
- `weekend: []` makes every day a business day.
- Weekend `[5, 6]` (Friday and Saturday) is supported; `[0, 6]` is the default.
- Leap day `2024-02-29` is valid; `2023-02-29`, `1900-02-29` are not; `2000-02-29` is.
- Crossing a year boundary and a century boundary must work.
- `'2024-01-01 '`, `'2024-1-1'`, `'20240101'`, `'２０２４-01-01'` (full-width digits) are errors.

## Test vectors

Reference calendar: `2024-01-01` is a Monday; `2024-01-05` a Friday.

| call | result |
| --- | --- |
| `isBusinessDay('2024-01-05')` | `true` |
| `isBusinessDay('2024-01-06')` | `false` |
| `isBusinessDay('2024-01-05', {holidays:['2024-01-05']})` | `false` |
| `isBusinessDay('2024-01-05', {weekend:[5,6]})` | `false` |
| `isBusinessDay('2024-01-07', {weekend:[5,6]})` | `true` |
| `addBusinessDays('2024-01-05', 1)` | `'2024-01-08'` |
| `addBusinessDays('2024-01-05', 5)` | `'2024-01-12'` |
| `addBusinessDays('2024-01-06', 1)` | `'2024-01-08'` |
| `addBusinessDays('2024-01-06', -1)` | `'2024-01-05'` |
| `addBusinessDays('2024-01-06', 0)` | `'2024-01-06'` |
| `addBusinessDays('2024-01-08', -1)` | `'2024-01-05'` |
| `addBusinessDays('2024-01-10', -3)` | `'2024-01-05'` |
| `addBusinessDays('2024-01-04', 2, {holidays:['2024-01-05']})` | `'2024-01-09'` |
| `addBusinessDays('2024-02-28', 2)` | `'2024-03-01'` |
| `addBusinessDays('2023-12-29', 1)` | `'2024-01-01'` |
| `businessDaysBetween('2024-01-01', '2024-01-08')` | `5` |
| `businessDaysBetween('2024-01-08', '2024-01-01')` | `-5` |
| `businessDaysBetween('2024-01-06', '2024-01-08')` | `0` |
| `businessDaysBetween('2024-01-01', '2024-01-01')` | `0` |
| `businessDaysBetween('2024-01-01', '2024-01-08', {holidays:['2024-01-03']})` | `4` |
| `businessDaysBetween('2024-01-01', '2024-01-08', {weekend:[0]})` | `6` |
| `businessDaysBetween('2024-01-01', '2024-01-15')` | `10` |
| `isBusinessDay('2024-02-30')` | `RangeError` / `ValueError` |
| `addBusinessDays('2024-01-01', 1, {weekend:[0,1,2,3,4,5,6]})` | `RangeError` / `ValueError` |
| `addBusinessDays('9999-12-31', 1, {weekend:[]})` | `RangeError` / `ValueError` |

## Language differences

- JS `days` of `1.5` is a `RangeError`; a Python `float` of any value is a `TypeError`.
- Python options accept any iterable (list, tuple, set, frozenset); JS accepts arrays only.
- Python `bool` is rejected for `days` and weekend entries even though it subclasses `int`.

## Out of scope

Time-of-day and time zones, `Date` objects as input or output, built-in holiday calendars by country, half days, business hours, observed-holiday shifting rules, and iterating or listing business days.
