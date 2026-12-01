"""Convert sRGB colours between hex strings, RGB, HSL and HSV.

Formulas and rounding are fully specified, so the JavaScript and Python
versions return identical integers for identical input.
"""

from __future__ import annotations

import math
import re
from dataclasses import dataclass
from typing import Any

__all__ = [
    "Hsl",
    "Hsv",
    "Rgb",
    "hex_to_rgb",
    "hsl_to_rgb",
    "hsv_to_rgb",
    "rgb_to_hex",
    "rgb_to_hsl",
    "rgb_to_hsv",
]

_HEX_RE = re.compile(r"#?(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})")
_MAX_HUE = 1_000_000
_MISSING = object()


@dataclass(frozen=True)
class Rgb:
    """An sRGB colour. Every channel is an integer from 0 to 255."""

    r: int
    g: int
    b: int


@dataclass(frozen=True)
class Hsl:
    """An HSL colour. ``h`` in degrees, ``s`` and ``l`` in percent.

    Results of :func:`rgb_to_hsl` hold ``int`` values.
    """

    h: float
    s: float
    l: float  # noqa: E741


@dataclass(frozen=True)
class Hsv:
    """An HSV colour. ``h`` in degrees, ``s`` and ``v`` in percent.

    Results of :func:`rgb_to_hsv` hold ``int`` values.
    """

    h: float
    s: float
    v: float


def _round(x: float) -> int:
    """Round half up. Inputs are never negative."""
    return math.floor(x + 0.5)


def _preview(text: str) -> str:
    return text[:32] + "..." if len(text) > 32 else text


def _read_fields(fn: str, obj: Any, keys: tuple[str, str, str]) -> tuple[Any, Any, Any]:
    values = []
    for key in keys:
        value = getattr(obj, key, _MISSING)
        if value is _MISSING:
            raise TypeError(f"{fn}: expected an object with {', '.join(keys)} fields")
        if isinstance(value, bool) or not isinstance(value, (int, float)):
            raise TypeError(f'{fn}: "{key}" must be a number')
        values.append(value)
    return values[0], values[1], values[2]


def _check_channel(fn: str, key: str, value: Any) -> int:
    # Integral floats are accepted because JavaScript cannot tell 1.0 from 1.
    if isinstance(value, float) and not value.is_integer():
        raise ValueError(f'{fn}: "{key}" must be an integer from 0 to 255, got {value!r}')
    if not 0 <= value <= 255:
        raise ValueError(f'{fn}: "{key}" must be an integer from 0 to 255, got {value!r}')
    return int(value)


def _check_percent(fn: str, key: str, value: Any) -> float:
    if isinstance(value, float) and not math.isfinite(value):
        raise ValueError(f'{fn}: "{key}" must be a number from 0 to 100, got {value!r}')
    if not 0 <= value <= 100:
        raise ValueError(f'{fn}: "{key}" must be a number from 0 to 100, got {value!r}')
    return float(value) + 0.0


def _hue_error(fn: str, value: Any) -> ValueError:
    return ValueError(
        f'{fn}: "h" must be finite with absolute value at most {_MAX_HUE}, got {value!r}'
    )


def _check_hue(fn: str, value: Any) -> float:
    if isinstance(value, float) and not math.isfinite(value):
        raise _hue_error(fn, value)
    if abs(value) > _MAX_HUE:
        raise _hue_error(fn, value)
    return float(value) + 0.0


def _read_rgb(fn: str, rgb: Any) -> tuple[int, int, int]:
    r, g, b = _read_fields(fn, rgb, ("r", "g", "b"))
    return _check_channel(fn, "r", r), _check_channel(fn, "g", g), _check_channel(fn, "b", b)


def _analyse(fn: str, rgb: Any) -> tuple[int, float, float, float]:
    r8, g8, b8 = _read_rgb(fn, rgb)
    r = r8 / 255
    g = g8 / 255
    b = b8 / 255
    mx = max(r, g, b)
    mn = min(r, g, b)
    d = mx - mn
    h = 0.0
    if d != 0:
        if mx == r:
            h = (g - b) / d
        elif mx == g:
            h = (b - r) / d + 2
        else:
            h = (r - g) / d + 4
        h = h * 60
        if h < 0:
            h = h + 360
    return _round(h) % 360, mx, mn, d


def _sector(h: float, c: float) -> tuple[float, float, float]:
    hn = h - 360 * math.floor(h / 360)
    hp = hn / 60
    x = c * (1 - abs(hp - 2 * math.floor(hp / 2) - 1))
    k = min(math.floor(hp), 5)
    if k == 0:
        return c, x, 0.0
    if k == 1:
        return x, c, 0.0
    if k == 2:
        return 0.0, c, x
    if k == 3:
        return 0.0, x, c
    if k == 4:
        return x, 0.0, c
    return c, 0.0, x


