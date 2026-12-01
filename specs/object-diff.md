# object-diff

Status: specified, not built. npm `@hsworks/object-diff`, PyPI `hsworks-object-diff`, import `hsworks.object_diff`.

## Purpose

Compute a flat, ordered list of changes (add, remove, change) between two JSON-like values, each addressed by a path array. It suits audit logs, form dirty-checking and test assertions. Alternatives such as `deep-diff`, `microdiff` and `deepdiff` differ in ordering and in how they treat type changes; this library fixes both so JS and Python agree exactly.

## Draft README

Compute structured differences between two objects. Zero dependencies, fully typed.

```sh
npm install @hsworks/object-diff
pip install hsworks-object-diff
```

```ts
import { diff, isEqual } from '@hsworks/object-diff';

diff({ a: 1, b: 2 }, { b: 3, c: 4 });
// [ { op: 'remove', path: ['a'], oldValue: 1 },
//   { op: 'change', path: ['b'], oldValue: 2, newValue: 3 },
//   { op: 'add', path: ['c'], newValue: 4 } ]
diff({ x: [1, 2, 3] }, { x: [1, 5] });
// [ { op: 'change', path: ['x', 1], oldValue: 2, newValue: 5 },
//   { op: 'remove', path: ['x', 2], oldValue: 3 } ]
diff({ a: 1, id: 1 }, { a: 2, id: 2 }, { ignoreKeys: ['id'] });
// [ { op: 'change', path: ['a'], oldValue: 1, newValue: 2 } ]
isEqual({ a: [1] }, { a: [1] }); // true
```

```python
from hsworks.object_diff import diff, is_equal

diff({"a": 1, "b": 2}, {"b": 3, "c": 4})
# [Change(op='remove', path=('a',), old_value=1, new_value=None),
#  Change(op='change', path=('b',), old_value=2, new_value=3),
#  Change(op='add', path=('c',), old_value=None, new_value=4)]
```

## API

### JavaScript

```ts
export type ChangeOp = 'add' | 'remove' | 'change';
export interface Change {
  op: ChangeOp;
  path: (string | number)[];   // number = array index
  oldValue?: unknown;          // present for 'remove' and 'change' only
  newValue?: unknown;          // present for 'add' and 'change' only
}
export interface DiffOptions { ignoreKeys?: string[] }   // default: []
export function diff(a: unknown, b: unknown, options?: DiffOptions): Change[];
export function isEqual(a: unknown, b: unknown, options?: DiffOptions): boolean;
```

### Python

```python
@dataclass(frozen=True)
class Change:
    op: str                          # "add" | "remove" | "change"
    path: tuple[str | int, ...]
    old_value: object = None         # None for "add"
    new_value: object = None         # None for "remove"

def diff(a: object, b: object, *, ignore_keys: Iterable[str] = ()) -> list[Change]: ...
def is_equal(a: object, b: object, *, ignore_keys: Iterable[str] = ()) -> bool: ...
```

## Behaviour

1. Supported values: null/None, booleans, finite or non-finite numbers, strings, arrays (JS array, Python list or tuple) and plain objects (JS plain object, Python dict with `str` keys). Values returned in a change are the original references, not copies.
2. Kinds are: null, boolean, number, string, array, object. Booleans are never numbers: `true` differs from `1`. `int` and `float` are one kind: `1` equals `1.0`. Two numbers are equal if `==`, or if both are NaN. `0` equals `-0`.
3. If the kinds differ, the result is one `change` at the current path (old, new). Array versus object is a kind difference.
4. Objects: take the union of own enumerable string keys (excluding `ignoreKeys` at any depth), sorted by Unicode code point order (not UTF-16 order, not insertion order). For each key: only in `a` gives `remove`; only in `b` gives `add`; in both, recurse with the key appended to the path. A key whose value is `null` is present.
5. Arrays are compared by index. For `i` from 0 to `max(len a, len b) - 1` ascending: index in both recurses; index only in `a` gives `remove`; index only in `b` gives `add`. No move or LCS detection.
6. Changes appear in depth-first order: all changes under a key or index come before the next key or index.
7. The root path is `[]`. `diff(1, 2)` gives one `change` at `[]`.
8. Strings are compared by code point sequence with no normalisation (`"é"` NFC differs from NFD).
9. `ignoreKeys` applies to object keys only; array indexes are never ignored. Any string, including the empty string, is a valid entry.
10. Nesting deeper than 100 levels throws `RangeError`/`ValueError`. A circular reference throws `TypeError` (detect with an ancestor stack; shared non-circular references are fine).
11. Reading never writes to either input. In JS, only own properties are read (`__proto__` as an own key is a normal key; inherited properties are ignored).
12. JS: an own property whose value is `undefined` is treated as absent. `undefined` inside an array, or at the root, is a `TypeError`.

