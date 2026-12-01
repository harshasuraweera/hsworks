# lru-lite

Status: specified, not built. npm `@hsworks/lru-lite`, PyPI `hsworks-lru-lite`, import `hsworks.lru_lite`.

## Purpose

A small least-recently-used cache with a fixed maximum size, O(1) operations, an eviction callback and predictable ordering. Alternatives: `lru-cache` and `quick-lru` (npm), `functools.lru_cache` (which caches function calls only, not arbitrary key/value storage) and `cachetools.LRUCache` (PyPI). It is the building block that `memo-ttl` mirrors, without time.

## Draft README

A small, fast least-recently-used cache. Zero dependencies, fully typed.

```sh
npm install @hsworks/lru-lite
pip install hsworks-lru-lite
```

```ts
import { LRUCache } from '@hsworks/lru-lite';

const cache = new LRUCache<string, number>({ maxSize: 2, onEvict: (k, v) => console.log('evicted', k, v) });
cache.set('a', 1).set('b', 2);
cache.get('a');          // 1  (a is now most recent)
cache.set('c', 3);       // evicts 'b'
cache.keys();            // ['c', 'a']   most recent first
```

```python
from hsworks.lru_lite import LRUCache

cache = LRUCache(2, on_evict=lambda k, v: print("evicted", k, v))
cache.set("a", 1); cache.set("b", 2)
cache.get("a"); cache.set("c", 3)
cache.keys()   # ["c", "a"]
```

## API

### JavaScript

```ts
export interface LRUOptions<K, V> { maxSize: number; onEvict?: (key: K, value: V) => void; }
export class LRUCache<K, V> {
  constructor(options: LRUOptions<K, V>);
  get(key: K): V | undefined;          // promotes
  peek(key: K): V | undefined;         // no promotion
  has(key: K): boolean;                // no promotion
  set(key: K, value: V): this;
  delete(key: K): boolean;
  clear(): void;
  resize(maxSize: number): void;
  readonly size: number;
  readonly maxSize: number;
  keys(): K[];  values(): V[];  entries(): [K, V][];   // snapshots, most recently used first
}
```

### Python

```python
class LRUCache(Generic[K, V]):
    def __init__(self, max_size: int, *, on_evict: Callable[[K, V], None] | None = None) -> None: ...
    def get(self, key: K, default: V | None = None) -> V | None: ...      # promotes only on hit
    def peek(self, key: K, default: V | None = None) -> V | None: ...
    def has(self, key: K) -> bool: ...
    def set(self, key: K, value: V) -> LRUCache[K, V]: ...
    def delete(self, key: K) -> bool: ...
    def clear(self) -> None: ...
    def resize(self, max_size: int) -> None: ...
    max_size: int  # read-only property
    def keys(self) -> list[K]: ...
    def values(self) -> list[V]: ...
    def entries(self) -> list[tuple[K, V]]: ...
    # also: __len__, __contains__ (same as has), __getitem__ (promotes, KeyError on miss), __setitem__, __delitem__ (KeyError on miss), __iter__ (keys snapshot)
```

Synchronous only; no async variant (the cache holds values, not awaitables).

## Behaviour

1. `maxSize` is a positive integer (at most `2**53 - 1`; Python rejects larger ints and `bool`).
2. Recency order is a sequence from most recently used (MRU) to least recently used (LRU). `keys`, `values` and `entries` return snapshots in that order.
3. `get(key)`: on a hit, move the entry to MRU and return the value; on a miss return `undefined`/`default` without side effects. `peek` and `has` never change order.
4. `set(key, value)`: if the key exists, replace the value and move it to MRU; no eviction and no callback. If new, insert at MRU; then, if `size > maxSize`, remove the LRU entry and call `onEvict(key, value)` for it. The callback runs after the cache is in its final consistent state, so it may read the cache. An exception from `onEvict` propagates from `set` and leaves the cache consistent. `set` returns the cache.
5. `delete(key)` removes without calling `onEvict` and returns whether the key existed. `clear()` empties the cache without callbacks.
6. `resize(n)`: set the new `maxSize`; while `size > maxSize` evict from the LRU end, calling `onEvict` for each in that order.
7. Key equality: JS uses `Map` semantics (SameValueZero: `NaN` equals `NaN`, `0` equals `-0`, objects by identity). Python uses `dict` semantics (`hash` and `==`, so `1`, `1.0` and `True` are the same key); unhashable keys raise `TypeError`. The key stored is the first one inserted; replacing a value never replaces the key object.
8. The keys `"__proto__"`, `"constructor"` and `"prototype"` are ordinary keys; the implementation must use `Map` (never a plain object).
9. Storing `undefined`/`None` as a value is allowed; use `has` to distinguish from a miss.
10. All of `get`, `peek`, `has`, `set`, `delete` are O(1) amortized. Ordering is kept by deleting and re-inserting into a `Map` (JS) or `dict` (Python, or `OrderedDict.move_to_end`) with the LRU entry at the front; `keys()` reverses that order to give MRU first.

