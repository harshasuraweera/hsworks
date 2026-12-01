# memo-ttl

Status: specified, not built. npm `@hsworks/memo-ttl`, PyPI `hsworks-memo-ttl`, import `hsworks.memo_ttl`.

## Purpose

Memoize a function with a time-to-live per entry, an optional maximum size with least-recently-used eviction, in-flight promise sharing for async functions, and an injectable clock. A small alternative to `memoizee`, `p-memoize` and `mem` (npm) and `cachetools.TTLCache` and `async-lru` (PyPI). Cache keys are derived from primitive arguments by one precisely specified rule, so equality is identical in both languages.

## Draft README

Memoize functions with TTL expiry and max size. Zero dependencies, fully typed.

```sh
npm install @hsworks/memo-ttl
pip install hsworks-memo-ttl
```

```ts
import { memoize } from '@hsworks/memo-ttl';

const getUser = memoize(fetchUser, { ttl: 60_000, maxSize: 500 });
await getUser(7);       // calls fetchUser(7)
await getUser(7);       // shared cached promise, no second call
getUser.delete(7);      // true
getUser.clear();
const f = memoize(compute, { ttl: 1000, key: (a, b) => a });   // custom key
```

```python
from hsworks.memo_ttl import memoize, memoize_async

get_config = memoize(load_config, ttl_ms=5000, max_size=100)
get_user = memoize_async(fetch_user, ttl_ms=60_000)     # for `async def` functions
```

## API

### JavaScript

```ts
export interface MemoizeOptions<A extends unknown[]> {
  ttl?: number;              // ms, default Infinity (never expires), >= 0
  maxSize?: number;          // default Infinity, positive integer otherwise
  key?: (...args: A) => string | number | boolean | null | undefined;
  refreshOnGet?: boolean;    // default false: a hit renews the entry's age
  now?: () => number;        // ms, default Date.now
}
export interface Memoized<A extends unknown[], R> {
  (...args: A): R;
  delete(...args: A): boolean;
  has(...args: A): boolean;
  clear(): void;
  readonly size: number;
}
export function memoize<A extends unknown[], R>(fn: (...args: A) => R, options?: MemoizeOptions<A>): Memoized<A, R>;
```

### Python

```python
def memoize(fn: Callable[..., R], *, ttl_ms: float = math.inf, max_size: float = math.inf, key: Callable[..., object] | None = None,
            refresh_on_get: bool = False, now: Callable[[], float] | None = None) -> Memoized[R]: ...
def memoize_async(fn: Callable[..., Awaitable[R]], *, same options) -> MemoizedAsync[R]: ...
```

`Memoized` is callable and has `delete(*args, **kwargs) -> bool`, `has(...)`, `clear()` and `size` (a property). `now` defaults to `time.monotonic() * 1000`. `max_size` is an int or `math.inf`.

## Behaviour

1. Key derivation (default `key`): each argument must be a string, a number, a boolean, `null`/`undefined`/`None`. It is encoded as a tagged item: strings `s` plus the exact code point sequence, booleans `b`, null-like `z` (so `null`, `undefined` and `None` are the same key), numbers `n`. A number equal to `-0` is `0`; a finite number with integral value is the integer; `NaN` equals `NaN`; other floats compare by IEEE value. `1` and `1.0` are the same key; `1`, `'1'` and `true` are three different keys. Python keyword arguments are appended after the positionals as `(name, value)` items sorted by name. Any other argument type (object, array, function, Python list, dict, tuple, JS `bigint` or symbol) raises `TypeError` unless a custom `key` is given. The argument count is part of the key (`f()` differs from `f(undefined)`).
2. A custom `key(...args)` must return a string, number, boolean or null-like; it is encoded with rule 1 as a single item. Other results raise `TypeError`.
3. On every call read `t = now()` exactly once, at the start. Look up the key. An entry is expired when `t - storedAt >= ttl`; with `ttl` 0 an entry is never served. Negative elapsed time (clock going backwards) is not expired.
4. Hit (present and not expired): if `refreshOnGet` set `storedAt = t`; mark the entry most recently used; return its stored value. `fn` is not called.
5. Expired entry: delete it, then treat as a miss.
6. Miss: call `fn(...args)`. If it throws synchronously nothing is stored and the exception propagates. Otherwise store `{value, storedAt: t}` as most recently used; if the entry count then exceeds `maxSize`, delete the least recently used entry (a single eviction; expired entries are only removed lazily). Return the value.
7. JS: if the returned value is a thenable it is stored as is, so concurrent callers share the same promise. When it rejects, the entry is removed if it is still the stored one (identity check), and the rejection still reaches every caller. A promise that rejects is therefore never reused. Resolved values keep their ttl, measured from the call time (`t`), not the settle time.
8. Python `memoize` raises `TypeError` (`memoize: coroutine function; use memoize_async`) when `fn` returns a coroutine (the coroutine is closed first). `memoize_async` wraps `async def` functions: a miss creates an `asyncio` task for `fn(...)`, stores the task, and every caller awaits `asyncio.shield(task)`. A caller being cancelled does not cancel the shared task. If the task raises or is cancelled, the entry is removed if it is still the stored one.
9. `delete(...args)` removes the entry for the derived key (expired or not) and returns whether one existed. `has(...args)` returns whether an unexpired entry exists, reading `now()` once, without changing recency or age. `clear()` empties the cache. `size` is the number of unexpired entries (it removes expired ones, reading `now()` once).
10. `ttl` and `maxSize` are fixed at creation. `maxSize` of 1 keeps only the newest entry.
11. Insertion order and recency are tracked in one ordered map (JS `Map` re-insertion, Python `dict` pop and re-insert), so all operations are O(1) except `size`.

