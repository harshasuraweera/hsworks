# hsworks-flatten-keys

[![PyPI](https://img.shields.io/pypi/v/hsworks-flatten-keys.svg)](https://pypi.org/project/hsworks-flatten-keys/)
[![Python](https://img.shields.io/pypi/pyversions/hsworks-flatten-keys.svg)](https://pypi.org/project/hsworks-flatten-keys/)
[![CI](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml/badge.svg)](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml)
[![license](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

Flatten nested objects to dotted keys and back.

Zero dependencies. Fully typed. Python 3.9+.

## Install

```sh
pip install hsworks-flatten-keys
```

## Usage

```python
from hsworks.flatten_keys import flatten, unflatten

flatten({"user": {"name": "Ada", "tags": ["x", "y"]}})
# {"user.name": "Ada", "user.tags.0": "x", "user.tags.1": "y"}

flatten({"items": [{"name": "a"}]}, arrays="bracket")  # {"items[0].name": "a"}
flatten({"items": [1, 2]}, arrays="keep")              # {"items": [1, 2]}
flatten({"a": {"b": {"c": 1}}}, max_depth=2)           # {"a.b": {"c": 1}}
flatten({"a.b": 1})                                    # {"a\\.b": 1}
flatten({"a": {}, "b": []})                            # {"a": {}, "b": []}
flatten({"a": {"b": 1}}, delimiter="/")                # {"a/b": 1}

unflatten({"user.name": "Ada", "user.tags.0": "x", "user.tags.1": "y"})
# {"user": {"name": "Ada", "tags": ["x", "y"]}}
unflatten({"a.0": "x"}, arrays="never")                # {"a": {"0": "x"}}
unflatten({"a": 1, "a.b": 2})                          # raises ValueError
```

## API

### `flatten(obj, *, delimiter=".", max_depth=None, arrays="index", safe=False) -> dict[str, Any]`

Flattens dicts, lists and tuples into one level of delimited keys. Everything else (`datetime`, sets, class instances, functions) is a leaf and is copied by reference, as are kept arrays and structure below `max_depth`. Empty dicts and lists are kept as fresh `{}` / `[]` values so the round trip is lossless. The input is never mutated. The implementation is iterative, so 10,000 levels of nesting are fine.

| Parameter | Type | Default | Description |
| --- | --- | --- | --- |
| `delimiter` | `str` | `"."` | Key separator. Non-empty, no `\`, `[`, `]` or ASCII digits (digits would collide with array indices). |
| `max_depth` | `int \| None` | `None` | Number of key levels to flatten (integer >= 1). Deeper structure stays as the value. |
| `arrays` | `str` | `"index"` | `"index"` (`items.0.name`), `"bracket"` (`items[0].name`) or `"keep"` (arrays stay values). Top-level array indices are always plain (`0`, `1`). |
| `safe` | `bool` | `False` | When true, same as `arrays="keep"`. |

Raises:

- `TypeError` if `obj` is not a dict, list or tuple, a dict key is not a string, or an option has the wrong type.
- `ValueError` if `delimiter` (empty, or containing `\`, `[`, `]` or a digit), `arrays` or `max_depth` has an invalid value, or the input contains a circular reference (the message names the key).

### `unflatten(obj, *, delimiter=".", arrays="auto") -> dict[str, Any] | list[Any]`

Inverse of `flatten`. Both `a.0.b` and `a[0].b` syntax are understood. Values are copied by reference and the input is never mutated.

| Parameter | Type | Default | Description |
| --- | --- | --- | --- |
| `delimiter` | `str` | `"."` | Must match the delimiter used to flatten. |
| `arrays` | `str` | `"auto"` | `"auto"` builds a list when every key at a level is a canonical index forming exactly `0..n-1`; otherwise a dict. `"never"` always builds dicts. |

Raises:

- `TypeError` if `obj` is not a dict, a key is not a string, or an option has the wrong type.
- `ValueError` if two keys conflict (for example `"a"` and `"a.b"`; the message names the key), or `delimiter` (same rules as `flatten`) or `arrays` has an invalid value.

### Escaping and round trips

In every key, a backslash, a `[` and the first character of the delimiter are prefixed with a backslash (`a.b` becomes `a\.b`). `unflatten` removes the escapes, so `unflatten(flatten(x))` equals `x` for any JSON-like input. One caveat: with `arrays="auto"`, a dict whose keys are exactly `"0".."n-1"` comes back as a list.

An empty list at the root flattens to `{}` and comes back as `{}`, because there is no key to carry it.

Differences from the JavaScript version: conflicts and circular references raise `ValueError` (JavaScript throws `TypeError`), invalid option values raise `ValueError` (JavaScript throws `RangeError`), and `__proto__` (rejected by JavaScript `unflatten`) is an ordinary key in Python. Python keeps dict insertion order, whereas JavaScript orders integer-like keys first.

## JavaScript

A JavaScript/TypeScript version with the same behaviour is available: `npm install @hsworks/flatten-keys` ([source](https://github.com/harshasuraweera/hsworks/tree/main/packages/js/flatten-keys)).

## License

MIT
