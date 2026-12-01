# env-config

Status: specified, not built. npm `@hsworks/env-config`, PyPI `hsworks-env-config`, import `hsworks.env_config`.

## Purpose

Load typed, validated application configuration from environment variables (optionally layered over `.env` text) in one call, failing once with every problem listed. It replaces ad-hoc `int(os.environ.get(...))` code and sits next to `envalid`, `env-var` and `pydantic-settings`, without their weight and with identical behaviour in both languages. Where `dotenv-validate` validates a string map and reports issues, `env-config` returns a frozen typed object and throws.

## Draft README

Typed configuration from environment variables, with defaults and one aggregated error.

```sh
npm install @hsworks/env-config
pip install hsworks-env-config
```

```ts
import { loadConfig } from '@hsworks/env-config';
const config = loadConfig(
  { port: { type: 'integer', default: 3000 }, dbUrl: { required: true }, debug: { type: 'boolean', default: false }, hosts: { type: 'list', default: [] } },
  { env: { PORT: '8080', DB_URL: 'pg://x', HOSTS: 'a, b,,c' } },
);
// { port: 8080, dbUrl: 'pg://x', debug: false, hosts: ['a', 'b', 'c'] }
```

```python
from hsworks.env_config import load_config, Field
config = load_config(
    {"port": Field(type="integer", default=3000), "db_url": Field(), "debug": Field(type="boolean", default=False), "hosts": Field(type="list", default=())},
    env={"PORT": "8080", "DB_URL": "pg://x", "HOSTS": "a, b,,c"},
)
# {'port': 8080, 'db_url': 'pg://x', 'debug': False, 'hosts': ['a', 'b', 'c']}
```

## API

### JavaScript

```ts
export type FieldType = 'string' | 'integer' | 'number' | 'boolean' | 'list';
export interface Field { type?: FieldType /* 'string' */; env?: string; default?: string | number | boolean | readonly string[]; optional?: boolean /* false */; allowEmpty?: boolean /* false */; min?: number; max?: number; oneOf?: readonly string[]; }
export interface LoadOptions { env?: Readonly<Record<string, string | undefined>>; dotenv?: string; prefix?: string /* '' */; }
export interface ConfigIssue { env: string; code: 'missing' | 'invalid_type' | 'out_of_range' | 'not_allowed'; message: string; }
export class ConfigError extends Error { readonly issues: readonly ConfigIssue[]; }
export function loadConfig<S extends Readonly<Record<string, Field>>>(schema: S, options?: LoadOptions): Config<S>;
```

`Config<S>` maps `string` to `string`, `integer`/`number` to `number`, `boolean` to `boolean`, `list` to `string[]`; a field with `optional: true` and no `default` is `T | undefined`. The result is frozen and its schema keys are the only own properties.

### Python

```python
@dataclass(frozen=True)
class Field: type: str = "string"; env: str | None = None; default: object = None; optional: bool = False; allow_empty: bool = False; min: float | None = None; max: float | None = None; one_of: tuple[str, ...] | None = None
class ConfigError(ValueError): issues: tuple[ConfigIssue, ...]
def load_config(schema: Mapping[str, Field], *, env: Mapping[str, str | None] | None = None, dotenv: str | None = None, prefix: str = "") -> Mapping[str, Any]: ...
```

Python's `default=None` means "no default"; a default is therefore never `None`. The return value is `types.MappingProxyType` over a dict in schema order.

## Behaviour

