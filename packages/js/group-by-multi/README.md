# @hsworks/group-by-multi

[![npm](https://img.shields.io/npm/v/@hsworks/group-by-multi.svg)](https://www.npmjs.com/package/@hsworks/group-by-multi)
[![CI](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml/badge.svg)](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml)
[![license](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

Group records by one or more keys into nested maps, preserving first-seen order.

Zero dependencies. ESM and CommonJS. Fully typed.

## Install

```sh
npm install @hsworks/group-by-multi
```

## Usage

```ts
import { groupBy, countBy } from '@hsworks/group-by-multi';

const rows = [
  { team: 'a', year: 2023, n: 1 },
  { team: 'b', year: 2023, n: 2 },
  { team: 'a', year: 2024, n: 3 },
];

groupBy(rows, ['team']);
// Map { 'a' => [rows[0], rows[2]], 'b' => [rows[1]] }

groupBy(rows, ['team', 'year']);
// Map { 'a' => Map { '2023' => [rows[0]], '2024' => [rows[2]] }, 'b' => Map { '2023' => [rows[1]] } }

countBy(rows, ['team', (r) => (r.n > 1 ? 'big' : 'small')]);
// Map { 'a' => Map { 'small' => 1, 'big' => 1 }, 'b' => Map { 'big' => 1 } }
```

## API

### `groupBy<T>(items: readonly T[], keys: readonly KeySpec<T>[], options?: GroupOptions): Groups<T>`

Groups `items` by one or more key specs into nested `Map`s (`keys.length` levels deep), with arrays of the original item references at the leaves.

### `countBy<T>(items: readonly T[], keys: readonly KeySpec<T>[], options?: GroupOptions): Counts`

Counts `items` grouped by one or more key specs into nested `Map`s with the same key structure and ordering as `groupBy`, and integer counts at the leaves.

### Types

- `KeySpec<T>`: `string | ((item: T) => string | number | null | undefined)`
- `Groups<T>`: `Map<string, Groups<T> | T[]>`
- `Counts`: `Map<string, Counts | number>`
- `GroupOptions`: `{ missingKey?: string }`

### Behaviour

1. Groups appear in first-seen key order at every level; items within a group preserve input order and item references.
2. String specs read the item's own property literally (dots and brackets are not paths; inherited properties such as `toString` are ignored). Function specs are called once per item per level in item order, then key order.
3. Key values must be strings (used as is, including `""`) or safe integers (converted to decimal strings, with `-0` becoming `'0'`). So `1` and `'1'` land in the same group.
4. Missing keys (absent property, `undefined`, or `null`) go to `options.missingKey` when set, or throw `TypeError` when omitted.
5. Uses `Map` at every level, so keys such as `'__proto__'`, `'constructor'`, and integer-like strings keep first-seen order safely.

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `missingKey` | `string` | `undefined` | Group name used when a key is missing. When omitted, missing keys throw a `TypeError`. |

### Errors

- `TypeError` if `items`, `keys`, `options`, `missingKey`, an item (when a string spec is used), or a key value (e.g. float with fraction, `NaN`, `Infinity`, boolean, object, array, bigint) has an invalid type, or if a key is missing without `missingKey`.
- `RangeError` if `keys` is empty or an integer key is outside `[Number.MIN_SAFE_INTEGER, Number.MAX_SAFE_INTEGER]`.

### Language differences

- JavaScript returns nested `Map`s; Python returns nested insertion-ordered `dict`s.
- In JS, `2.0` is the integer `2`, whereas Python rejects any `float` key value (including `2.0`).
- JS string specs read own properties on any non-null object (including class instances); Python string specs require a `dict`.

## Python

A Python version with the same behaviour is available: `pip install hsworks-group-by-multi` ([source](https://github.com/harshasuraweera/hsworks/tree/main/packages/py/group-by-multi)).

## License

MIT
