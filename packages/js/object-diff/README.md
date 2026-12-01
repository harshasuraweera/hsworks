# @hsworks/object-diff

[![npm](https://img.shields.io/npm/v/@hsworks/object-diff.svg)](https://www.npmjs.com/package/@hsworks/object-diff)
[![CI](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml/badge.svg)](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml)
[![license](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

Compute structured differences between two objects.

Zero dependencies. ESM and CommonJS. Fully typed.

## Install

```sh
npm install @hsworks/object-diff
```

## Usage

```ts
import { diff, isEqual } from '@hsworks/object-diff';

diff({ a: 1, b: 2 }, { b: 3, c: 4 });
// [ { op: 'remove', path: ['a'], oldValue: 1 },
//   { op: 'change', path: ['b'], oldValue: 2, newValue: 3 },
//   { op: 'add', path: ['c'], newValue: 4 } ]

diff({ x: [1, 2, 3] }, { x: [1, 5] });
// [ { op: 'change', path: ['x', 1], oldValue: 2, newValue: 5 },
//   { op: 'remove', path: ['x', 2], oldValue: 3 } ]

diff({ a: 1, id: 1 }, { a: 2, id: 2 }, { ignoreKeys: ['id'] });
// [ { op: 'change', path: ['a'], oldValue: 1, newValue: 2 } ]

isEqual({ a: [1] }, { a: [1] }); // true
```

## API

### `diff(a: unknown, b: unknown, options?: DiffOptions): Change[]`

Computes a flat, depth-first list of changes (`'add'`, `'remove'`, `'change'`) between two JSON-like values.

- **Supported values:** `null`, booleans, numbers (finite or non-finite), strings, arrays, and plain objects (own enumerable string keys).
- **Kinds:** `null`, `boolean`, `number`, `string`, `array`, `object`. A kind mismatch (such as `true` vs `1` or array vs object) produces a `'change'` entry.
- **Numbers:** `NaN` equals `NaN`, and `0` equals `-0`.
- **Objects:** own enumerable string keys (excluding `ignoreKeys` at any depth) are sorted by Unicode code point order. Own properties whose value is `undefined` are treated as absent.
- **Arrays:** compared index-by-index from `0` to `max(a.length, b.length) - 1` without move or LCS detection.
- **References:** `oldValue` and `newValue` preserve the original references without copying. `oldValue` is omitted on `'add'`, and `newValue` is omitted on `'remove'`.

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `ignoreKeys` | `string[]` | `[]` | Object keys to ignore at any depth (does not apply to array indices). |

### `isEqual(a: unknown, b: unknown, options?: DiffOptions): boolean`

Returns `true` if `diff(a, b, options)` produces no changes, with the same validation and error semantics.

### Types

```ts
export type ChangeOp = 'add' | 'remove' | 'change';

export interface Change {
  op: ChangeOp;
  path: (string | number)[];
  oldValue?: unknown;
  newValue?: unknown;
}

export interface DiffOptions {
  ignoreKeys?: string[];
}
```

### Errors

- `TypeError` if an input contains an unsupported value (`undefined` at the root or inside an array, `function`, `symbol`, `bigint`, `Date`, `Map`, `Set`, class instances), a circular reference, or invalid `options` / `ignoreKeys`.
- `RangeError` if nesting exceeds 100 levels (root is depth 0).

## Python

A Python version with the same behaviour is available: `pip install hsworks-object-diff` ([source](https://github.com/harshasuraweera/hsworks/tree/main/packages/py/object-diff)).

In Python, `Change.path` is a `tuple`, and `old_value` / `new_value` default to `None` when not applicable (check `op` to distinguish a missing value from `None`).

## License

MIT
