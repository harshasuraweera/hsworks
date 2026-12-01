# @hsworks/humanize-duration

[![npm](https://img.shields.io/npm/v/@hsworks/humanize-duration.svg)](https://www.npmjs.com/package/@hsworks/humanize-duration)
[![CI](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml/badge.svg)](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml)
[![license](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

Format milliseconds as human-readable durations like "2h 5m".

Zero dependencies. ESM and CommonJS. Fully typed.

## Install

```sh
npm install @hsworks/humanize-duration
```

## Usage

```ts
import { humanizeDuration } from '@hsworks/humanize-duration';

humanizeDuration(7500000);                          // '2h 5m'
humanizeDuration(7500000, { long: true });          // '2 hours, 5 minutes'
humanizeDuration(36979200000, { largest: 2 });      // '1y 2mo'
humanizeDuration(59600, { round: true });           // '1m'
```

## API

### `humanizeDuration(ms: number, options?: HumanizeDurationOptions): string`

Formats a duration in milliseconds. Units are `y` (365 days), `mo` (30 days), `w`, `d`, `h`, `m`, `s` and `ms`. Zero-valued units are skipped, `0` gives `'0s'` (`'0 seconds'` in long form), and negative durations get a leading `-`. Fractional milliseconds are allowed and truncated (or rounded with `round`).

By default the units `y` to `s` are used, and `ms` is added only when the duration is under one second (`500` gives `'500ms'`). Pass `units` to choose them explicitly, in any order. If the result would be empty, `0` is shown in the smallest allowed unit.

The absolute value of `ms` must not exceed `Number.MAX_SAFE_INTEGER` (2^53 - 1 ms, about 285,000 years), so results are identical in the JS and Python versions.

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `largest` | `number` | none | Maximum number of non-zero units shown. Positive integer. |
| `units` | `DurationUnit[]` | `y`..`s` | Units allowed in the output. |
| `long` | `boolean` | `false` | Full names with singular/plural (`1 hour`, `2 hours`). |
| `delimiter` | `string` | `' '` short, `', '` long | Separator between units. |
| `round` | `boolean` | `false` | Round the smallest shown unit (halves round up, carrying over) instead of truncating. |

Errors:

- `TypeError` if `ms` is not a number, `units` is not an array of strings, `largest` is not a number or `delimiter` is not a string.
- `RangeError` if `ms` is `NaN`, infinite or larger than `Number.MAX_SAFE_INTEGER` in absolute value, a unit name is unknown, `units` is empty, or `largest` is not a positive integer.

## Python

The same behaviour is available for Python: `pip install hsworks-humanize-duration` ([source](https://github.com/harshasuraweera/hsworks/tree/main/packages/py/humanize-duration)).

## License

MIT