1. Sources: `env` defaults to `process.env` / `os.environ`. If `dotenv` text is given it is parsed with the exact `.env` grammar of `dotenv-validate` (rules 1-12 there; copy the parser and its vectors, do not depend on that package). The merged map is the parsed file overlaid with every defined entry of `env` (a defined entry, even `""`, overrides the file).
2. Environment variable name for a field: `field.env` if given, else `prefix` + the schema key converted by: insert `_` before every ASCII uppercase letter that follows an ASCII lowercase letter or digit, then uppercase ASCII letters. `maxRetries` becomes `MAX_RETRIES`, `dbURL` becomes `DB_URL`, `http2Port` becomes `HTTP2_PORT`, `db_url` becomes `DB_URL`. `prefix` is used verbatim and is not converted. `field.env` is used verbatim and ignores `prefix`.
3. A value is absent if its variable is missing from the merged map or is `""` while `allowEmpty` is false. If absent and the field has a `default`, the default is used as-is (not coerced, not range-checked) but its type must match the field type at schema-check time. If absent, no default, `optional` false: issue `missing`, `<ENV> is required`. If absent, optional, no default: the key is present in the result as `undefined` (JS) / `None` (Python).
4. Coercion and checks for `string`, `integer`, `number`, `boolean`, `min`, `max`, `oneOf` are exactly rules 15-17 of `dotenv-validate` (same regexes, ASCII-only booleans, safe-integer limit, `-0` becomes `0`), with issue messages using the variable name: `<ENV> must be an integer`, `<ENV> is out of range`, `<ENV> must be one of: a, b`.
5. `list`: split the raw string on `,`, trim ASCII space and tab from each item, drop empty items. `"a, b,,c"` gives `["a","b","c"]`; `" , "` gives `[]` (only reachable with `allowEmpty` or because the value was non-empty). `min`/`max` apply to the item count; `oneOf` applies to every item.
6. All fields are evaluated; if any issue exists, throw `ConfigError` once. Message: `loadConfig: invalid configuration: ` followed by the issue messages joined with `; ` in schema order. `issues` lists them in the same order, one per field.
7. Schema keys must match `[A-Za-z_][A-Za-z0-9_]*` and must not be `__proto__`, `constructor` or `prototype`. The result is built from schema keys only; environment content never becomes a key.
8. Never mutate `env` or the process environment.

## Errors

| Condition | JS | Python |
| --- | --- | --- |
| schema/options/`dotenv`/`prefix` of the wrong type, `default` of the wrong type for the field | `TypeError` | `TypeError` |
| bad schema key, unknown `type`, `min`/`max` on a non-numeric/non-list type, `oneOf` on integer/number/boolean, `min > max`, empty `field.env` | `RangeError` | `ValueError` |
| malformed `dotenv` text | `SyntaxError` (message as in `dotenv-validate`) | `ValueError` |
| bad or missing values | `ConfigError` (extends `Error`) | `ConfigError` (extends `ValueError`) |

## Edge cases

Empty schema returns an empty frozen object. Variable set to `""` with and without `allowEmpty`. `dotenv` text that overrides nothing, and `env` overriding `dotenv`. Prefix with a name conversion (`prefix: "APP_"`, key `maxRetries` reads `APP_MAX_RETRIES`). Two fields mapping to the same variable are allowed. `__proto__` as an env var name. Integer `9007199254740992` is `invalid_type`. 100k-item list value (linear time). Unicode values pass through unchanged.

## Test vectors

Each row uses `env` only unless noted.

| Schema | Env | Result |
| --- | --- | --- |
| `{port:{type:integer,default:3000}}` | `{}` | `{port:3000}` |
| same | `{PORT:"8080"}` | `{port:8080}` |
| `{dbUrl:{}}` | `{DB_URL:"x"}` | `{dbUrl:"x"}` |
| `{dbUrl:{}}` | `{}` | `ConfigError`, message `loadConfig: invalid configuration: DB_URL is required` |
| `{debug:{type:boolean,default:false}}` | `{DEBUG:"Off"}` | `{debug:false}` |
| `{hosts:{type:list,default:[]}}` | `{HOSTS:"a, b,,c"}` | `{hosts:["a","b","c"]}` |
| `{n:{type:number}}` | `{N:"1.5e2"}` | `{n:150}` |
| `{p:{type:integer,max:10},m:{oneOf:[a,b]}}` | `{P:"11",M:"c"}` | `ConfigError`: `P is out of range; M must be one of: a, b` |
| `{maxRetries:{type:integer}}`, prefix `APP_` | `{APP_MAX_RETRIES:"3"}` | `{maxRetries:3}` |
| `{x:{env:"CUSTOM",type:integer}}`, prefix `APP_` | `{CUSTOM:"7"}` | `{x:7}` |
| `{x:{optional:true}}` | `{}` | `{x:undefined}` (Python `{x: None}`) |
| `{a:{}}`, dotenv `A=file`, env `{A:"live"}` | | `{a:"live"}` |
| `{a:{}}`, dotenv `A=file` | `{}` | `{a:"file"}` |
| `{a:{type:integer}}` | `{A:"1_000"}` | `ConfigError`: `A must be an integer` |

## Language differences

Schema keys are camelCase in JS and snake_case in Python, and both map to the same variable names through rule 2. "Optional without default" yields `undefined` in JS and `None` in Python. Python `default=None` cannot express a `None` default, which is intentional.

## Out of scope

Variable expansion, nested/object configs, JSON-typed values, secrets handling, file watching or reloading, writing back to the environment, URL/email/duration types, schema-to-docs generation.
