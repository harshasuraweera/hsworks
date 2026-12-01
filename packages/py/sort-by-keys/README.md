# hsworks-sort-by-keys

[![PyPI](https://img.shields.io/pypi/v/hsworks-sort-by-keys.svg)](https://pypi.org/project/hsworks-sort-by-keys/)
[![Python](https://img.shields.io/pypi/pyversions/hsworks-sort-by-keys.svg)](https://pypi.org/project/hsworks-sort-by-keys/)
[![CI](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml/badge.svg)](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml)
[![license](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

Stable multi-key sorting with per-key direction and explicit null placement.

Zero dependencies. Fully typed. Python 3.9+.

## Install

```sh
pip install hsworks-sort-by-keys
```

## Usage

```python
from hsworks.sort_by_keys import is_sorted_by, sort_by

people = [
    {"name": "Bo", "age": 30},
    {"name": "Al", "age": 25},
    {"name": "Cy", "age": 30},
]

sort_by(people, [{"key": "age", "order": "desc"}, "name"])
# [{'name': 'Bo', 'age': 30}, {'name': 'Cy', 'age': 30}, {'name': 'Al', 'age': 25}]

sort_by(people, [lambda p: len(p["name"]), {"key": lambda p: p["name"], "order": "desc"}])
# [{'name': 'Cy', 'age': 30}, {'name': 'Bo', 'age': 30}, {'name': 'Al', 'age': 25}]

is_sorted_by(people, ["name"])  # False
```

## API

### `sort_by(items, keys) -> list[T]`

Returns a new stably sorted list from `items` (a `list` or `tuple`) without mutating the input.

1. Each key spec in `keys` (a `list` or `tuple`) can be a `str` (reads `dict` keys literally, including dots; missing keys are treated as `None`), a callable `fn(item)`, or a `KeyOptions` `dict` with `"key"` and optional `"order"` / `"nulls"`.
2. Key callables run once per item per key, in item order then key order, before any comparison.
3. Comparable values are `int`/`float` (excluding `bool` and `NaN`; `±inf` allowed; `-0.0 == 0.0`; `int` magnitude must not exceed `2**53 - 1`), `str` (compared by Unicode code point sequence), `bool` (`False < True`), and `None`.
4. Every non-`None` value in a key column must have the same type (`int` and `float` share the numeric type).
5. Ties keep their original relative order, even when `"order"` is `"desc"`.
6. An empty `keys` sequence returns a shallow list copy; empty or single-item inputs return a copy without invoking key callables.

| Key option | Type | Default | Description |
| --- | --- | --- | --- |
| `"key"` | `str \| Callable` | required | Dict key name or key extractor callable. |
| `"order"` | `"asc" \| "desc"` | `"asc"` | Sort direction for non-`None` values only. |
| `"nulls"` | `"first" \| "last"` | `"last"` | Placement of `None` regardless of `"order"`. |

Raises:

- `TypeError`: If `items` or `keys` is not a `list` or `tuple`, a key spec has an invalid shape, a string key is used on a non-`dict` item, a key produces `NaN` or an unsupported type, or a key column mixes value types.
- `ValueError`: If `"order"` is not `"asc"` or `"desc"`, `"nulls"` is not `"first"` or `"last"`, or an `int` key exceeds `2**53 - 1` in magnitude.

### `is_sorted_by(items, keys) -> bool`

Returns `True` if `sort_by(items, keys)` would not reorder any adjacent pair (ties count as sorted). Applies the same validation as `sort_by`, and returns `True` for empty `keys` or inputs with 0 or 1 items.

## JavaScript

A JavaScript/TypeScript version with the same behaviour is available: `npm install @hsworks/sort-by-keys` ([source](https://github.com/harshasuraweera/hsworks/tree/main/packages/js/sort-by-keys)).

Language differences:

- Python treats `None` and missing `dict` keys as null; JavaScript treats both `null` and `undefined` as null.
- Python `bool` is never treated as a number even though it subclasses `int`.
- Python uses a `dict` for key options (`{"key": ..., "order": ..., "nulls": ...}`), matching JavaScript option objects.

## License

MIT
