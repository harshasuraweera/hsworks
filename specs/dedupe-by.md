# dedupe-by

Status: specified, not built. npm `@hsworks/dedupe-by`, PyPI `hsworks-dedupe-by`, import `hsworks.dedupe_by`.

## Purpose

Remove duplicate items from a list, deciding identity by a property name or key function, and keep either the first or the last occurrence. It replaces `lodash.uniqBy` (first only, SameValueZero keys) and `dict.fromkeys` tricks (which merge `True` with `1`). Keys are type-aware and restricted to primitives so both languages agree exactly.

## Draft README

Remove duplicates by key function, keeping first or last. Zero dependencies, fully typed.

```sh
npm install @hsworks/dedupe-by
pip install hsworks-dedupe-by
```

```ts
import { dedupeBy, duplicatesBy } from '@hsworks/dedupe-by';

dedupeBy([1, 2, 1, 3, 2]);                         // [1, 2, 3]
dedupeBy([1, 2, 1, 3, 2], undefined, { keep: 'last' }); // [1, 3, 2]
const rows = [{ id: 1, v: 'a' }, { id: 2, v: 'b' }, { id: 1, v: 'c' }];
dedupeBy(rows, 'id');                              // [{ id: 1, v: 'a' }, { id: 2, v: 'b' }]
dedupeBy(rows, 'id', { keep: 'last' });            // [{ id: 2, v: 'b' }, { id: 1, v: 'c' }]
dedupeBy(['A', 'a', 'B'], (s) => s.toLowerCase()); // ['A', 'B']
duplicatesBy([1, 2, 1, 3, 2, 1]);                  // [1, 2, 1]
```

```python
from hsworks.dedupe_by import dedupe_by, duplicates_by

dedupe_by(rows, "id", keep="last")
dedupe_by(["A", "a", "B"], lambda s: s.lower())   # ["A", "B"]
```

## API

### JavaScript

```ts
export type DedupeKey<T> = string | ((item: T) => string | number | boolean | null | undefined);
export interface DedupeOptions { keep?: 'first' | 'last' }   // default 'first'
export function dedupeBy<T>(items: readonly T[], key?: DedupeKey<T>, options?: DedupeOptions): T[];
export function duplicatesBy<T>(items: readonly T[], key?: DedupeKey<T>): T[];
```

### Python

```python
def dedupe_by(items: Sequence[T], key: str | Callable[[T], Any] | None = None, *, keep: str = "first") -> list[T]: ...
def duplicates_by(items: Sequence[T], key: str | Callable[[T], Any] | None = None) -> list[T]: ...
```

## Behaviour

1. With no `key` (`undefined` in JS, `None` in Python), the item itself is the key. A string key reads the item's own property (JS non-null object, inherited properties ignored; Python `dict` key; dots are literal). A function key is called as `fn(item)` once per item, in order, before any de-duplication happens.
2. A key value must be a string, number, boolean or null. `undefined`, `None` and a missing property all count as `null` and form one group. Anything else (object, array, function, symbol, bigint, Python `bytes`, `tuple`, ...) is a `TypeError`.
3. Key equality is type-aware: `"1"`, `1` and `true` are three different keys; `null` is only equal to null. Numbers are equal if `==`: `1` equals `1.0`, `0` equals `-0`, and NaN equals NaN. Python `bool` is not a number. Python `int` above `2**53 - 1` is a `ValueError`. Strings compare by exact code point sequence (no case folding or normalisation).
4. `keep: 'first'`: the first item of each key group is kept, at its original relative position.
5. `keep: 'last'`: the last item of each key group is kept, and the output is ordered by the positions of the kept items (so the result order is by last occurrence). It is the subsequence of the input made of the last occurrences.
6. `duplicatesBy(items, key)` returns every item that `dedupeBy(..., {keep: 'first'})` removes, in input order (all non-first occurrences).
7. All key values are computed and validated before output is built, so errors do not depend on `keep`.
8. Input is not mutated; kept items are the same references. Linear time using a hash set of tagged keys (a Python implementation must tag by type so `True` and `1` do not collide; for numbers use a canonical float, with NaN as one fixed tag).

## Errors

| Condition | JS | Python |
| --- | --- | --- |
| `items` not an array (list or tuple) | `TypeError` | `TypeError` |
| `key` neither string, function nor undefined/None | `TypeError` | `TypeError` |
| string key on an item that is not an object / dict | `TypeError` | `TypeError` |
| key value not a string, number, boolean or null | `TypeError` | `TypeError` |
| `keep` not `'first'` or `'last'` | `RangeError` | `ValueError` |
| `options` not an object | `TypeError` | n/a |
| Python int beyond safe range | n/a | `ValueError` |

## Edge cases

- Empty input gives `[]` and the key function is never called.
- Identity key on objects or arrays: `TypeError`. Use a key function or property.
- `[NaN, NaN]` gives one `NaN`. `[0, -0]` keeps only the first item.
- A missing key and an explicit `null` or `undefined` are the same group; `""` is a different group.
- Unicode: `"é"` (NFC) and `"é"` (NFD) are different keys.
- 1,000,000 items with 500,000 distinct keys run in linear time.

## Test vectors

| call | result |
| --- | --- |
| `dedupeBy([1,2,1,3,2])` | `[1,2,3]` |
| `dedupeBy([1,2,1,3,2], keep last)` | `[1,3,2]` |
| `dedupeBy([1,'1',true,null])` | `[1,'1',true,null]` |
| `dedupeBy([NaN,NaN])` | `[NaN]` |
| `dedupeBy([1,1.0])` (Python) | `[1]` |
| `dedupeBy([{id:1,v:'a'},{id:2,v:'b'},{id:1,v:'c'}], 'id')` | `[{id:1,v:'a'},{id:2,v:'b'}]` |
| same, keep last | `[{id:2,v:'b'},{id:1,v:'c'}]` |
| `dedupeBy(['A','a','B'], s=>s.toLowerCase())` | `['A','B']` |
| `dedupeBy(['A','a','B'], lower, keep last)` | `['a','B']` |
| `dedupeBy([{id:1},{},{id:null},{id:''}], 'id')` | `[{id:1},{},{id:''}]` |
| `duplicatesBy([1,2,1,3,2,1])` | `[1,2,1]` |
| `dedupeBy([], 'id')` | `[]` |
| `dedupeBy([{a:1}])` (identity on object) | `TypeError` |
| `dedupeBy([{id:[1]}], 'id')` | `TypeError` |
| `dedupeBy([1], undefined, {keep:'middle'})` | `RangeError` / `ValueError` |

## Language differences

- `undefined` and `null` both mean null in JS; Python only has `None`.
- JS has one number type, so `1` and `1.0` are the same literal; Python `1` and `1.0` are treated as equal keys by the rule above.
- JS `-0` and `0` are the same key; Python `-0.0` and `0.0` the same, matching.

## Out of scope

Deep or structural equality of object keys, case-insensitive comparison built in (use a key function), merging duplicate records, in-place removal, sorted-input fast paths, and lazy iterators.
