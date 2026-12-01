# filesize

Status: specified, not built. npm `@hsworks/filesize`, PyPI `hsworks-filesize`, import `hsworks.filesize`.

## Purpose

Format a byte count as a human string (`1.5 kB`, `1.0 MiB`) and parse such strings back to an exact integer number of bytes. All arithmetic is done on integers, so rounding and carry (`999999` becomes `1.0 MB`, not `1000.0 kB`) are identical in both languages. It is a small replacement for `filesize`, `pretty-bytes` and `bytes` (JS) and `humanize.naturalsize`/`humanfriendly` (Python).

## Draft README

```sh
npm install @hsworks/filesize
pip install hsworks-filesize
```

```ts
import { formatSize, parseSize } from '@hsworks/filesize';
formatSize(1536);                          // '1.5 kB'
formatSize(1536, { standard: 'iec' });     // '1.5 KiB'
formatSize(999999);                        // '1.0 MB'
formatSize(1500, { digits: 0 });           // '2 kB'
formatSize(-1500, { separator: '' });      // '-1.5kB'
parseSize('1.5 MB');                       // 1500000
parseSize('1K', { standard: 'iec' });      // 1024
```

```python
from hsworks.filesize import format_size, parse_size
format_size(1536, standard="iec")          # '1.5 KiB'
parse_size("1 KiB")                        # 1024
```

## API

### JavaScript

```ts
export type Standard = 'si' | 'iec';
export interface FormatOptions { standard?: Standard /* 'si' */; digits?: number /* 1, integer 0..6 */; separator?: string /* ' ' */; }
export interface ParseOptions { standard?: Standard /* 'si', meaning of ambiguous units */; }
export function formatSize(bytes: number, options?: FormatOptions): string;
export function parseSize(text: string, options?: ParseOptions): number;
```

### Python

```python
def format_size(num_bytes: int, *, standard: str = "si", digits: int = 1, separator: str = " ") -> str: ...
def parse_size(text: str, *, standard: str = "si") -> int: ...
```

## Behaviour

Formatting:

1. `bytes` must be a safe integer (absolute value at most 9007199254740991). Python accepts `int` (not `bool`) within the same limit; an integral `float` is a `TypeError`. The sign is `-` for negatives and is never printed for zero; work on the absolute value `a`.
2. Units: SI base 1000: `B kB MB GB TB PB`; IEC base 1024: `B KiB MiB GiB TiB PiB`. Index `k` runs 0 to 5.
3. Choose the largest `k` (at most 5) with `a >= base^k` (`k = 0` when `a < base`).
4. For `k = 0` the output is the integer, the separator and `B`, with no decimals regardless of `digits` (`999 B`).
5. For `k > 0` compute the integer `q = floor((2 * a * 10^digits + base^k) / (2 * base^k))` (round half up on the magnitude, which is half away from zero). If `q >= base * 10^digits` and `k < 5`, increase `k` and recompute (carry). JS must use `BigInt` for this step.
6. Output: `q div 10^digits`, then, if `digits > 0`, `.` and `q mod 10^digits` zero-padded to `digits`, then the separator and the unit. Trailing zeros are kept (`1.0 kB`).
7. IEC thresholds use 1024 even for the carry check, so `1048575` gives `1.0 MiB`; SI `1000` gives `1.0 kB` and IEC `1000` gives `1000 B`.

Parsing:

8. Accepted grammar after trimming ASCII space and tab at both ends: optional `+` or `-`, one or more ASCII digits, optionally `.` and one or more ASCII digits, then optional ASCII spaces/tabs, then an optional unit. Nothing else (no exponent, no leading `.`, no digit grouping).
9. Unit names are matched case-insensitively with ASCII lowercasing only. Always base 1000: none (bytes), `b`. Always base 1024: `kib mib gib tib pib`. Ambiguous (base set by `standard`): `k m g t p kb mb gb tb pb`. Exponents: k=1, m=2, g=3, t=4, p=5.
10. Value is the exact decimal times `base^exp`, rounded half away from zero to an integer with integer arithmetic (no floats). `-0` and `-0.4 B` give `0`.
11. The result must be a safe integer (absolute value at most 9007199254740991), else `RangeError`/`ValueError`. Input longer than 100 characters is a `RangeError`/`ValueError` before any parsing.
12. Parsing and formatting are linear in input length (parsing is bounded by rule 11).
13. Error messages: `formatSize: ...` / `parseSize: ...` (Python `format_size:`, `parse_size:`); syntax errors include the offending unit or index, for example `parseSize: unknown unit "xb"`.

## Errors

| Condition | JS | Python |
| --- | --- | --- |
| `bytes` not a number (Python: not an `int`), `text` not a string, options of the wrong type | `TypeError` | `TypeError` |
| `bytes` non-integer, `NaN`, infinite or unsafe; `digits` outside 0..6 or non-integer; unknown `standard`; result of `parseSize` unsafe; text over 100 characters | `RangeError` | `ValueError` |
| malformed text, unknown unit, empty text | `SyntaxError` | `ValueError` |

## Edge cases

`0`, `1`, `999`, `1000`, `1023`, `1024`. Maximum safe integer. Carry at every unit boundary (`999950` with one digit). Negative values. `digits: 0` and `digits: 6`. Empty separator. Fractions below one byte (`0.4 B`, `0.5 B`). Very long digit strings (rejected at 100 characters). Unicode digits, full-width digits and non-breaking space (all `SyntaxError`). `"1e3"`, `".5 kB"`, `"1 kB b"`, `"1,000"`.

## Test vectors

`formatSize` (SI and one digit unless noted):

| Input | Output |
| --- | --- |
| `0` | `0 B` |
| `999` | `999 B` |
| `1000` | `1.0 kB` |
| `1536` | `1.5 kB` |
| `999500` | `999.5 kB` |
| `999950` | `1.0 MB` |
| `999999` | `1.0 MB` |
| `1000000000000000` | `1.0 PB` |
| `9007199254740991` | `9.0 PB` |
| `-1500` | `-1.5 kB` |
| `1234567`, digits 2 | `1.23 MB` |
| `1500`, digits 0 | `2 kB` |
| `1500`, separator `""` | `1.5kB` |
| `1024`, IEC | `1.0 KiB` |
| `1536`, IEC | `1.5 KiB` |
| `1000`, IEC | `1000 B` |
| `1023`, IEC | `1023 B` |
| `1048575`, IEC | `1.0 MiB` |

`parseSize`:

| Input | Output |
| --- | --- |
| `"512"` | `512` |
| `"1kB"` | `1000` |
| `"1 KiB"` | `1024` |
| `"1.5 MB"` | `1500000` |
| `"1.5k"` | `1500` |
| `"1K"`, SI / IEC | `1000` / `1024` |
| `"1KiB"`, SI | `1024` |
| `"0.5 B"` | `1` |
| `"1.0000001 kB"` | `1000` |
| `"-2 GB"` | `-2000000000` |
| `"+7b"` | `7` |
| `"  3 \t MB "` | `3000000` |
| `"9007199254740992"` | `RangeError` / `ValueError` |
| `"1 XB"`, `""`, `"1e3"`, `".5"` | `SyntaxError` / `ValueError` |

## Language differences

None in output. JS needs `BigInt` internally. Python rejects floats where JS cannot tell `1024` from `1024.0`; this is a type-level difference only.

## Out of scope

Bits and bit units (`Kbit`), long unit names (`kilobytes`), locale-aware separators, custom unit tables, spacing or padding options, rounding modes other than half away from zero, units above PB, parsing of numbers with exponents or thousands separators, a `humanize-duration`-style `round` option.
