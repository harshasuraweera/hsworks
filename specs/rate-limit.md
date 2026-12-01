# rate-limit

Status: specified, not built. npm `@hsworks/rate-limit`, PyPI `hsworks-rate-limit`, import `hsworks.rate_limit`.

## Purpose

In-process rate limiters: a token bucket and a sliding-window log, each with a non-blocking `tryConsume` and an awaiting `acquire`. Time and sleeping are injectable so behaviour is exact and testable. It is a small alternative to `bottleneck` and `limiter` (npm) and `limits` and `ratelimit` (PyPI). It limits one process; it is not distributed.

## Draft README

Token bucket and sliding window rate limiters. Zero dependencies, fully typed.

```sh
npm install @hsworks/rate-limit
pip install hsworks-rate-limit
```

```ts
import { TokenBucket, SlidingWindow } from '@hsworks/rate-limit';

const bucket = new TokenBucket({ capacity: 5, refillPerSecond: 1 });
bucket.tryConsume();            // { allowed: true, remaining: 4, retryAfterMs: 0 }
await bucket.acquire();         // waits until a token is available
const win = new SlidingWindow({ limit: 100, windowMs: 60_000 });
win.tryConsume(2);              // { allowed: true, remaining: 98, retryAfterMs: 0 }
```

```python
from hsworks.rate_limit import TokenBucket, SlidingWindow

bucket = TokenBucket(capacity=5, refill_per_second=1)
bucket.try_consume()            # RateLimitResult(allowed=True, remaining=4, retry_after_ms=0)
await bucket.acquire()
```

## API

### JavaScript

```ts
export interface RateLimitResult { allowed: boolean; remaining: number; retryAfterMs: number; }
interface Common {
  now?: () => number;                                           // ms, default performance.now() or Date.now fallback
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;  // default setTimeout-based
}
export class TokenBucket {
  constructor(options: Common & { capacity: number; refillPerSecond: number; initial?: number });  // initial default capacity
  tryConsume(n?: number): RateLimitResult;                       // n default 1
  acquire(n?: number, options?: { signal?: AbortSignal }): Promise<RateLimitResult>;
  reset(): void;
}
export class SlidingWindow {
  constructor(options: Common & { limit: number; windowMs: number });
  tryConsume(n?: number): RateLimitResult;
  acquire(n?: number, options?: { signal?: AbortSignal }): Promise<RateLimitResult>;
  reset(): void;
}
```

### Python

```python
@dataclass(frozen=True)
class RateLimitResult: allowed: bool; remaining: int; retry_after_ms: int
class TokenBucket:
    def __init__(self, capacity: int, refill_per_second: float, *, initial: float | None = None,
                 now: Callable[[], float] | None = None, sleep: Callable[[float], Awaitable[None]] | None = None) -> None: ...
    def try_consume(self, n: int = 1) -> RateLimitResult: ...
    async def acquire(self, n: int = 1) -> RateLimitResult: ...
    def reset(self) -> None: ...
class SlidingWindow:  # __init__(limit: int, window_ms: float, *, now=None, sleep=None), same methods
```

`now` and `sleep` use milliseconds. Defaults: Python `time.monotonic() * 1000` and `asyncio.sleep(ms / 1000)`. `try_consume` is synchronous and has no sync-blocking variant; there is no sync `acquire`.

## Behaviour

1. Effective time: each call reads `t = now()`; then `t = max(t, lastTime)` and `lastTime = t`, so a clock that goes backwards is treated as standing still.
2. Validation: `n` is an integer from 1 to the capacity (`limit` for the window). `capacity` and `limit` are positive integers (at most 1,000,000 for `limit`); `refillPerSecond` is a positive finite number; `windowMs` a positive finite number; `initial` a number in `[0, capacity]`.
3. TokenBucket state: `tokens` (float, starts at `initial`) and `last` (the time of the last refill, set to the first `now()` read at construction). Refill on each call: `if t > last: tokens = min(capacity, tokens + (t - last) * refillPerSecond / 1000); last = t`. Evaluate the arithmetic in exactly that order.
4. `tryConsume(n)` on the bucket: after refill, if `tokens >= n` then `tokens -= n`, result `allowed: true`, `retryAfterMs: 0`. Otherwise `allowed: false` and `retryAfterMs = ceil((n - tokens) * 1000 / refillPerSecond)`. In both cases `remaining = floor(tokens)` after the operation.
5. SlidingWindow state: an ascending list of timestamps, one entry per consumed unit. On each call remove every entry with `ts <= t - windowMs` (exactly equal entries are evicted). Let `count` be the entries left. If `count + n <= limit` push `n` copies of `t`; result `allowed: true`, `remaining = limit - (count + n)`, `retryAfterMs: 0`. Otherwise nothing is pushed; `allowed: false`, `remaining = limit - count`, and `retryAfterMs = entries[k - 1] + windowMs - t` where `k = count + n - limit`.
6. `acquire(n)` is FIFO: concurrent callers are served strictly in call order (JS: a promise chain; Python: an `asyncio.Lock`, which is FIFO). The head caller loops: `r = tryConsume(n)`; if allowed, return `r`; otherwise `await sleep(r.retryAfterMs)` and retry. Only the head caller touches the limiter.
7. Cancellation: in JS an aborted `signal` (checked before the first attempt and passed to `sleep`) rejects with `signal.reason`, and the caller leaves the queue so the next caller proceeds. In Python, cancelling the awaiting task raises `CancelledError`, releases the lock and does not consume tokens.
8. `reset()` restores the initial state: bucket tokens to `initial`, `last` to the current time; window entries cleared. It does not affect queued `acquire` callers.
9. The window stores at most `limit` timestamps, so memory is bounded.

