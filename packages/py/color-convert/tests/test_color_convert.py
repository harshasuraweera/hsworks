from __future__ import annotations

from typing import Any

import pytest
from hsworks.color_convert import (
    Hsl,
    Hsv,
    Rgb,
    hex_to_rgb,
    hsl_to_rgb,
    hsv_to_rgb,
    rgb_to_hex,
    rgb_to_hsl,
    rgb_to_hsv,
)

# Shared with packages/js/color-convert/test/index.test.ts.
FORWARD: list[tuple[int, int, int, tuple[int, int, int], tuple[int, int, int]]] = [
    (255, 0, 0, (0, 100, 50), (0, 100, 100)),
    (0, 255, 0, (120, 100, 50), (120, 100, 100)),
    (0, 0, 255, (240, 100, 50), (240, 100, 100)),
    (255, 255, 255, (0, 0, 100), (0, 0, 100)),
    (0, 0, 0, (0, 0, 0), (0, 0, 0)),
    (128, 128, 128, (0, 0, 50), (0, 0, 50)),
    (255, 128, 0, (30, 100, 50), (30, 100, 100)),
    (18, 52, 86, (210, 65, 20), (210, 79, 34)),
    (250, 128, 114, (6, 93, 71), (6, 54, 98)),
    (10, 200, 100, (148, 90, 41), (148, 95, 78)),
    (254, 254, 255, (240, 100, 100), (240, 0, 100)),
]

HSL_TO_RGB = [
    (0, 100, 50, (255, 0, 0)),
    (210, 100, 50, (0, 128, 255)),
    (360, 100, 50, (255, 0, 0)),
    (-120, 100, 50, (0, 0, 255)),
    (210, 65, 20, (18, 51, 84)),
    (300, 100, 25, (128, 0, 128)),
    (0, 0, 100, (255, 255, 255)),
]

HSV_TO_RGB = [
    (0, 100, 100, (255, 0, 0)),
    (210, 100, 50, (0, 64, 128)),
    (120, 50, 50, (64, 128, 64)),
    (359, 100, 100, (255, 0, 4)),
    (60, 100, 100, (255, 255, 0)),
]


@pytest.mark.parametrize(("r", "g", "b", "hsl", "hsv"), FORWARD)
def test_forward_vectors(
    r: int, g: int, b: int, hsl: tuple[int, int, int], hsv: tuple[int, int, int]
) -> None:
    assert rgb_to_hsl(Rgb(r, g, b)) == Hsl(*hsl)
    assert rgb_to_hsv(Rgb(r, g, b)) == Hsv(*hsv)
    out = rgb_to_hsl(Rgb(r, g, b))
    assert all(type(v) is int for v in (out.h, out.s, out.l))
    out2 = rgb_to_hsv(Rgb(r, g, b))
    assert all(type(v) is int for v in (out2.h, out2.s, out2.v))


def test_hue_ties_and_wrapping() -> None:
    assert rgb_to_hsl(Rgb(255, 255, 0)).h == 60
    assert rgb_to_hsl(Rgb(0, 255, 255)).h == 180
    assert rgb_to_hsl(Rgb(255, 0, 255)).h == 300
    assert rgb_to_hsv(Rgb(255, 0, 128)).h == 330
    assert rgb_to_hsl(Rgb(255, 0, 1)).h == 0
    assert rgb_to_hsv(Rgb(255, 0, 1)).h == 0
    assert rgb_to_hsl(Rgb(255, 0, 6)).h == 359
    assert rgb_to_hsl(Rgb(255, 1, 0)).h == 0


@pytest.mark.parametrize(("h", "s", "lightness", "rgb"), HSL_TO_RGB)
def test_hsl_to_rgb_vectors(
    h: float, s: float, lightness: float, rgb: tuple[int, int, int]
) -> None:
    out = hsl_to_rgb(Hsl(h, s, lightness))
    assert out == Rgb(*rgb)
    assert all(type(v) is int for v in (out.r, out.g, out.b))


@pytest.mark.parametrize(("h", "s", "v", "rgb"), HSV_TO_RGB)
def test_hsv_to_rgb_vectors(h: float, s: float, v: float, rgb: tuple[int, int, int]) -> None:
    out = hsv_to_rgb(Hsv(h, s, v))
    assert out == Rgb(*rgb)
    assert all(type(c) is int for c in (out.r, out.g, out.b))


def test_hsl_extremes_sectors_and_fractions() -> None:
    assert hsl_to_rgb(Hsl(123, 50, 0)) == Rgb(0, 0, 0)
    assert hsl_to_rgb(Hsl(123, 50, 100)) == Rgb(255, 255, 255)
    assert hsl_to_rgb(Hsl(123, 0, 50)) == Rgb(128, 128, 128)
    out = [hsl_to_rgb(Hsl(h, 100, 50)) for h in (0, 60, 120, 180, 240, 300)]
    assert out == [
        Rgb(255, 0, 0),
        Rgb(255, 255, 0),
        Rgb(0, 255, 0),
        Rgb(0, 255, 255),
        Rgb(0, 0, 255),
        Rgb(255, 0, 255),
    ]
    assert hsl_to_rgb(Hsl(0.5, 99.5, 49.5)) == hsl_to_rgb(Hsl(360.5, 99.5, 49.5))
    assert hsl_to_rgb(Hsl(1_000_000, 100, 50)) == hsl_to_rgb(Hsl(1_000_000 - 360 * 2777, 100, 50))


