# hsworks-with-timeout

[![PyPI](https://img.shields.io/pypi/v/hsworks-with-timeout.svg)](https://pypi.org/project/hsworks-with-timeout/)
[![Python](https://img.shields.io/pypi/pyversions/hsworks-with-timeout.svg)](https://pypi.org/project/hsworks-with-timeout/)
[![CI](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml/badge.svg)](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml)
[![license](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

Wrap async operations with a timeout and cancellation.

Zero dependencies. Fully typed. Python 3.9+.

## Install

```sh
pip install hsworks-with-timeout
```

## Usage

```python
from hsworks.with_timeout import with_timeout, OperationTimeoutError

res = await with_timeout(lambda: fetch(url), 2000)       # the task is cancelled on timeout
res = await with_timeout(some_awaitable, 500, message="db query too slow")

try:
    await with_timeout(lambda: slow(), 500)
except TimeoutError as e:                                 # OperationTimeoutError is a TimeoutError
    print(e.ms)                                           # 500
```

## API

### `async with_timeout(operation, ms, *, message=None, scheduler=None)`

Races `operation` against a timer and returns its result.

- `operation` is an awaitable or a callable (called with no arguments) returning one. It is wrapped in a task with `asyncio.ensure_future`. On timeout the task is cancelled, its cancellation is awaited and `OperationTimeoutError` is raised (`from None`). If the task finishes successfully while being cancelled, its result is discarded.
- `ms` is a number from 0 to `math.inf`. With `math.inf` no timer is created. With `0` the timer is still created and fires on the scheduler's next turn, unless the operation has already settled.
- Errors raised by the operation propagate unchanged.
- If the task running `with_timeout` is cancelled, the inner task is cancelled and awaited, the timer is cleared and `CancelledError` propagates. A timeout is never reported as `CancelledError`.
- `message` replaces the default `Operation timed out after {ms}ms` (integral `ms` shown as an integer, otherwise the default decimal form).
- `scheduler` is an object with `set_timeout(callback, ms) -> handle` and `clear_timeout(handle)`. The default uses `loop.call_later(ms / 1000, ...)`. Inject a fake scheduler in tests.

Caveat: an operation that suppresses `CancelledError` and keeps running delays the `OperationTimeoutError` until the inner task ends.

Errors:

- `TypeError` if `operation` is not an awaitable or callable returning one, `ms` is not a number (`bool` included), `message` is not a string, or `scheduler` lacks the methods.
- `ValueError` if `ms` is negative, `NaN`, or an int above `2**53 - 1`.
- `OperationTimeoutError` when the timer wins.

### `OperationTimeoutError`

Subclass of the builtin `TimeoutError`, with the attribute `ms`.

## Differences from JavaScript

Python has no `AbortSignal` and no external `signal` option: asyncio cancels the wrapped task directly, and callers cancel the outer task instead. Python always cancels the wrapped task, while the JS promise form cannot cancel work. Python raises validation errors when the coroutine is awaited, JS throws them synchronously. Python rejects integers above `2**53 - 1`.

## JavaScript

A JavaScript/TypeScript version with the same behaviour is available: `npm install @hsworks/with-timeout` ([source](https://github.com/harshasuraweera/hsworks/tree/main/packages/js/with-timeout)).

## License

MIT
