# hsworks-debounce-throttle

[![PyPI](https://img.shields.io/pypi/v/hsworks-debounce-throttle.svg)](https://pypi.org/project/hsworks-debounce-throttle/)
[![Python](https://img.shields.io/pypi/pyversions/hsworks-debounce-throttle.svg)](https://pypi.org/project/hsworks-debounce-throttle/)
[![CI](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml/badge.svg)](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml)
[![license](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

Debounce and throttle functions with leading/trailing options.

Zero dependencies. Fully typed. Python 3.9+.

## Install

```sh
pip install hsworks-debounce-throttle
```

## Usage

```python
import asyncio
from hsworks.debounce_throttle import debounce, throttle

async def main() -> None:
    save = debounce(write_to_disk, 300)            # trailing edge only; times are in ms
    save("a")
    save("b")                                      # write_to_disk("b") runs 300 ms after the last call

    on_scroll = throttle(update, 100)              # leading and trailing, at most once per 100 ms
    search = debounce(run_search, 200, leading=True, trailing=False)
    sync = debounce(push, 500, max_wait_ms=2000)   # never delayed more than 2 s

    save.pending()                                 # True while a call is waiting
    save.flush()                                   # run the waiting call now, returns its result
    save.cancel()                                  # drop the waiting call

asyncio.run(main())
```

The default scheduler wraps the running asyncio loop, so call the debounced function from inside a running loop. Inject a scheduler to test timing without a loop or real waiting:

```python
class Clock:
    def __init__(self) -> None:
        self.time = 0.0
        self.timers: list[tuple[float, object]] = []
    def now(self) -> float:
        return self.time
    def set_timeout(self, callback, ms):
        timer = (self.time + ms, callback)
        self.timers.append(timer)
        return timer
    def clear_timeout(self, handle) -> None:
        self.timers.remove(handle)

d = debounce(fn, 100, scheduler=Clock())
```

## API

Both functions return a `Debounced` callable. Calling it returns the result of the most recent invocation of `fn`, or `None` before the first one. Only the arguments (positional and keyword) of the last call are passed to `fn`. `fn` is a plain callable invoked synchronously; if it returns a coroutine, the coroutine is returned as is and never awaited.

### `debounce(fn, wait_ms, *, leading=False, trailing=True, max_wait_ms=None, scheduler=None) -> Debounced`

Delays calling `fn` until `wait_ms` milliseconds have passed since the last call.

| Parameter | Type | Default | Description |
| --- | --- | --- | --- |
| `leading` | `bool` | `False` | Invoke on the leading edge. |
| `trailing` | `bool` | `True` | Invoke on the trailing edge, with the last arguments. |
| `max_wait_ms` | `float` or `None` | `None` | Longest `fn` may be delayed. Raised to `wait_ms` when smaller. |
| `scheduler` | `Scheduler` or `None` | asyncio loop | Clock and timer source. |

`leading=False` with `trailing=False` is allowed and never invokes `fn`. A `wait_ms` of `0` is allowed.

### `throttle(fn, wait_ms, *, leading=True, trailing=True, scheduler=None) -> Debounced`

Calls `fn` at most once per `wait_ms` milliseconds. Exactly `debounce(fn, wait_ms, leading=..., trailing=..., max_wait_ms=wait_ms)`.

### `Debounced`

- `d(*args, **kwargs)` schedules an invocation and returns the latest result.
- `d.cancel()` clears the timer and resets all state.
- `d.flush()` runs a pending trailing invocation now and returns the latest result. With nothing pending it returns the last result without invoking.
- `d.pending()` returns `True` while a timer is waiting.

If `fn` raises, the exception propagates from the debounced call (leading edge) or from the timer callback (trailing edge; asyncio reports it through the loop exception handler). The state stays consistent. A clock that moves backwards counts as the wait having elapsed.

### `Scheduler`

A `typing.Protocol` with `now() -> float` (ms, monotonic), `set_timeout(callback, ms) -> object` and `clear_timeout(handle) -> None`. The default uses `loop.time() * 1000` and `loop.call_later` of the running asyncio loop. There is no thread-based variant.

### Errors

- `TypeError` if `fn` is not callable, `wait_ms` or `max_wait_ms` is not a number (`bool` is rejected), `leading` or `trailing` is not a `bool`, or the scheduler lacks a method.
- `ValueError` if `wait_ms` or `max_wait_ms` is negative, NaN, infinite or an int too large for a float.
- `RuntimeError("debounce: no running event loop")` when the default scheduler is used outside a running asyncio loop.

### Differences from JavaScript

Python passes keyword arguments too, uses the `wait_ms` and `max_wait_ms` names and needs a running asyncio loop with the default scheduler. JavaScript passes positional arguments only.

## JavaScript

A JavaScript/TypeScript version with the same behaviour is available: `npm install @hsworks/debounce-throttle` ([source](https://github.com/harshasuraweera/hsworks/tree/main/packages/js/debounce-throttle)).

## License

MIT
