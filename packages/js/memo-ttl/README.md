# @hsworks/memo-ttl

[![npm](https://img.shields.io/npm/v/@hsworks/memo-ttl.svg)](https://www.npmjs.com/package/@hsworks/memo-ttl)
[![CI](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml/badge.svg)](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml)
[![license](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

Memoize functions with time-to-live expiry and max size.

Zero dependencies. ESM and CommonJS. Fully typed.

## Install

```sh
npm install @hsworks/memo-ttl
```

## Usage

```ts
import { memoize } from '@hsworks/memo-ttl';

const getUser = memoize(fetchUser, { ttl: 60_000, maxSize: 500 });
await getUser(7);       // calls fetchUser(7)
await getUser(7);       // shared cached promise, no second call
getUser.delete(7);      // true
getUser.clear();
const f = memoize(compute, { ttl: 1000, key: (a, b) => a });   // custom key
```

## API

### `memoize(fn, options?): Memoized`

Wraps `fn` and returns a function with the same signature plus cache controls.

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `ttl` | `number` | `Infinity` | Milliseconds an entry lives. `0` never serves a cached value. |
| `maxSize` | `number` | `Infinity` | Maximum entries. Positive safe integer or `Infinity`. The least recently used entry is evicted. |
| `key` | `(...args) => string \| number \| boolean \| null \| undefined` | built-in | Custom cache key. |
| `refreshOnGet` | `boolean` | `false` | A hit renews the entry's age. |
| `now` | `() => number` | `Date.now` | Clock in milliseconds. |

The returned function has:

- `delete(...args): boolean` removes the entry for these arguments (expired or not) and reports whether one existed.
- `has(...args): boolean` reports whether an unexpired entry exists, without changing recency or age.
- `clear(): void` empties the cache.
- `size: number` is the count of unexpired entries. Reading it removes expired ones.

Behaviour:

1. Default keys are built from primitive arguments: strings, numbers, booleans, `null` and `undefined`. `null` and `undefined` are the same key, `-0` equals `0`, `NaN` equals `NaN`, and `1`, `'1'` and `true` are different keys. The argument count is part of the key, so `f()` differs from `f(undefined)`.
2. The clock is read once at the start of each call. An entry is expired when `now - storedAt >= ttl`. A clock that goes backwards never expires entries.
3. A miss calls `fn`. A synchronous throw is not cached. A returned thenable is stored as is, so concurrent callers share the same promise. If it rejects, the entry is removed (only if it is still the stored one) and every caller still sees the rejection. The ttl counts from the call time, not from when the promise settles.
4. Expired entries are removed lazily, on lookup, `size` or when they become least recently used.

Errors:

- `TypeError` if `fn`, `key` or `now` is not a function, an option has the wrong type, an argument is an object, array, function, `bigint` or symbol and no `key` is given, or `key` returns an unsupported type.
- `RangeError` if `ttl` is negative or `NaN`, or `maxSize` is not a positive safe integer or `Infinity`.
- Errors thrown or rejected by `fn` propagate unchanged and are not cached.

## Python

A Python version with the same behaviour is available: `pip install hsworks-memo-ttl` ([source](https://github.com/harshasuraweera/hsworks/tree/main/packages/py/memo-ttl)). Python splits `memoize` and `memoize_async` because a coroutine can be awaited once, uses `ttl_ms`, `max_size` and `refresh_on_get`, and also accepts keyword arguments.

## License

MIT
