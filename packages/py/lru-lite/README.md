# hsworks-lru-lite

[![PyPI](https://img.shields.io/pypi/v/hsworks-lru-lite.svg)](https://pypi.org/project/hsworks-lru-lite/)
[![Python](https://img.shields.io/pypi/pyversions/hsworks-lru-lite.svg)](https://pypi.org/project/hsworks-lru-lite/)
[![CI](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml/badge.svg)](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml)
[![license](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

A small, fast least-recently-used cache.

Zero dependencies. Fully typed. Python 3.9+.

## Install

```sh
pip install hsworks-lru-lite
```

## Usage

```python
from hsworks.lru_lite import LRUCache

cache = LRUCache(2, on_evict=lambda k, v: print("evicted", k, v))
cache.set("a", 1)
cache.set("b", 2)
cache.get("a")
cache.set("c", 3)  # evicts "b"
cache.keys()  # ["c", "a"]   most recent first
```

## API

### `LRUCache(max_size, *, on_evict=None)`

`max_size` is a positive integer, at most `2**53 - 1`. `on_evict` is an optional `(key, value) -> None` callable invoked for entries removed by `set` or `resize`.

Raises `TypeError` if `max_size` is not a number (or is a `bool`) or `on_evict` is not callable. Raises `ValueError` if `max_size` is zero, negative, fractional, `nan`, `inf` or above `2**53 - 1`.

### Methods

- `get(key, default=None)` returns the value and marks the entry most recently used. Returns `default` on a miss, with no side effects.
- `peek(key, default=None)` returns the value without changing order.
- `has(key)` returns whether the key exists, without changing order. Use it to tell a stored `None` from a miss.
- `set(key, value)` stores the entry as most recently used and returns the cache. Replacing an existing key never evicts and never calls `on_evict`. If the cache then exceeds `max_size`, the least recently used entry is removed and passed to `on_evict` after the cache is consistent. An exception from `on_evict` propagates from `set`.
- `delete(key)` removes an entry without calling `on_evict` and returns whether it existed.
- `clear()` removes every entry without callbacks.
- `resize(max_size)` changes the limit. When shrinking, it evicts from the least recently used end and calls `on_evict` for each entry in that order. Raises `TypeError` or `ValueError` under the same rules as the constructor.
- `keys()`, `values()`, `entries()` return snapshot lists, most recently used first.
- `max_size` is a read-only property.
- `len(cache)`, `key in cache` (no promotion), `cache[key]` (promotes, `KeyError` on a miss), `cache[key] = value`, `del cache[key]` (`KeyError` on a miss) and `iter(cache)` (snapshot of keys) are supported.

Keys use `dict` semantics: `1`, `1.0` and `True` are the same key, and unhashable keys raise `TypeError`. This differs from the JavaScript version, which uses `Map` semantics. An empty cache is falsy because `len` is defined. All operations are O(1) amortized. The cache is synchronous and has no per-entry TTL.

## JavaScript

A JavaScript/TypeScript version with the same behaviour is available: `npm install @hsworks/lru-lite` ([source](https://github.com/harshasuraweera/hsworks/tree/main/packages/js/lru-lite)).

## License

MIT
