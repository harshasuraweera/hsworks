# group-by-multi

Status: specified, not built. npm `@hsworks/group-by-multi`, PyPI `hsworks-group-by-multi`, import `hsworks.group_by_multi`.

## Purpose

Group records by one or more keys into nested maps, preserving first-seen order, and count records per group. It replaces `lodash.groupBy` chained by hand, `Object.groupBy` (single level, string keys only) and `itertools.groupby` (needs pre-sorting). Group keys are restricted to strings and integers so that JS and Python produce identical structures, with no prototype-pollution risk.

## Draft README

Group records by one or more keys into nested maps. Zero dependencies, fully typed.

```sh
npm install @hsworks/group-by-multi
pip install hsworks-group-by-multi
```

```ts
import { groupBy, countBy } from '@hsworks/group-by-multi';

const rows = [
  { team: 'a', year: 2023, n: 1 },
  { team: 'b', year: 2023, n: 2 },
  { team: 'a', year: 2024, n: 3 },
];
groupBy(rows, ['team']);
// Map { 'a' => [row1, row3], 'b' => [row2] }
groupBy(rows, ['team', 'year']);
// Map { 'a' => Map { '2023' => [row1], '2024' => [row3] }, 'b' => Map { '2023' => [row2] } }
countBy(rows, ['team', (r) => (r.n > 1 ? 'big' : 'small')]);
// Map { 'a' => Map { 'small' => 1, 'big' => 1 }, 'b' => Map { 'big' => 1 } }
```

```python
from hsworks.group_by_multi import group_by, count_by

group_by(rows, ["team", "year"])
# {"a": {"2023": [row1], "2024": [row3]}, "b": {"2023": [row2]}}
```

## API

### JavaScript

```ts
export type KeySpec<T> = string | ((item: T) => string | number);
export type Groups<T> = Map<string, Groups<T> | T[]>;
export type Counts = Map<string, Counts | number>;
export interface GroupOptions { missingKey?: string }   // default: undefined (missing keys throw)
export function groupBy<T>(items: readonly T[], keys: readonly KeySpec<T>[], options?: GroupOptions): Groups<T>;
export function countBy<T>(items: readonly T[], keys: readonly KeySpec<T>[], options?: GroupOptions): Counts;
```

### Python

```python
KeySpec = Union[str, Callable[[Any], Union[str, int]]]
def group_by(items: Sequence[T], keys: Sequence[KeySpec], *, missing_key: str | None = None) -> dict[str, Any]: ...
def count_by(items: Sequence[T], keys: Sequence[KeySpec], *, missing_key: str | None = None) -> dict[str, Any]: ...
```

## Behaviour

1. `keys` must contain at least one spec. The result has `len(keys)` levels of maps; the deepest level holds arrays (`groupBy`) or integer counts (`countBy`).
2. A string spec reads the item's own property (JS: a non-null object; inherited properties such as `toString` are ignored) or dict key (Python: a `dict`). Dots and brackets are literal characters, not paths. A function spec is called as `fn(item)`, once per item per level, in item order then key order. The first error stops processing.
3. A key value is normalised to a string: a string is used as is (including `""`); an integer (JS safe integer; Python `int` that is not `bool` and has absolute value at most `2**53 - 1`) becomes its decimal string, so `-0` becomes `"0"`. So `1` and `"1"` land in the same group.
4. Anything else (float with fraction, NaN, boolean, array, object, bigint, a Python `float` of any value) is a `TypeError`.
5. Missing key: the string spec's property is absent, or its value is `undefined`/`None`/`null`. If `missingKey` is a string, the item goes to a group with that name. If it is not set, a `TypeError` is thrown. A function spec returning `undefined`/`None` is treated the same way as a missing property.
6. Groups appear in first-seen order at every level. Items within a group keep input order. Items are the same references, not copies.
7. JS uses `Map`, so keys such as `__proto__` and `constructor` are safe. Python uses insertion-ordered `dict`.
8. Linear time in `items.length * keys.length`.
9. `countBy` has the same keys and ordering as `groupBy`; leaf values are integer counts.

## Errors

| Condition | JS | Python |
| --- | --- | --- |
| `items` not an array (list or tuple in Python) | `TypeError` | `TypeError` |
| `keys` not an array/sequence, or a spec is neither string nor function | `TypeError` | `TypeError` |
| `keys` is empty | `RangeError` | `ValueError` |
| item is not an object (JS) / not a `dict` (Python) when a string spec is used | `TypeError` | `TypeError` |
| key value of unsupported type, or missing without `missingKey` | `TypeError` | `TypeError` |
| `missingKey` not a string | `TypeError` | `TypeError` |
| key integer outside the safe range | `RangeError` | `ValueError` |

## Edge cases

- Empty `items`: empty map (`Map {}` / `{}`).
- `""` is a valid group key and differs from missing.
- Integer-like string keys keep first-seen order in both languages (JS `Map`, not plain objects).
- Unicode keys are compared by exact code point equality, with no normalisation.
- `true` and `1` never merge because booleans are rejected.
- 1,000,000 items with 3 key levels run in linear time.
- A function spec that throws propagates its exception unchanged.

## Test vectors

Let `r1 = {t:'a',y:1}`, `r2 = {t:'b',y:1}`, `r3 = {t:'a',y:2}`, `r4 = {t:'a'}`.

| call | result |
| --- | --- |
| `groupBy([r1,r2,r3], ['t'])` | `{a:[r1,r3], b:[r2]}` |
| `groupBy([r1,r2,r3], ['t','y'])` | `{a:{'1':[r1],'2':[r3]}, b:{'1':[r2]}}` |
| `groupBy([r1,r2,r3], ['y','t'])` | `{'1':{a:[r1],b:[r2]}, '2':{a:[r3]}}` |
| `groupBy([], ['t'])` | `{}` |
| `groupBy([r1,r3], [r => r.y % 2 ? 'odd' : 'even'])` | `{odd:[r1], even:[r3]}` |
| `groupBy([r1,r4], ['y'], {missingKey:'none'})` | `{'1':[r1], none:[r4]}` |
| `countBy([r1,r2,r3,r4], ['t'], {missingKey:'x'})` | `{a:3, b:1}` |
| `countBy([r1,r2,r3], ['t','y'])` | `{a:{'1':1,'2':1}, b:{'1':1}}` |
| `groupBy([{k:'1'},{k:1}], ['k'])` | `{'1':[{k:'1'},{k:1}]}` |
| `groupBy([r4], ['y'])` | `TypeError` (missing, no `missingKey`) |
| `groupBy([{k:1.5}], ['k'])` | `TypeError` |
| `groupBy([{k:true}], ['k'])` | `TypeError` |
| `groupBy([r1], [])` | `RangeError` / `ValueError` |

Results are written as plain maps here; in JS they are `Map`s.

## Language differences

- JS returns nested `Map`; Python returns nested `dict`. Both preserve insertion order.
- A Python `float` key value (even `2.0`) is rejected; in JS `2.0` is the integer `2`. Convert with `int()` in a function spec.
- A JS string spec on a class instance reads own properties only; Python string specs require a `dict`, not an object with attributes (use a function spec).

## Out of scope

Dotted paths, custom aggregation (sum, avg), grouping into lists of pairs, async iterables, sorting group keys, non-string group keys, and object-valued keys.
