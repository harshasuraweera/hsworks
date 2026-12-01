# hsworks-safe-json

[![PyPI](https://img.shields.io/pypi/v/hsworks-safe-json.svg)](https://pypi.org/project/hsworks-safe-json/)
[![Python](https://img.shields.io/pypi/pyversions/hsworks-safe-json.svg)](https://pypi.org/project/hsworks-safe-json/)
[![CI](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml/badge.svg)](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml)
[![license](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

Parse and stringify JSON safely: no throws on bad data, circular refs, BigInt.

Zero dependencies. Fully typed. Python 3.9+.

## Install

```sh
pip install hsworks-safe-json
```

## Usage

```python
from hsworks.safe_json import safe_parse, safe_stringify, parse_or

r = safe_parse('{"a":[1,2]}')      # Result(ok=True, value={'a': [1, 2]}, error=None)
safe_stringify({"n": 2**64})       # Result(ok=True, value='{"n":"18446744073709551616"}', error=None)
parse_or("nope", None)             # None
```

## API

### `safe_parse(text, *, unsafe_integers="error") -> Result`

Parses strict RFC 8259 JSON without raising on malformed input or exceeding safe integer/depth limits.

- Whitespace is strictly space, tab, LF, and CR. Comments, trailing commas, single quotes, `NaN`, `Infinity`, leading zeros, and a leading BOM are rejected as `syntax`.
- Duplicate object keys keep the last value at the first occurrence's position.
- Nesting deeper than 128 arrays/objects returns error code `depth`.

| Parameter | Type | Default | Description |
| --- | --- | --- | --- |
| `unsafe_integers` | `str` | `"error"` | `"error"`, `"number"`, `"bigint"`, or `"string"` for integers with `abs(n) > 2**53 - 1`. |

### `parse_or(text, fallback, *, unsafe_integers="error") -> Any | T`

Returns the parsed value on success, or `fallback` if parsing returns an error result.

### `safe_stringify(value, *, space=0, circular="placeholder", bigint="string", non_finite="null", sort_keys=False) -> Result`

Serializes `None`, `bool`, `int`, `float`, `str`, `list`, `tuple`, and `dict` (with `str` keys) using ECMAScript number formatting (`1.0` prints `1`). Unsupported types (such as `set`, `bytes`, custom class instances, or non-`str` dict keys) return `Result(ok=False, error=JsonError(code="unsupported", ...))`.

| Parameter | Type | Default | Description |
| --- | --- | --- | --- |
| `space` | `int` | `0` | Integer `0..10` spaces per indentation level (`0` emits compact JSON). |
| `circular` | `str` | `"placeholder"` | Ancestor cycle handling: `"placeholder"`, `"omit"`, or `"error"`. |
| `bigint` | `str` | `"string"` | Handling for `int` outside `±(2**53 - 1)`: `"string"`, `"number"`, or `"error"`. |
| `non_finite` | `str` | `"null"` | Handling for `NaN` and `±inf`: `"null"` or `"error"`. |
| `sort_keys` | `bool` | `False` | Sort dict keys in Unicode code point order. |

### Types & Raises

- `JsonError(code: str, message: str, index: int | None = None)` (`index` is included on parse errors, measured in Unicode code points).
- `Result(ok: bool, value: Any = None, error: JsonError | None = None)`.
- Raises `TypeError` if `text` is not a `str` or an option has the wrong type; raises `ValueError` if `space` is outside `0..10` or a mode option is unrecognized.

### Language differences

- Python preserves insertion order for all `str` keys, whereas JavaScript objects enumerate integer-like keys first in numeric order; use `sort_keys=True` for identical key ordering.
- Python distinguishes `int` and `float` (`1.0` parses to `1.0`, though it prints `1`), while JavaScript has only `number`.
- In `"bigint"` mode, Python returns `int` instead of JavaScript `bigint`; `int` values within `±(2**53 - 1)` behave as plain JSON numbers.
- Error `index` counts Unicode code points in Python and UTF-16 code units in JavaScript.

## JavaScript

The same behaviour is available for JavaScript/TypeScript: `npm install @hsworks/safe-json` ([source](https://github.com/harshasuraweera/hsworks/tree/main/packages/js/safe-json)).

## License

MIT
