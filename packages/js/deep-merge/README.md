# @hsworks/deep-merge

[![npm](https://img.shields.io/npm/v/@hsworks/deep-merge.svg)](https://www.npmjs.com/package/@hsworks/deep-merge)
[![CI](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml/badge.svg)](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml)
[![license](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

Deep merge objects with configurable array strategies.

Zero dependencies. ESM and CommonJS. Fully typed.

## Install

```sh
npm install @hsworks/deep-merge
```

## Usage

```ts
import { deepMerge, deepMergeAll } from '@hsworks/deep-merge';

deepMerge({ a: { x: 1 }, tags: ['a'] }, { a: { y: 2 }, tags: ['b'] });
// { a: { x: 1, y: 2 }, tags: ['b'] }

deepMerge({ tags: ['a', 'b'] }, { tags: ['b', 'c'] }, { arrays: 'concat' });
// { tags: ['a', 'b', 'b', 'c'] }

deepMerge({ tags: ['a', 'b'] }, { tags: ['b', 'c'] }, { arrays: 'union' });
// { tags: ['a', 'b', 'c'] }

deepMergeAll([{ a: 1 }, { b: 2 }, { a: 3 }]); // { a: 3, b: 2 }
```

## API

### `deepMerge(target: object, source: object, options?: DeepMergeOptions): object`

Recursively merges `source` into `target` and returns a new object. Inputs are never mutated, and the result shares no plain objects or arrays with them.

Only plain objects (prototype `Object.prototype` or `null`) are merged recursively. Every other source value replaces the target value: arrays (see `arrays`), `Date`, `Map`, class instances and `null`. A property that is `undefined` in `source` is skipped, so the target value stays.

The keys `__proto__`, `constructor` and `prototype` are ignored at every depth, so merging untrusted JSON cannot pollute prototypes.

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `arrays` | `'replace' \| 'concat' \| 'union'` | `'replace'` | When both sides hold an array: `replace` uses the source array, `concat` appends it, `union` appends and removes duplicates, keeping the first occurrence. |

`union` compares items with SameValueZero (`NaN` equals `NaN`, objects compare by reference), so two equal-looking objects both stay. The Python version compares with `==`.

Errors:

- `TypeError` if `target`, `source` or `options` is invalid.
- `RangeError` if `options.arrays` is not `'replace'`, `'concat'` or `'union'`.

### `deepMergeAll(objects: object[], options?: DeepMergeOptions): object`

Merges the objects from left to right into a new object. An empty array returns `{}`. Throws `TypeError` if `objects` is not an array or an entry is not a plain object, and `RangeError` for an unknown `arrays` value.

Inputs must be acyclic, JSON-like data. Recursion depth is limited: circular or extremely deep input throws a `RangeError` (stack overflow).

## Python

A Python version with the same behaviour is available: `pip install hsworks-deep-merge` ([source](https://github.com/harshasuraweera/hsworks/tree/main/packages/py/deep-merge)).

## License

MIT
