# hsworks-deep-merge

[![PyPI](https://img.shields.io/pypi/v/hsworks-deep-merge.svg)](https://pypi.org/project/hsworks-deep-merge/)
[![Python](https://img.shields.io/pypi/pyversions/hsworks-deep-merge.svg)](https://pypi.org/project/hsworks-deep-merge/)
[![CI](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml/badge.svg)](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml)
[![license](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

Deep merge objects with configurable array strategies.

Zero dependencies. Fully typed. Python 3.9+.

## Install

```sh
pip install hsworks-deep-merge
```

## Usage

```python
from hsworks.deep_merge import deep_merge, deep_merge_all

deep_merge({"a": {"x": 1}, "tags": ["a"]}, {"a": {"y": 2}, "tags": ["b"]})
# {"a": {"x": 1, "y": 2}, "tags": ["b"]}

deep_merge({"tags": ["a", "b"]}, {"tags": ["b", "c"]}, arrays="concat")
# {"tags": ["a", "b", "b", "c"]}

deep_merge({"tags": ["a", "b"]}, {"tags": ["b", "c"]}, arrays="union")
# {"tags": ["a", "b", "c"]}

deep_merge_all([{"a": 1}, {"b": 2}, {"a": 3}])  # {"a": 3, "b": 2}
```

## API

### `deep_merge(target, source, *, arrays="replace") -> dict`

Recursively merges `source` into `target` and returns a new dict. Inputs are never mutated, and the result shares no dicts or lists with them.

Only dicts are merged recursively. Every other source value replaces the target value: lists (see `arrays`), tuples, `None` and arbitrary objects.

| Parameter | Type | Default | Description |
| --- | --- | --- | --- |
| `arrays` | `str` | `"replace"` | When both sides hold a list: `"replace"` uses the source list, `"concat"` appends it, `"union"` appends and removes duplicates, keeping the first occurrence. |

`union` compares items with `==`, so unhashable items such as dicts work, but `1`, `1.0` and `True` count as equal. The JavaScript version uses SameValueZero (objects compare by reference).

Errors:

- `TypeError` if `target` or `source` is not a dict.
- `ValueError` if `arrays` is not `"replace"`, `"concat"` or `"union"`.

### `deep_merge_all(objects, *, arrays="replace") -> dict`

Merges a list or tuple of dicts from left to right into a new dict. An empty sequence returns `{}`. Raises `TypeError` if `objects` is not a list or tuple or an entry is not a dict, and `ValueError` for an unknown `arrays` value.

The JavaScript version also skips `undefined` values and ignores the keys `__proto__`, `constructor` and `prototype`; Python has no equivalent of either.

Inputs must be acyclic, JSON-like data. Recursion depth is limited: circular input or nesting beyond roughly the interpreter recursion limit raises `RecursionError`.

## JavaScript

A JavaScript/TypeScript version with the same behaviour is available: `npm install @hsworks/deep-merge` ([source](https://github.com/harshasuraweera/hsworks/tree/main/packages/js/deep-merge)).

## License

MIT
