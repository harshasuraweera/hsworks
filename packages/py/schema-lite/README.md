# hsworks-schema-lite

[![PyPI](https://img.shields.io/pypi/v/hsworks-schema-lite.svg)](https://pypi.org/project/hsworks-schema-lite/)
[![Python](https://img.shields.io/pypi/pyversions/hsworks-schema-lite.svg)](https://pypi.org/project/hsworks-schema-lite/)
[![CI](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml/badge.svg)](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml)
[![license](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

Minimal runtime schema validation with readable error paths.

Zero dependencies. Fully typed. Python 3.9+.

## Install

```sh
pip install hsworks-schema-lite
```

## Usage

```python
from hsworks.schema_lite import ValidationError, assert_valid, is_valid, validate

schema = {
    "type": "object",
    "properties": {
        "name": {"type": "string", "minLength": 1},
        "age": {"type": "integer", "min": 0, "optional": True},
        "tags": {"type": "array", "items": {"type": "string"}, "maxItems": 3},
    },
    "additionalProperties": False,
}

validate(schema, {"name": "Ada", "tags": ["x"]})  # Result(ok=True, errors=())
validate(schema, {"name": "", "age": 1.5, "tags": ["x", 2], "extra": 1})
# Result(
#     ok=False,
#     errors=(
#         Issue(path="$.age", code="type", message="expected integer, got number"),
#         Issue(path="$.name", code="minLength", message="string is too short"),
#         Issue(path="$.tags[1]", code="type", message="expected string, got number"),
#         Issue(path="$.extra", code="additional", message="unexpected property"),
#     ),
# )
is_valid(schema, {})  # False
assert_valid(schema, {"name": ""})  # raises ValidationError: "$.name: string is too short (and 1 more)"
```

## API

### `validate(schema: Mapping[str, Any], value: object, *, max_errors: int = 100) -> Result`

Validates `value` against `schema`. Returns `Result(ok=True, errors=())` on success or `Result(ok=False, errors=(...))` on failure, where each item is an `Issue(path: str, code: str, message: str)`.

| Parameter | Type | Default | Description |
| --- | --- | --- | --- |
| `schema` | `Mapping[str, Any]` | — | Plain mapping describing the expected structure. |
| `value` | `object` | — | Value to validate. |
| `max_errors` | `int` | `100` | Maximum number of issues to collect before stopping. |

### `is_valid(schema: Mapping[str, Any], value: object) -> bool`

Returns `True` if `value` satisfies `schema`, `False` otherwise.

### `assert_valid(schema: Mapping[str, Any], value: object, *, max_errors: int = 100) -> None`

Validates `value` against `schema` and raises `ValidationError` if any issues are found. The error message is `<first path>: <first message>`, followed by ` (and N more)` when multiple issues exist.

### `Issue` / `Result` / `ValidationError`

- `Issue(path: str, code: str, message: str)` — frozen dataclass representing a single validation issue.
- `Result(ok: bool, errors: tuple[Issue, ...] = ())` — frozen dataclass returned by `validate`.
- `ValidationError` — `ValueError` subclass with `.errors: tuple[Issue, ...]`.

### Schema Format

| Node | Keywords |
| --- | --- |
| all | `optional` (`bool`), `nullable` (`bool`), `enum` (non-empty list/tuple of `str \| int \| float \| bool \| None`) |
| `{"type": "any"}` | none more |
| `{"type": "string"}` | `minLength`, `maxLength` (non-negative integers, counted in Unicode code points) |
| `{"type": "number" \| "integer"}` | `min`, `max` (finite numbers, inclusive) |
| `{"type": "boolean" \| "null"}` | none more |
| `{"type": "array"}` | `items` (schema, default `{"type": "any"}`), `minItems`, `maxItems` (non-negative integers) |
| `{"type": "object"}` | `properties` (mapping of property name to schema), `additionalProperties` (`bool`, default `True`) |
| `{"anyOf": [...]}` | no `type`; non-empty list/tuple of schemas |

Notes:

- String lengths are counted in Unicode code points (`"😀"` has length `1`, `"e\u0301"` has length `2`).
- Both `list` and `tuple` count as arrays; `dict` with `str` keys counts as an object.
- Schema nesting is limited to 64 levels; value nesting is limited to 128 levels (`depth` error).
- `validate` never raises for invalid data; invalid schemas or arguments raise synchronously.

Raises:

- `TypeError` if `schema` is not a mapping, or a schema keyword / `max_errors` has the wrong type.
- `ValueError` if `schema` has an unknown `type`, unknown or misplaced keyword, invalid numeric bound, empty `enum`/`anyOf`, exceeds 64 nesting levels, or `max_errors` is not a positive integer `<= 2**53 - 1`.
- `ValidationError` from `assert_valid` when `value` fails validation.

## JavaScript

A JavaScript/TypeScript version with the same behaviour is available: `npm install @hsworks/schema-lite` ([source](https://github.com/harshasuraweera/hsworks/tree/main/packages/js/schema-lite)).

Language differences:

- Python `tuple` counts as an array; JS has no tuples.
- A JS `undefined` declared property value counts as absent; Python has no `undefined`.
- Python `int` values with `abs(n) > 2**53 - 1` are treated as `unsupported` to match JS safe numbers; `3.0` and `3` are both valid `integer` values.
- `Result.errors` is a `tuple` in Python and an array in JS.

## License

MIT
