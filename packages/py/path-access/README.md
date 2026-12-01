# hsworks-path-access

[![PyPI](https://img.shields.io/pypi/v/hsworks-path-access.svg)](https://pypi.org/project/hsworks-path-access/)
[![Python](https://img.shields.io/pypi/pyversions/hsworks-path-access.svg)](https://pypi.org/project/hsworks-path-access/)
[![CI](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml/badge.svg)](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml)
[![license](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

Get, set, has and delete nested values by dot/bracket path.

Zero dependencies. Fully typed. Python 3.9+.

## Install

```sh
pip install hsworks-path-access
```

## Usage

```python
from hsworks.path_access import get, has, parse_path, set_value, unset

user = {"name": "Ada", "tags": ["x", "y"], "a.b": 1}

get(user, "name")                      # 'Ada'
get(user, "tags[-1]")                  # 'y'
get(user, '["a.b"]')                   # 1
get(user, "address.city", "unknown")   # 'unknown'
has(user, "tags[1]")                   # True
set_value({}, "a.b[0].c", 1)           # {'a': {'b': [{'c': 1}]}}
unset(user, "tags[0]")                 # True, user["tags"] is now ['y']
parse_path('a["x.y"][-1]')             # ['a', 'x.y', -1]
```

## API

### Paths

A path is a string or an array of keys. Strings use dots and brackets: `a.b[0].c`, `a["key.with.dots"]`, `a['single']` and `list[-1]`. A bracketed integer is an array index (negative values count from the end); any other bracket content must be a quoted key, and a backslash inside quotes escapes the next character. A segment that is only digits after a dot, such as `a.0`, is a string key that also works as an index on arrays. The empty string is the single key `""`, so `get({ '': 1 }, '')` is `1`. An empty array refers to the root: `get` returns the root, `has` returns true, `unset` returns false and `set` throws.

Missing intermediate values never throw in `get`, `has` and `unset`. Writing past the end of an array pads it with null, and `set` rejects indexes above 1000000 when writing into an array or creating a new one (numeric keys on existing objects have no limit).

### `get(obj, path, default=None) -> Any`

Returns the value at `path`, or `default` when any part is missing. Works on dicts (any `Mapping`), lists and tuples. A stored `None` is returned as is. Mapping keys are looked up as `str(key)`.

### `has(obj, path) -> bool`

Returns `True` if the path exists.

### `set_value(obj, path, value) -> Any`

Sets the value in place and returns `obj`. It is not named `set` to avoid shadowing the builtin. Missing intermediates are created as a list when the next key is a non-negative integer and as a dict otherwise. Intermediates that are not containers are replaced.

### `unset(obj, path) -> bool`

Removes the value and returns `True` if something was removed. Removing a list element shifts later elements down.

### `parse_path(path) -> list[str | int]`

Returns the list of keys for a path. Lists and tuples are validated and copied.

### Errors

- `ValueError` for a malformed path string, an empty list path in `set_value`, an index above 1000000 or a negative index that is out of range.
- `TypeError` if a path is not a string or a list/tuple of str and int, if `set_value` receives a root that is not a dict or list, if a tuple or other immutable container must be modified, or if a non-index key is used on a list.

### Differences from JavaScript

Tuples are readable but never writable. JavaScript additionally refuses `__proto__`, `constructor` and `prototype` segments; in Python they are ordinary keys. JavaScript `get` also returns the default when the stored value is `undefined`.

## JavaScript

A JavaScript/TypeScript version with the same behaviour is available: `npm install @hsworks/path-access` ([source](https://github.com/harshasuraweera/hsworks/tree/main/packages/js/path-access)).

## License

MIT
