# hsworks-env-config

[![PyPI](https://img.shields.io/pypi/v/hsworks-env-config.svg)](https://pypi.org/project/hsworks-env-config/)
[![Python](https://img.shields.io/pypi/pyversions/hsworks-env-config.svg)](https://pypi.org/project/hsworks-env-config/)
[![CI](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml/badge.svg)](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml)
[![license](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

Typed configuration from environment variables, with defaults and one aggregated error.

Zero dependencies. Fully typed. Python 3.9+.

## Install

```sh
pip install hsworks-env-config
```

## Usage

```python
from hsworks.env_config import Field, load_config

config = load_config(
    {
        "port": Field(type="integer", default=3000),
        "db_url": Field(),
        "debug": Field(type="boolean", default=False),
        "hosts": Field(type="list", default=()),
    },
    env={"PORT": "8080", "DB_URL": "pg://x", "HOSTS": "a, b,,c"},
)
# {'port': 8080, 'db_url': 'pg://x', 'debug': False, 'hosts': ['a', 'b', 'c']}
```

Layering `.env` text and a variable prefix:

```python
from hsworks.env_config import Field, load_config

config = load_config(
    {
        "port": Field(type="integer", min=1, max=65535),
        "mode": Field(one_of=("dev", "prod")),
        "note": Field(optional=True),
    },
    dotenv='APP_PORT=4000\nAPP_MODE="dev" # comment\n',
    env={"APP_PORT": "8080"},
    prefix="APP_",
)
# {'port': 8080, 'mode': 'dev', 'note': None}
```

## API

### `load_config(schema, *, env=None, dotenv=None, prefix="") -> Mapping[str, Any]`

Loads, coerces, and validates configuration from `env` (defaulting to `os.environ`) optionally layered over `dotenv`. All fields are evaluated; if any field fails, `load_config` raises a single `ConfigError` listing every issue in schema order.

The return value is a read-only `types.MappingProxyType` preserving schema key order.

#### Variable name mapping

Each schema key must match `[A-Za-z_][A-Za-z0-9_]*` and cannot be `__proto__`, `constructor`, or `prototype`.

- If `field.env` is set, it is used verbatim (ignoring `prefix`).
- Otherwise, `prefix` (verbatim) is prepended to the key converted to `UPPER_SNAKE_CASE` (`_` inserted before an ASCII uppercase letter following an ASCII lowercase letter or digit: `max_retries` -> `MAX_RETRIES`, `maxRetries` -> `MAX_RETRIES`, `http2Port` -> `HTTP2_PORT`).

#### `Field`

Frozen dataclass describing a single configuration field:

| Attribute | Type | Default | Description |
| --- | --- | --- | --- |
| `type` | `str` | `"string"` | One of `"string"`, `"integer"`, `"number"`, `"boolean"`, `"list"`. |
| `env` | `str \| None` | `None` | Explicit environment variable name; ignores `prefix`. |
| `default` | `object` | `None` | Fallback value used as-is when absent (`None` means no default). |
| `optional` | `bool` | `False` | When absent with no `default`, sets the key to `None` instead of failing. |
| `allow_empty` | `bool` | `False` | Treat `""` as a present value instead of absent. |
| `min` | `float \| None` | `None` | Inclusive minimum (`integer`, `number`, or `list` item count). |
| `max` | `float \| None` | `None` | Inclusive maximum (`integer`, `number`, or `list` item count). |
| `one_of` | `tuple[str, ...] \| None` | `None` | Allowed values (`string` or every item of `list`). |

Coercion rules:

- `integer`: ASCII `[+-]?[0-9]+` within safe integer bounds (`abs(n) <= 9007199254740991`); `-0` becomes `0`.
- `number`: finite ASCII decimal/scientific float; `-0` becomes `0.0`.
- `boolean`: ASCII case-insensitive `true`/`1`/`yes`/`on` (`True`) and `false`/`0`/`no`/`off` (`False`).
- `list`: split on `,`, trim ASCII space and tab from each item, drop empty items.

#### `ConfigError` and `ConfigIssue`

- `ConfigIssue(env: str, code: str, message: str)`: frozen dataclass with `code` in `{"missing", "invalid_type", "out_of_range", "not_allowed"}`.
- `ConfigError(ValueError)`: carries `issues: tuple[ConfigIssue, ...]` and message `load_config: invalid configuration: <messages joined with "; ">`.

Raises:

- `TypeError` if `schema`, `env`, `dotenv`, `prefix`, a field, or a `default` has the wrong type.
- `ValueError` if a schema key is invalid, `type` is unknown, `field.env` is empty, `min`/`max` or `one_of` is used on an unsupported type, `min > max`, or `dotenv` text is malformed.
- `ConfigError` if one or more fields are missing or fail validation.

## JavaScript

A JavaScript/TypeScript version with the same behaviour is available: `npm install @hsworks/env-config` ([source](https://github.com/harshasuraweera/hsworks/tree/main/packages/js/env-config)).

Language differences: schema keys are typically `camelCase` in JavaScript and `snake_case` in Python (both map to the same environment variable names); optional fields without a default yield `undefined` in JavaScript and `None` in Python; Python's `default=None` means "no default".

## License

MIT
