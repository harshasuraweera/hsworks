# @hsworks/flatten-keys

[![npm](https://img.shields.io/npm/v/@hsworks/flatten-keys.svg)](https://www.npmjs.com/package/@hsworks/flatten-keys)
[![CI](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml/badge.svg)](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml)
[![license](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

Flatten nested objects to dotted keys and back.

Zero dependencies. ESM and CommonJS. Fully typed.

## Install

```sh
npm install @hsworks/flatten-keys
```

## Usage

```ts
import { flatten, unflatten } from '@hsworks/flatten-keys';

flatten({ user: { name: 'Ada', tags: ['x', 'y'] } });
// { 'user.name': 'Ada', 'user.tags.0': 'x', 'user.tags.1': 'y' }

flatten({ items: [{ name: 'a' }] }, { arrays: 'bracket' });  // { 'items[0].name': 'a' }
flatten({ items: [1, 2] }, { arrays: 'keep' });              // { items: [1, 2] }
flatten({ a: { b: { c: 1 } } }, { maxDepth: 2 });            // { 'a.b': { c: 1 } }
flatten({ 'a.b': 1 });                                       // { 'a\\.b': 1 }
flatten({ a: {}, b: [] });                                   // { a: {}, b: [] }
flatten({ a: { b: 1 } }, { delimiter: '/' });                // { 'a/b': 1 }

unflatten({ 'user.name': 'Ada', 'user.tags.0': 'x', 'user.tags.1': 'y' });
// { user: { name: 'Ada', tags: ['x', 'y'] } }
unflatten({ 'a.0': 'x' }, { arrays: 'never' });              // { a: { '0': 'x' } }
unflatten({ a: 1, 'a.b': 2 });                               // throws TypeError
unflatten(JSON.parse('{"__proto__.x":1}'));                  // throws TypeError
```

## API

### `flatten(input: unknown, options?: FlattenOptions): Record<string, unknown>`

Flattens plain objects (prototype `Object.prototype` or `null`) and arrays into one level of delimited keys. Everything else (`Date`, `Map`, `Set`, class instances, functions) is a leaf and is copied by reference, as are kept arrays and structure below `maxDepth`. Empty objects and arrays are kept as fresh `{}` / `[]` values so the round trip is lossless. The input is never mutated. The implementation is iterative, so 10,000 levels of nesting are fine.

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `delimiter` | `string` | `'.'` | Key separator. Non-empty, no `\`, `[`, `]` or ASCII digits (digits would collide with array indices). |
| `maxDepth` | `number` | unlimited | Number of key levels to flatten (integer >= 1). Deeper structure stays as the value. |
| `arrays` | `'index' \| 'bracket' \| 'keep'` | `'index'` | `items.0.name`, `items[0].name`, or leave arrays as values. Top-level array indices are always plain (`0`, `1`). |
| `safe` | `boolean` | `false` | When `true`, same as `arrays: 'keep'`. |

Errors:

- `TypeError` if `input` is not a plain object or array, an option has the wrong type, or the input contains a circular reference (the message names the key).
- `RangeError` if `delimiter` (empty, or containing `\`, `[`, `]` or a digit), `arrays` or `maxDepth` has an invalid value.

### `unflatten(input: unknown, options?: UnflattenOptions): Record<string, unknown> | unknown[]`

Inverse of `flatten`. Both `a.0.b` and `a[0].b` syntax are understood. Values are copied by reference and the input is never mutated.

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `delimiter` | `string` | `'.'` | Must match the delimiter used to flatten. |
| `arrays` | `'auto' \| 'never'` | `'auto'` | `auto` builds an array when every key at a level is a canonical index forming exactly `0..n-1`; otherwise an object. `never` always builds objects. |

Errors:

- `TypeError` if `input` is not a plain object, an option has the wrong type, two keys conflict (for example `"a"` and `"a.b"`; the message names the key), or any segment is `__proto__`. Segments named `constructor` or `prototype` are accepted and become ordinary own properties (created with `Object.defineProperty`), so they round-trip; no prototype is ever written to.
- `RangeError` if `delimiter` (same rules as `flatten`) or `arrays` has an invalid value.

### Escaping and round trips

In every key, a backslash, a `[` and the first character of the delimiter are prefixed with a backslash (`a.b` becomes `a\.b`). `unflatten` removes the escapes, so `unflatten(flatten(x))` equals `x` for any JSON-like input. One caveat: with `arrays: 'auto'`, an object whose keys are exactly `"0".."n-1"` comes back as an array.

An empty array at the root flattens to `{}` and comes back as `{}`, because there is no key to carry it. Delimiters are compared by code point, as in Python.

Differences from the Python version: JavaScript orders integer-like object keys first while Python keeps insertion order, and Python reports invalid option values with `ValueError` instead of `RangeError`.

## Python

The same behaviour is available for Python: `pip install hsworks-flatten-keys` ([source](https://github.com/harshasuraweera/hsworks/tree/main/packages/py/flatten-keys)).

## License

MIT
