# hsworks-dotenv-validate

[![PyPI](https://img.shields.io/pypi/v/hsworks-dotenv-validate.svg)](https://pypi.org/project/hsworks-dotenv-validate/)
[![Python](https://img.shields.io/pypi/pyversions/hsworks-dotenv-validate.svg)](https://pypi.org/project/hsworks-dotenv-validate/)
[![CI](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml/badge.svg)](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml)
[![license](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

Parse `.env` text and validate required keys.

Zero dependencies. Fully typed. Python 3.9+.

## Install

```sh
pip install hsworks-dotenv-validate
```

## Usage

```python
from hsworks.dotenv_validate import parse_dotenv, validate_env, EnvRule

env = parse_dotenv('PORT=8080\nexport MODE="dev" # comment\n')
# {'PORT': '8080', 'MODE': 'dev'}

r = validate_env(
    env,
    {
        "PORT": EnvRule(type="integer", min=1, max=65535),
        "MODE": EnvRule(one_of=("dev", "prod")),
        "DEBUG": EnvRule(type="boolean", default="false"),
    },
)
# r.ok is True, r.values == {'PORT': 8080, 'MODE': 'dev', 'DEBUG': False}

validate_env({}, {"PORT": EnvRule(type="integer")}).errors
# (EnvIssue(key='PORT', code='missing', message='PORT is required'),)
```

## API

### `parse_dotenv(text: str) -> dict[str, str]`

Parses `.env` formatted text into a dictionary.

- Strips at most one leading UTF-8 BOM (`U+FEFF`).
- Treats space (`' '`) and tab (`'\t'`) as whitespace, and `\r\n`, `\n`, or `\r` as line terminators.
- Skips blank lines and `#` comment lines.
- Supports an optional `export ` prefix (only when followed by space or tab; `export=1` defines key `export`).
- Keys must match ASCII `[A-Za-z_][A-Za-z0-9_]*`.
- Double-quoted values (`"..."`) support `\n`, `\r`, `\t`, `\"`, `\\` escapes (other `\x` pairs stay literal) and multiline text (line terminators normalize to `\n`).
- Single-quoted values (`'...'`) keep all characters literally and normalize multiline line terminators to `\n`.
- Unquoted values preserve internal spaces and `a#b`, cut at `#` after whitespace or at the start of the value, and strip trailing spaces/tabs.
- Does not perform variable expansion (`$A`, `${A}`) or command substitution (`$(x)`).
- For duplicate keys, the last value wins while preserving the first key position.

Raises:

- `TypeError` if `text` is not a `str`.
- `ValueError` if the `.env` text is malformed (`invalid key`, `missing '='`, `unterminated quote`, `unexpected characters after quoted value`, with 1-based line number).

### `validate_env(env: Mapping[str, str | None], schema: Mapping[str, EnvRule]) -> EnvResult`

Validates `env` against `schema` in schema key order, collecting all issues instead of stopping at the first.

- Keys in `env` not in `schema` are ignored.
- A key is absent when missing, `None`, or `""` with `allow_empty=False`. Absent keys use `default` (which then goes through type coercion and constraints), emit a `missing` issue if `required=True`, or are omitted from `values`.
- `integer` accepts `[+-]?[0-9]+` within safe integer bounds (`±9007199254740991`); `-0` becomes `0`.
- `number` accepts decimal and scientific notation `[+-]?([0-9]+(\.[0-9]*)?|\.[0-9]+)([eE][+-]?[0-9]+)?` with finite `float` values (`5` becomes `5.0`); `-0` becomes `0.0`.
- `boolean` matches ASCII-lowercased `true`/`1`/`yes`/`on` (`True`) and `false`/`0`/`no`/`off` (`False`).
- `string` keeps the raw value unchanged.
- `values` contains only keys that passed validation.

| `EnvRule` field | Type | Default | Description |
| --- | --- | --- | --- |
| `type` | `str` | `"string"` | Target type after coercion (`"string"`, `"integer"`, `"number"`, `"boolean"`). |
| `required` | `bool` | `True` | Emit `missing` when absent and no `default` is set. |
| `default` | `str \| None` | `None` | Fallback raw string when absent. |
| `allow_empty` | `bool` | `False` | Treat `""` as present instead of absent. |
| `min` | `float \| None` | `None` | Inclusive lower bound (`integer` / `number` only). |
| `max` | `float \| None` | `None` | Inclusive upper bound (`integer` / `number` only). |
| `one_of` | `tuple[str, ...] \| None` | `None` | Allowed raw values (`string` only, case-sensitive). |

The result is a frozen dataclass `EnvResult(ok: bool, values: dict[str, str | int | float | bool], errors: tuple[EnvIssue, ...])`, where `ok` is `True` when `errors` is empty and each frozen `EnvIssue(key: str, code: str, message: str)` has `code` in `{"missing", "invalid_type", "out_of_range", "not_allowed"}`. There is at most one issue per key, in schema order. Messages are `<KEY> is required`, `<KEY> must be an integer` (or `a number`, `a boolean`), `<KEY> is out of range` and `<KEY> must be one of: a, b`. Invalid values are returned in `errors`, never raised.

Raises:

- `TypeError` if `env` or `schema` is not a `Mapping`, a rule or its fields have invalid types, or an `env` value for a schema key is neither `str` nor `None`.
- `ValueError` if a schema key violates `[A-Za-z_][A-Za-z0-9_]*`, `type` is unknown, `min`/`max` is non-finite or used on a non-numeric type, `min > max`, or `one_of` is used on a non-string type.

## Language difference

Type `number` yields `float` in Python (`"5"` becomes `5.0`), whereas JavaScript has a single `number` type (`5`). Integer results stay `int` in Python (`5`).

## JavaScript

A JavaScript/TypeScript version with the same behaviour is available: `npm install @hsworks/dotenv-validate` ([source](https://github.com/harshasuraweera/hsworks/tree/main/packages/js/dotenv-validate)).

## License

MIT
