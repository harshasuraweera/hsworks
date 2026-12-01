# @hsworks/semver-compare

[![npm](https://img.shields.io/npm/v/@hsworks/semver-compare.svg)](https://www.npmjs.com/package/@hsworks/semver-compare)
[![CI](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml/badge.svg)](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml)
[![license](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

Parse, compare and sort semantic version strings.

Zero dependencies. ESM and CommonJS. Fully typed.

## Install

```sh
npm install @hsworks/semver-compare
```

## Usage

```ts
import { parse, isValid, compare, gt, sort, rsort, increment } from '@hsworks/semver-compare';

parse('v1.2.3-beta.1+build.5');
// { major: 1, minor: 2, patch: 3, prerelease: ['beta', 1], build: ['build', '5'], version: '1.2.3-beta.1+build.5' }
parse('1.2');                                        // null
isValid('01.0.0');                                   // false

compare('1.0.0-alpha', '1.0.0');                     // -1
compare('1.0.0+a', '1.0.0+b');                       // 0
gt('1.10.0', '1.9.0');                               // true

sort(['1.0.0', '1.0.0-rc.1', '0.9.0']);              // ['0.9.0', '1.0.0-rc.1', '1.0.0']
rsort(['1.0.0', '1.0.0-rc.1', '0.9.0']);             // ['1.0.0', '1.0.0-rc.1', '0.9.0']

increment('1.2.3', 'minor');                         // '1.3.0'
increment('1.2.3', 'prerelease');                    // '1.2.4-0'
increment('1.2.4-beta', 'prerelease');               // '1.2.4-beta.0'

compare('1.0', '1.0.0');                             // throws RangeError: Invalid semantic version: "1.0"
```

## API

Implements Semantic Versioning 2.0.0 parsing and precedence from [semver.org](https://semver.org). Ranges are not supported. Validity uses the official semver.org regular expression, so leading zeros in numeric parts and numeric prerelease identifiers are rejected.

Two conveniences go beyond the spec: one optional leading lowercase `v` (`v1.2.3`) and surrounding ASCII whitespace (space, tab, newline, carriage return, form feed, vertical tab) are accepted everywhere. Both are removed in `Version.version` and in the output of `increment`.

### `parse(version: string): Version | null`

Returns `{ major, minor, patch, prerelease, build, version }`, or `null` if the input is invalid or not a string. It never throws. Numeric prerelease identifiers become numbers; other identifiers and all build identifiers stay strings. `major`, `minor`, `patch` and numeric prerelease identifiers are `number`, or `bigint` when the value exceeds `Number.MAX_SAFE_INTEGER`, so no precision is lost.

### `isValid(version: string): boolean`

`true` if `parse` would succeed. Non-strings return `false`.

### `compare(a: string, b: string): -1 | 0 | 1`

Compares by SemVer precedence. Major, minor and patch compare numerically. A version with a prerelease ranks below the same version without one. Prerelease identifiers compare left to right: numeric identifiers compare numerically, numeric ranks below alphanumeric, alphanumeric compare in ASCII order, and a longer list wins when all earlier identifiers are equal. Build metadata is ignored. Numbers of any size compare correctly.

### `gt`, `gte`, `lt`, `lte`, `eq`: `(a: string, b: string) => boolean`

Boolean wrappers over `compare`. `eq` means equal precedence, so `eq('1.0.0+a', '1.0.0+b')` is `true`.

### `sort(versions: readonly string[]): string[]` and `rsort(versions: readonly string[]): string[]`

Return a new array in ascending or descending precedence. The input is not modified, entries are returned exactly as given (including any `v` prefix), and entries with equal precedence keep their input order.

### `increment(version: string, part: 'major' | 'minor' | 'patch' | 'prerelease'): string`

Returns the bumped version without build metadata.

- `major`, `minor`, `patch` bump that part and reset the lower ones. If the version is a prerelease of the target, it is released instead: `1.0.0-beta` bumped by `major` is `1.0.0`, `1.2.0-beta` by `minor` is `1.2.0`, `1.2.3-beta` by `patch` is `1.2.3`.
- `prerelease` on a release version bumps the patch and starts at `0`: `1.2.3` becomes `1.2.4-0`. On a prerelease it increments the rightmost numeric identifier (`1.2.4-0` becomes `1.2.4-1`), or appends `.0` when there is none (`1.2.4-beta` becomes `1.2.4-beta.0`).

### Errors

- `TypeError` if an argument to `compare`, `gt`, `gte`, `lt`, `lte`, `eq` or `increment` is not a string, or if `sort` or `rsort` receive a non-array or an array containing a non-string.
- `RangeError` if a version is not valid (the message contains the offending version), or if `increment` receives an unknown `part`.

## Python

A Python version with the same behaviour is available: `pip install hsworks-semver-compare` ([source](https://github.com/harshasuraweera/hsworks/tree/main/packages/py/semver-compare)). Python returns a frozen dataclass with tuples from `parse` and raises `ValueError` instead of `RangeError`.

## License

MIT
