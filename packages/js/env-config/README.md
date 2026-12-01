# @hsworks/env-config

[![npm](https://img.shields.io/npm/v/@hsworks/env-config.svg)](https://www.npmjs.com/package/@hsworks/env-config)
[![CI](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml/badge.svg)](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml)
[![license](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

Typed configuration from environment variables, with defaults and one aggregated error.

Zero dependencies. ESM and CommonJS. Fully typed.

## Install

```sh
npm install @hsworks/env-config
```

## Usage

```ts
import { loadConfig } from '@hsworks/env-config';

const config = loadConfig(
  {
    port: { type: 'integer', default: 3000 },
    dbUrl: {},
    debug: { type: 'boolean', default: false },
    hosts: { type: 'list', default: [] },
  },
  { env: { PORT: '8080', DB_URL: 'pg://x', HOSTS: 'a, b,,c' } },
);
// { port: 8080, dbUrl: 'pg://x', debug: false, hosts: ['a', 'b', 'c'] }
```

Layering `.env` text and a variable prefix:

```ts
import { loadConfig } from '@hsworks/env-config';

const config = loadConfig(
  {
    port: { type: 'integer', min: 1, max: 65535 },
    mode: { oneOf: ['dev', 'prod'] },
    note: { optional: true },
  },
  {
    dotenv: 'APP_PORT=4000\nAPP_MODE="dev" # comment\n',
    env: { APP_PORT: '8080' },
    prefix: 'APP_',
  },
);
// { port: 8080, mode: 'dev', note: undefined }
```

## API

### `loadConfig<S>(schema: S, options?: LoadOptions): Config<S>`

Loads, coerces, and validates configuration from `options.env` (defaulting to `process.env` when available) optionally layered over `options.dotenv`. All fields are evaluated; if any field fails, `loadConfig` throws a single `ConfigError` listing every issue in schema order.

The returned object is frozen (`Object.freeze`) and has only the schema keys as own properties.

#### Variable name mapping

Each schema key must match `[A-Za-z_][A-Za-z0-9_]*` and cannot be `__proto__`, `constructor`, or `prototype`.

- If `field.env` is set, it is used verbatim (ignoring `prefix`).
- Otherwise, `prefix` (verbatim) is prepended to the key converted to `UPPER_SNAKE_CASE` (`_` inserted before an ASCII uppercase letter following an ASCII lowercase letter or digit: `maxRetries` -> `MAX_RETRIES`, `dbURL` -> `DB_URL`, `http2Port` -> `HTTP2_PORT`).

#### `Field`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `type` | `'string' \| 'integer' \| 'number' \| 'boolean' \| 'list'` | `'string'` | Target value type. |
| `env` | `string` | derived | Explicit environment variable name; ignores `prefix`. |
| `default` | `string \| number \| boolean \| readonly string[]` | none | Fallback value used as-is (not coerced or range-checked) when absent. |
| `optional` | `boolean` | `false` | When absent with no `default`, sets the key to `undefined` instead of failing. |
| `allowEmpty` | `boolean` | `false` | Treat `""` as a present value instead of absent. |
| `min` | `number` | none | Inclusive minimum (`integer`, `number`, or `list` item count). |
| `max` | `number` | none | Inclusive maximum (`integer`, `number`, or `list` item count). |
| `oneOf` | `readonly string[]` | none | Allowed values (`string` or every item of `list`). |

Coercion rules:

- `integer`: ASCII `[+-]?[0-9]+` within safe integer bounds (`|n| <= 9007199254740991`); `-0` becomes `0`.
- `number`: finite ASCII decimal/scientific float; `-0` becomes `0`.
- `boolean`: ASCII case-insensitive `true`/`1`/`yes`/`on` (`true`) and `false`/`0`/`no`/`off` (`false`).
- `list`: split on `,`, trim ASCII space and tab from each item, drop empty items.

#### `LoadOptions`

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `env` | `Readonly<Record<string, string \| undefined>>` | `process.env` | Environment map; defined entries (even `""`) override `dotenv`. |
| `dotenv` | `string` | none | Raw `.env` text (no variable expansion; supports `#` comments, `export`, `'...'`, `"..."`). |
| `prefix` | `string` | `''` | Verbatim prefix prepended to derived variable names. |

#### `ConfigError` and `ConfigIssue`

```ts
export interface ConfigIssue {
  readonly env: string;
  readonly code: 'missing' | 'invalid_type' | 'out_of_range' | 'not_allowed';
  readonly message: string;
}

export class ConfigError extends Error {
  readonly issues: readonly ConfigIssue[];
}
```

#### Errors

- `TypeError` if `schema`, `options`, `env`, `dotenv`, `prefix`, a field, or a `default` has the wrong type.
- `RangeError` if a schema key is invalid, `type` is unknown, `field.env` is empty, `min`/`max` or `oneOf` is used on an unsupported type, or `min > max`.
- `SyntaxError` if `options.dotenv` has malformed `.env` syntax.
- `ConfigError` if one or more fields are missing or fail coercion/validation.

## Python

A Python version with the same behaviour is available: `pip install hsworks-env-config` ([source](https://github.com/harshasuraweera/hsworks/tree/main/packages/py/env-config)).

Language differences: schema keys are typically `snake_case` in Python and `camelCase` in JavaScript (both map to the same environment variable names); optional fields without a default yield `None` in Python and `undefined` in JavaScript; Python's `default=None` means "no default".

## License

MIT
