# @hsworks/tz-offset

[![npm](https://img.shields.io/npm/v/@hsworks/tz-offset.svg)](https://www.npmjs.com/package/@hsworks/tz-offset)
[![CI](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml/badge.svg)](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml)
[![license](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

Time zone offset helpers using the platform time zone database.

Zero dependencies. ESM and CommonJS. Fully typed. Instants are integer epoch milliseconds.

## Install

```sh
npm install @hsworks/tz-offset
```

## Usage

```ts
import { isValidTimeZone, getOffset, toLocal, fromLocal, formatOffset } from '@hsworks/tz-offset';

isValidTimeZone('Europe/Paris');                                  // true
getOffset(Date.UTC(2024, 6, 15, 12), 'America/New_York');         // -240
formatOffset(330);                                                // '+05:30'
toLocal(Date.UTC(2024, 2, 10, 7), 'America/New_York');
// { year: 2024, month: 3, day: 10, hour: 3, minute: 0, second: 0, millisecond: 0, weekday: 0, offsetMinutes: -240 }
fromLocal({ year: 2024, month: 3, day: 10, hour: 2, minute: 30 }, 'America/New_York');
// 1710055800000 (2024-03-10T07:30:00Z)
fromLocal({ year: 2024, month: 11, day: 3, hour: 1, minute: 30 }, 'America/New_York', { disambiguation: 'later' });
// 1730615400000 (2024-11-03T06:30:00Z)
```

## API

Instants are integer epoch milliseconds in `[-2_208_988_800_000, 7_258_118_400_000)` (`1900-01-01T00:00:00Z` inclusive to `2200-01-01T00:00:00Z` exclusive). East of UTC is positive.

### `isValidTimeZone(timeZone: unknown): boolean`

Returns `true` if `timeZone` is a string of at most 64 characters matching `^[A-Za-z][A-Za-z0-9_+/-]*$` and accepted by `Intl.DateTimeFormat`, or `'UTC'`. Returns `false` for non-strings, malformed names, offset-style names such as `'+05:00'`, and unknown zones instead of throwing.

### `getOffset(instant: number, timeZone: string): number`

Returns the UTC offset in whole minutes (truncated toward zero from whole seconds) of `timeZone` at `instant`.

Errors:

- `TypeError` if `instant` is not a number or `timeZone` is not a string.
- `RangeError` if `instant` is not an integer in `[1900-01-01, 2200-01-01)` or `timeZone` is invalid/unknown.

### `toLocal(instant: number, timeZone: string): LocalTime`

Converts `instant` to local calendar fields in `timeZone`:

```ts
interface LocalTime {
  year: number;
  month: number;          // 1-12
  day: number;            // 1-31
  hour: number;           // 0-23
  minute: number;         // 0-59
  second: number;         // 0-59
  millisecond: number;    // 0-999
  weekday: number;        // 0 = Sunday .. 6 = Saturday
  offsetMinutes: number;  // equals getOffset(instant, timeZone)
}
```

Errors:

- `TypeError` if `instant` is not a number or `timeZone` is not a string.
- `RangeError` if `instant` is not an integer in `[1900-01-01, 2200-01-01)` or `timeZone` is invalid/unknown.

### `fromLocal(parts: LocalParts, timeZone: string, options?: FromLocalOptions): number`

Converts local calendar fields back to an epoch millisecond instant. `year` (1-9999), `month` (1-12), and `day` are required; `hour` (0-23), `minute` (0-59), `second` (0-59), and `millisecond` (0-999) default to `0`. Extra properties (such as `weekday` from `toLocal`) are ignored.

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `disambiguation` | `'compatible' \| 'earlier' \| 'later' \| 'reject'` | `'compatible'` | How to resolve DST gaps and overlaps (Temporal semantics). |

- On a DST overlap (two valid instants): `'compatible'` and `'earlier'` return the earlier instant, `'later'` returns the later instant, and `'reject'` throws `RangeError`.
- On a DST gap (zero valid instants): `'compatible'` and `'later'` advance by the gap length, `'earlier'` steps back by the gap length, and `'reject'` throws `RangeError`.

Errors:

- `TypeError` if `parts` is not an object, a required part is missing, any part is not an integer, `timeZone` is not a string, or `options` / `disambiguation` has the wrong type.
- `RangeError` if any part is out of range, the Gregorian date does not exist, `timeZone` or `disambiguation` is invalid, `disambiguation` is `'reject'` on a gap or overlap, or the resulting instant lies outside `[1900-01-01, 2200-01-01)`.

### `formatOffset(minutes: number, options?: FormatOffsetOptions): string`

Formats an integer offset in `-1439..1439` as `+HH:MM` / `-HH:MM` (or `+HHMM` / `-HHMM` when `{ colon: false }`).

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `colon` | `boolean` | `true` | Include a colon between hours and minutes. |

Errors:

- `TypeError` if `minutes` is not a number, or `options` / `colon` has the wrong type.
- `RangeError` if `minutes` is not an integer in `-1439..1439`.

## Platform notes

Zone aliases, letter casing, and historical or far-future rules follow the runtime's ICU time zone database (`Intl.DateTimeFormat`). In Python, lookups other than `'UTC'` require a system tz database (or `tzdata` on Windows).

## Python

A Python version with the same behaviour is available: `pip install hsworks-tz-offset` ([source](https://github.com/harshasuraweera/hsworks/tree/main/packages/py/tz-offset)).

## License

MIT
