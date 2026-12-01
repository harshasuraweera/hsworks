# @hsworks/safe-json

[![npm](https://img.shields.io/npm/v/@hsworks/safe-json.svg)](https://www.npmjs.com/package/@hsworks/safe-json)
[![CI](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml/badge.svg)](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml)
[![license](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

Parse and stringify JSON safely: no throws on bad data, circular refs, BigInt.

Zero dependencies. ESM and CommonJS. Fully typed.

## Install

```sh
npm install @hsworks/safe-json
```

## Usage

```ts
import { safeParse, safeStringify, parseOr } from '@hsworks/safe-json';

safeParse('{"a":[1,2]}');          // { ok: true, value: { a: [1, 2] } }
safeParse('{"a":1,}');             // { ok: false, error: { code: 'syntax', index: 7, message: '...' } }
safeParse('12345678901234567890', { unsafeIntegers: 'bigint' }); // { ok: true, value: 12345678901234567890n }
parseOr('nope', null);             // null

const o: { name: string; self?: unknown } = { name: 'x' };
o.self = o;
safeStringify(o);                  // { ok: true, value: '{"name":"x","self":"[Circular]"}' }
safeStringify({ n: 2n ** 64n });   // { ok: true, value: '{"n":"18446744073709551616"}' }
safeStringify({ a: [1] }, { space: 2 });
```

## API

### `safeParse(text: string, options?: ParseOptions): Result<unknown>`

Parses strict RFC 8259 JSON without throwing on malformed input or exceeding safe integer/depth limits.

- Whitespace is strictly space, tab, LF, and CR. Comments, trailing commas, single quotes, `NaN`, `Infinity`, leading zeros, and a leading BOM are rejected as `syntax`.
- Duplicate object keys keep the last value at the first occurrence's position. `__proto__` is created as an own property without mutating `Object.prototype`.
- Nesting deeper than 128 arrays/objects returns error code `depth`.

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `unsafeIntegers` | `'error' \| 'number' \| 'bigint' \| 'string'` | `'error'` | How to handle integer literals with `abs(n) > 2**53 - 1`: fail with `unsafe_integer`, round to `number`, preserve exact `bigint`, or keep the raw digit text. |

### `parseOr<F>(text: string, fallback: F, options?: ParseOptions): unknown | F`

Returns the parsed value on success, or `fallback` if parsing returns an error result.

### `safeStringify(value: unknown, options?: StringifyOptions): Result<string>`

Serializes `null`, booleans, numbers, `bigint`, strings, arrays, and plain objects (`Object.prototype` or `null` prototype) without calling `toJSON`. Unsupported values (such as `undefined`, functions, symbols, `Date`, `Map`, `Set`, or class instances) return `{ ok: false, error: { code: 'unsupported', message } }`.

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `space` | `number` | `0` | Integer `0..10` spaces per indentation level (`0` emits compact JSON). |
| `circular` | `'placeholder' \| 'omit' \| 'error'` | `'placeholder'` | Ancestor cycle handling: `"[Circular]"`, omit object key / `null` array item, or return `circular` error. |
| `bigint` | `'string' \| 'number' \| 'error'` | `'string'` | Handling for `bigint` outside `±(2**53 - 1)`: quoted string, unquoted digits, or `bigint` error. |
| `nonFinite` | `'null' \| 'error'` | `'null'` | Handling for `NaN` and `±Infinity`: `null` or `non_finite` error. |
| `sortKeys` | `boolean` | `false` | Sort object keys in Unicode code point order. |

### Types & Errors

- `JsonError`: `{ code: string; message: string; index?: number }` (`index` is included on parse errors, measured in UTF-16 code units).
- `Result<T>`: `{ ok: true; value: T } | { ok: false; error: JsonError }`.
- Programmer errors (`text` not a string, invalid option type) throw `TypeError`; invalid option values (`space` outside `0..10`, unknown mode string) throw `RangeError`.

### Language differences

- Integer-like keys in a JavaScript object always enumerate first in ascending numeric order, whereas Python preserves insertion order; use `sortKeys: true` for identical key ordering across both languages.
- JavaScript has a single `number` type (so `1.0` and `1` are indistinguishable), while Python distinguishes `int` and `float`.
- Error `index` counts UTF-16 code units in JavaScript and Unicode code points in Python.
- `safeStringify` rejects `undefined` and `symbol` values, which have no Python counterpart.

## Python

The same behaviour is available for Python: `pip install hsworks-safe-json` ([source](https://github.com/harshasuraweera/hsworks/tree/main/packages/py/safe-json)).

## License

MIT
