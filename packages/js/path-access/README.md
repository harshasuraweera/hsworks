# @hsworks/path-access

[![npm](https://img.shields.io/npm/v/@hsworks/path-access.svg)](https://www.npmjs.com/package/@hsworks/path-access)
[![CI](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml/badge.svg)](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml)
[![license](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

Get, set, has and delete nested values by dot/bracket path.

Zero dependencies. ESM and CommonJS. Fully typed.

## Install

```sh
npm install @hsworks/path-access
```

## Usage

```ts
import { get, has, set, unset, parsePath } from '@hsworks/path-access';

const user = { name: 'Ada', tags: ['x', 'y'], 'a.b': 1 };

get(user, 'name');                       // 'Ada'
get(user, 'tags[-1]');                   // 'y'
get(user, '["a.b"]');                    // 1
get(user, 'address.city', 'unknown');    // 'unknown'
has(user, 'tags[1]');                    // true
set({}, 'a.b[0].c', 1);                  // { a: { b: [{ c: 1 }] } }
unset(user, 'tags[0]');                  // true, user.tags is now ['y']
parsePath('a["x.y"][-1]');               // ['a', 'x.y', -1]
```

## API

### Paths

A path is a string or an array of keys. Strings use dots and brackets: `a.b[0].c`, `a["key.with.dots"]`, `a['single']` and `list[-1]`. A bracketed integer is an array index (negative values count from the end); any other bracket content must be a quoted key, and a backslash inside quotes escapes the next character. A segment that is only digits after a dot, such as `a.0`, is a string key that also works as an index on arrays. The empty string is the single key `""`, so `get({ '': 1 }, '')` is `1`. An empty array refers to the root: `get` returns the root, `has` returns true, `unset` returns false and `set` throws.

Missing intermediate values never throw in `get`, `has` and `unset`. Writing past the end of an array pads it with null, and `set` rejects indexes above 1000000 when writing into an array or creating a new one (numeric keys on existing objects have no limit).

### `get(obj: unknown, path: Path, defaultValue?: unknown): unknown`

Returns the value at `path`, or `defaultValue` when any part is missing or the value is `undefined`. Only own properties are read.

### `has(obj: unknown, path: Path): boolean`

Returns `true` if the path exists, including values that are `null` or `undefined`.

### `set<T>(obj: T, path: Path, value: unknown): T`

Sets the value in place and returns `obj`. Missing intermediates are created as an array when the next key is a non-negative integer and as an object otherwise. Intermediates that are not objects are replaced.

### `unset(obj: unknown, path: Path): boolean`

Removes the value and returns `true` if something was removed. Removing an array element shifts later elements down.

### `parsePath(path: Path): (string | number)[]`

Returns the list of keys for a path. Arrays are validated and copied.

### Errors

- `SyntaxError` for a malformed path string (unclosed bracket, bad quoting, non-integer unquoted bracket content).
- `TypeError` if a path is not a string or an array of strings and integers, if `set` receives a non-object root, if `set` or `unset` receives a path containing `__proto__`, `constructor` or `prototype`, or if `set` uses a non-index key on an array.
- `RangeError` if `set` receives an empty array path, an index above 1000000 or a negative index that is out of range.

### Security

The segments `__proto__`, `constructor` and `prototype` are refused by `set` and `unset` and treated as missing by `get` and `has`, so prototype pollution through user-controlled paths is not possible. Python has no equivalent attack surface; those names are ordinary dict keys there.

## Python

A Python version with the same behaviour is available: `pip install hsworks-path-access` ([source](https://github.com/harshasuraweera/hsworks/tree/main/packages/py/path-access)).

## License

MIT
