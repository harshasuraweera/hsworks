# @hsworks/relative-time

[![npm](https://img.shields.io/npm/v/@hsworks/relative-time.svg)](https://www.npmjs.com/package/@hsworks/relative-time)
[![CI](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml/badge.svg)](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml)
[![license](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

Format dates relative to now: "3 days ago", "in 2 hours".

Zero dependencies. ESM and CommonJS. Fully typed.

## Install

```sh
npm install @hsworks/relative-time
```

## Usage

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

## API

### `relativeTime(date: Date | number, options?: RelativeTimeOptions): string`

Formats `date` relative to `now` (defaulting to the current time) using a single unit.

- Positive `date - now` produces future strings (`'in 2h'`, `'in 2 hours'`); negative values produce past strings (`'3d ago'`, `'3 days ago'`).
- Within the "now" threshold (`|date - now| < 1000` ms when truncating, or `< 500` ms when rounding), returns `nowText`.
- Uses fixed unit sizes matching `@hsworks/humanize-duration`: `s` (1,000 ms), `m` (60s), `h` (60m), `d` (24h), `w` (7d), `mo` (30 days), `y` (365 days). Months and years are not calendar-aware (364 days is `'12mo'`, 365 days is `'1y'`).
- Numeric inputs are epoch milliseconds and are floored to whole milliseconds before computing the difference.

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `now` | `Date \| number` | `Date.now()` | Reference instant (`Date` or epoch ms). |
| `long` | `boolean` | `false` | Use full unit names (`"3 days ago"` instead of `"3d ago"`). |
| `round` | `boolean` | `false` | Round to the nearest unit (halves round up) instead of truncating, promoting to the next unit if rounded up to its size. |
| `nowText` | `string` | `'just now'` | Text returned when within the "now" threshold. May be empty. |

### `RelativeTimeOptions`

TypeScript interface describing the optional `options` object accepted by `relativeTime`.

Errors:

- `TypeError` if `date` or `options.now` is not a `Date` or number, `options` is not an object, `long` or `round` is not a boolean, or `nowText` is not a string.
- `RangeError` if `date` or `options.now` is an invalid `Date`, non-finite, outside `±8_640_000_000_000_000` ms, or `|date - now|` exceeds `Number.MAX_SAFE_INTEGER`.

## Python

A Python version with the same behaviour is available: `pip install hsworks-relative-time` ([source](https://github.com/harshasuraweera/hsworks/tree/main/packages/py/relative-time)).

In Python, `date` and `now` accept timezone-aware `datetime` objects (microseconds are floored to milliseconds) or `int`/`float` epoch milliseconds.

## License

MIT
