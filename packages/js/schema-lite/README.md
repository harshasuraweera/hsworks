# @hsworks/schema-lite

[![npm](https://img.shields.io/npm/v/@hsworks/schema-lite.svg)](https://www.npmjs.com/package/@hsworks/schema-lite)
[![CI](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml/badge.svg)](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml)
[![license](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

Minimal runtime schema validation with readable error paths.

Zero dependencies. ESM and CommonJS. Fully typed.

## Install

```sh
npm install @hsworks/schema-lite
```

## Usage

```ts
import { validate, isValid, assertValid, ValidationError } from '@hsworks/schema-lite';

const schema = {
  type: 'object' as const,
  properties: {
    name: { type: 'string' as const, minLength: 1 },
    age: { type: 'integer' as const, min: 0, optional: true },
    tags: { type: 'array' as const, items: { type: 'string' as const }, maxItems: 3 },
  },
  additionalProperties: false,
};

validate(schema, { name: 'Ada', tags: ['x'] }); // { ok: true }
validate(schema, { name: '', age: 1.5, tags: ['x', 2], extra: 1 });
// {
//   ok: false,
//   errors: [
//     { path: '$.age', code: 'type', message: 'expected integer, got number' },
//     { path: '$.name', code: 'minLength', message: 'string is too short' },
//     { path: '$.tags[1]', code: 'type', message: 'expected string, got number' },
//     { path: '$.extra', code: 'additional', message: 'unexpected property' },
//   ]
// }
isValid(schema, {}); // false
assertValid(schema, { name: '' }); // throws ValidationError: "$.name: string is too short (and 1 more)"
```

## API

### `validate(schema: Schema, value: unknown, options?: ValidateOptions): Result`

Validates `value` against `schema`. Returns `{ ok: true }` on success or `{ ok: false, errors: Issue[] }` on failure.

Each `Issue` has `{ path: string, code: string, message: string }`.

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `maxErrors` | `number` | `100` | Maximum number of issues to collect before stopping. |

### `isValid(schema: Schema, value: unknown): boolean`

Returns `true` if `value` satisfies `schema`, `false` otherwise.

### `assertValid(schema: Schema, value: unknown, options?: ValidateOptions): void`

Validates `value` against `schema` and throws `ValidationError` if any issues are found. The error message is `<first path>: <first message>`, followed by ` (and N more)` when multiple issues exist.

### `ValidationError`

`Error` subclass with `readonly errors: Issue[]`.

### Schema Format

| Node | Keywords |
| --- | --- |
| all | `optional` (`boolean`), `nullable` (`boolean`), `enum` (non-empty array of `string \| number \| boolean \| null`) |
| `{ type: 'any' }` | none more |
| `{ type: 'string' }` | `minLength`, `maxLength` (non-negative integers, counted in Unicode code points) |
| `{ type: 'number' \| 'integer' }` | `min`, `max` (finite numbers, inclusive) |
| `{ type: 'boolean' \| 'null' }` | none more |
| `{ type: 'array' }` | `items` (schema, default `{ type: 'any' }`), `minItems`, `maxItems` (non-negative integers) |
| `{ type: 'object' }` | `properties` (map of property name to schema), `additionalProperties` (`boolean`, default `true`) |
| `{ anyOf: [...] }` | no `type`; non-empty array of schemas |

Notes:

- String lengths are counted in Unicode code points (`"😀"` has length `1`, `"e\u0301"` has length `2`).
- Only plain objects and own enumerable string keys are inspected; properties with value `undefined` are treated as absent for declared properties.
- Schema nesting is limited to 64 levels; value nesting is limited to 128 levels (`depth` error).
- `validate` never throws for invalid data; invalid schemas or options throw synchronously.

Errors:

- `TypeError` if `schema` or `options` is not a plain object, or a schema keyword / `maxErrors` has the wrong type.
- `RangeError` if `schema` has an unknown `type`, unknown or misplaced keyword, invalid numeric bound, empty `enum`/`anyOf`, exceeds 64 nesting levels, or `maxErrors` is not a positive safe integer.
- `ValidationError` from `assertValid` when `value` fails validation.

## Python

A Python version with the same behaviour is available: `pip install hsworks-schema-lite` ([source](https://github.com/harshasuraweera/hsworks/tree/main/packages/py/schema-lite)).

Language differences:

- Python `tuple` counts as an array; JS has no tuples.
- A JS `undefined` declared property value counts as absent; Python has no `undefined`.
- Python `int` values with `abs(n) > 2**53 - 1` are treated as `unsupported` to match JS safe numbers; `3.0` and `3` are both valid `integer` values.
- `Result.errors` is an array in JS and a `tuple` in Python.

## License

MIT
