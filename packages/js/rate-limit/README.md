# @hsworks/rate-limit

[![npm](https://img.shields.io/npm/v/@hsworks/rate-limit.svg)](https://www.npmjs.com/package/@hsworks/rate-limit)
[![CI](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml/badge.svg)](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml)
[![license](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

Token bucket and sliding window rate limiters.

Zero dependencies. ESM and CommonJS. Fully typed. Limits one process; it is not distributed.

## Install

```sh
npm install @hsworks/rate-limit
```

## Usage

```ts
import { TokenBucket, SlidingWindow } from '@hsworks/rate-limit';

const bucket = new TokenBucket({ capacity: 5, refillPerSecond: 1 });
bucket.tryConsume();            // { allowed: true, remaining: 4, retryAfterMs: 0 }
await bucket.acquire();         // waits until a token is available
const win = new SlidingWindow({ limit: 100, windowMs: 60_000 });
win.tryConsume(2);              // { allowed: true, remaining: 98, retryAfterMs: 0 }
```

Time and sleeping are injectable, so behaviour is exact and testable:

```ts
let t = 0;
const timed = new TokenBucket({ capacity: 2, refillPerSecond: 1, now: () => t });
timed.tryConsume(2);
timed.tryConsume();             // { allowed: false, remaining: 0, retryAfterMs: 1000 }

const waited = new SlidingWindow({
  limit: 1,
  windowMs: 50,
  now: () => t,
  sleep: async (ms) => { t += ms; },
});
waited.tryConsume();
const ac = new AbortController();
await waited.acquire(1, { signal: ac.signal }); // sleeps 50 ms; rejects with ac.signal.reason if aborted
```

## API

### `new TokenBucket(options)`

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `capacity` | `number` | required | Maximum tokens; a positive safe integer. |
| `refillPerSecond` | `number` | required | Tokens added per second; positive and finite. |
| `initial` | `number` | `capacity` | Starting tokens, in `[0, capacity]`. |
| `now` | `() => number` | `performance.now()` | Clock in milliseconds (falls back to `Date.now()`). |
| `sleep` | `(ms, signal?) => Promise<void>` | `setTimeout` based | Sleep in milliseconds. The default splits delays above 2^31 - 1 ms. |

### `new SlidingWindow(options)`

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `limit` | `number` | required | Units per window; an integer from 1 to 1,000,000. |
| `windowMs` | `number` | required | Window length in milliseconds; positive and finite. |
| `now`, `sleep` | | | As above. |

### Methods (both classes)

- `tryConsume(n = 1): RateLimitResult` takes `n` units without waiting.
- `acquire(n = 1, options?: { signal?: AbortSignal }): Promise<RateLimitResult>` waits until `n` units are granted.
- `reset(): void` restores the initial state.

`n` must be an integer from 1 to `capacity` (`limit` for the window).

### `RateLimitResult`

| Field | Meaning |
| --- | --- |
| `allowed` | `true` when the request was granted. |
| `remaining` | Whole units left after the call (integer). |
| `retryAfterMs` | Milliseconds until the same request can succeed; `0` when allowed. Integer, at least 1 when denied, capped at 2^53 - 1. |

### Behaviour

1. Time: each call reads `now()`; a clock that goes backwards is treated as standing still.
2. Token bucket: starts with `initial` tokens and refills continuously, never above `capacity`. A request takes `n` tokens when `tokens >= n`.
3. Sliding window: keeps one timestamp per consumed unit and evicts entries with `ts <= now - windowMs` (an entry exactly one window old is evicted). A request is allowed when `count + n <= limit`. At most `limit` timestamps are stored.
4. `acquire` is first come first served: callers are served strictly in call order. The head caller retries `tryConsume` and sleeps for `retryAfterMs` between attempts.
5. Cancellation: an aborted `signal` (checked before each attempt and passed to `sleep`) rejects with `signal.reason`, and the caller leaves the queue so the next one proceeds. A grant that already happened stands.
6. `reset()` restores the initial state (bucket tokens to `initial`, refill restarts now; window entries cleared). It does not affect queued `acquire` callers.

### Errors

- `TypeError` if an option or argument has the wrong type, or `now` or `sleep` is not a function. `null` is never treated as "not provided"; use `undefined`.
- `RangeError` if `n` is not an integer from 1 to the capacity or limit (so a request larger than the capacity fails instead of waiting forever), if `capacity`, `limit`, `refillPerSecond` or `windowMs` is not positive, or `initial` is out of range. `acquire` reports these as rejections.
- An aborted `acquire` rejects with `signal.reason`.
- `now()` returning a non-number throws `TypeError`; a non-finite value throws `RangeError`.

### Differences from Python

JS cancels with `AbortSignal`; Python by task cancellation. Names are camelCase here and snake_case in Python.

## Python

The same behaviour is available for Python: `pip install hsworks-rate-limit` ([source](https://github.com/harshasuraweera/hsworks/tree/main/packages/py/rate-limit)).

## License

MIT
