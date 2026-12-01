# chunkify

Status: specified, not built. npm `@hsworks/chunkify`, PyPI `hsworks-chunkify`, import `hsworks.chunkify`.

## Purpose

Split a sequence into fixed-size chunks, a fixed number of balanced chunks, sliding windows, or two partitions. It replaces `lodash.chunk`, `more-itertools.chunked`/`sliding_window` and hand-rolled loops, and gives both languages identical edge-case behaviour (empty input, step larger than size, partial windows).

## Draft README

Split sequences into chunks, windows and partitions. Zero dependencies, fully typed.

```sh
npm install @hsworks/chunkify
pip install hsworks-chunkify
```

```ts
import { chunk, chunkInto, windows, partition } from '@hsworks/chunkify';

chunk([1, 2, 3, 4, 5], 2);                     // [[1, 2], [3, 4], [5]]
chunkInto([1, 2, 3, 4, 5, 6, 7], 3);           // [[1, 2, 3], [4, 5], [6, 7]]
windows([1, 2, 3, 4], 2);                      // [[1, 2], [2, 3], [3, 4]]
windows([1, 2, 3], 2, { step: 2, partial: true }); // [[1, 2], [3]]
partition([1, 2, 3, 4, 5], (n) => n % 2 === 0);    // [[2, 4], [1, 3, 5]]
```

```python
from hsworks.chunkify import chunk, chunk_into, windows, partition

chunk([1, 2, 3, 4, 5], 2)                          # [[1, 2], [3, 4], [5]]
windows([1, 2, 3], 2, step=2, partial=True)        # [[1, 2], [3]]
partition([1, 2, 3, 4, 5], lambda n: n % 2 == 0)   # [[2, 4], [1, 3, 5]]
```

## API

### JavaScript

```ts
export function chunk<T>(items: readonly T[], size: number): T[][];
export function chunkInto<T>(items: readonly T[], count: number): T[][];
export interface WindowsOptions { step?: number; partial?: boolean } // step 1, partial false
export function windows<T>(items: readonly T[], size: number, options?: WindowsOptions): T[][];
export function partition<T>(items: readonly T[], predicate: (item: T) => boolean): [T[], T[]];
```

### Python

```python
def chunk(items: Sequence[T], size: int) -> list[list[T]]: ...
def chunk_into(items: Sequence[T], count: int) -> list[list[T]]: ...
def windows(items: Sequence[T], size: int, *, step: int = 1, partial: bool = False) -> list[list[T]]: ...
def partition(items: Sequence[T], predicate: Callable[[T], bool]) -> tuple[list[T], list[T]]: ...
```

`items` is a JS array, or a Python `list` or `tuple`. Strings, bytes, sets, dicts and generators are rejected. All results are new lists; elements are the same references.

## Behaviour

1. `chunk`: consecutive slices of `size` elements; only the last may be shorter. Empty input gives `[]`. `size` larger than the length gives one chunk.
2. `chunkInto`: always returns exactly `count` chunks. With `n = len(items)`, `base = n // count`, `extra = n % count`: the first `extra` chunks have `base + 1` elements, the rest `base`. Order is preserved. If `n < count`, trailing chunks are empty lists. `chunkInto([], 3)` is `[[], [], []]`.
3. `windows`: window `k` starts at index `k * step`. Without `partial`, include a window only if `start + size <= n`; so `n < size` gives `[]`. With `partial`, include every window with `start < n`, truncated at the end of the input (so a trailing short window appears, and `n = 0` still gives `[]`). `step` greater than `size` skips elements.
4. `partition`: calls `predicate(item)` exactly once per item, in order, with the item only (no index). Returns `[matching, nonMatching]`, each preserving input order. The predicate must return a real boolean; any other return value is a `TypeError` (this removes truthiness differences between languages). If the predicate throws, the error propagates unchanged.
5. `size`, `step` are positive integers up to `2**53 - 1`. `count` is a positive integer up to `1_000_000`.
6. All functions run in time linear in the output size and never mutate the input. JS holes in sparse arrays are read as `undefined`.
7. `windows` output size can be large (`n * size / step`); no cap is applied.

## Errors

| Condition | JS | Python |
| --- | --- | --- |
| `items` not an array (JS) / not list or tuple (Python), including strings | `TypeError` | `TypeError` |
| `size`, `count`, `step` not a number (JS) / not an `int` or is a `bool` (Python) | `TypeError` | `TypeError` |
| `size`, `step`, `count` not a positive integer, non-integer number (JS), above limits | `RangeError` | `ValueError` |
| `partial` not a boolean, `options` not an object | `TypeError` | `TypeError` |
| `predicate` not a function / not callable, or returns a non-boolean | `TypeError` | `TypeError` |

## Edge cases

- Empty input for every function: `[]`, `[[],[]]` for `partition`, and `count` empty chunks for `chunkInto`.
- `size = 1`: singletons. `size = len(items)`: one chunk.
- Elements that are themselves arrays are not flattened or copied.
- `0`, `-1`, `NaN`, `Infinity`, `1.5` as a size are rejected (`NaN`, `Infinity`, `1.5` are `RangeError` in JS).
- Unicode strings as elements are untouched; `['😀','é']` chunks by element, not by character.
- A 1,000,000 element input must run in well under a second.
- `partition` predicate that returns `1` or `"yes"`: `TypeError`.

## Test vectors

| call | result |
| --- | --- |
| `chunk([1,2,3,4,5], 2)` | `[[1,2],[3,4],[5]]` |
| `chunk([], 3)` | `[]` |
| `chunk([1,2], 5)` | `[[1,2]]` |
| `chunkInto([1,2,3,4,5,6,7], 3)` | `[[1,2,3],[4,5],[6,7]]` |
| `chunkInto([1,2], 4)` | `[[1],[2],[],[]]` |
| `chunkInto([], 2)` | `[[],[]]` |
| `windows([1,2,3,4], 2)` | `[[1,2],[2,3],[3,4]]` |
| `windows([1,2,3,4,5], 3, step 2)` | `[[1,2,3],[3,4,5]]` |
| `windows([1,2,3], 2, step 2, partial)` | `[[1,2],[3]]` |
| `windows([1,2,3], 2, partial)` | `[[1,2],[2,3],[3]]` |
| `windows([1,2,3,4,5], 1, step 2)` | `[[1],[3],[5]]` |
| `windows([1], 3)` | `[]` |
| `partition([1,2,3,4,5], isEven)` | `[[2,4],[1,3,5]]` |
| `partition([], isEven)` | `[[],[]]` |

## Language differences

- Python accepts `tuple` input as well as `list`; JS accepts arrays only. Results are always lists/arrays.
- JS has one number type, so `2.5` is a `RangeError`; Python rejects `float` of any value (`2.0` included) with `TypeError`, because Python callers should pass `int`.
- `partition` returns a tuple in Python and a two-element array in JS.

## Out of scope

Chunking strings or iterators lazily, generator output, padding chunks, chunking by weight or byte size, custom `partition` into more than two groups (see `group-by-multi`), and async iteration.
