# @hsworks/filesize

[![npm](https://img.shields.io/npm/v/@hsworks/filesize.svg)](https://www.npmjs.com/package/@hsworks/filesize)
[![CI](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml/badge.svg)](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml)
[![license](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

Format byte counts as `1.5 kB` or `1.0 MiB` and parse such strings back to an exact number of bytes.

Zero dependencies. ESM and CommonJS. Fully typed. All arithmetic is exact integer arithmetic, so rounding and carry (`999999` gives `1.0 MB`, never `1000.0 kB`) are identical in JavaScript and Python.

## Install

```sh
npm install @hsworks/filesize
```

## Usage

```ts
import { formatSize, parseSize } from '@hsworks/filesize';

formatSize(1536); // '1.5 kB'
formatSize(1536, { standard: 'iec' }); // '1.5 KiB'
formatSize(999999); // '1.0 MB'
formatSize(1500, { digits: 0 }); // '2 kB'
formatSize(-1500, { separator: '' }); // '-1.5kB'

parseSize('1.5 MB'); // 1500000
parseSize('1K', { standard: 'iec' }); // 1024
parseSize('1 KiB'); // 1024
parseSize('0.5 B'); // 1
parseSize('1 XB'); // throws SyntaxError
parseSize('9007199254740992'); // throws RangeError
```

## API

### `formatSize(bytes, options?)`

Returns a string such as `'1.5 kB'`. Rounds half away from zero. Values below the base print as whole bytes (`'999 B'`) whatever `digits` is. Trailing zeros are kept (`'1.0 kB'`).

- `bytes`: a safe integer (absolute value at most `9007199254740991`).
- `options.standard`: `'si'` (base 1000: `B kB MB GB TB PB`, default) or `'iec'` (base 1024: `B KiB MiB GiB TiB PiB`).
- `options.digits`: decimal places, an integer from 0 to 6. Default `1`.
- `options.separator`: string between number and unit. Default `' '`.

Throws `TypeError` if `bytes` is not a number, `options` is not an object, or an option has the wrong type (`null` is rejected; use `undefined` for "not provided"). Throws `RangeError` if `bytes` is not a safe integer (fractions, `NaN`, infinities, unsafe values), `digits` is not an integer in 0..6, or `standard` is unknown.

### `parseSize(text, options?)`

Returns the size in bytes as a safe integer. Accepted grammar, after trimming spaces and tabs: an optional `+` or `-`, digits, an optional `.` and digits, optional spaces or tabs, and an optional unit. Exponents, a leading `.`, digit grouping and non-ASCII digits are rejected.

Units are matched case-insensitively (ASCII only). `b` and no unit mean bytes; `kib mib gib tib pib` are always base 1024; `k m g t p kb mb gb tb pb` follow `options.standard` (`'si'` by default). The value is rounded half away from zero (`'0.5 B'` is `1`, `'-0.4 B'` is `0`). Input longer than 100 characters is rejected before parsing.

Throws `TypeError` if `text` is not a string or the options are of the wrong type. Throws `RangeError` if `text` is longer than 100 characters, the result is not a safe integer, or `standard` is unknown. Throws `SyntaxError` for empty or malformed text and unknown units (the message names the unit or index).

### Types

`Standard` is `'si' | 'iec'`. `FormatOptions` and `ParseOptions` describe the option objects.

## Python

A Python version with the same behaviour is available: `pip install hsworks-filesize` ([source](https://github.com/harshasuraweera/hsworks/tree/main/packages/py/filesize)). It uses `format_size` and `parse_size`, raises `ValueError` where JavaScript raises `RangeError` or `SyntaxError`, and rejects `float` input to `format_size` (JavaScript cannot tell `1024` from `1024.0`).

## License

MIT
