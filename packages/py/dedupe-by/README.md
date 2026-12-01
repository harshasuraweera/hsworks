# hsworks-dedupe-by

[![PyPI](https://img.shields.io/pypi/v/hsworks-dedupe-by.svg)](https://pypi.org/project/hsworks-dedupe-by/)
[![Python](https://img.shields.io/pypi/pyversions/hsworks-dedupe-by.svg)](https://pypi.org/project/hsworks-dedupe-by/)
[![CI](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml/badge.svg)](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml)
[![license](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

Remove duplicates by property name or key function, keeping first or last.

Zero dependencies. Fully typed. Python 3.9+.

## Install

```sh
pip install hsworks-dedupe-by
```

## Usage

```python
from hsworks.dedupe_by import dedupe_by, duplicates_by

dedupe_by([1, 2, 1, 3, 2])                          # [1, 2, 3]
dedupe_by([1, 2, 1, 3, 2], keep="last")             # [1, 3, 2]
rows = [{"id": 1, "v": "a"}, {"id": 2, "v": "b"}, {"id": 1, "v": "c"}]
dedupe_by(rows, "id")                               # [{"id": 1, "v": "a"}, {"id": 2, "v": "b"}]
dedupe_by(rows, "id", keep="last")                  # [{"id": 2, "v": "b"}, {"id": 1, "v": "c"}]
dedupe_by(["A", "a", "B"], lambda s: s.lower())     # ["A", "B"]
duplicates_by([1, 2, 1, 3, 2, 1])                   # [1, 2, 1]
```

## API

### `dedupe_by(items, key=None, *, keep="first") -> list[T]`

Returns a new list with duplicate items removed, keeping either the first or last occurrence of each key group in original relative order. Input is never mutated, and kept items retain their original object references.

- **Key selection**:
  - `None`: uses each item itself as the key.
  - `str`: reads `item[key]` on each `dict` item (dots are literal). Missing keys map to `None`.
  - `callable`: called as `key(item)` once per item in order before deduplication.
- **Key equality**: keys must be `str`, `int`, `float`, `bool`, or `None`. Keys are type-aware (`"1"`, `1`, `True`, and `None` are distinct). Missing dict keys count as `None`. Numeric `int` and `float` compare by value (`1` equals `1.0`, `0` equals `-0.0`, `NaN` equals `NaN`), and strings compare by exact code point sequence without case folding or Unicode normalization.

| Parameter | Type | Default | Description |
| --- | --- | --- | --- |
| `items` | `Sequence[T]` | required | List or tuple of items to deduplicate. |
| `key` | `str \| Callable[[T], Any] \| None` | `None` | Dict key name or key selector callable. |
| `keep` | `str` | `"first"` | `"first"` or `"last"` occurrence of each key group. |

Raises:

- `TypeError` if `items` is not a `list` or `tuple`, `key` is not a `str`, callable, or `None`, a string `key` is used on a non-`dict` item, or a key value is not a `str`, `int`, `float`, `bool`, or `None`.
- `ValueError` if `keep` is not `"first"` or `"last"`, or an `int` key exceeds `2**53 - 1` in magnitude.

### `duplicates_by(items, key=None) -> list[T]`

Returns every item that `dedupe_by(items, key, keep="first")` would remove, in input order (all non-first occurrences).

Raises:

- `TypeError` and `ValueError` under the same conditions as `dedupe_by` (except `keep`).

## JavaScript

The same behaviour is available for JavaScript/TypeScript: `npm install @hsworks/dedupe-by` ([source](https://github.com/harshasuraweera/hsworks/tree/main/packages/js/dedupe-by)).

Language differences:

- JavaScript treats both `undefined` and `null` (and missing own properties) as the `null` key group; Python only has `None` (and missing `dict` keys).
- JavaScript has a single `number` type (`1` and `1.0` are identical, `0` equals `-0`); Python compares `int` and `float` numerically (`1` equals `1.0`, `0` equals `-0.0`), keeps `bool` distinct from `int`, and raises `ValueError` for `int` keys with `abs(n) > 2**53 - 1`.

## License

MIT
