# @hsworks/cron-next

[![npm](https://img.shields.io/npm/v/@hsworks/cron-next.svg)](https://www.npmjs.com/package/@hsworks/cron-next)
[![CI](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml/badge.svg)](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml)
[![license](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

Parse standard 5-field cron expressions and compute next and previous run times.

Zero dependencies. ESM and CommonJS. Fully typed.

## Install

```sh
npm install @hsworks/cron-next
```

## Usage

```ts
import { matches, nextRun, parseCron, prevRun } from '@hsworks/cron-next';

const t = Date.UTC(2024, 0, 1, 0, 7, 30);
new Date(nextRun('*/15 * * * *', t)!).toISOString();                      // '2024-01-01T00:15:00.000Z'
new Date(prevRun('0 * * * *', t)!).toISOString();                         // '2024-01-01T00:00:00.000Z'
new Date(nextRun('0 9 * * *', t, { offsetMinutes: 330 })!).toISOString(); // '2024-01-01T03:30:00.000Z'
matches('0 0 * * 7', Date.UTC(2024, 0, 7));                               // true (Sunday)
parseCron('*/20 1 * * 7').minutes;                                        // [0, 20, 40]
```

## API

All instants are integer epoch milliseconds with `Math.abs(instant) <= 8_640_000_000_000_000`. Evaluation uses UTC or a fixed `offsetMinutes` (`-1439..1439`, default `0`) with no DST.

Supported cron syntax:

- Five fields separated by spaces or tabs: minute (`0-59`), hour (`0-23`), day of month (`1-31`), month (`1-12` or `JAN`-`DEC`), day of week (`0-7` or `SUN`-`SAT`; `0` and `7` are both Sunday).
- Items: `*`, `v`, `a-b`, `*/n`, or `a-b/n` (`1 <= n <= 99`; `a <= b`; no `v/n`).
- Macros (case-insensitive): `@yearly`, `@annually`, `@monthly`, `@weekly`, `@daily`, `@midnight`, `@hourly`.
- Vixie day rule: if both day-of-month and day-of-week are restricted (neither field starts with `*`), either matching counts; otherwise both must match.

### `parseCron(expression: string): CronSchedule`

Parses `expression` into a `CronSchedule`:

```ts
interface CronSchedule {
  readonly minutes: readonly number[];
  readonly hours: readonly number[];
  readonly daysOfMonth: readonly number[];
  readonly months: readonly number[];
  readonly daysOfWeek: readonly number[]; // 0 = Sunday .. 6; 7 folded into 0
  readonly domRestricted: boolean;
  readonly dowRestricted: boolean;
}
```

### `nextRun(expression: string, after: number, options?: CronOptions): number | null`

Returns the smallest matching whole-minute epoch millisecond strictly greater than `after`. Searches the local calendar day of `after` and the following 3,000 days, returning `null` if nothing matches or the result falls outside the valid instant range.

### `prevRun(expression: string, before: number, options?: CronOptions): number | null`

Returns the largest matching whole-minute epoch millisecond strictly less than `before`. Searches the local calendar day of `before` and the preceding 3,000 days, returning `null` if nothing matches or the result falls outside the valid instant range.

### `matches(expression: string, instant: number, options?: CronOptions): boolean`

Floors `instant` to its local minute and returns `true` if it matches `expression`.

### `CronOptions`

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `offsetMinutes` | `number` | `0` | Fixed UTC offset in integer minutes (`-1439..1439`). |

### Errors

- `TypeError`: `expression` is not a string, an instant is not a number, or `options`/`offsetMinutes` has the wrong type.
- `SyntaxError`: invalid cron syntax, unsupported macro (`@reboot`, etc.), unknown name, or field value out of range.
- `RangeError`: instant is not a finite integer within `±8_640_000_000_000_000`, or `offsetMinutes` is not an integer in `-1439..1439`.

## Python

A Python version with the same behaviour is available: `pip install hsworks-cron-next` ([source](https://github.com/harshasuraweera/hsworks/tree/main/packages/py/cron-next)).

## License

MIT
