# hsworks-color-convert

[![PyPI](https://img.shields.io/pypi/v/hsworks-color-convert.svg)](https://pypi.org/project/hsworks-color-convert/)
[![Python](https://img.shields.io/pypi/pyversions/hsworks-color-convert.svg)](https://pypi.org/project/hsworks-color-convert/)
[![CI](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml/badge.svg)](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml)
[![license](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

Convert sRGB colours between hex, RGB, HSL and HSV with fully specified rounding, so JavaScript and Python return the same integers.

Zero dependencies. Fully typed. Python 3.9+.

## Install

```sh
pip install hsworks-color-convert
```

## Usage

```python
from hsworks.color_convert import Hsl, Hsv, Rgb, hex_to_rgb, hsl_to_rgb, hsv_to_rgb, rgb_to_hex, rgb_to_hsl, rgb_to_hsv

hex_to_rgb("#ff8000")            # Rgb(r=255, g=128, b=0)
rgb_to_hex(Rgb(255, 128, 0))     # '#ff8000'
rgb_to_hsl(Rgb(18, 52, 86))      # Hsl(h=210, s=65, l=20)
hsl_to_rgb(Hsl(210, 100, 50))    # Rgb(r=0, g=128, b=255)
rgb_to_hsv(Rgb(18, 52, 86))      # Hsv(h=210, s=79, v=34)
hsv_to_rgb(Hsv(120, 50, 50))     # Rgb(r=64, g=128, b=64)
```

Round trips are lossy by design: `hsl_to_rgb(rgb_to_hsl(Rgb(18, 52, 86)))` returns `Rgb(r=18, g=51, b=84)`.

## API

All results are integers. Arithmetic is IEEE 754 double precision in the order given in the specification, and rounding is round half up (`floor(x + 0.5)`), so JavaScript and Python return identical integers for identical input. There is no alpha channel, no colour-name table and no colour space beyond sRGB.

Hue is in degrees; saturation, lightness and value are percentages. Hue results are 0 to 359. Hue inputs may be any finite number with absolute value at most 1,000,000 and wrap into 0 to 360, so `-120` is `240` and `360` is `0`.

Input objects may carry extra properties, which are ignored.

### Types

```python
@dataclass(frozen=True)
class Rgb: r: int; g: int; b: int        # integers 0..255
@dataclass(frozen=True)
class Hsl: h: float; s: float; l: float  # results of rgb_to_hsl hold ints
@dataclass(frozen=True)
class Hsv: h: float; s: float; v: float
```

### `hex_to_rgb(hex: str) -> Rgb`

Parses 3 or 6 hex digits with an optional leading `#`, in any case. Three digits expand by doubling (`abc` is `aabbcc`). Whitespace, alpha digits (4 or 8) and non-ASCII digits are rejected.

Raises `TypeError` if `hex` is not a string, and `ValueError` if it is malformed.

### `rgb_to_hex(rgb: Rgb, *, uppercase: bool = False, hash: bool = True) -> str`

Formats six hex digits, lowercase with a leading `#` by default. Never shortens to 3 digits.

Raises `TypeError` if `rgb` lacks numeric `r`, `g`, `b` attributes, or an option is not a `bool`. Raises `ValueError` if a channel is not an integer from 0 to 255.

### `rgb_to_hsl(rgb: Rgb) -> Hsl` and `rgb_to_hsv(rgb: Rgb) -> Hsv`

Convert to integer hue, saturation and lightness or value. Greys give hue 0 and saturation 0. Same errors as `rgb_to_hex`.

### `hsl_to_rgb(hsl: Hsl) -> Rgb` and `hsv_to_rgb(hsv: Hsv) -> Rgb`

Convert to `int` channels. `s`, `l` and `v` are finite numbers from 0 to 100 and may be fractional.

Raises `TypeError` if the argument lacks numeric `h`, `s` and `l` (or `v`) attributes. Raises `ValueError` if a field is `NaN` or infinite, if `s`, `l` or `v` is outside 0 to 100, or if `abs(h) > 1_000_000`.

`bool` is rejected as a number (`TypeError`). A float channel with an integral value, such as `255.0`, is accepted because JavaScript cannot tell it from `255`. Error messages start with the function name, for example `hex_to_rgb: invalid hex colour "#ggg"`.

## Differences from JavaScript

Results are identical. Function names are `snake_case`, malformed hex raises `ValueError` instead of `SyntaxError`, out-of-range values raise `ValueError` instead of `RangeError`, and input objects are read by attribute rather than own property.

## JavaScript

A JavaScript/TypeScript version with the same behaviour is available: `npm install @hsworks/color-convert` ([source](https://github.com/harshasuraweera/hsworks/tree/main/packages/js/color-convert)).

## License

MIT
