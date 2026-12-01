# hsworks-object-diff

[![PyPI](https://img.shields.io/pypi/v/hsworks-object-diff.svg)](https://pypi.org/project/hsworks-object-diff/)
[![Python](https://img.shields.io/pypi/pyversions/hsworks-object-diff.svg)](https://pypi.org/project/hsworks-object-diff/)
[![CI](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml/badge.svg)](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml)
[![license](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

Compute structured differences between two objects.

Zero dependencies. Fully typed. Python 3.9+.

## Install

```sh
pip install hsworks-object-diff
```

## Usage

```python
from hsworks.object_diff import diff, is_equal

diff({"a": 1, "b": 2}, {"b": 3, "c": 4})
# [Change(op='remove', path=('a',), old_value=1, new_value=None),
#  Change(op='change', path=('b',), old_value=2, new_value=3),
#  Change(op='add', path=('c',), old_value=None, new_value=4)]

diff({"x": [1, 2, 3]}, {"x": [1, 5]})
# [Change(op='change', path=('x', 1), old_value=2, new_value=5),
#  Change(op='remove', path=('x', 2), old_value=3, new_value=None)]

diff({"a": 1, "id": 1}, {"a": 2, "id": 2}, ignore_keys=["id"])
# [Change(op='change', path=('a',), old_value=1, new_value=2)]

is_equal({"a": [1]}, {"a": [1]})  # True
```

## API

### `diff(a, b, *, ignore_keys=()) -> list[Change]`

Computes a flat, depth-first list of `Change` records (`"add"`, `"remove"`, `"change"`) between two JSON-like values.

- **Supported values:** `None`, `bool`, `int` (within `±(2**53 - 1)`), `float` (finite or non-finite), `str`, `list`/`tuple`, and `dict` with `str` keys.
- **Kinds:** `null`, `boolean`, `number`, `string`, `array`, `object`. A kind mismatch (such as `True` vs `1` or `list` vs `dict`) produces a `"change"` entry. `int` and `float` share the `number` kind (`1` equals `1.0`); `list` and `tuple` share the `array` kind.
- **Numbers:** `NaN` equals `NaN`, and `0` equals `-0.0`.
- **Dicts:** union of keys (excluding `ignore_keys` at any depth), sorted by Unicode code point order.
- **Arrays:** compared index-by-index from `0` to `max(len(a), len(b)) - 1` without move or LCS detection.
- **References:** `old_value` and `new_value` preserve the original references without copying.

| Parameter | Type | Default | Description |
| --- | --- | --- | --- |
| `ignore_keys` | `Iterable[str]` | `()` | Dict keys to ignore at any depth (does not apply to array indices). |

### `is_equal(a, b, *, ignore_keys=()) -> bool`

Returns `True` if `diff(a, b, ignore_keys=ignore_keys)` produces no changes, with the same validation and error semantics.

### `Change`

Frozen dataclass with fields:

- `op: str` — `"add"`, `"remove"`, or `"change"`
- `path: tuple[str | int, ...]` — key/index path from root (`()` at root)
- `old_value: object = None` — previous value (`None` for `"add"`)
- `new_value: object = None` — updated value (`None` for `"remove"`)

Use `op` to distinguish a real `None` value from an inapplicable `old_value` (`"add"`) or `new_value` (`"remove"`).

### Raises

- `TypeError` if an input contains an unsupported value (`set`, `bytes`, non-`str` dict key, custom objects), a circular reference, or invalid `ignore_keys`.
- `ValueError` if nesting exceeds 100 levels (root is depth 0) or an `int` has absolute value above `2**53 - 1`.

## JavaScript

A JavaScript/TypeScript version with the same behaviour is available: `npm install @hsworks/object-diff` ([source](https://github.com/harshasuraweera/hsworks/tree/main/packages/js/object-diff)).

## License

MIT