## Errors

| Condition | JS | Python |
| --- | --- | --- |
| unsupported value (function, symbol, bigint, Date, Map, Set, class instance, undefined in array/root; Python: set, bytes, non-`str` dict key, other objects) | `TypeError` | `TypeError` |
| circular reference | `TypeError` | `TypeError` |
| `ignoreKeys` not an array of strings | `TypeError` | `TypeError` |
| nesting deeper than 100 | `RangeError` | `ValueError` |
| Python int with absolute value above `2**53 - 1` | n/a | `ValueError` |

## Edge cases

- Both inputs empty (`{}`, `[]`): no changes. Empty object versus empty array: one `change` at `[]`.
- `null` versus missing key: `remove`/`add`, not `change`.
- `NaN` versus `NaN`: equal. `Infinity` versus `-Infinity`: change.
- Keys such as `__proto__`, `constructor`, `""` and keys containing dots are ordinary keys; the path holds them verbatim.
- Unicode keys sort by code point: `"～"` sorts before `"\u{1F600}"`.
- Array of length 100000: linear time. Deeply nested hostile input hits the depth limit, never a stack overflow.
- Python `True` versus `1`: `change`. Tuple versus list with equal items: equal.

## Test vectors

| a | b | options | result |
| --- | --- | --- | --- |
| `{a:1}` | `{a:1}` | | `[]` |
| `{a:1}` | `{a:2}` | | `[change ['a'] 1->2]` |
| `{a:1,b:2}` | `{b:2,c:3}` | | `[remove ['a'] old 1, add ['c'] new 3]` |
| `{}` | `{b:1,a:2}` | | `[add ['a'] new 2, add ['b'] new 1]` |
| `{x:{y:[1,2,3]}}` | `{x:{y:[1,5]}}` | | `[change ['x','y',1] 2->5, remove ['x','y',2] old 3]` |
| `{a:[1]}` | `{a:{"0":1}}` | | `[change ['a'] old [1] new {"0":1}]` |
| `1` | `1.0` | | `[]` |
| `true` | `1` | | `[change [] true->1]` |
| `NaN` | `NaN` | | `[]` |
| `{a:null}` | `{}` | | `[remove ['a'] old null]` |
| `{a:1,id:1}` | `{a:2,id:2}` | ignoreKeys `['id']` | `[change ['a'] 1->2]` |
| `[]` | `[1]` | | `[add [0] new 1]` |
| `{"b":{"z":1},"a":1}` | `{"a":1,"b":{"z":2}}` | | `[change ['b','z'] 1->2]` |

## Language differences

- `Change` in JS omits `oldValue`/`newValue` properties that do not apply; Python uses `None`, so `old_value=None` is ambiguous with a real `None`; use `op` to decide.
- JS `path` is an array, Python `path` is a tuple.
- JS integer-like object keys enumerate in ascending numeric order natively; this library sorts keys by code point before comparing, so results match Python.
- Python `int` above `2**53 - 1` is rejected because JS cannot represent it exactly.

## Out of scope

JSON Patch or RFC 6902 output, applying a diff, array move/LCS detection, custom comparators, Dates, Maps, Sets, path-string formatting, and cloning of values.
