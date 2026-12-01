# hsworks-retry-backoff

[![PyPI](https://img.shields.io/pypi/v/hsworks-retry-backoff.svg)](https://pypi.org/project/hsworks-retry-backoff/)
[![Python](https://img.shields.io/pypi/pyversions/hsworks-retry-backoff.svg)](https://pypi.org/project/hsworks-retry-backoff/)
[![CI](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml/badge.svg)](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml)
[![license](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

Retry functions with exponential backoff and jitter. Zero dependencies, fully typed.

Python 3.9+.

## Install

```sh
pip install hsworks-retry-backoff
```

## Usage

```python
from hsworks.retry_backoff import retry, retry_sync

data = await retry(fetch_json, retries=4, initial_delay=200, jitter="full")
value = retry_sync(flaky, retries=2, jitter="none")
```

## API

### `retry(fn, *, retries=3, initial_delay=100, factor=2, max_delay=30000, jitter="full", should_retry=None, on_retry=None, sleep=None, random=None)`

An `async` function. Calls `fn(attempt)` (attempt starts at 1; `fn` may be sync or async, and its result is awaited only if awaitable). On success it returns the value. Only `Exception` subclasses count as failures. When all attempts are used (`attempt > retries`) the last error is raised, the same object. Otherwise `should_retry(error, attempt)` is consulted, the delay computed, `on_retry(RetryInfo(error, attempt, delay))` called, and `sleep(delay)` awaited.

| Parameter | Default | Description |
| --- | --- | --- |
| `retries` | `3` | Retries after the first call. Integer from 0 to 2**53 - 1 (integral floats accepted; `bool` rejected). |
| `initial_delay` | `100` | Delay before the first retry in milliseconds. Finite, at least 0. |
| `factor` | `2` | Multiplier per attempt. Finite, at least 1. |
| `max_delay` | `30000` | Upper bound for any delay in milliseconds. Finite, at least 0. |
| `jitter` | `"full"` | `"none"`, `"full"` or `"equal"`. |
| `should_retry` | always retry | Sync or async. A falsy result raises the error immediately without sleeping. Errors it raises propagate. |
| `on_retry` | none | Sync or async, receives a `RetryInfo`. Errors it raises propagate. |
| `sleep` | `asyncio.sleep(ms / 1000)` | Async callable receiving milliseconds. Always called, even with `0`. |
| `random` | `random.random` | Callable returning a number in [0, 1). Called once per delay unless `jitter` is `"none"`. |

Cancellation: cancelling the task raises `asyncio.CancelledError` from the current `await` (in `fn`, `sleep` or a hook). It is never retried and never passed to `should_retry`. `KeyboardInterrupt` and other `BaseException`s propagate the same way.

Exceptions:

- `TypeError` if `fn` is not callable, a hook or `random` is not callable, `jitter` is not a string, or a numeric option is not a number (`bool` is rejected).
- `ValueError` if `retries` is out of range or not integral, a delay value is negative or not finite (including ints too large for a float), `factor` is below 1, `jitter` is unknown, or `random()` returns a value outside [0, 1).
- Otherwise the last error from `fn`, unchanged.

### `retry_sync(fn, *, ...)`

The same parameters as `retry`, with a blocking `sleep(ms)` (default `time.sleep(ms / 1000)`). `fn`, `should_retry` and `on_retry` must be synchronous. It has no cancellation.

### `compute_delay(failed_attempt, *, initial_delay=100, factor=2, max_delay=30000, jitter="full", random=None)`

Returns the integer delay in milliseconds after the given failed attempt (1 for the first). The base starts at `min(initial_delay, max_delay)` and is multiplied by `factor` (`failed_attempt - 1` times), capped at `max_delay` after every step. Jitter: `none` gives the base, `full` gives `random() * base`, `equal` gives `base / 2 + random() * (base / 2)`. The result is floored. Raises `TypeError` or `ValueError` as above, and `ValueError` if `failed_attempt` is not an integer from 1 to 2**53 - 1.

```python
compute_delay(1, jitter="none")   # 100
compute_delay(40, jitter="none")  # 30000
```

### `RetryInfo`

A frozen dataclass with `error`, `attempt` and `delay`, passed to `on_retry`.

### Differences from the JavaScript version

Python has no `signal` option; cancel the asyncio task instead. Python adds `retry_sync`. Option names use `snake_case`.

## JavaScript

A JavaScript/TypeScript version with the same behaviour is available: `npm install @hsworks/retry-backoff` ([source](https://github.com/harshasuraweera/hsworks/tree/main/packages/js/retry-backoff)).

## License

MIT