## Errors

| Condition | JS | Python |
| --- | --- | --- |
| `maxSize` not a number (or `bool` in Python); `onEvict` not a function | `TypeError` | `TypeError` |
| `maxSize` not a positive integer (zero, negative, fractional, `NaN`, `Infinity`, above `2**53 - 1`) | `RangeError` | `ValueError` |
| unhashable key | not applicable | `TypeError` |
| `__getitem__` or `__delitem__` on a missing key | not applicable | `KeyError` |

## Edge cases

`maxSize` 1 (every new key evicts the previous one); replacing a key that is already LRU (becomes MRU, no eviction); callback that reads or writes the cache; `delete` of the LRU key then `set`; `resize` smaller and larger; `NaN`, `-0` and object keys in JS; `1` versus `True` versus `1.0` in Python (documented difference); 100000 insertions with `maxSize` 100; a key `"__proto__"`.

## Test vectors

Cache with `maxSize 2` unless noted. `keys()` lists are MRU first.

| Operations | Result |
| --- | --- |
| `set a1, set b2` | `keys` `[b, a]`, `size` 2 |
| then `get a` | returns `1`; `keys` `[a, b]` |
| then `set c3` | `onEvict(b, 2)` called once; `keys` `[c, a]`; `has b` false |
| then `peek a` | returns `1`; `keys` still `[c, a]` |
| then `set a9` | no callback; `keys` `[a, c]`; `get a` is `9` |
| then `delete c` | `true`; second `delete c` is `false`; no callback |
| `get z` on a miss | `undefined` / `None`; order unchanged |
| `maxSize 1`: `set a1, set b2` | callback `(a, 1)`; `keys` `[b]` |
| `maxSize 3`: `set a, b, c`, then `resize 1` | callbacks `(a), (b)` in that order; `keys` `[c]` |
| `maxSize 3`: `set a, b, c`, `resize 5`, `set d, e, f` | one callback `(a)` on the insert of `f`; `size` 5; `keys` `[f, e, d, c, b]` |
| `set '__proto__' 1` | `get('__proto__')` is `1`; `Object.prototype` untouched |
| `set undefined`-valued key, `has` | `true`; `get` returns `undefined` |
| `clear()` | `size` 0; no callbacks |
| `new LRUCache({maxSize: 0})` | RangeError / ValueError |
| JS: `set(NaN, 'x')` then `get(NaN)` | `'x'` |
| Python: `set(1, 'a')` then `get(True)` | `'a'` |
| `onEvict` throws on `set c3` | exception propagates; cache already holds `[c, a]` |
| 100000 inserts with `maxSize 100` | `size` 100; the final `keys` are the last 100 inserted, newest first |

## Language differences

Key equality differs by language, as listed in rule 7, because it follows each language's map semantics; vectors must not mix `1`, `1.0` and `true` as shared vectors. JS `get` returns `undefined` for a miss; Python takes a `default`. Python also offers dunder methods. Result lists are arrays in JS and lists in Python.

## Out of scope

Per-entry TTL (see `memo-ttl`), size-by-weight, async loading, statistics, `Symbol.iterator`/`Iterable` on the JS class, thread safety, serialization, `WeakRef` values.
