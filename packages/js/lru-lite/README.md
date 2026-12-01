# @hsworks/lru-lite

[![npm](https://img.shields.io/npm/v/@hsworks/lru-lite.svg)](https://www.npmjs.com/package/@hsworks/lru-lite)
[![CI](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml/badge.svg)](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml)
[![license](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

A small, fast least-recently-used cache.

Zero dependencies. ESM and CommonJS. Fully typed.

## Install

```sh
npm install @hsworks/lru-lite
```

## Usage

```ts
import { LRUCache } from '@hsworks/lru-lite';

const cache = new LRUCache<string, number>({ maxSize: 2, onEvict: (k, v) => console.log('evicted', k, v) });
cache.set('a', 1).set('b', 2);
cache.get('a'); // 1  (a is now most recent)
cache.set('c', 3); // evicts 'b'
cache.keys(); // ['c', 'a']   most recent first
```

## API

### `new LRUCache<K, V>(options)`

`options.maxSize` is a positive integer, at most `2**53 - 1`. `options.onEvict` is an optional `(key, value) => void` called for entries removed by `set` or `resize`.

Throws `TypeError` if `options` is not an object, `maxSize` is not a number or `onEvict` is not a function. Throws `RangeError` if `maxSize` is zero, negative, fractional, `NaN`, `Infinity` or above `2**53 - 1`.

### Methods

- `get(key)` returns the value and marks the entry most recently used. Returns `undefined` on a miss, with no side effects.
- `peek(key)` returns the value without changing order.
- `has(key)` returns whether the key exists, without changing order. Use it to tell a stored `undefined` from a miss.
- `set(key, value)` stores the entry as most recently used and returns the cache. Replacing an existing key never evicts and never calls `onEvict`. If the cache then exceeds `maxSize`, the least recently used entry is removed and passed to `onEvict` after the cache is consistent. An exception from `onEvict` propagates from `set`.
- `delete(key)` removes an entry without calling `onEvict` and returns whether it existed.
- `clear()` removes every entry without callbacks.
- `resize(maxSize)` changes the limit. When shrinking, it evicts from the least recently used end and calls `onEvict` for each entry in that order. Throws `TypeError` or `RangeError` under the same rules as the constructor.
- `keys()`, `values()`, `entries()` return snapshot arrays, most recently used first.
- `size` and `maxSize` are read-only properties.

Keys use `Map` semantics: `NaN` equals `NaN`, `0` equals `-0`, and objects compare by identity. Keys such as `"__proto__"` are ordinary keys. All operations are O(1) amortized. The cache is synchronous and has no per-entry TTL.

## Python

A Python version with the same behaviour is available: `pip install hsworks-lru-lite` ([source](https://github.com/harshasuraweera/hsworks/tree/main/packages/py/lru-lite)).

## License

MIT
