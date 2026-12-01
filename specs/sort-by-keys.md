# sort-by-keys

Status: specified, not built. npm `@hsworks/sort-by-keys`, PyPI `hsworks-sort-by-keys`, import `hsworks.sort_by_keys`.

## Purpose

Stable multi-key sorting with a per-key direction and explicit null placement. It replaces `lodash.orderBy` (loose type coercion, locale-dependent string compare) and `sorted(key=...)` tuple tricks (which cannot mix ascending and descending on strings). Comparison is defined by code point and by type, so JS and Python produce identical orderings.

## Draft README

Stable multi-key sorting with per-key direction. Zero dependencies, fully typed.

```sh
npm install @hsworks/sort-by-keys
pip install hsworks-sort-by-keys
```

```ts
import { sortBy, isSortedBy } from '@hsworks/sort-by-keys';

const people = [
  { name: 'Bo', age: 30 }, { name: 'Al', age: 25 }, { name: 'Cy', age: 30 },
];
sortBy(people, [{ key: 'age', order: 'desc' }, 'name']);
// [Bo 30, Cy 30, Al 25]
sortBy(people, [(p) => p.name.length, { key: (p) => p.name, order: 'desc' }]);
isSortedBy(people, ['name']); // false
```

```python
from hsworks.sort_by_keys import sort_by, is_sorted_by

sort_by(people, [{"key": "age", "order": "desc"}, "name"])
```

## API

### JavaScript

```ts
export type KeyFn<T> = (item: T) => unknown;
export interface KeyOptions<T> { key: string | KeyFn<T>; order?: 'asc' | 'desc'; nulls?: 'first' | 'last' }
export type SortKey<T> = string | KeyFn<T> | KeyOptions<T>;   // defaults: order 'asc', nulls 'last'
export function sortBy<T>(items: readonly T[], keys: readonly SortKey<T>[]): T[];
export function isSortedBy<T>(items: readonly T[], keys: readonly SortKey<T>[]): boolean;
```

### Python

```python
def sort_by(items: Sequence[T], keys: Sequence[SortKey]) -> list[T]: ...
def is_sorted_by(items: Sequence[T], keys: Sequence[SortKey]) -> bool: ...
# SortKey = str | Callable[[Any], Any] | dict with "key" and optional "order" / "nulls"
```

## Behaviour

1. `sortBy` returns a new array; the input is not mutated. Elements are the same references.
2. A key spec is a property name, a function, or an options object. A string reads the item's own property (JS non-null object; Python `dict` key). Dots are literal. A missing property is null. A function is called as `fn(item)`.
3. Key functions run exactly once per item per key, in item order then key order, before any comparison (decorate first). An exception propagates unchanged.
4. Comparable values: number (finite or infinite; Python `int`/`float` but not `bool`), string, boolean, and null (JS `null` or `undefined`, Python `None`). NaN, bigint, objects, arrays, dates and anything else are a `TypeError`. Python `int` above `2**53 - 1` is a `ValueError`.
5. For each key column, all non-null values must be of the same type (number, string or boolean); otherwise `TypeError`. This is checked for the whole column before sorting, so the result never depends on the sort algorithm.
6. Numbers compare numerically; `-0` equals `0`; `-Infinity < finite < Infinity`. Strings compare by Unicode code point sequence (not UTF-16, not locale, no normalisation). `false < true`.
7. `order: 'desc'` reverses the comparison of non-null values only. `nulls` is `'last'` by default and places nulls after all values (or before all values with `'first'`) regardless of `order`. Two nulls tie.
8. Keys are applied in order; the first key that does not tie decides. If all keys tie, the original index decides (stable), also for `desc`.
9. `isSortedBy` returns true if for every adjacent pair `sortBy` would not move the second before the first; ties count as sorted. It applies the same type validation as `sortBy`.
10. `keys` may be empty: `sortBy` returns a shallow copy and `isSortedBy` returns true.
11. Time `O(n log n)` comparisons; linear extra memory.

## Errors

| Condition | JS | Python |
| --- | --- | --- |
| `items` not an array (list or tuple) | `TypeError` | `TypeError` |
| `keys` not an array, or a spec has the wrong shape (no `key`, `key` not string or function) | `TypeError` | `TypeError` |
| `order` not `asc`/`desc`, `nulls` not `first`/`last` | `RangeError` | `ValueError` |
| string spec on a non-object / non-dict item | `TypeError` | `TypeError` |
| unsupported key value, NaN, or mixed types in one column | `TypeError` | `TypeError` |
| Python int beyond safe range | n/a | `ValueError` |

## Edge cases

- Empty and single-item input return a copy without calling anything.
- A column that is entirely null is allowed (all tie).
- Mixed `1` and `"1"` in one column: `TypeError`, even though they would never be compared adjacently.
- Strings: `"B" < "a"` (uppercase first), `"z" < "é"`, and astral characters compare by code point, so `"～"` sorts before `"\u{1F600}"`.
- Property names `__proto__` and `constructor` are plain own-property lookups.
- 100,000 items with 3 keys sort within a generous bound; adversarial all-equal and already-sorted input is fine.
- Duplicated key specs are allowed.

## Test vectors

| call | result |
| --- | --- |
| `sortBy([3,1,2], [x=>x])` | `[1,2,3]` |
| `sortBy([3,1,2], [{key:x=>x,order:'desc'}])` | `[3,2,1]` |
| `sortBy([{a:1,i:0},{a:0,i:1},{a:1,i:2},{a:0,i:3}], ['a'])` | i order `[1,3,0,2]` |
| same with `{key:'a',order:'desc'}` | i order `[0,2,1,3]` (ties keep input order) |
| `sortBy([{n:'b',a:2},{n:'a',a:2},{n:'c',a:1}], [{key:'a',order:'desc'},'n'])` | names `a,b,c` |
| `sortBy([{v:2},{},{v:null},{v:1}], ['v'])` | `[{v:1},{v:2},{},{v:null}]` |
| same with `nulls:'first'` | `[{},{v:null},{v:1},{v:2}]` |
| `sortBy([{v:2},{},{v:1}], [{key:'v',order:'desc'}])` | `[{v:2},{v:1},{}]` (nulls still last) |
| `sortBy(['b','B','a','é','z'], [x=>x])` | `['B','a','b','z','é']` |
| `sortBy(['\u{1F600}','～'], [x=>x])` | `['～','\u{1F600}']` |
| `sortBy([false,true,false], [x=>x])` | `[false,false,true]` |
| `sortBy([1,'1'], [x=>x])` | `TypeError` |
| `sortBy([NaN,1], [x=>x])` | `TypeError` |
| `isSortedBy([1,1,2], [x=>x])` | `true` |
| `isSortedBy([2,1], [x=>x])` | `false` |
| `isSortedBy([], ['a'])` | `true` |

## Language differences

- JS treats `undefined` and `null` as null; Python treats a missing dict key and `None` as null.
- Python `bool` is never a number even though it subclasses `int`.
- JS options objects use `key`/`order`/`nulls`; Python uses a `dict` with the same string keys (no dataclass).

## Out of scope

Locale-aware collation (`Intl.Collator`, `locale.strxfrm`), natural/numeric string ordering, Date and Decimal keys (map them to numbers in a key function), in-place sorting, custom comparators, top-k selection, and sorting dicts by their own keys.