def _to_rgb(parts: tuple[float, float, float], m: float) -> Rgb:
    def channel(v: float) -> int:
        return min(255, max(0, _round((v + m) * 255)))

    return Rgb(channel(parts[0]), channel(parts[1]), channel(parts[2]))


def hex_to_rgb(hex: str) -> Rgb:
    """Parse a hex colour into :class:`Rgb`.

    Args:
        hex: 3 or 6 hex digits with an optional leading ``#``.

    Returns:
        The colour as integer channels.

    Raises:
        TypeError: If ``hex`` is not a string.
        ValueError: If ``hex`` is not a valid 3 or 6 digit hex colour.
    """
    if not isinstance(hex, str):
        raise TypeError("hex_to_rgb: hex must be a string")
    if _HEX_RE.fullmatch(hex) is None:
        raise ValueError(f'hex_to_rgb: invalid hex colour "{_preview(hex)}"')
    digits = hex[1:] if hex.startswith("#") else hex
    if len(digits) == 3:
        digits = "".join(ch * 2 for ch in digits)
    return Rgb(int(digits[0:2], 16), int(digits[2:4], 16), int(digits[4:6], 16))


def rgb_to_hex(rgb: Rgb, *, uppercase: bool = False, hash: bool = True) -> str:
    """Format RGB as a 6 digit hex string such as ``#ff8000``.

    Args:
        rgb: Object with integer attributes ``r``, ``g``, ``b`` from 0 to 255.
        uppercase: Use uppercase hex digits.
        hash: Prefix the result with ``#``.

    Raises:
        TypeError: If ``rgb`` lacks numeric ``r``, ``g``, ``b`` or an option is not a bool.
        ValueError: If a channel is not an integer from 0 to 255.
    """
    if not isinstance(uppercase, bool):
        raise TypeError("rgb_to_hex: uppercase must be a boolean")
    if not isinstance(hash, bool):
        raise TypeError("rgb_to_hex: hash must be a boolean")
    r, g, b = _read_rgb("rgb_to_hex", rgb)
    out = f"{r:02x}{g:02x}{b:02x}"
    if uppercase:
        out = out.upper()
    return "#" + out if hash else out


def rgb_to_hsl(rgb: Rgb) -> Hsl:
    """Convert RGB to HSL with integer results.

    Raises:
        TypeError: If ``rgb`` lacks numeric ``r``, ``g``, ``b``.
        ValueError: If a channel is not an integer from 0 to 255.
    """
    h, mx, mn, d = _analyse("rgb_to_hsl", rgb)
    lightness = (mx + mn) / 2
    s = 0.0
    if d != 0:
        s = d / (2 - mx - mn) if lightness > 0.5 else d / (mx + mn)
    return Hsl(h, _round(s * 100), _round(lightness * 100))


def hsl_to_rgb(hsl: Hsl) -> Rgb:
    """Convert HSL to RGB.

    ``h`` is finite with absolute value at most 1,000,000 and wraps into 0..360;
    ``s`` and ``l`` are finite numbers from 0 to 100.

    Raises:
        TypeError: If ``hsl`` lacks numeric ``h``, ``s``, ``l``.
        ValueError: If a field is NaN, infinite or out of range.
    """
    h0, s0, l0 = _read_fields("hsl_to_rgb", hsl, ("h", "s", "l"))
    h = _check_hue("hsl_to_rgb", h0)
    s = _check_percent("hsl_to_rgb", "s", s0) / 100
    lightness = _check_percent("hsl_to_rgb", "l", l0) / 100
    c = (1 - abs(2 * lightness - 1)) * s
    return _to_rgb(_sector(h, c), lightness - c / 2)


def rgb_to_hsv(rgb: Rgb) -> Hsv:
    """Convert RGB to HSV with integer results.

    Raises:
        TypeError: If ``rgb`` lacks numeric ``r``, ``g``, ``b``.
        ValueError: If a channel is not an integer from 0 to 255.
    """
    h, mx, _mn, d = _analyse("rgb_to_hsv", rgb)
    s = 0.0 if mx == 0 else d / mx
    return Hsv(h, _round(s * 100), _round(mx * 100))


def hsv_to_rgb(hsv: Hsv) -> Rgb:
    """Convert HSV to RGB.

    ``h`` is finite with absolute value at most 1,000,000 and wraps into 0..360;
    ``s`` and ``v`` are finite numbers from 0 to 100.

    Raises:
        TypeError: If ``hsv`` lacks numeric ``h``, ``s``, ``v``.
        ValueError: If a field is NaN, infinite or out of range.
    """
    h0, s0, v0 = _read_fields("hsv_to_rgb", hsv, ("h", "s", "v"))
    h = _check_hue("hsv_to_rgb", h0)
    s = _check_percent("hsv_to_rgb", "s", s0) / 100
    v = _check_percent("hsv_to_rgb", "v", v0) / 100
    c = v * s
    return _to_rgb(_sector(h, c), v - c)
