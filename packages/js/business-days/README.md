# @hsworks/business-days

[![npm](https://img.shields.io/npm/v/@hsworks/business-days.svg)](https://www.npmjs.com/package/@hsworks/business-days)
[![CI](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml/badge.svg)](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml)
[![license](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

Add and count business days with custom weekends and holidays.

Zero dependencies. ESM and CommonJS. Fully typed.

## Install

```sh
npm install @hsworks/business-days
```

## Usage

```ts
import { isBusinessDay, addBusinessDays, businessDaysBetween } from '@hsworks/business-days';

isBusinessDay('2024-01-06');                                       // false (Saturday)
addBusinessDays('2024-01-05', 1);                                  // '2024-01-08'
addBusinessDays('2024-01-04', 2, { holidays: ['2024-01-05'] });    // '2024-01-09'
addBusinessDays('2024-01-10', -3);                                 // '2024-01-05'
businessDaysBetween('2024-01-01', '2024-01-08');                   // 5
businessDaysBetween('2024-01-01', '2024-01-08', { weekend: [0] }); // 6
```

## API

All dates are plain `YYYY-MM-DD` strings in the proleptic Gregorian calendar (`0001-01-01` to `9999-12-31`), with no time zone or DST dependence.

### `isBusinessDay(date: string, options?: BusinessDayOptions): boolean`

Returns `true` if `date` is neither a weekend day nor listed in `holidays`.

### `addBusinessDays(date: string, days: number, options?: BusinessDayOptions): string`

Returns the date reached by stepping `days` business days forward (`days > 0`) or backward (`days < 0`) from `date`. When `days` is `0`, `date` is returned unchanged even if it is a weekend or holiday. `days` must be an integer with `|days| <= 1_000_000`.

### `businessDaysBetween(start: string, end: string, options?: BusinessDayOptions): number`

Counts business days `d` with `start <= d < end` (start inclusive, end exclusive). If `end < start`, returns the negated count for `[end, start)`. Returns `0` when `start === end`.

### `BusinessDayOptions`

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `weekend` | `readonly number[]` | `[0, 6]` | Weekday numbers treated as weekend (`0` = Sunday .. `6` = Saturday). May be empty; cannot list all 7 days. |
| `holidays` | `readonly string[]` | `[]` | Holiday dates in `YYYY-MM-DD` format. Duplicates and weekend dates are harmless. |

### Errors

- `TypeError` if `date`, `start`, `end`, or any holiday is not a string; if `days` is not a number; if `options` is not an object; or if `weekend` or `holidays` is not an array (or a `weekend` entry is not a number).
- `RangeError` if any date string is malformed, not a real calendar date, or outside `0001`..`9999`; if `days` is not an integer or `|days| > 1_000_000`; if a `weekend` entry is not an integer in `0..6` or all 7 days are listed; or if the resulting date leaves `0001`..`9999`.

Note: Unlike Python (where any `float` for `days` raises `TypeError`), JavaScript distinguishes non-integer numbers such as `1.5` (`RangeError`) from non-numbers (`TypeError`). `weekend` and `holidays` must be arrays in JavaScript (Python accepts any iterable).

## Python

A Python version with the same behaviour is available: `pip install hsworks-business-days` ([source](https://github.com/harshasuraweera/hsworks/tree/main/packages/py/business-days)).

## License

MIT
