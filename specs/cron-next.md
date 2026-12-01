# cron-next

Status: specified, not built. npm `@hsworks/cron-next`, PyPI `hsworks-cron-next`, import `hsworks.cron_next`.

## Purpose

Parse standard 5-field cron expressions and compute the next or previous run time, evaluated in UTC or a fixed UTC offset. Alternatives are `cron-parser` and `croner` (JS) and `croniter` (Python), which differ in edge-case rules (day-of-month versus day-of-week, names, step handling). This library fixes one precise dialect and works only in epoch milliseconds so both languages agree.

## Draft README

Parse cron expressions and compute next and previous run times. Zero dependencies, fully typed. All instants are integer epoch milliseconds.

```sh
npm install @hsworks/cron-next
pip install hsworks-cron-next
```

```ts
import { nextRun, prevRun, matches, parseCron } from '@hsworks/cron-next';

const t = Date.UTC(2024, 0, 1, 0, 7, 30);
new Date(nextRun('*/15 * * * *', t)!).toISOString();           // '2024-01-01T00:15:00.000Z'
new Date(prevRun('0 * * * *', t)!).toISOString();              // '2024-01-01T00:00:00.000Z'
new Date(nextRun('0 9 * * *', t, { offsetMinutes: 330 })!).toISOString(); // '2024-01-01T03:30:00.000Z'
matches('0 0 * * 7', Date.UTC(2024, 0, 7));                    // true (Sunday)
parseCron('*/20 1 * * 7').minutes;                             // [0, 20, 40]
```

```python
from hsworks.cron_next import next_run, prev_run, matches, parse_cron

next_run("*/15 * * * *", 1704067650000)    # 1704068100000
parse_cron("*/20 1 * * 7").minutes         # (0, 20, 40)
```

## API

### JavaScript

```ts
export interface CronOptions { offsetMinutes?: number }   // integer, -1439..1439, default 0 (UTC)
export interface CronSchedule {
  readonly minutes: readonly number[]; readonly hours: readonly number[];
  readonly daysOfMonth: readonly number[]; readonly months: readonly number[];
  readonly daysOfWeek: readonly number[];   // 0 = Sunday .. 6; 7 folded into 0
  readonly domRestricted: boolean; readonly dowRestricted: boolean;
}
export function parseCron(expression: string): CronSchedule;
export function nextRun(expression: string, after: number, options?: CronOptions): number | null;
export function prevRun(expression: string, before: number, options?: CronOptions): number | null;
export function matches(expression: string, instant: number, options?: CronOptions): boolean;
```

### Python

```python
@dataclass(frozen=True)
class CronSchedule:
    minutes: tuple[int, ...]; hours: tuple[int, ...]; days_of_month: tuple[int, ...]
    months: tuple[int, ...]; days_of_week: tuple[int, ...]
    dom_restricted: bool; dow_restricted: bool
def parse_cron(expression: str) -> CronSchedule: ...
def next_run(expression: str, after: int, *, offset_minutes: int = 0) -> int | None: ...
def prev_run(expression: str, before: int, *, offset_minutes: int = 0) -> int | None: ...
def matches(expression: str, instant: int, *, offset_minutes: int = 0) -> bool: ...
```

## Behaviour

Syntax:

