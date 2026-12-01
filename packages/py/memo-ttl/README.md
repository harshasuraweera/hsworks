# hsworks-memo-ttl

[![PyPI](https://img.shields.io/pypi/v/hsworks-memo-ttl.svg)](https://pypi.org/project/hsworks-memo-ttl/)
[![Python](https://img.shields.io/pypi/pyversions/hsworks-memo-ttl.svg)](https://pypi.org/project/hsworks-memo-ttl/)
[![CI](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml/badge.svg)](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml)
[![license](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

Memoize functions with time-to-live expiry and max size.

Zero dependencies. Fully typed. Python 3.9+.

## Install

```sh
pip install hsworks-memo-ttl
```

## Usage

```python
from hsworks.memo_ttl import memoize, memoize_async

get_config = memoize(load_config, ttl_ms=5000, max_size=100)
get_user = memoize_async(fetch_user, ttl_ms=60_000)     # for `async def` functions
```

## API

### `memoize(fn, *, ttl_ms=math.inf, max_size=math.inf, key=None, refresh_on_get=False, now=None) -> Memoized`

### `memoize_async(fn, *, same options) -> MemoizedAsync`

`memoize_async` wraps `async def` functions. A miss creates an `asyncio` task and stores it. Every caller awaits `asyncio.shield(task)`, so a cancelled caller does not cancel the shared task. A failed or cancelled task is removed from the cache if it is still the stored one.

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `ttl_ms` | `float` | `math.inf` | Milliseconds an entry lives. `0` never serves a cached value. |
| `max_size` | `int` or `math.inf` | `math.inf` | Maximum entries. Positive integer up to `2**53 - 1`. The least recently used entry is evicted. |
| `key` | `Callable` | built-in | Custom cache key, called with the call's arguments. Must return a `str`, number, `bool` or `None`. |
| `refresh_on_get` | `bool` | `False` | A hit renews the entry's age. |
| `now` | `Callable[[], float]` | `time.monotonic() * 1000` | Clock in milliseconds. |

Both wrappers are callable and provide:

- `delete(*args, **kwargs) -> bool` removes the entry and reports whether one existed.
- `has(*args, **kwargs) -> bool` reports whether an unexpired entry exists, without changing recency or age.
- `clear() -> None` empties the cache.
- `size` (property) is the count of unexpired entries. Reading it removes expired ones.

Default keys are built from `str`, `int`, `float`, `bool` and `None` arguments. `None` is one key, `-0.0` equals `0`, `nan` equals `nan`, `1.0` equals `1`, and `1`, `'1'` and `True` are different keys. The argument count is part of the key. Keyword arguments are appended after the positionals, sorted by name. Integers with an absolute value above `2**53 - 1` are rejected, matching JavaScript.

The clock is read once at the start of each call. An entry is expired when `now - stored_at >= ttl_ms`; a clock that goes backwards never expires entries. A synchronous exception from `fn` is not cached.

Errors:

- `TypeError` if `fn`, `key` or `now` is not callable, an option has the wrong type, an argument is a list, dict, tuple, bytes or other object and no `key` is given, `key` returns an unsupported type, an integer is beyond the safe range, or `memoize` is given a function that returns a coroutine (`memoize: coroutine function; use memoize_async`).
- `ValueError` if `ttl_ms` is negative or NaN, or `max_size` is not a positive integer or `math.inf`.
- Exceptions raised by `fn` propagate unchanged and are not cached.

## JavaScript

A JavaScript/TypeScript version with the same behaviour is available: `npm install @hsworks/memo-ttl` ([source](https://github.com/harshasuraweera/hsworks/tree/main/packages/js/memo-ttl)). JavaScript has a single `memoize` that handles promises, uses `ttl`, `maxSize` and `refreshOnGet`, and accepts no keyword arguments.

## License

MIT
