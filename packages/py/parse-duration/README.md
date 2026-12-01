# hsworks-parse-duration

[![PyPI](https://img.shields.io/pypi/v/hsworks-parse-duration.svg)](https://pypi.org/project/hsworks-parse-duration/)
[![Python](https://img.shields.io/pypi/pyversions/hsworks-parse-duration.svg)](https://pypi.org/project/hsworks-parse-duration/)
[![CI](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml/badge.svg)](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml)
[![license](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

Parse strings like "1h30m" or "2 days" into milliseconds.

Zero dependencies. Fully typed. Python 3.9+. The inverse of `hsworks-humanize-duration`.

## Install

```sh
pip install hsworks-parse-duration
```

## Usage

```python
from hsworks.parse_duration import parse_duration

parse_duration("1h30m")                    # 5400000
parse_duration("3 hours, 15 minutes")      # 11700000
parse_duration("PT1H30M")                  # 5400000
parse_duration("90m", unit="h")            # 1.5
parse_duration("-5m")                      # -300000
parse_duration("1y 2mo", unit="d")         # 425
```

## API

### `parse_duration(text: str, *, unit: str = "ms") -> int | float`

Parses a duration string and returns it in milliseconds, or in `unit` if given. The result is an `int` when exact and a `float` otherwise (`90m` in hours is `1.5`).

Units are `y` (365 days), `mo` (30 days), `w`, `d`, `h`, `m`, `s` and `ms`, the same sizes as `humanize-duration`. Names are case-insensitive and may be long, plural or abbreviated:

| Unit | Accepted names |
| --- | --- |
| `ms` | `ms`, `msec`, `msecs`, `millisecond`, `milliseconds` |
| `s` | `s`, `sec`, `secs`, `second`, `seconds` |
| `m` | `m`, `min`, `mins`, `minute`, `minutes` |
| `h` | `h`, `hr`, `hrs`, `hour`, `hours` |
| `d` | `d`, `day`, `days` |
| `w` | `w`, `wk`, `wks`, `week`, `weeks` |
| `mo` | `mo`, `mos`, `month`, `months` |
| `y` | `y`, `yr`, `yrs`, `year`, `years` |

Note that `m` is minutes and `mo` is months.

Accepted forms:

- Compact and spaced terms: `1h30m`, `1h 30m`, `3 hours, 15 minutes`. Terms may be separated by whitespace, a single comma or nothing, and may appear in any order. Each unit may appear once; `1h 2h` is an error.
- Decimals: `1.5h`, `.5s`. Fraction digits beyond the twelfth are ignored.
- One optional leading `+` or `-` that applies to the whole duration (`-1h30m` is minus ninety minutes). Signs between terms are errors.
- ISO 8601: `PT1H30M`, `P1DT2H`, `P2W`, `P1Y2M3DT4H5M6.5S`. Before `T`, `M` is months; after it, minutes. Designators must appear in the order `Y M W D T H M S`. Both `.` and `,` are accepted as the decimal mark, and the letters are case-insensitive.
- A bare number with no unit is milliseconds (`500`). It cannot be mixed with unit terms (`1h 30` is an error).

Only ASCII digits, letters and whitespace are recognised, so full-width digits and non-breaking spaces are errors. The absolute value of the result must not exceed 9007199254740991 milliseconds (`2**53 - 1`, the same limit as `humanize-duration`). Parsing is linear in the input length. The sum is computed exactly, so `1.1h` is exactly `3960000`.

| Parameter | Type | Default | Description |
| --- | --- | --- | --- |
| `text` | `str` | required | The duration string. |
| `unit` | `str` | `"ms"` | Unit of the returned number: `"y"`, `"mo"`, `"w"`, `"d"`, `"h"`, `"m"`, `"s"` or `"ms"`. Keyword-only. |

Errors:

- `TypeError` if `text` or `unit` is not a string.
- `ValueError` if `text` is empty, malformed, ambiguous, or has an unknown or duplicate unit (the message names the bad part and its index, for example `parse_duration: unknown unit "x" at index 4 in "1h 5x"`), if the duration exceeds 9007199254740991 milliseconds in absolute value, or if `unit` is not a known unit.

## JavaScript

A JavaScript/TypeScript version with the same behaviour is available: `npm install @hsworks/parse-duration` ([source](https://github.com/harshasuraweera/hsworks/tree/main/packages/js/parse-duration)). There the function is `parseDuration(input, { unit })` and errors are `SyntaxError` and `RangeError` instead of `ValueError`. Error indexes count code points in Python and UTF-16 units in JavaScript.

## License

MIT
