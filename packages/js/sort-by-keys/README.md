# @hsworks/sort-by-keys

[![npm](https://img.shields.io/npm/v/@hsworks/sort-by-keys.svg)](https://www.npmjs.com/package/@hsworks/sort-by-keys)
[![CI](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml/badge.svg)](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml)
[![license](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

Stable multi-key sorting with per-key direction and explicit null placement.

Zero dependencies. ESM and CommonJS. Fully typed.

## Install

```sh
npm install @hsworks/sort-by-keys
```

## Usage

```ts
import { sortBy, isSortedBy } from '@hsworks/sort-by-keys';

const people = [
  { name: 'Bo', age: 30 },
  { name: 'Al', age: 25 },
  { name: 'Cy', age: 30 },
];

sortBy(people, [{ key: 'age', order: 'desc' }, 'name']);
// [{ name: 'Bo', age: 30 }, { name: 'Cy', age: 30 }, { name: 'Al', age: 25 }]

sortBy(people, [(p) => p.name.length, { key: (p) => p.name, order: 'desc' }]);
// [{ name: 'Cy', age: 30 }, { name: 'Bo', age: 30 }, { name: 'Al', age: 25 }]

isSortedBy(people, ['name']); // false
```

## API

### `sortBy<T>(items: readonly T[], keys: readonly SortKey<T>[]): T[]`

Returns a new stably sorted copy of `items` without mutating the input.

1. Each key spec can be a property name (reads the item's own property; dots are literal; missing properties are treated as `null`), a function `(item) => value`, or a `KeyOptions<T>` object `{ key, order?, nulls? }`.
2. Key functions run once per item per key, in item order then key order, before any comparison.
3. Comparable values are `number` (finite or `±Infinity`, excluding `NaN`; `-0` equals `0`), `string` (compared by Unicode code point sequence), `boolean` (`false < true`), and `null` / `undefined`.
4. Every non-null value in a key column must have the same type.
5. Ties keep their original relative order, even when `order` is `'desc'`.
6. An empty `keys` array returns a shallow copy; empty or single-item inputs return a copy without invoking key functions.

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `key` | `string \| KeyFn<T>` | required | Own property name or key extractor function. |
| `order` | `'asc' \| 'desc'` | `'asc'` | Sort direction for non-null values only. |
| `nulls` | `'first' \| 'last'` | `'last'` | Placement of `null` and `undefined` regardless of `order`. |

Errors:

- `TypeError` if `items` or `keys` is not an array, a key spec has an invalid shape, a string key is used on a non-object item, a key returns `NaN` or an unsupported type, or a key column mixes value types.
- `RangeError` if `order` is not `'asc'` or `'desc'`, or `nulls` is not `'first'` or `'last'`.

### `isSortedBy<T>(items: readonly T[], keys: readonly SortKey<T>[]): boolean`

Returns `true` if `sortBy(items, keys)` would not reorder any adjacent pair (ties count as sorted). Applies the same validation as `sortBy`, and returns `true` for empty `keys` or inputs with 0 or 1 items.

## Python

A Python version with the same behaviour is available: `pip install hsworks-sort-by-keys` ([source](https://github.com/harshasuraweera/hsworks/tree/main/packages/py/sort-by-keys)).

Language differences:

- JavaScript treats both `null` and `undefined` as null; Python treats `None` and missing `dict` keys as null.
- JavaScript uses `{ key, order, nulls }` option objects; Python uses a `dict` with the same string keys.
- Python rejects `int` values whose magnitude exceeds `2**53 - 1` with `ValueError` for cross-language parity.

## License

MIT
