# hsworks-filesize

[![PyPI](https://img.shields.io/pypi/v/hsworks-filesize.svg)](https://pypi.org/project/hsworks-filesize/)
[![Python](https://img.shields.io/pypi/pyversions/hsworks-filesize.svg)](https://pypi.org/project/hsworks-filesize/)
[![CI](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml/badge.svg)](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml)
[![license](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

Format byte counts as `1.5 kB` or `1.0 MiB` and parse such strings back to an exact number of bytes.

Zero dependencies. Fully typed. Python 3.9+. All arithmetic is exact integer arithmetic, so rounding and carry (`999999` gives `1.0 MB`, never `1000.0 kB`) are identical in Python and JavaScript.

## Install

```sh
pip install hsworks-filesize
```

## Usage

```python
from hsworks.filesize import format_size, parse_size

format_size(1536)                      # '1.5 kB'
format_size(1536, standard="iec")      # '1.5 KiB'
format_size(999999)                    # '1.0 MB'
format_size(1500, digits=0)            # '2 kB'
format_size(-1500, separator="")       # '-1.5kB'

parse_size("1.5 MB")                   # 1500000
parse_size("1K", standard="iec")       # 1024
parse_size("1 KiB")                    # 1024
parse_size("0.5 B")                    # 1
parse_size("1 XB")                     # raises ValueError (unknown unit)
parse_size("9007199254740992")         # raises ValueError (not a safe integer)
```

## API

### `format_size(num_bytes, *, standard="si", digits=1, separator=" ") -> str`

Returns a string such as `'1.5 kB'`. Rounds half away from zero. Values below the base print as whole bytes (`'999 B'`) whatever `digits` is. Trailing zeros are kept (`'1.0 kB'`).

- `num_bytes`: an `int` (not `bool`, not `float`) with absolute value at most `9007199254740991`.
- `standard`: `"si"` (base 1000: `B kB MB GB TB PB`) or `"iec"` (base 1024: `B KiB MiB GiB TiB PiB`).
- `digits`: decimal places, an integer from 0 to 6.
- `separator`: string between number and unit.

Raises `TypeError` if `num_bytes` is not an `int`, or `standard`, `digits` or `separator` has the wrong type. Raises `ValueError` if `num_bytes` is outside the safe integer range, `digits` is outside 0..6, or `standard` is unknown.

### `parse_size(text, *, standard="si") -> int`

Returns the size in bytes. Accepted grammar, after trimming spaces and tabs: an optional `+` or `-`, digits, an optional `.` and digits, optional spaces or tabs, and an optional unit. Exponents, a leading `.`, digit grouping and non-ASCII digits are rejected.

Units are matched case-insensitively (ASCII only). `b` and no unit mean bytes; `kib mib gib tib pib` are always base 1024; `k m g t p kb mb gb tb pb` follow `standard`. The value is rounded half away from zero (`"0.5 B"` is `1`, `"-0.4 B"` is `0`). Input longer than 100 characters is rejected before parsing.

Raises `TypeError` if `text` or `standard` is not a string. Raises `ValueError` if `text` is longer than 100 characters, empty or malformed, has an unknown unit (the message names the unit or index), the result is not a safe integer, or `standard` is unknown.

## JavaScript

A JavaScript/TypeScript version with the same behaviour is available: `npm install @hsworks/filesize` ([source](https://github.com/harshasuraweera/hsworks/tree/main/packages/js/filesize)). It uses `formatSize` and `parseSize`, and raises `RangeError` or `SyntaxError` where Python raises `ValueError`.

## License

MIT
