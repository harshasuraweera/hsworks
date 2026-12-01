"""Adversarial tests: hostile input, number parity and JS parity."""

from __future__ import annotations

import time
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

# Must equal PARITY_DIGEST in packages/js/color-convert/test/adversarial.test.ts.
PARITY_DIGEST = 456168832


def _digest() -> int:
    acc = 2166136261

    def feed(values: list[float]) -> None:
        nonlocal acc
        for v in values:
            acc = ((acc ^ int(v)) * 16777619) & 0xFFFFFFFF

    for r in range(0, 256, 15):
        for g in range(0, 256, 15):
            for b in range(0, 256, 15):
                c = Rgb(r, g, b)
                hsl = rgb_to_hsl(c)
                hsv = rgb_to_hsv(c)
                feed([hsl.h, hsl.s, hsl.l, hsv.h, hsv.s, hsv.v])
                feed([int(ch, 16) for ch in rgb_to_hex(c, hash=False)])
    for r in range(256):
        c = Rgb(r, 255 - r, (r * 7) % 256)
        hsl = rgb_to_hsl(c)
        feed([hsl.h, hsl.s, hsl.l])
    for h in range(-720, 1081, 37):
        for s in (0, 10, 33.3, 50, 99.5, 100):
            for v in (0, 12.5, 25, 66.6, 100):
                for hue in (h, h + 0.37):
                    a = hsl_to_rgb(Hsl(hue, s, v))
                    b2 = hsv_to_rgb(Hsv(hue, s, v))
                    feed([a.r, a.g, a.b, b2.r, b2.g, b2.b])
    return acc


def test_js_parity_digest() -> None:
    assert _digest() == PARITY_DIGEST


def test_hostile_hex_is_linear_and_rejected() -> None:
    start = time.perf_counter()
    for text in (
        "a" * 200_000,
        "#" * 200_000,
        "ab" * 100_000 + "g",
        "\u00e9" * 150_000,
        "f" * 6 + "\n" * 100_000,
    ):
        with pytest.raises(ValueError) as info:
            hex_to_rgb(text)
        assert len(str(info.value)) < 100
    assert time.perf_counter() - start < 20


def test_trailing_newline_rejected() -> None:
    with pytest.raises(ValueError):
        hex_to_rgb("#fff\n")


def test_unicode_digits_rejected() -> None:
    for text in (
        "\uff11\uff12\uff13",
        "#\u0661\u0662\u0663",
        "\u212a\u212a\u212a",
        "\u017f\u017f\u017f",
    ):
        with pytest.raises(ValueError):
            hex_to_rgb(text)


def test_safe_integer_parity() -> None:
    for big in (2**53 - 1, 2**53, 2**53 + 1, 10**400, -(10**400)):
        with pytest.raises(ValueError):
            rgb_to_hsl(Rgb(big, 0, 0))
        with pytest.raises(ValueError):
            rgb_to_hex(Rgb(0, big, 0))
    for big in (2**53, 10**400, -(10**400)):
        with pytest.raises(ValueError):
            hsl_to_rgb(Hsl(big, 50, 50))
        with pytest.raises(ValueError):
            hsv_to_rgb(Hsv(0, big, 50))


def test_hue_limit_boundary() -> None:
    assert hsl_to_rgb(Hsl(1_000_000, 100, 50)) == hsl_to_rgb(Hsl(1_000_000 % 360, 100, 50))
    with pytest.raises(ValueError):
        hsl_to_rgb(Hsl(1_000_001, 100, 50))
    with pytest.raises(ValueError):
        hsv_to_rgb(Hsv(-1_000_001, 100, 50))


@pytest.mark.parametrize("bad", [float("nan"), float("inf"), float("-inf")])
def test_non_finite_values(bad: float) -> None:
    with pytest.raises(ValueError):
        rgb_to_hsl(Rgb(bad, 0, 0))  # type: ignore[arg-type]
    with pytest.raises(ValueError):
        hsl_to_rgb(Hsl(bad, 50, 50))
    with pytest.raises(ValueError):
        hsl_to_rgb(Hsl(0, bad, 50))
    with pytest.raises(ValueError):
        hsv_to_rgb(Hsv(0, 50, bad))


@pytest.mark.parametrize("bad", [True, False, None, "1", b"1", 1 + 0j, [1]])
def test_non_number_fields(bad: Any) -> None:
    with pytest.raises(TypeError):
        rgb_to_hsl(Rgb(bad, 0, 0))
    with pytest.raises(TypeError):
        hsv_to_rgb(Hsv(bad, 50, 50))


def test_object_shapes() -> None:
    class Extra:
        r, g, b, note = 1, 2, 3, "ignored"

    assert rgb_to_hsl(Extra()) == rgb_to_hsl(Rgb(1, 2, 3))  # type: ignore[arg-type]
    for bad in (None, 5, "rgb", {"r": 1, "g": 2, "b": 3}, object()):
        with pytest.raises(TypeError):
            rgb_to_hsl(bad)  # type: ignore[arg-type]


def test_integral_floats_match_js_integers() -> None:
    assert rgb_to_hex(Rgb(255.0, 128.0, -0.0)) == "#ff8000"  # type: ignore[arg-type]
    with pytest.raises(ValueError):
        rgb_to_hex(Rgb(1.5, 0, 0))  # type: ignore[arg-type]


def test_negative_zero_hue_is_zero() -> None:
    assert hsl_to_rgb(Hsl(-0.0, 100, 50)) == Rgb(255, 0, 0)
    assert hsv_to_rgb(Hsv(-1e-20, 100, 100)) == Rgb(255, 0, 0)


def test_output_types_are_ints() -> None:
    for out in (rgb_to_hsl(Rgb(1, 2, 3)), rgb_to_hsv(Rgb(1, 2, 3))):
        assert all(
            type(v) is int for v in (out.h, out.s, getattr(out, "l", None) or getattr(out, "v", 0))
        )
    out2 = hsl_to_rgb(Hsl(12.5, 33.3, 66.6))
    assert all(type(v) is int for v in (out2.r, out2.g, out2.b))


def test_every_channel_stays_in_range() -> None:
    for h in range(-400, 800, 13):
        for s in range(0, 101, 20):
            for v in range(0, 101, 20):
                for out in (hsl_to_rgb(Hsl(h, s, v)), hsv_to_rgb(Hsv(h, s, v))):
                    assert all(0 <= ch <= 255 for ch in (out.r, out.g, out.b))