1. An expression is exactly five fields separated by runs of spaces or tabs (leading and trailing blanks allowed; any other whitespace is an error): minute (0-59), hour (0-23), day of month (1-31), month (1-12 or `JAN`-`DEC`), day of week (0-7 or `SUN`-`SAT`; 0 and 7 are both Sunday).
2. A field is a comma list of non-empty items. An item is `*`, `v`, `a-b`, `*/n` or `a-b/n`. `v/n` is an error. Numbers are one or two ASCII digits (`05` allowed, `005` not). Steps `n` are 1 to 99 and not 0. Ranges must satisfy `a <= b` (no wrap-around such as `22-2`); both ends must be in the field range. Names are three ASCII letters, case-insensitive using ASCII lowercasing only, allowed as single values and range ends in the month and day-of-week fields, never in steps.
3. `*` covers the field's full range (day of week `0-6`). `*/n` takes min, min+n, ... up to the max; `a-b/n` takes a, a+n, ... up to b. Day-of-week 7 is folded into 0 after expansion. Each field expands to a sorted list without duplicates.
4. Macros (case-insensitive, the whole expression): `@yearly` and `@annually` = `0 0 1 1 *`, `@monthly` = `0 0 1 * *`, `@weekly` = `0 0 * * 0`, `@daily` and `@midnight` = `0 0 * * *`, `@hourly` = `0 * * * *`. `@reboot` and anything else starting with `@` are errors.
5. Not supported and an error: a seconds or year field (6 or 7 fields), `?`, `L`, `W`, `#`, `H`, and extra characters.
6. `domRestricted` is true when the day-of-month field text does not start with `*`; `dowRestricted` likewise (after macro expansion).

Evaluation:

