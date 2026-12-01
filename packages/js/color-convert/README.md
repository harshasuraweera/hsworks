# @hsworks/color-convert

[![npm](https://img.shields.io/npm/v/@hsworks/color-convert.svg)](https://www.npmjs.com/package/@hsworks/color-convert)
[![CI](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml/badge.svg)](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml)
[![license](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

Convert sRGB colours between hex, RGB, HSL and HSV with fully specified rounding, so JavaScript and Python return the same integers.

Zero dependencies. ESM and CommonJS. Fully typed.

## Install

```sh
npm install @hsworks/color-convert
```

## Usage

```ts
import { hexToRgb, rgbToHex, rgbToHsl, hslToRgb, rgbToHsv, hsvToRgb } from '@hsworks/color-convert';

hexToRgb('#ff8000');                 // { r: 255, g: 128, b: 0 }
rgbToHex({ r: 255, g: 128, b: 0 });  // '#ff8000'
rgbToHsl({ r: 18, g: 52, b: 86 });   // { h: 210, s: 65, l: 20 }
hslToRgb({ h: 210, s: 100, l: 50 }); // { r: 0, g: 128, b: 255 }
rgbToHsv({ r: 18, g: 52, b: 86 });   // { h: 210, s: 79, v: 34 }
hsvToRgb({ h: 120, s: 50, v: 50 });  // { r: 64, g: 128, b: 64 }
```

Round trips are lossy by design: `hslToRgb(rgbToHsl({ r: 18, g: 52, b: 86 }))` returns `{ r: 18, g: 51, b: 84 }`.

## API

All results are integers. Arithmetic is IEEE 754 double precision in the order given in the specification, and rounding is round half up (`floor(x + 0.5)`), so JavaScript and Python return identical integers for identical input. There is no alpha channel, no colour-name table and no colour space beyond sRGB.

Hue is in degrees; saturation, lightness and value are percentages. Hue results are 0 to 359. Hue inputs may be any finite number with absolute value at most 1,000,000 and wrap into 0 to 360, so `-120` is `240` and `360` is `0`.

Input objects may carry extra properties, which are ignored.

### Types

```ts
interface Rgb { r: number; g: number; b: number }  // integers 0..255
interface Hsl { h: number; s: number; l: number }
interface Hsv { h: number; s: number; v: number }
```

### `hexToRgb(hex: string): Rgb`

Parses 3 or 6 hex digits with an optional leading `#`, in any case. Three digits expand by doubling (`abc` is `aabbcc`). Whitespace, alpha digits (4 or 8) and non-ASCII digits are rejected.

Throws `TypeError` if `hex` is not a string, and `SyntaxError` if it is malformed.

### `rgbToHex(rgb: Rgb, options?: { uppercase?: boolean; hash?: boolean }): string`

Formats six hex digits, lowercase with a leading `#` by default. `uppercase: true` uppercases the letters and `hash: false` drops the `#`. Never shortens to 3 digits.

Throws `TypeError` if `rgb` is not an object with own numeric `r`, `g`, `b`, or an option is not a boolean. Throws `RangeError` if a channel is not an integer from 0 to 255.

### `rgbToHsl(rgb: Rgb): Hsl` and `rgbToHsv(rgb: Rgb): Hsv`

Convert to integer hue, saturation and lightness or value. Greys give hue 0 and saturation 0. Same errors as `rgbToHex`.

### `hslToRgb(hsl: Hsl): Rgb` and `hsvToRgb(hsv: Hsv): Rgb`

Convert to integer channels. `s`, `l` and `v` are finite numbers from 0 to 100 and may be fractional.

Throws `TypeError` if the argument is not an object with own numeric fields. Throws `RangeError` if a field is `NaN` or infinite, if `s`, `l` or `v` is outside 0 to 100, or if `abs(h) > 1000000`.

Only own properties are read, so fields inherited through the prototype chain are ignored and cause a `TypeError`. Error messages start with the function name, for example `hexToRgb: invalid hex colour "#ggg"`.

## Python

A Python version with the same behaviour is available: `pip install hsworks-color-convert` ([source](https://github.com/harshasuraweera/hsworks/tree/main/packages/py/color-convert)).

## License

MIT
