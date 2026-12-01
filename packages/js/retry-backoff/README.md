# @hsworks/retry-backoff

[![npm](https://img.shields.io/npm/v/@hsworks/retry-backoff.svg)](https://www.npmjs.com/package/@hsworks/retry-backoff)
[![CI](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml/badge.svg)](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml)
[![license](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

Retry functions with exponential backoff and jitter. Zero dependencies, fully typed.


## Install

```sh
npm install @hsworks/retry-backoff
```

## Usage

```ts
import { retry } from '@hsworks/retry-backoff';

const data = await retry(async (attempt) => fetchJson(url), {
  retries: 4,
  initialDelay: 200,
  jitter: 'full',
});

await retry(fn, {
  shouldRetry: (err) => err.status >= 500,
  signal: AbortSignal.timeout(10_000),
});
```

## API

### `retry(fn, options?)`

```ts
function retry<T>(fn: (attempt: number) => T | Promise<T>, options?: RetryOptions): Promise<T>;
```

Calls `fn` with the attempt number (starting at 1). If it returns or resolves, `retry` resolves with that value. If it throws or rejects, the error is a failure of that attempt. When every attempt is used (`attempt > retries`), `retry` rejects with the last error, the same object. Otherwise it consults `shouldRetry`, computes the delay, calls `onRetry`, awaits `sleep(delay)` and runs the next attempt.

| Option | Default | Description |
| --- | --- | --- |
| `retries` | `3` | Retries after the first call (up to `retries + 1` calls). Integer from 0 to 2^53 - 1. |
| `initialDelay` | `100` | Delay before the first retry in milliseconds. Finite, at least 0. |
| `factor` | `2` | Multiplier per attempt. Finite, at least 1. |
| `maxDelay` | `30000` | Upper bound for any delay in milliseconds. Finite, at least 0. |
| `jitter` | `'full'` | `'none'`, `'full'` or `'equal'`. |
| `shouldRetry` | always true | `(error, attempt) => boolean \| Promise<boolean>`. Returning `false` rejects with that error without sleeping. An error it throws rejects `retry`. |
| `onRetry` | none | `({ error, attempt, delay }) => void \| Promise<void>`. Awaited after the delay is computed and before sleeping. An error it throws rejects `retry`. |
| `signal` | none | `AbortSignal`. Checked before every attempt and after `onRetry`, and passed to `sleep`. |
| `sleep` | `setTimeout` based | `(ms, signal?) => Promise<void>`. Always called, even with `0`. The default clears its timer and rejects with `signal.reason` on abort. |
| `random` | `Math.random` | `() => number` in [0, 1). Called once per delay unless `jitter` is `'none'`. |

Cancellation: if `signal` is already aborted, `retry` rejects with `signal.reason` without calling `fn`. An abort during sleep (or while `onRetry` runs) rejects immediately with `signal.reason` and no further attempt runs. A running `fn` is not interrupted; read `signal` yourself if it should stop early.

Errors:

- `TypeError` if `fn` is not a function, `options` is not an object, an option has the wrong type, or `jitter` is not a string.
- `RangeError` if `retries` is not an integer in 0..2^53-1, `initialDelay` or `maxDelay` is negative or not finite, `factor` is below 1 or not finite, `jitter` is unknown, or `random()` returns a value outside [0, 1).
- Otherwise the last error from `fn`, unchanged, or `signal.reason` on abort.

### `computeDelay(failedAttempt, options?)`

```ts
function computeDelay(
  failedAttempt: number,
  options?: Pick<RetryOptions, 'initialDelay' | 'factor' | 'maxDelay' | 'jitter' | 'random'>,
): number;
```

Returns the integer delay in milliseconds after the given failed attempt (1 for the first). The base starts at `min(initialDelay, maxDelay)` and is multiplied by `factor` (`failedAttempt - 1` times), capped at `maxDelay` after every step so it never overflows. Jitter: `none` gives the base, `full` gives `random() * base`, `equal` gives `base / 2 + random() * (base / 2)`. The result is floored. Throws `TypeError` or `RangeError` as above, and `RangeError` if `failedAttempt` is not an integer from 1 to 2^53 - 1.

```ts
computeDelay(1, { jitter: 'none' }); // 100
computeDelay(40, { jitter: 'none' }); // 30000
```

### Types

`Jitter`, `RetryInfo`, `DelayOptions` and `RetryOptions` are exported.

### Differences from the Python version

JavaScript has an `AbortSignal` option; Python has none, because cancelling the asyncio task is the idiomatic equivalent. Python adds a synchronous `retry_sync`.

## Python

A Python version with the same behaviour is available: `pip install hsworks-retry-backoff` ([source](https://github.com/harshasuraweera/hsworks/tree/main/packages/py/retry-backoff)).

## License

MIT
