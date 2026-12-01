# @hsworks/chunkify

[![npm](https://img.shields.io/npm/v/@hsworks/chunkify.svg)](https://www.npmjs.com/package/@hsworks/chunkify)
[![CI](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml/badge.svg)](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml)
[![license](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

Split sequences into chunks, windows and partitions.

Zero dependencies. ESM and CommonJS. Fully typed.

## Install

```sh
npm install @hsworks/chunkify
```

## Usage

```ts
import { chunk, chunkInto, windows, partition } from '@hsworks/chunkify';

chunk([1, 2, 3, 4, 5], 2);                         // [[1, 2], [3, 4], [5]]
chunkInto([1, 2, 3, 4, 5, 6, 7], 3);               // [[1, 2, 3], [4, 5], [6, 7]]
windows([1, 2, 3, 4], 2);                          // [[1, 2], [2, 3], [3, 4]]
windows([1, 2, 3], 2, { step: 2, partial: true }); // [[1, 2], [3]]
partition([1, 2, 3, 4, 5], (n) => n % 2 === 0);    // [[2, 4], [1, 3, 5]]
```

## API

All functions accept a JavaScript array (`readonly T[]`), return new arrays without mutating the input, and preserve element references. Sparse array holes are read as `undefined`.

### `chunk<T>(items: readonly T[], size: number): T[][]`

Splits `items` into consecutive chunks of `size` elements; only the final chunk may be shorter. Empty input returns `[]`.

- `size`: integer from `1` to `Number.MAX_SAFE_INTEGER`.

Errors:

- `TypeError` if `items` is not an array or `size` is not a number.
- `RangeError` if `size` is not an integer between `1` and `Number.MAX_SAFE_INTEGER`.

### `chunkInto<T>(items: readonly T[], count: number): T[][]`

Splits `items` into exactly `count` balanced chunks, preserving order. With `n = items.length`, `base = Math.floor(n / count)`, and `extra = n % count`, the first `extra` chunks have `base + 1` elements and the rest have `base`. When `n < count`, trailing chunks are `[]`.

- `count`: integer from `1` to `1_000_000`.

Errors:

- `TypeError` if `items` is not an array or `count` is not a number.
- `RangeError` if `count` is not an integer between `1` and `1_000_000`.

### `windows<T>(items: readonly T[], size: number, options?: WindowsOptions): T[][]`

Generates sliding windows of `size` elements across `items`. Window `k` starts at index `k * step`. By default only full windows of length `size` are returned; set `partial: true` to include trailing shorter windows. Empty input always returns `[]`.

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `step` | `number` | `1` | Elements to advance between windows (`1` to `Number.MAX_SAFE_INTEGER`). |
| `partial` | `boolean` | `false` | Include trailing windows shorter than `size`. |

Errors:

- `TypeError` if `items` is not an array, `size` or `step` is not a number, `options` is not an object, or `partial` is not a boolean.
- `RangeError` if `size` or `step` is not an integer between `1` and `Number.MAX_SAFE_INTEGER`.

### `partition<T>(items: readonly T[], predicate: (item: T) => boolean): [T[], T[]]`

Splits `items` into `[matching, nonMatching]`, preserving order. Calls `predicate(item)` once per element with the element only (no index). `predicate` must return a strict `boolean`.

Errors:

- `TypeError` if `items` is not an array, `predicate` is not a function, or `predicate` returns a non-boolean value.

## Python

A Python version with the same behaviour is available: `pip install hsworks-chunkify` ([source](https://github.com/harshasuraweera/hsworks/tree/main/packages/py/chunkify)).

Differences from Python:

- Python accepts `tuple` as well as `list`; JS accepts arrays only.
- Python rejects `float` of any value (including `2.0`) and `bool` with `TypeError`; JS has a single `number` type, so non-integers like `2.5`, `NaN`, and `Infinity` throw `RangeError`.
- `partition` returns a two-element array `[matching, nonMatching]` in JS and a `tuple[list, list]` in Python.

## License

MIT
