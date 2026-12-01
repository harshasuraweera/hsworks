# relative-time

Status: specified, not built. npm `@hsworks/relative-time`, PyPI `hsworks-relative-time`, import `hsworks.relative_time`.

## Purpose

Format a date relative to now: "3d ago", "in 2 hours", "just now". It uses the same fixed unit sizes and the same short and long unit names as `humanize-duration`, so the two libraries agree (a year is 365 days, a month is 30 days). It is an English-only, deterministic alternative to `Intl.RelativeTimeFormat` (locale and ICU dependent), `date-fns formatDistance` and `humanize`/`arrow` in Python.

## Draft README

Format dates relative to now: "3 days ago", "in 2 hours". Zero dependencies, fully typed.

```sh
npm install @hsworks/relative-time
pip install hsworks-relative-time
```

```ts
import { relativeTime } from '@hsworks/relative-time';

const now = Date.UTC(2024, 0, 4);
relativeTime(Date.UTC(2024, 0, 1), { now });                 // '3d ago'
relativeTime(Date.UTC(2024, 0, 1), { now, long: true });     // '3 days ago'
relativeTime(now + 5400000, { now });                        // 'in 1h'
relativeTime(now + 5400000, { now, round: true });           // 'in 2h'
relativeTime(now + 200, { now });                            // 'just now'
relativeTime(new Date('2024-01-01T00:00:00Z'), { now: new Date('2024-01-02T00:00:00Z') }); // '1d ago'
```

```python
from datetime import datetime, timezone
from hsworks.relative_time import relative_time

a = datetime(2024, 1, 1, tzinfo=timezone.utc)
b = datetime(2024, 1, 4, tzinfo=timezone.utc)
relative_time(a, now=b)                 # '3d ago'
relative_time(a, now=b, long=True)      # '3 days ago'
```

## API

### JavaScript

```ts
export interface RelativeTimeOptions {
  now?: Date | number;     // default: current time
  long?: boolean;          // default false
  round?: boolean;         // default false (truncate)
  nowText?: string;        // default 'just now'
}
export function relativeTime(date: Date | number, options?: RelativeTimeOptions): string;
```

### Python

```python
def relative_time(date: datetime | int | float, *, now: datetime | int | float | None = None,
                  long: bool = False, round: bool = False, now_text: str = "just now") -> str: ...
```

## Behaviour

1. Instants are normalised to integer epoch milliseconds. A `Date` uses `getTime()`. A number is epoch milliseconds, must be finite, and is floored. A Python `datetime` must be timezone-aware (naive is rejected); it converts to milliseconds by flooring microseconds. Python `int`/`float` (not `bool`) are epoch milliseconds, floored. Absolute value must be at most `8_640_000_000_000_000`.
2. `diff = date - now` in milliseconds (positive is the future). If `abs(diff)` exceeds `2**53 - 1` it is a `RangeError`/`ValueError`. `abs` below means `abs(diff)`.
3. Unit sizes in ms, from largest: `y` 31_536_000_000 (365 days), `mo` 2_592_000_000 (30 days), `w` 604_800_000, `d` 86_400_000, `h` 3_600_000, `m` 60_000, `s` 1_000. Short names are `y mo w d h m s`. Long names are `year month week day hour minute second`, plural by appending `s` when the count is not 1 (`1 hour`, `2 hours`, `0` never occurs). These are the same sizes and names as `humanize-duration`.
4. Now case: if `abs < 1000` (truncate mode) or `abs < 500` (round mode) the result is `nowText`, whatever the sign.
5. Unit choice: the largest unit whose size is at most `abs`. In round mode with `abs` between 500 and 999 ms the unit is `s`.
6. Count in truncate mode: `v = floor(abs / size)`, computed with exact integer division (correct any floating-point error so that `v * size <= abs < (v + 1) * size`).
7. Count in round mode: `v = floor(abs / size)`, `r = abs - v * size`; if `2 * r >= size` then `v = v + 1` (halves round up). Then, if the unit has a larger neighbour and `v * size >= neighbourSize`, switch to that neighbour and recompute `v` by the same round-mode rule (so 59m40s becomes `1h`, 23.6h becomes `1d`, 6.5d becomes `1w`). Only one switch can occur.
8. Output, short: future `in <v><short>`, past `<v><short> ago`, for example `in 3d`, `5mo ago`. Long: `in <v> <name>` and `<v> <name> ago`. `v` is a decimal integer with no separators.
9. Sign: `diff > 0` is the future, `diff < 0` is the past; `diff == 0` is the now case.
10. Month and year are fixed-length, not calendar-aware: 364 days is `12mo`, 365 days is `1y`.
11. Only one unit is shown; there is no multi-unit output (use `humanize-duration` for that).
12. `nowText` may be any string, including the empty string.

