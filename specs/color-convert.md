# color-convert

Status: specified, not built. npm `@hsworks/color-convert`, PyPI `hsworks-color-convert`, import `hsworks.color_convert`.

## Purpose

Convert sRGB colours between hex strings, RGB, HSL and HSV with fully specified formulas and rounding, so JavaScript and Python return the same integers for the same input. It is a small alternative to `color-convert`, `tinycolor2` (JS) and `colorsys` (Python, floats in 0..1 with no rounding rules). All results are integers; there is no alpha, no colour-name table and no colour-space beyond sRGB.

## Draft README

```sh
npm install @hsworks/color-convert
pip install hsworks-color-convert
```

```ts
import { hexToRgb, rgbToHex, rgbToHsl, hslToRgb, rgbToHsv, hsvToRgb } from '@hsworks/color-convert';
hexToRgb('#ff8000');                       // { r: 255, g: 128, b: 0 }
rgbToHex({ r: 255, g: 128, b: 0 });        // '#ff8000'
rgbToHsl({ r: 18, g: 52, b: 86 });         // { h: 210, s: 65, l: 20 }
hslToRgb({ h: 210, s: 100, l: 50 });       // { r: 0, g: 128, b: 255 }
rgbToHsv({ r: 18, g: 52, b: 86 });         // { h: 210, s: 79, v: 34 }
hsvToRgb({ h: 120, s: 50, v: 50 });        // { r: 64, g: 128, b: 64 }
```

```python
from hsworks.color_convert import hex_to_rgb, rgb_to_hsl, Rgb
hex_to_rgb("#ff8000")            # Rgb(r=255, g=128, b=0)
rgb_to_hsl(Rgb(18, 52, 86))      # Hsl(h=210, s=65, l=20)
```

## API

### JavaScript

```ts
export interface Rgb { r: number; g: number; b: number; }   // integers 0..255
export interface Hsl { h: number; s: number; l: number; }   // h degrees, s and l percent
export interface Hsv { h: number; s: number; v: number; }
export function hexToRgb(hex: string): Rgb;
export function rgbToHex(rgb: Rgb, options?: { uppercase?: boolean /* false */; hash?: boolean /* true */ }): string;
export function rgbToHsl(rgb: Rgb): Hsl;   export function hslToRgb(hsl: Hsl): Rgb;
export function rgbToHsv(rgb: Rgb): Hsv;   export function hsvToRgb(hsv: Hsv): Rgb;
```

### Python

```python
@dataclass(frozen=True)
class Rgb: r: int; g: int; b: int
@dataclass(frozen=True)
class Hsl: h: float; s: float; l: float    # results of rgb_to_hsl hold ints
@dataclass(frozen=True)
class Hsv: h: float; s: float; v: float
def hex_to_rgb(hex: str) -> Rgb: ...
def rgb_to_hex(rgb: Rgb, *, uppercase: bool = False, hash: bool = True) -> str: ...
def rgb_to_hsl(rgb: Rgb) -> Hsl: ...  def hsl_to_rgb(hsl: Hsl) -> Rgb: ...
def rgb_to_hsv(rgb: Rgb) -> Hsv: ...  def hsv_to_rgb(hsv: Hsv) -> Rgb: ...
```

## Behaviour

