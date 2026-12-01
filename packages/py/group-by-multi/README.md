# hsworks-group-by-multi

[![PyPI](https://img.shields.io/pypi/v/hsworks-group-by-multi.svg)](https://pypi.org/project/hsworks-group-by-multi/)
[![Python](https://img.shields.io/pypi/pyversions/hsworks-group-by-multi.svg)](https://pypi.org/project/hsworks-group-by-multi/)
[![CI](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml/badge.svg)](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml)
[![license](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

Group records by one or more keys into nested maps, preserving first-seen order.

Zero dependencies. Fully typed. Python 3.9+.

## Install

```sh
pip install hsworks-group-by-multi
```

## Usage

```python
from hsworks.group_by_multi import count_by, group_by

rows = [
    {"team": "a", "year": 2023, "n": 1},
    {"team": "b", "year": 2023, "n": 2},
    {"team": "a", "year": 2024, "n": 3},
]

group_by(rows, ["team"])
# {"a": [rows[0], rows[2]], "b": [rows[1]]}

group_by(rows, ["team", "year"])
# {"a": {"2023": [rows[0]], "2024": [rows[2]]}, "b": {"2023": [rows[1]]}}

count_by(rows, ["team", lambda r: "big" if r["n"] > 1 else "small"])
# {"a": {"small": 1, "big": 1}, "b": {"big": 1}}
```

## API

### `group_by(items, keys, *, missing_key=None) -> dict[str, Any]`

Groups `items` by one or more key specs into nested `dict`s (`len(keys)` levels deep), with lists of the original item references at the leaves.

### `count_by(items, keys, *, missing_key=None) -> dict[str, Any]`

Counts `items` grouped by one or more key specs into nested `dict`s with the same key structure and ordering as `group_by`, and integer counts at the leaves.

### Types

- `KeySpec = Union[str, Callable[[Any], Union[str, int, None]]]`

### Behaviour

1. Groups appear in first-seen key order at every level; items within a group preserve input order and item references.
2. String specs read `dict` keys literally (dots and brackets are not paths). Callable specs are called once per item per level in item order, then key order.
3. Key values must be `str` (used as is, including `""`) or `int` (not `bool`, with absolute value at most `2**53 - 1`, converted to decimal `str`). So `1` and `"1"` land in the same group.
4. Missing keys (absent key or `None`) go to `missing_key` when set, or raise `TypeError` when `None`.

| Parameter | Type | Default | Description |
| --- | --- | --- | --- |
| `items` | `Sequence[T]` | required | `list` or `tuple` of records to group. |
| `keys` | `Sequence[KeySpec]` | required | Non-empty sequence of string keys or callables. |
| `missing_key` | `str \| None` | `None` | Group name used when a key is missing. When `None`, missing keys raise `TypeError`. |

### Raises

- `TypeError` if `items` is not a `list` or `tuple`, `keys` is not a sequence (or is `str`/`bytes`), a key spec is neither `str` nor callable, `missing_key` is not a `str` or `None`, an item is not a `dict` when a string spec is used, a key value has an unsupported type (`bool`, `float`, `list`, `dict`, etc.), or a key is missing without `missing_key`.
- `ValueError` if `keys` is empty or an integer key has absolute value greater than `2**53 - 1`.

### Language differences

- Python returns nested insertion-ordered `dict`s; JavaScript returns nested `Map`s.
- A Python `float` key value (even `2.0`) is rejected with `TypeError`; in JS `2.0` is the integer `2`. Convert with `int()` in a callable spec if needed.
- Python string specs require a `dict`, not an object with attributes (use a callable spec for objects); JS string specs read own properties on any non-null object.

## JavaScript

A JavaScript/TypeScript version with the same behaviour is available: `npm install @hsworks/group-by-multi` ([source](https://github.com/harshasuraweera/hsworks/tree/main/packages/js/group-by-multi)).

## License

MIT
