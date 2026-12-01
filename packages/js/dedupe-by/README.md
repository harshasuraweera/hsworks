# @hsworks/dedupe-by

[![npm](https://img.shields.io/npm/v/@hsworks/dedupe-by.svg)](https://www.npmjs.com/package/@hsworks/dedupe-by)
[![CI](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml/badge.svg)](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml)
[![license](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

Remove duplicates by property name or key function, keeping first or last.

Zero dependencies. ESM and CommonJS. Fully typed.

## Install

```sh
npm install @hsworks/dedupe-by
```

## Usage

```ts
import { dedupeBy, duplicatesBy } from '@hsworks/dedupe-by';

dedupeBy([1, 2, 1, 3, 2]);                            // [1, 2, 3]
dedupeBy([1, 2, 1, 3, 2], undefined, { keep: 'last' }); // [1, 3, 2]
const rows = [{ id: 1, v: 'a' }, { id: 2, v: 'b' }, { id: 1, v: 'c' }];
dedupeBy(rows, 'id');                                 // [{ id: 1, v: 'a' }, { id: 2, v: 'b' }]
dedupeBy(rows, 'id', { keep: 'last' });               // [{ id: 2, v: 'b' }, { id: 1, v: 'c' }]
dedupeBy(['A', 'a', 'B'], (s) => s.toLowerCase());    // ['A', 'B']
duplicatesBy([1, 2, 1, 3, 2, 1]);                     // [1, 2, 1]
```

## API

### `dedupeBy<T>(items: readonly T[], key?: DedupeKey<T>, options?: DedupeOptions): T[]`

Returns a new array with duplicate items removed, keeping either the first or last occurrence of each key group in original relative order. Input is never mutated, and kept items retain their original object references.

- **Key selection**:
  - `undefined`: uses each item itself as the key.
  - `string`: reads the item's own property (`hasOwnProperty`, ignoring inherited properties; dots are literal). Missing properties map to `null`.
  - `function`: called as `key(item)` once per item in order before deduplication.
- **Key equality**: keys must be `string`, `number`, `boolean`, `null`, or `undefined`. Keys are type-aware (`'1'`, `1`, `true`, and `null` are distinct). `undefined` and missing properties count as `null`. `0` equals `-0`, `NaN` equals `NaN`, and strings compare by exact UTF-16 code units without case folding or Unicode normalization.

| Parameter / Option | Type | Default | Description |
| --- | --- | --- | --- |
| `items` | `readonly T[]` | required | Array of items to deduplicate. |
| `key` | `string \| ((item: T) => string \| number \| boolean \| null \| undefined)` | `undefined` | Property name or key selector function. |
| `options.keep` | `'first' \| 'last'` | `'first'` | Keep the first or last occurrence of each key group. |

Errors:

- `TypeError` if `items` is not an array, `key` is not a string, function, or `undefined`, `options` is not an object, a string `key` is used on a non-object or `null` item, or a key value is not a `string`, `number`, `boolean`, `null`, or `undefined`.
- `RangeError` if `options.keep` is not `'first'` or `'last'`.

### `duplicatesBy<T>(items: readonly T[], key?: DedupeKey<T>): T[]`

Returns every item that `dedupeBy(items, key, { keep: 'first' })` would remove, in input order (all non-first occurrences).

Errors:

- `TypeError` under the same `items`, `key`, item, and key-value conditions as `dedupeBy`.

## Python

The same behaviour is available for Python: `pip install hsworks-dedupe-by` ([source](https://github.com/harshasuraweera/hsworks/tree/main/packages/py/dedupe-by)).

Language differences:

- JS treats both `undefined` and `null` (and missing own properties) as the `null` key group; Python only has `None` (and missing `dict` keys).
- JS has a single `number` type (`1` and `1.0` are identical, `0` equals `-0`); Python compares `int` and `float` numerically (`1` equals `1.0`, `0` equals `-0.0`), keeps `bool` distinct from numbers, and raises `ValueError` for integers with `abs(n) > 2**53 - 1`.

## License

MIT