def test_hsv_extremes_and_sectors() -> None:
    assert hsv_to_rgb(Hsv(200, 100, 0)) == Rgb(0, 0, 0)
    assert hsv_to_rgb(Hsv(200, 0, 100)) == Rgb(255, 255, 255)
    assert hsv_to_rgb(Hsv(180, 100, 100)) == Rgb(0, 255, 255)
    assert hsv_to_rgb(Hsv(240, 100, 100)) == Rgb(0, 0, 255)
    assert hsv_to_rgb(Hsv(300, 100, 100)) == Rgb(255, 0, 255)
    assert hsv_to_rgb(Hsv(-60, 100, 100)) == Rgb(255, 0, 255)


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        ("#ff8000", Rgb(255, 128, 0)),
        ("FFF", Rgb(255, 255, 255)),
        ("#abc", Rgb(170, 187, 204)),
        ("#AbCdEf", Rgb(171, 205, 239)),
        ("000000", Rgb(0, 0, 0)),
    ],
)
def test_hex_to_rgb(text: str, expected: Rgb) -> None:
    assert hex_to_rgb(text) == expected


@pytest.mark.parametrize(
    "text",
    [
        "#ggg",
        "#ff",
        "#ff80000",
        "",
        "#12345",
        " #fff",
        "#fff ",
        "##fff",
        "#ffff",
        "#ffffffff",
        "１２３",
    ],
)
def test_hex_to_rgb_rejects(text: str) -> None:
    with pytest.raises(ValueError):
        hex_to_rgb(text)


def test_hex_error_messages() -> None:
    with pytest.raises(ValueError, match=r'^hex_to_rgb: invalid hex colour "#ggg"$'):
        hex_to_rgb("#ggg")
    with pytest.raises(ValueError) as info:
        hex_to_rgb("g" * 40)
    assert str(info.value) == 'hex_to_rgb: invalid hex colour "' + "g" * 32 + '..."'


@pytest.mark.parametrize("value", [None, 123, b"#fff", ["#fff"]])
def test_hex_to_rgb_type_errors(value: Any) -> None:
    with pytest.raises(TypeError):
        hex_to_rgb(value)


def test_rgb_to_hex_options() -> None:
    assert rgb_to_hex(Rgb(255, 128, 0)) == "#ff8000"
    assert rgb_to_hex(Rgb(255, 128, 0), uppercase=True) == "#FF8000"
    assert rgb_to_hex(Rgb(255, 128, 0), hash=False) == "ff8000"
    assert rgb_to_hex(Rgb(171, 205, 239), hash=False, uppercase=True) == "ABCDEF"
    assert rgb_to_hex(Rgb(0, 0, 0)) == "#000000"
    assert rgb_to_hex(Rgb(17, 17, 17)) == "#111111"
    assert hex_to_rgb(rgb_to_hex(Rgb(255, 254, 253))) == Rgb(255, 254, 253)


def test_rgb_validation() -> None:
    with pytest.raises(ValueError, match=r"^rgb_to_hsv: \"g\""):
        rgb_to_hsv(Rgb(0, -1, 0))
    with pytest.raises(ValueError):
        rgb_to_hex(Rgb(256, 0, 0))
    with pytest.raises(ValueError):
        rgb_to_hex(Rgb(1.5, 0, 0))  # type: ignore[arg-type]
    with pytest.raises(TypeError, match="expected an object"):
        rgb_to_hsl(None)  # type: ignore[arg-type]
    with pytest.raises(TypeError):
        rgb_to_hsl(Rgb("1", 2, 3))  # type: ignore[arg-type]
    with pytest.raises(TypeError):
        rgb_to_hsl(Rgb(True, 2, 3))
    with pytest.raises(TypeError):
        rgb_to_hex(Rgb(0, 0, 0), uppercase=1)  # type: ignore[arg-type]
    with pytest.raises(TypeError):
        rgb_to_hex(Rgb(0, 0, 0), hash=None)  # type: ignore[arg-type]


def test_hsl_hsv_validation() -> None:
    with pytest.raises(ValueError):
        hsl_to_rgb(Hsl(0, 101, 50))
    with pytest.raises(ValueError):
        hsl_to_rgb(Hsl(0, 50, -1))
    with pytest.raises(ValueError, match=r'^hsl_to_rgb: "h"'):
        hsl_to_rgb(Hsl(float("nan"), 50, 50))
    with pytest.raises(ValueError):
        hsv_to_rgb(Hsv(0, 0, 101))
    with pytest.raises(ValueError):
        hsv_to_rgb(Hsv(float("inf"), 0, 0))
    with pytest.raises(ValueError):
        hsv_to_rgb(Hsv(1_000_001, 0, 0))
    with pytest.raises(TypeError):
        hsl_to_rgb("x")  # type: ignore[arg-type]
    with pytest.raises(TypeError):
        hsv_to_rgb(Hsv(None, 0, 0))  # type: ignore[arg-type]


def test_readme_examples() -> None:
    assert hex_to_rgb("#ff8000") == Rgb(r=255, g=128, b=0)
    assert rgb_to_hex(Rgb(255, 128, 0)) == "#ff8000"
    assert rgb_to_hsl(Rgb(18, 52, 86)) == Hsl(h=210, s=65, l=20)
    assert hsl_to_rgb(Hsl(210, 100, 50)) == Rgb(0, 128, 255)
    assert rgb_to_hsv(Rgb(18, 52, 86)) == Hsv(h=210, s=79, v=34)
    assert hsv_to_rgb(Hsv(120, 50, 50)) == Rgb(64, 128, 64)
    assert hsl_to_rgb(rgb_to_hsl(Rgb(18, 52, 86))) == Rgb(18, 51, 84)
    with pytest.raises(ValueError):
        hex_to_rgb("#ggg")
