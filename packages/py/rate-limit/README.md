# hsworks-rate-limit

[![PyPI](https://img.shields.io/pypi/v/hsworks-rate-limit.svg)](https://pypi.org/project/hsworks-rate-limit/)
[![Python](https://img.shields.io/pypi/pyversions/hsworks-rate-limit.svg)](https://pypi.org/project/hsworks-rate-limit/)
[![CI](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml/badge.svg)](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml)
[![license](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

Token bucket and sliding window rate limiters.

Zero dependencies. Fully typed. Python 3.9+. Limits one process; it is not distributed.

## Install

```sh
pip install hsworks-rate-limit
```

## Usage

```python
import asyncio
from hsworks.rate_limit import TokenBucket, SlidingWindow

async def main() -> None:
    bucket = TokenBucket(capacity=5, refill_per_second=1)
    bucket.try_consume()        # RateLimitResult(allowed=True, remaining=4, retry_after_ms=0)
    await bucket.acquire()      # waits until a token is available
    win = SlidingWindow(limit=100, window_ms=60_000)
    win.try_consume(2)          # RateLimitResult(allowed=True, remaining=98, retry_after_ms=0)

asyncio.run(main())
```

Time and sleeping are injectable, so behaviour is exact and testable:

```python
t = 0.0
timed = TokenBucket(2, 1, now=lambda: t)
timed.try_consume(2)
timed.try_consume()             # RateLimitResult(allowed=False, remaining=0, retry_after_ms=1000)

async def fake_sleep(ms: float) -> None:
    global t
    t += ms

waited = SlidingWindow(1, 50, now=lambda: t, sleep=fake_sleep)
waited.try_consume()
await waited.acquire()          # sleeps 50 ms
```

## API

### `TokenBucket(capacity, refill_per_second, *, initial=None, now=None, sleep=None)`

| Argument | Type | Default | Description |
| --- | --- | --- | --- |
| `capacity` | `int` | required | Maximum tokens; a positive safe integer. |
| `refill_per_second` | `float` | required | Tokens added per second; positive and finite. |
| `initial` | `float \| None` | `capacity` | Starting tokens, in `[0, capacity]`. |
| `now` | `Callable[[], float]` | `time.monotonic() * 1000` | Clock in milliseconds. |
| `sleep` | `Callable[[float], Awaitable[None]]` | `asyncio.sleep(ms / 1000)` | Awaitable sleep in milliseconds. |

### `SlidingWindow(limit, window_ms, *, now=None, sleep=None)`

| Argument | Type | Default | Description |
| --- | --- | --- | --- |
| `limit` | `int` | required | Units per window; an integer from 1 to 1,000,000. |
| `window_ms` | `float` | required | Window length in milliseconds; positive and finite. |
| `now`, `sleep` | | | As above. |

### Methods (both classes)

- `try_consume(n=1) -> RateLimitResult` takes `n` units without waiting.
- `await acquire(n=1) -> RateLimitResult` waits until `n` units are granted. There is no synchronous `acquire`.
- `reset() -> None` restores the initial state.

`n` must be an integer from 1 to `capacity` (`limit` for the window). Whole-valued floats such as `2.0` are accepted.

### `RateLimitResult`

A frozen dataclass.

| Field | Meaning |
| --- | --- |
| `allowed` | `True` when the request was granted. |
| `remaining` | Whole units left after the call (`int`). |
| `retry_after_ms` | Milliseconds until the same request can succeed; `0` when allowed. An `int`, at least 1 when denied, capped at 2^53 - 1. |

### Behaviour

1. Time: each call reads `now()`; a clock that goes backwards is treated as standing still.
2. Token bucket: starts with `initial` tokens and refills continuously, never above `capacity`. A request takes `n` tokens when `tokens >= n`.
3. Sliding window: keeps one timestamp per consumed unit and evicts entries with `ts <= now - window_ms` (an entry exactly one window old is evicted). A request is allowed when `count + n <= limit`. At most `limit` timestamps are stored.
4. `acquire` is first come first served: an `asyncio.Lock` serves callers in call order. The head caller retries `try_consume` and sleeps for `retry_after_ms` between attempts.
5. Cancellation: cancelling the awaiting task raises `asyncio.CancelledError`, releases the lock and consumes nothing. A grant that already happened stands.
6. `reset()` restores the initial state (bucket tokens to `initial`, refill restarts now; window entries cleared). It does not affect queued `acquire` callers.

### Errors

- `TypeError` if an argument has the wrong type (`bool` is rejected), or `now` or `sleep` is not callable.
- `ValueError` if `n` is not an integer from 1 to the capacity or limit (so a request larger than the capacity fails instead of waiting forever), if `capacity`, `limit`, `refill_per_second` or `window_ms` is not positive, or `initial` is out of range. Integers with absolute value above 2^53 - 1 are rejected, matching the JavaScript safe integer range.
- Cancelling the task awaiting `acquire` raises `asyncio.CancelledError`.
- `now()` returning a non-number raises `TypeError`; a non-finite value raises `ValueError`.

### Differences from JavaScript

Python cancels by task cancellation; JS uses `AbortSignal`. `None` means "not provided" for `initial`, `now` and `sleep`. The classes are not thread safe, and the lock follows the running event loop.

## JavaScript

A JavaScript/TypeScript version with the same behaviour is available: `npm install @hsworks/rate-limit` ([source](https://github.com/harshasuraweera/hsworks/tree/main/packages/js/rate-limit)).

## License

MIT
