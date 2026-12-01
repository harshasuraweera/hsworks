# hsworks-chunkify

[![PyPI](https://img.shields.io/pypi/v/hsworks-chunkify.svg)](https://pypi.org/project/hsworks-chunkify/)
[![Python](https://img.shields.io/pypi/pyversions/hsworks-chunkify.svg)](https://pypi.org/project/hsworks-chunkify/)
[![CI](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml/badge.svg)](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml)
[![license](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

Split sequences into chunks, windows and partitions.

Zero dependencies. Fully typed. Python 3.9+.

## Install

```sh
pip install hsworks-chunkify
```

## Usage

```python
from hsworks.chunkify import chunk, chunk_into, windows, partition

chunk([1, 2, 3, 4, 5], 2)                          # [[1, 2], [3, 4], [5]]
chunk_into([1, 2, 3, 4, 5, 6, 7], 3)               # [[1, 2, 3], [4, 5], [6, 7]]
windows([1, 2, 3, 4], 2)                           # [[1, 2], [2, 3], [3, 4]]
windows([1, 2, 3], 2, step=2, partial=True)        # [[1, 2], [3]]
partition([1, 2, 3, 4, 5], lambda n: n % 2 == 0)   # ([2, 4], [1, 3, 5])
```

## API

All functions accept a `list` or `tuple` (strings, bytes, sets, dicts and generators are rejected), return new `list` results without mutating the input, and preserve element references.

### `chunk(items: Sequence[T], size: int) -> list[list[T]]`

Splits `items` into consecutive chunks of `size` elements; only the final chunk may be shorter. Empty input returns `[]`.

- `size`: `int` from `1` to `2**53 - 1`.

Raises:

- `TypeError` if `items` is not a `list` or `tuple`, or `size` is not an `int` (or is a `bool`).
- `ValueError` if `size` is not between `1` and `2**53 - 1`.

### `chunk_into(items: Sequence[T], count: int) -> list[list[T]]`

Splits `items` into exactly `count` balanced chunks, preserving order. With `n = len(items)`, `base = n // count`, and `extra = n % count`, the first `extra` chunks have `base + 1` elements and the rest have `base`. When `n < count`, trailing chunks are `[]`.

- `count`: `int` from `1` to `1_000_000`.

Raises:

- `TypeError` if `items` is not a `list` or `tuple`, or `count` is not an `int` (or is a `bool`).
- `ValueError` if `count` is not between `1` and `1_000_000`.

### `windows(items: Sequence[T], size: int, *, step: int = 1, partial: bool = False) -> list[list[T]]`

Generates sliding windows of `size` elements across `items`. Window `k` starts at index `k * step`. By default only full windows of length `size` are returned; pass `partial=True` to include trailing shorter windows. Empty input always returns `[]`.

| Parameter | Type | Default | Description |
| --- | --- | --- | --- |
| `step` | `int` | `1` | Elements to advance between windows (`1` to `2**53 - 1`). |
| `partial` | `bool` | `False` | Include trailing windows shorter than `size`. |

Raises:

- `TypeError` if `items` is not a `list` or `tuple`, `size` or `step` is not an `int` (or is a `bool`), or `partial` is not a `bool`.
- `ValueError` if `size` or `step` is not between `1` and `2**53 - 1`.

### `partition(items: Sequence[T], predicate: Callable[[T], bool]) -> tuple[list[T], list[T]]`

Splits `items` into `(matching, non_matching)`, preserving order. Calls `predicate(item)` once per element with the element only. `predicate` must return a `bool`.

Raises:

- `TypeError` if `items` is not a `list` or `tuple`, `predicate` is not callable, or `predicate` returns a non-`bool` value.

## JavaScript

A JavaScript/TypeScript version with the same behaviour is available: `npm install @hsworks/chunkify` ([source](https://github.com/harshasuraweera/hsworks/tree/main/packages/js/chunkify)).

Differences from JavaScript:

- Python accepts `tuple` as well as `list`; JS accepts arrays only.
- Python rejects `float` of any value (including `2.0`) and `bool` with `TypeError`; JS has a single `number` type, so non-integers like `2.5`, `NaN`, and `Infinity` throw `RangeError`.
- `partition` returns a `tuple[list, list]` in Python and a two-element array `[matching, nonMatching]` in JS.

## License

MIT