All arithmetic is IEEE 754 double precision in exactly the operation order given. No fused multiply-add, no `round()` builtin (Python's rounds half to even). Define `R(x) = floor(x + 0.5)`: round half up, used everywhere below (inputs to `R` are never negative).

1. `hexToRgb`: optional leading `#`, then exactly 3 or 6 characters from `[0-9a-fA-F]` (explicit class; Python uses `fullmatch`, never `$`). Three digits expand by doubling each (`abc` is `aabbcc`). No whitespace, no alpha (4 or 8 digits are an error).
2. `rgbToHex`: each channel as two lowercase hex digits, preceded by `#` unless `hash` is false; `uppercase` makes the letters uppercase. Never shortens to 3 digits.
3. `rgbToHsl`: let `r = R8/255`, `g = G8/255`, `b = B8/255`; `max`, `min` of the three; `d = max - min`; `l = (max + min) / 2`. If `d == 0`: hue 0, saturation 0. Else `s = d / (2 - max - min)` if `l > 0.5`, otherwise `s = d / (max + min)`. Hue: if `max == r` (tested first, then `g`, then `b`, so ties resolve to r then g) `h = (g - b) / d`; else if `max == g` `h = (b - r) / d + 2`; else `h = (r - g) / d + 4`. Then `h = h * 60`, and if `h < 0` then `h = h + 360`. Results: `H = R(h) % 360` (so 360 becomes 0), `S = R(s * 100)`, `L = R(l * 100)`.
4. `rgbToHsv`: same `r g b max min d` and hue as rule 3. `v = max`; `s = 0` if `max == 0`, else `s = d / max`. Results: `H = R(h) % 360`, `S = R(s * 100)`, `V = R(v * 100)`. Achromatic input (`d == 0`) gives `H = 0`, `S = 0`.
5. `hslToRgb`: `h` any finite number with absolute value at most 1,000,000; `s` and `l` finite numbers in 0..100 (fractions allowed). `hn = h - 360 * floor(h / 360)` (so `-120` becomes 240, `360` becomes 0). `s' = s / 100`, `l' = l / 100`. `c = (1 - abs(2 * l' - 1)) * s'`; `hp = hn / 60`; `x = c * (1 - abs((hp - 2 * floor(hp / 2)) - 1))`; `m = l' - c / 2`; `k = min(floor(hp), 5)`. `(r1, g1, b1)` by `k`: 0 `(c,x,0)`, 1 `(x,c,0)`, 2 `(0,c,x)`, 3 `(0,x,c)`, 4 `(x,0,c)`, 5 `(c,0,x)`. Each channel is `min(255, max(0, R((v + m) * 255)))`.
6. `hsvToRgb`: `h` normalised as in rule 5; `s' = s / 100`, `v' = v / 100`; `c = v' * s'`; `hp`, `x`, `k`, sector table as in rule 5; `m = v' - c`; channel as in rule 5.
7. Round trips are lossy by design: `hslToRgb(rgbToHsl(x))` need not equal `x`.
8. Inputs for `rgbToHsl`, `rgbToHsv`, `rgbToHex` must have integer channels 0..255. Objects may carry extra properties, which are ignored; only `r g b` (or `h s l` / `h s v`) are read, via own properties.
9. Python results of `rgb_to_hsl`/`rgb_to_hsv` contain `int` values; results of `hsl_to_rgb`/`hsv_to_rgb` contain `int`.

## Errors

| Condition | JS | Python |
| --- | --- | --- |
| argument not a string / not an object with numeric fields; field not a number (including `bool`, `None`) | `TypeError` | `TypeError` |
| malformed hex (wrong length, non-hex digit, whitespace, empty) | `SyntaxError` | `ValueError` |
| channel not an integer or outside 0..255; `s`/`l`/`v` outside 0..100; `h` or any field `NaN`/infinite; `abs(h) > 1_000_000` | `RangeError` | `ValueError` |

Messages start with the function name, for example `hexToRgb: invalid hex colour "#ggg"`.

## Edge cases

Black, white and greys (`d == 0`). Pure primaries and secondaries (hue ties). Hue exactly 360 and negative hues. `s = 0` and `s = 100`, `l = 0` and `l = 100` (all colours collapse). Uppercase and mixed-case hex, `#` omitted. Hex with Unicode digits or full-width characters (error). Float channels such as `1.5` (error). Python `True` as a channel (error). Extra properties on input objects. Objects with prototype-inherited fields (ignored in JS: only own properties count).

## Test vectors

`rgbToHsl` and `rgbToHsv` (input `r,g,b`, result `h,s,l` and `h,s,v`):

| Input | HSL | HSV |
| --- | --- | --- |
| 255,0,0 | 0,100,50 | 0,100,100 |
| 0,255,0 | 120,100,50 | 120,100,100 |
| 0,0,255 | 240,100,50 | 240,100,100 |
| 255,255,255 | 0,0,100 | 0,0,100 |
| 0,0,0 | 0,0,0 | 0,0,0 |
| 128,128,128 | 0,0,50 | 0,0,50 |
| 255,128,0 | 30,100,50 | 30,100,100 |
| 18,52,86 | 210,65,20 | 210,79,34 |
| 250,128,114 | 6,93,71 | 6,54,98 |
| 10,200,100 | 148,90,41 | 148,95,78 |
| 254,254,255 | 240,100,100 | 240,0,100 |

`hslToRgb`: `0,100,50` gives `255,0,0`; `210,100,50` gives `0,128,255`; `360,100,50` gives `255,0,0`; `-120,100,50` gives `0,0,255`; `210,65,20` gives `18,51,84`; `300,100,25` gives `128,0,128`; `0,0,100` gives `255,255,255`.

`hsvToRgb`: `0,100,100` gives `255,0,0`; `210,100,50` gives `0,64,128`; `120,50,50` gives `64,128,64`; `359,100,100` gives `255,0,4`; `60,100,100` gives `255,255,0`.

Hex: `hexToRgb("#ff8000")` gives `255,128,0`; `"FFF"` gives `255,255,255`; `"#abc"` gives `170,187,204`; `"#AbCdEf"` gives `171,205,239`. `rgbToHex(255,128,0)` gives `#ff8000`; with `uppercase` gives `#FF8000`; with `hash: false` gives `ff8000`; `(0,0,0)` gives `#000000`. Errors: `"#ggg"`, `"#ff"`, `"#ff80000"`, `""`, `"#12345"`, `" #fff"`, `rgbToHex({r:256,g:0,b:0})`, `rgbToHex({r:1.5,g:0,b:0})`, `hslToRgb({h:0,s:101,l:50})`.

## Language differences

None in results. Python must not use `round`, `colorsys`, or `%` on negative hues in place of the stated `floor` formula without verifying identical results; `math.floor` and the stated formula are required. JS must read `-0` hue as 0 (`R(-0)` is 0 and `% 360` keeps it 0; normalise with `+ 0`).

## Out of scope

Alpha channels and 8-digit hex, CSS colour strings (`rgb(...)`, `hsl(...)`), named colours, LAB/LCH/OKLCH/CMYK, gamma-correct conversion, contrast ratios, colour mixing, fractional (non-integer) outputs, `hslToHsv` shortcuts.