7. Instants are integer epoch ms with `abs <= 8_640_000_000_000_000`. Local time is `instant + offsetMinutes * 60000`; there is no DST, and named zones are out of scope. Runs happen only at whole local minutes.
8. A local minute matches if minute, hour and month are in their sets and the day matches. Day rule (Vixie cron): if both `domRestricted` and `dowRestricted` are true, the day matches when the day of month is in `daysOfMonth` OR the weekday is in `daysOfWeek`; otherwise both must match (the unrestricted field includes `*/n` forms, which is why `*/2` in day-of-month is ANDed with the weekday).
9. Weekday and calendar date come from integer arithmetic on the day number (`floor(local / 86_400_000)`, Hinnant's civil-from-days, weekday `(days + 4)` floor-mod 7, Sunday 0). Do not use platform date objects. Negative instants use floor division.
10. `nextRun(expr, after)` is the smallest matching whole minute strictly greater than `after`. `prevRun(expr, before)` is the largest matching minute strictly less than `before`. A starting instant exactly on a matching minute is not returned. Sub-minute parts are ignored: `00:07:30` searches from `00:08`.
11. The search covers the local calendar day of the starting instant and the following (preceding) 3000 days. If nothing matches, or the result is outside the instant range, return `null`/`None` (for example `0 0 30 2 *`).
12. `matches(expr, t)` floors `t` to its local minute and tests it.
13. Parsing and each search run in time independent of the gap size (iterate days, then jump within a day); a search never needs more than 3001 day checks.

## Errors

| Condition | JS | Python |
| --- | --- | --- |
| expression, instant or offset of the wrong type (including `bool`, non-integer) | `TypeError` | `TypeError` |
| bad syntax, unknown name, value out of range, empty field, `@reboot` | `SyntaxError` | `ValueError` |
| instant not an integer or out of range; `offsetMinutes` outside -1439..1439 | `RangeError` | `ValueError` |

## Edge cases

- `0 0 31 * *` skips 30-day months; `0 0 29 2 *` runs only in leap years; `0 0 30 2 *` never runs, so `null`.
- `* * * * *` strictly after `00:00:59.999` is `00:01:00`.
- Month rollover, year rollover, and `2100-02-28` to `2100-03-01` (2100 is not a leap year) must be correct.
- Names mixed with numbers: `1,wed-fri`; `MON-FRI/2` is Mon, Wed, Fri.
- `0 0 1 1 *` evaluated at an instant before 1970 works with negative numbers.
- `1,,2`, `*/0`, `5-1`, `60 * * * *`, `* * 0 * *`, `a * * * *`, `１ * * * *` (full-width digit) are errors.
- Hostile input: a 100,000-character expression fails fast in linear time.

## Test vectors

Times are UTC ISO strings converted to epoch ms (`2024-01-01T00:00:00Z` is `1704067200000`). Calendar anchor: 2024-01-01 is a Monday.

| call | result |
| --- | --- |
| `nextRun('*/15 * * * *', 2024-01-01T00:00:00Z)` | `2024-01-01T00:15:00Z` |
| `nextRun('*/15 * * * *', 2024-01-01T00:07:30Z)` | `2024-01-01T00:15:00Z` |
| `nextRun('*/15 * * * *', 2024-01-01T00:45:00Z)` | `2024-01-01T01:00:00Z` |
| `nextRun('* * * * *', 2024-01-01T00:00:59.999Z)` | `2024-01-01T00:01:00Z` |
| `nextRun('0 9 * * 1-5', 2024-01-05T09:00:00Z)` | `2024-01-08T09:00:00Z` |
| `nextRun('30 2 29 2 *', 2024-03-01T00:00:00Z)` | `2028-02-29T02:30:00Z` |
| `nextRun('0 0 13 * 5', 2024-01-01T00:00:00Z)` | `2024-01-05T00:00:00Z` |
| `nextRun('0 0 13 * 5', 2024-01-12T00:00:00Z)` | `2024-01-13T00:00:00Z` |
| `nextRun('0 0 13 * 5', 2024-01-13T00:00:00Z)` | `2024-01-19T00:00:00Z` |
| `nextRun('0 0 */2 * 1', 2024-01-01T00:00:00Z)` | `2024-01-15T00:00:00Z` |
| `nextRun('0 12 * JAN-MAR MON', 2024-01-01T00:00:00Z)` | `2024-01-01T12:00:00Z` |
| `nextRun('@daily', 2024-01-01T12:00:00Z)` | `2024-01-02T00:00:00Z` |
| `nextRun('@weekly', 2024-01-01T00:00:00Z)` | `2024-01-07T00:00:00Z` |
| `nextRun('@yearly', 2024-01-01T00:00:00Z)` | `2025-01-01T00:00:00Z` |
| `nextRun('0 9 * * *', 2024-01-01T00:00:00Z, offset 330)` | `2024-01-01T03:30:00Z` |
| `nextRun('0 9 * * *', 2024-01-01T00:00:00Z, offset -300)` | `2024-01-01T14:00:00Z` |
| `nextRun('0 0 30 2 *', 2024-01-01T00:00:00Z)` | `null` |
| `prevRun('0 * * * *', 2024-01-01T10:30:00Z)` | `2024-01-01T10:00:00Z` |
| `prevRun('0 * * * *', 2024-01-01T10:00:00Z)` | `2024-01-01T09:00:00Z` |
| `matches('0 0 * * 7', 2024-01-07T00:00:30Z)` | `true` |
| `matches('0 0 * * 0', 2024-01-08T00:00:00Z)` | `false` |
| `parseCron('*/20 1 * * 7')` | minutes `[0,20,40]`, hours `[1]`, days of month `1..31`, months `1..12`, days of week `[0]`, `domRestricted` false, `dowRestricted` true |
| `parseCron('0 0 1,15 jan,JUL mon-fri')` | days of month `[1,15]`, months `[1,7]`, days of week `[1,2,3,4,5]`, both restricted true |
| `parseCron('* * * *')`, `'60 * * * *'`, `'5-1 * * * *'`, `'*/0 * * * *'`, `'1/5 * * * *'`, `'? * * * *'`, `'@reboot'`, `'jan * * * *'` | `SyntaxError` / `ValueError` |

## Language differences

- JS `SyntaxError` versus Python `ValueError` for bad expressions.
- Results are plain integers in both languages; JS returns `null` where Python returns `None`.
- `CronSchedule` uses arrays and camelCase in JS, tuples and snake_case in Python.

## Out of scope

Named time zones and DST (use `tz-offset` to derive an offset), seconds and year fields, `L`, `W`, `#`, `?` and `H` extensions, `@reboot`, `Date` and `datetime` inputs, iterating many runs lazily, and human-readable descriptions of expressions.
