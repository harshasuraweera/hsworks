# @hsworks/dotenv-validate

[![npm](https://img.shields.io/npm/v/@hsworks/dotenv-validate.svg)](https://www.npmjs.com/package/@hsworks/dotenv-validate)
[![CI](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml/badge.svg)](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml)
[![license](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

Parse `.env` text and validate required keys.

Zero dependencies. ESM and CommonJS. Fully typed.

## Install

```sh
npm install @hsworks/dotenv-validate
```

## Usage

```ts
import { parseDotenv, validateEnv } from '@hsworks/dotenv-validate';

const env = parseDotenv('PORT=8080\nexport MODE="dev" # comment\n');
// { PORT: '8080', MODE: 'dev' }

const r = validateEnv(env, {
  PORT: { type: 'integer', min: 1, max: 65535 },
  MODE: { oneOf: ['dev', 'prod'] },
  DEBUG: { type: 'boolean', default: 'false' },
});
// r.ok === true, r.values === { PORT: 8080, MODE: 'dev', DEBUG: false }

validateEnv({}, { PORT: { type: 'integer' } }).errors;
// [{ key: 'PORT', code: 'missing', message: 'PORT is required' }]
```

## API

### `parseDotenv(text: string): Record<string, string>`

Parses `.env` formatted text into a null-prototype key-value map.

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

Errors:

- `TypeError` if `text` is not a string.
- `SyntaxError` if the `.env` text is malformed (`invalid key`, `missing '='`, `unterminated quote`, `unexpected characters after quoted value`, with 1-based line number).

### `validateEnv(env, schema): EnvResult`

Validates `env: Readonly<Record<string, string | undefined>>` against `schema: Readonly<Record<string, EnvRule>>` in schema key order, collecting all issues instead of stopping at the first.

- Keys in `env` not in `schema` are ignored.
- A key is absent when missing, `undefined`, or `""` with `allowEmpty: false`. Absent keys use `default` (which then goes through type coercion and constraints), emit a `missing` issue if `required: true`, or are omitted from `values`.
- `integer` accepts `[+-]?[0-9]+` within safe integer bounds (`±9007199254740991`); `-0` becomes `0`.
- `number` accepts decimal and scientific notation `[+-]?([0-9]+(\.[0-9]*)?|\.[0-9]+)([eE][+-]?[0-9]+)?` with finite values; `-0` becomes `0`.
- `boolean` matches ASCII-lowercased `true`/`1`/`yes`/`on` (`true`) and `false`/`0`/`no`/`off` (`false`).
- `string` keeps the raw value unchanged.
- `values` is a null-prototype object containing only keys that passed validation.

| `EnvRule` field | Type | Default | Description |
| --- | --- | --- | --- |
| `type` | `'string' \| 'integer' \| 'number' \| 'boolean'` | `'string'` | Target type after coercion. |
| `required` | `boolean` | `true` | Emit `missing` when absent and no `default` is set. |
| `default` | `string` | `undefined` | Fallback raw string when absent. |
| `allowEmpty` | `boolean` | `false` | Treat `""` as present instead of absent. |
| `min` | `number` | `undefined` | Inclusive lower bound (`integer` / `number` only). |
| `max` | `number` | `undefined` | Inclusive upper bound (`integer` / `number` only). |
| `oneOf` | `readonly string[]` | `undefined` | Allowed raw values (`string` only, case-sensitive). |

The result is `EnvResult { ok: boolean; values: Record<string, string | number | boolean>; errors: EnvIssue[] }`, where `ok` is `true` when `errors` is empty and each `EnvIssue` is `{ key: string; code: 'missing' | 'invalid_type' | 'out_of_range' | 'not_allowed'; message: string }`. There is at most one issue per key, in schema order. Messages are `<KEY> is required`, `<KEY> must be an integer` (or `a number`, `a boolean`), `<KEY> is out of range` and `<KEY> must be one of: a, b`. Invalid values are returned in `errors`, never thrown.

Errors:

- `TypeError` if `env` or `schema` is not an object, any schema rule field has the wrong type, or an `env` value for a schema key is neither a string nor `undefined`.
- `RangeError` if a schema key violates `[A-Za-z_][A-Za-z0-9_]*`, `type` is unknown, `min`/`max` is non-finite or used on a non-numeric type, `min > max`, or `oneOf` is used on a non-string type.

## Language difference

Type `number` yields `float` in Python (`"5"` becomes `5.0`), whereas JavaScript has a single `number` type (`5`). Integer results stay `int` in Python (`5`).

## Python

A Python version with the same behaviour is available: `pip install hsworks-dotenv-validate` ([source](https://github.com/harshasuraweera/hsworks/tree/main/packages/py/dotenv-validate)).

## License

MIT
