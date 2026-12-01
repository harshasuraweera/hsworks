# @hsworks/parse-duration

[![npm](https://img.shields.io/npm/v/@hsworks/parse-duration.svg)](https://www.npmjs.com/package/@hsworks/parse-duration)
[![CI](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml/badge.svg)](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml)
[![license](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

Parse strings like "1h30m" or "2 days" into milliseconds.

Zero dependencies. ESM and CommonJS. Fully typed. The inverse of `@hsworks/humanize-duration`.

## Install

```sh
npm install @hsworks/parse-duration
```

## Usage

```ts
import { parseDuration } from '@hsworks/parse-duration';

parseDuration('1h30m');                       // 5400000
parseDuration('3 hours, 15 minutes');         // 11700000
parseDuration('PT1H30M');                     // 5400000
parseDuration('90m', { unit: 'h' });          // 1.5
parseDuration('-5m');                         // -300000
parseDuration('1y 2mo', { unit: 'd' });       // 425
```

## API

### `parseDuration(input: string, options?: ParseDurationOptions): number`

Parses a duration string and returns it in milliseconds, or in `options.unit` if given. The result is an integer when exact and a fraction otherwise (`90m` in hours is `1.5`).

Units are `y` (365 days), `mo` (30 days), `w`, `d`, `h`, `m`, `s` and `ms`, the same sizes as `humanize-duration`. Names are case-insensitive and may be long, plural or abbreviated:

| Unit | Accepted names |
| --- | --- |
| `ms` | `ms`, `msec`, `msecs`, `millisecond`, `milliseconds` |
| `s` | `s`, `sec`, `secs`, `second`, `seconds` |
| `m` | `m`, `min`, `mins`, `minute`, `minutes` |
| `h` | `h`, `hr`, `hrs`, `hour`, `hours` |
| `d` | `d`, `day`, `days` |
| `w` | `w`, `wk`, `wks`, `week`, `weeks` |
| `mo` | `mo`, `mos`, `month`, `months` |
| `y` | `y`, `yr`, `yrs`, `year`, `years` |

Note that `m` is minutes and `mo` is months.

Accepted forms:

- Compact and spaced terms: `1h30m`, `1h 30m`, `3 hours, 15 minutes`. Terms may be separated by whitespace, a single comma or nothing, and may appear in any order. Each unit may appear once; `1h 2h` is an error.
- Decimals: `1.5h`, `.5s`. Fraction digits beyond the twelfth are ignored.
- One optional leading `+` or `-` that applies to the whole duration (`-1h30m` is minus ninety minutes). Signs between terms are errors.
- ISO 8601: `PT1H30M`, `P1DT2H`, `P2W`, `P1Y2M3DT4H5M6.5S`. Before `T`, `M` is months; after it, minutes. Designators must appear in the order `Y M W D T H M S`. Both `.` and `,` are accepted as the decimal mark, and the letters are case-insensitive.
- A bare number with no unit is milliseconds (`500`). It cannot be mixed with unit terms (`1h 30` is an error).

Only ASCII digits, letters and whitespace are recognised, so full-width digits and non-breaking spaces are errors. The absolute value of the result must not exceed 9007199254740991 milliseconds (`Number.MAX_SAFE_INTEGER`, the same limit as `humanize-duration`). Parsing is linear in the input length. The sum is computed exactly, so `1.1h` is exactly `3960000`.

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `unit` | `DurationUnit` | `'ms'` | Unit of the returned number: `'y'`, `'mo'`, `'w'`, `'d'`, `'h'`, `'m'`, `'s'` or `'ms'`. |

Errors:

- `TypeError` if `input` is not a string, `options` is not an object or `options.unit` is not a string.
- `SyntaxError` if `input` is empty, malformed, ambiguous, or has an unknown or duplicate unit. The message names the bad part and its index, for example `parseDuration: unknown unit "x" at index 4 in "1h 5x"`.
- `RangeError` if the duration exceeds `Number.MAX_SAFE_INTEGER` milliseconds in absolute value, or `options.unit` is not a known unit.

## Python

The same behaviour is available for Python: `pip install hsworks-parse-duration` ([source](https://github.com/harshasuraweera/hsworks/tree/main/packages/py/parse-duration)). There the function is `parse_duration(text, *, unit="ms")` and errors are `ValueError` instead of `SyntaxError` and `RangeError`. Error indexes count code points in Python and UTF-16 units in JavaScript.

## License

MIT
