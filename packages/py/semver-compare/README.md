# hsworks-semver-compare

[![PyPI](https://img.shields.io/pypi/v/hsworks-semver-compare.svg)](https://pypi.org/project/hsworks-semver-compare/)
[![Python](https://img.shields.io/pypi/pyversions/hsworks-semver-compare.svg)](https://pypi.org/project/hsworks-semver-compare/)
[![CI](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml/badge.svg)](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml)
[![license](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

Parse, compare and sort semantic version strings.

Zero dependencies. Fully typed. Python 3.9+.

## Install

```sh
pip install hsworks-semver-compare
```

## Usage

```python
from hsworks.semver_compare import (
    compare, gt, increment, is_valid, parse, rsort, sort,
)

parse("v1.2.3-beta.1+build.5")
# Version(major=1, minor=2, patch=3, prerelease=('beta', 1), build=('build', '5'), version='1.2.3-beta.1+build.5')
parse("1.2")                                         # None
is_valid("01.0.0")                                   # False

compare("1.0.0-alpha", "1.0.0")                      # -1
compare("1.0.0+a", "1.0.0+b")                        # 0
gt("1.10.0", "1.9.0")                                # True

sort(["1.0.0", "1.0.0-rc.1", "0.9.0"])               # ['0.9.0', '1.0.0-rc.1', '1.0.0']
rsort(["1.0.0", "1.0.0-rc.1", "0.9.0"])              # ['1.0.0', '1.0.0-rc.1', '0.9.0']

increment("1.2.3", "minor")                          # '1.3.0'
increment("1.2.3", "prerelease")                     # '1.2.4-0'
increment("1.2.4-beta", "prerelease")                # '1.2.4-beta.0'

compare("1.0", "1.0.0")                              # raises ValueError: Invalid semantic version: '1.0'
```

## API

Implements Semantic Versioning 2.0.0 parsing and precedence from [semver.org](https://semver.org). Ranges are not supported. Validity uses the official semver.org regular expression (ASCII digits only), so leading zeros in numeric parts and numeric prerelease identifiers are rejected.

Two conveniences go beyond the spec: one optional leading lowercase `v` (`v1.2.3`) and surrounding ASCII whitespace (space, tab, newline, carriage return, form feed, vertical tab) are accepted everywhere. Both are removed in `Version.version` and in the output of `increment`.

### `parse(version: str) -> Version | None`

Returns a frozen dataclass `Version(major, minor, patch, prerelease, build, version)`, or `None` if the input is invalid or not a string. It never raises. `major`, `minor` and `patch` are `int`. `prerelease` is a tuple where numeric identifiers are `int` and the rest are `str`. `build` is a tuple of `str`.

### `is_valid(version: str) -> bool`

`True` if `parse` would succeed. Non-strings return `False`.

### `compare(a: str, b: str) -> int`

Returns `-1`, `0` or `1` by SemVer precedence. Major, minor and patch compare numerically. A version with a prerelease ranks below the same version without one. Prerelease identifiers compare left to right: numeric identifiers compare numerically, numeric ranks below alphanumeric, alphanumeric compare in ASCII order, and a longer list wins when all earlier identifiers are equal. Build metadata is ignored.

### `gt`, `gte`, `lt`, `lte`, `eq`: `(a: str, b: str) -> bool`

Boolean wrappers over `compare`. `eq` means equal precedence, so `eq("1.0.0+a", "1.0.0+b")` is `True`.

### `sort(versions: Iterable[str]) -> list[str]` and `rsort(versions: Iterable[str]) -> list[str]`

Return a new list in ascending or descending precedence. The input is not modified, entries are returned exactly as given (including any `v` prefix), and entries with equal precedence keep their input order.

### `increment(version: str, part: str) -> str`

`part` is `"major"`, `"minor"`, `"patch"` or `"prerelease"`. Returns the bumped version without build metadata.

- `major`, `minor`, `patch` bump that part and reset the lower ones. If the version is a prerelease of the target, it is released instead: `1.0.0-beta` bumped by `major` is `1.0.0`, `1.2.0-beta` by `minor` is `1.2.0`, `1.2.3-beta` by `patch` is `1.2.3`.
- `prerelease` on a release version bumps the patch and starts at `0`: `1.2.3` becomes `1.2.4-0`. On a prerelease it increments the rightmost numeric identifier (`1.2.4-0` becomes `1.2.4-1`), or appends `.0` when there is none (`1.2.4-beta` becomes `1.2.4-beta.0`).

### Errors

- `TypeError` if an argument to `compare`, `gt`, `gte`, `lt`, `lte`, `eq` or `increment` is not a string, or if `sort` or `rsort` receive a non-iterable, a plain string or an iterable containing a non-string.
- `ValueError` if a version is not valid (the message contains the offending version), or if `increment` receives an unknown `part`.

## JavaScript

A JavaScript/TypeScript version with the same behaviour is available: `npm install @hsworks/semver-compare` ([source](https://github.com/harshasuraweera/hsworks/tree/main/packages/js/semver-compare)). JavaScript returns a plain object with arrays from `parse`, uses `bigint` for unsafe numbers and throws `RangeError` instead of `ValueError`.

## License

MIT