## Errors

| Condition | JS | Python |
| --- | --- | --- |
| `date` or `now` not a Date/number (JS), or not datetime/int/float or a `bool` (Python) | `TypeError` | `TypeError` |
| Invalid Date, NaN, infinite, out of ms range | `RangeError` | `ValueError` |
| naive `datetime` | n/a | `ValueError` |
| `abs(diff)` above `2**53 - 1` | `RangeError` | `ValueError` |
| `long`/`round` not boolean, `nowText` not string, `options` not an object | `TypeError` | `TypeError` |

## Edge cases

- Exactly 1000 ms: `1s`. 999 ms: now. Exactly 500 ms in round mode: `1s`.
- Exactly 60000 ms: `1m` (never `60s`). 3599999 ms truncated: `59m`; rounded: `1h`.
- Dates from the far past (`-8.64e15`) against a far-future `now`: `RangeError` if diff exceeds the safe range.
- Fractional millisecond numbers are floored before the difference (`999.9` and `999` are the same).
- Python `datetime` in any fixed offset or zone: only the instant matters.
- Unicode `nowText` such as `"à l'instant"` is returned verbatim.
- Leap seconds and DST are irrelevant: the difference is exact elapsed milliseconds.

## Test vectors

`diff` is `date - now` in ms; all calls use identical `now`.

| diff (ms) | options | result |
| --- | --- | --- |
| `0` | | `just now` |
| `-999` | | `just now` |
| `-1000` | | `1s ago` |
| `-1000` | `long` | `1 second ago` |
| `5400000` | | `in 1h` |
| `5400000` | `round` | `in 2h` |
| `3580000` | | `in 59m` |
| `3580000` | `round` | `in 1h` |
| `-259200000` | | `3d ago` |
| `-259200000` | `long` | `3 days ago` |
| `-2505600000` (29 days) | | `4w ago` |
| `-2592000000` (30 days) | `long` | `1 month ago` |
| `-31449600000` (364 days) | | `12mo ago` |
| `31536000000` (365 days) | | `in 1y` |
| `31536000000` | `long` | `in 1 year` |
| `7200000` | `long` | `in 2 hours` |
| `561600000` (6.5 days) | | `in 6d` |
| `561600000` | `round` | `in 1w` |
| `85000000` | `round` | `in 1d` |
| `500` | `round` | `in 1s` |
| `499` | `round` | `just now` |
| `200` | `nowText: 'now'` | `now` |
| date `1704067200000`, now `1704153600000` | | `1d ago` |

## Language differences

- `date` is a `Date` or epoch-ms number in JS, an aware `datetime` or epoch-ms number in Python.
- Python's `round` keyword shadows the built-in inside the function only; the spelling is kept to match `humanize-duration`.
- Python `datetime` has microsecond resolution; it is floored to milliseconds so results match JS `Date`.

## Out of scope

Localisation, `Intl.RelativeTimeFormat` interop, calendar-aware months and years, words such as "yesterday" or "tomorrow", multi-unit output, minimum/maximum unit options, time zones, parsing date strings, and live-updating strings.