## Errors

| Condition | JS | Python |
| --- | --- | --- |
| option or argument of the wrong type (including `bool` in Python), `now`/`sleep` not functions | `TypeError` | `TypeError` |
| `n` not an integer in 1..capacity, non-positive capacity, limit, rate or window, `initial` out of range | `RangeError` | `ValueError` |
| aborted `acquire` | `signal.reason` | `asyncio.CancelledError` |

## Edge cases

`n` greater than capacity (error, never loops forever), fractional `n`, `initial: 0`, rate so low that `retryAfterMs` exceeds 2^31, `capacity` 1, clock going backwards, two buckets sharing a clock, 1,000,000-entry window, abort while queued behind another acquirer, abort after tokens were already granted (grant stands).

## Test vectors

Fake clock `t` starts at 0 and is advanced by the test; fake `sleep(ms)` records `ms` and advances the clock by `ms`.

| Scenario | Expected |
| --- | --- |
| Bucket capacity 5, rate 1/s, five `tryConsume()` at t=0 | `remaining` 4, 3, 2, 1, 0, all allowed |
| Same bucket, sixth call at t=0 | `{allowed:false, remaining:0, retryAfterMs:1000}` |
| Then at t=500 | `{allowed:false, remaining:0, retryAfterMs:500}` |
| Then at t=1000 | `{allowed:true, remaining:0, retryAfterMs:0}` |
| Then at t=100000 | `{allowed:true, remaining:4, retryAfterMs:0}` (capped at capacity) |
| Bucket capacity 10, rate 2/s, initial 0, at t=250 | denied, `retryAfterMs: 250`; at t=500 allowed, `remaining: 0` |
| Bucket capacity 3, `tryConsume(4)` | RangeError / ValueError |
| Bucket capacity 1, rate 1/s, initial 0, `acquire()` | sleeps `[1000]`, result allowed |
| Same bucket, two concurrent `acquire()` | sleeps `[1000, 1000]`, resolved in call order |
| Window limit 3, windowMs 1000: t=0, 100, 200 | allowed, `remaining` 2, 1, 0 |
| Same window, t=300 | `{allowed:false, remaining:0, retryAfterMs:700}` |
| Same window, t=1000 | `{allowed:true, remaining:0, retryAfterMs:0}` (entry at 0 evicted) |
| Same window, t=1050 | `{allowed:false, remaining:0, retryAfterMs:50}` (entries 100, 200, 1000) |
| Same window, t=1100 | allowed, `remaining: 0` (entry 100 evicted) |
| Fresh window limit 3, `tryConsume(2)` at t=0, then `tryConsume(2)` at t=10 | `remaining` 1 allowed; then `{allowed:false, remaining:1, retryAfterMs:990}` |
| Clock goes from 500 to 400 | second call behaves as t=500 |
| `acquire` aborted while queued behind another | rejects with reason; the other `acquire` still completes |

## Language differences

JS cancels with `AbortSignal`; Python by task cancellation. Python `now` may return a float; results use the same arithmetic. `remaining` and `retryAfterMs` are integers in both (`Math.floor`/`ceil` versus `math.floor`/`math.ceil`, returned as `int`).

## Out of scope

Keyed or per-user limiters (callers keep a `Map`/`dict`), distributed or Redis-backed state, leaky bucket, fixed window, burst weights above capacity, priority queues, HTTP header helpers, timers that wake sleepers early when `reset()` is called.
