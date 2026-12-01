# @hsworks/progress-bar

[![npm](https://img.shields.io/npm/v/@hsworks/progress-bar.svg)](https://www.npmjs.com/package/@hsworks/progress-bar)
[![CI](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml/badge.svg)](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml)
[![license](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

Dependency-free terminal progress bar with ETA: a pure renderer plus a small stateful wrapper with an injectable clock and writer.

Zero dependencies. ESM and CommonJS. Fully typed.

## Install

```sh
npm install @hsworks/progress-bar
```

## Usage

```ts
import { renderBar, formatEta, createProgressBar } from '@hsworks/progress-bar';

renderBar({ current: 50, total: 100, startedAt: 0, now: 10000 }, { width: 10 });
// '█████░░░░░  50% 50/100 ETA 00:10'

formatEta(3661); // '1:01:01'

const out: string[] = [];
const bar = createProgressBar({ total: 4, width: 4, clock: () => 0, write: (f) => out.push(f) });
bar.tick(2); // out[0] === '██░░  50% 2/4 ETA --:--'
```

Each frame passed to `write` is a carriage return followed by the line; the frame that reaches `total` also ends with a newline. Rules shared by both languages:

- Integers only. `current` above `total` is clamped. Percent and bar cells use exact integer arithmetic; the ETA is `ceil(elapsed * (total - current) / (current * 1000))` computed exactly, and is `--:--` while `current` or the elapsed time is 0.
- Format template: tokens `:bar`, `:percent`, `:current`, `:total`, `:eta`, `:elapsed` are matched in that order at each `:`; substituted text is never rescanned and an unknown `:` is kept (`:percentage` gives the percent followed by `age`).
- `complete` and `incomplete` must each be exactly one code point.
- Time limits: `total` is at most `10**12`; times and counts must be at most `2**53 - 1` in magnitude in both languages.

## API

### `renderBar(state, options?)`

Pure renderer. `state` is `{ current, total, startedAt, now }` (integers, times in milliseconds). `options`: `width` (1 to 1000, default 20), `complete` (default `'█'`), `incomplete` (default `'░'`), `format` (default `':bar :percent :current/:total ETA :eta'`). Returns the line as a string.

Throws `TypeError` for wrong types (including `NaN`, `null`, `bigint`, booleans) and `RangeError` for non-integers, values beyond the safe integer range, negative `current`, `total` outside 0..10**12, `width` outside 1..1000, or `complete`/`incomplete` that is not one code point.

### `formatEta(seconds)`

Returns `--:--` for `null`, `MM:SS` below 3600 seconds, otherwise `H:MM:SS` (hours unpadded and uncapped). Throws `TypeError` for non-numbers and `RangeError` for negative, fractional or unsafe values.

### `createProgressBar(options)`

Takes the render options plus `total`, `clock` (returns whole milliseconds, default `Date.now`) and `write` (receives each frame; `null` disables output; default writes to `process.stderr` only when it is a TTY). Returns an object with:

- `tick(delta = 1)`: same as `update(current + delta)`.
- `update(current)`: clamps to `total`, writes one frame, and marks the bar done when it reaches `total`. Does nothing once done (arguments are still validated).
- `render()`: returns the current line without writing.
- `current` and `done`: read-only properties.

A bar with `total` 0 is done immediately and writes nothing. Throws `TypeError` or `RangeError` on the same terms as `renderBar`, plus `TypeError` for a `clock` or `write` of the wrong type.

## Differences from Python

Output is identical. JavaScript uses `camelCase` names and `undefined` for "not provided"; `write: null` silences output. Python uses `snake_case`, and `write=None` silences output. JavaScript numbers such as `5.0` are integers, whereas Python raises `TypeError` for any `float`.

## Python

A Python version with the same behaviour is available: `pip install hsworks-progress-bar` ([source](https://github.com/harshasuraweera/hsworks/tree/main/packages/py/progress-bar)).

## License

MIT