## Errors

| Condition | JS | Python |
| --- | --- | --- |
| `fn` not a function; `key`/`now` not functions; wrong option type | `TypeError` | `TypeError` |
| `ttl` or `ttl_ms` negative or `NaN`; `maxSize` not a positive integer or `Infinity` | `RangeError` | `ValueError` |
| argument of an unsupported type with no custom `key`; custom `key` returning an unsupported type | `TypeError` | `TypeError` |
| Python `memoize` given a coroutine function | not applicable | `TypeError` |
| `fn` throws or rejects | the same error, not cached | the same exception, not cached |

## Edge cases

`ttl` 0; `maxSize` 1; `NaN` and `-0` arguments; the string `"__proto__"` as an argument (a `Map`/`dict` key only, no property writes); a result of `undefined` (cached, a hit is still a hit); two concurrent promise calls; a promise that rejects after it was evicted (must not delete a newer entry); a very long string argument (linear); 100000 distinct keys with `maxSize` 100; a `now` that goes backwards; Python bools as arguments (`True` is not `1`).

## Test vectors

Fake clock `t`; `calls` counts calls of `fn`.

| Scenario | Expected |
| --- | --- |
| `ttl 1000`: `f(1)@0`, `f(1)@999`, `f(1)@1000` | `calls` 1, 1, 2 |
| `maxSize 2`: `f(1) f(2) f(1) f(3) f(1) f(2) f(3)` | `calls` after each: 1 2 2 3 3 4 5 |
| `ttl 1000, refreshOnGet`: `f(1)@0`, `f(1)@600`, `f(1)@1500` | `calls` 1, 1, 1 (without `refreshOnGet`: 1, 1, 2) |
| `key: (a, b) => a`: `f(1, 2)` then `f(1, 3)` | second returns the first result; `calls` 1 |
| default key: `f(1)`, `f('1')`, `f(true)`, `f(1.0)`, `f(NaN)`, `f(NaN)` | `calls` 4 (`1.0` and the second `NaN` hit) |
| default key: `f()` then `f(undefined)` | `calls` 2 |
| `f({})` without `key` | TypeError |
| async `fn` with a deferred: `f(1)` twice before it settles | `calls` 1; both calls return the same promise (JS `===`) |
| async `fn` rejects; then `f(1)` again | `calls` 2; the first caller saw the rejection |
| `fn` throws synchronously once, then succeeds | first call throws, second call computes (`calls` 2) |
| `delete(1)` twice after `f(1)` | `true`, `false` |
| `ttl 100`: `f(1)@0`, `f(2)@50`, `size@120` | `1` (entry 1 expired); `has(2)@120` is `true` |
| `ttl 0`: `f(1)`, `f(1)` | `calls` 2 |
| `clear()` then `size` | `0` |
| `ttl -1` | RangeError / ValueError |
| Python `memoize_async`: two tasks await `f(1)`, one is cancelled | the other still gets the value; `calls` 1 |
| Python `memoize(async_fn)` | TypeError |

## Language differences

JS has one `memoize` that handles promises; Python splits `memoize` and `memoize_async` because a coroutine can be awaited only once. JS accepts no keyword arguments. Python's `ttl_ms` uses `math.inf` where JS uses `Infinity`. Python hashing never enters the key (the tagged encoding does), so `1 == True` does not collide.

## Out of scope

Stale-while-revalidate, background refresh, per-call TTL, size measured in bytes, deep-equal or structural keys for objects, persistent or shared caches, weak references, cache statistics, memoizing methods by `this`, decorators.
