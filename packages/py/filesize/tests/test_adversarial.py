# Tries to break filesize: hostile input, safe-integer limits and JS/Python parity.
from __future__ import annotations

import contextlib
import time
from typing import Callable

import pytest
from hsworks.filesize import format_size, parse_size

# Generous absolute bound: these inputs take well under 100 ms.
LIMIT_SECONDS = 5.0


def timed(fn: Callable[[], None]) -> float:
    start = time.perf_counter()
    fn()
    return time.perf_counter() - start


def swallow(fn: Callable[[], object]) -> None:
    with contextlib.suppress(ValueError):
        fn()


def test_rejects_huge_text_quickly() -> None:
    inputs = [
        "1" * 200000,
        " " * 200000,
        "1" + " " * 200000 + "kB",
        "1." * 100000,
        "\t" * 150000,
        "k" * 300000,
        "\U0001f600" * 150000,
        "9" * 100001,
    ]

    def run() -> None:
        for text in inputs:
            with pytest.raises(ValueError, match="longer than"):
                parse_size(text)

    assert timed(run) < LIMIT_SECONDS


def test_maximal_valid_length_inputs_quickly() -> None:
    worst = [
        "9" * 100,
        "9" * 40 + "." + "9" * 40 + " PiB",
        " " * 49 + "1" + " " * 49,
        "1" + " " * 90 + "x",
        "0" * 100,
        "0." + "0" * 97,
    ]

    def run() -> None:
        for _ in range(2000):
            for text in worst:
                swallow(lambda t=text: parse_size(t))  # type: ignore[misc]

    assert timed(run) < LIMIT_SECONDS


def test_format_extremes_bounded() -> None:
    def run() -> None:
        for i in range(20000):
            format_size(2**53 - 1 - i, digits=6, standard="iec" if i % 2 else "si")

    assert timed(run) < LIMIT_SECONDS


def test_long_digit_values() -> None:
    assert parse_size("0" * 80 + "12345") == 12345
    assert parse_size("0." + "0" * 90 + "1") == 0
    with pytest.raises(ValueError, match="safe integer"):
        parse_size("9" * 100)
    with pytest.raises(ValueError, match="safe integer"):
        parse_size("9" * 50 + " PiB")


def test_hostile_unit_names_are_unknown() -> None:
    for key in ["__proto__", "constructor", "prototype", "toString", "hasOwnProperty", "valueOf"]:
        with pytest.raises(ValueError, match="unknown unit"):
            parse_size(f"1 {key}")
        with pytest.raises(ValueError, match="unknown unit"):
            parse_size(f"1{key}")


def test_safe_integer_limits() -> None:
    assert format_size(2**53 - 1) == "9.0 PB"
    assert format_size(-(2**53 - 1)) == "-9.0 PB"
    assert parse_size("9007199254740991") == 2**53 - 1
    assert parse_size("-9007199254740991") == -(2**53 - 1)
    with pytest.raises(ValueError):
        format_size(2**53)
    with pytest.raises(ValueError):
        format_size(-(2**53))
    with pytest.raises(ValueError):
        parse_size("9007199254740992")
    with pytest.raises(ValueError):
        parse_size("-9007199254740992")


def test_rounding_boundary() -> None:
    assert parse_size("9007199254740990.5") == 9007199254740991
    with pytest.raises(ValueError):
        parse_size("9007199254740991.5")


def test_never_negative_zero_or_float() -> None:
    result = parse_size("-0.4")
    assert result == 0
    assert type(result) is int
    assert format_size(0) == "0 B"


def test_only_documented_errors() -> None:
    odd = ["", "-", "1e999", "1" * 100, "\x00", "\ud800", "1 \ud800", "Infinity", "NaN", "0x10"]
    for text in odd:
        with contextlib.suppress(ValueError):
            parse_size(text)


MASK = (1 << 64) - 1


def fnv1a(text: str) -> int:
    value = 0x811C9DC5
    for char in text:
        value ^= ord(char)
        value = (value * 0x01000193) & 0xFFFFFFFF
    return value


def digest() -> int:
    state = 12345
    log = ""
    for _ in range(3000):
        state = (state * 6364136223846793005 + 1442695040888963407) & MASK
        shift = state >> 59
        value = (state >> 11) >> (shift + (state & 31))
        num_bytes = -value if (state >> 7) & 1 else value
        standard = "iec" if (state >> 8) & 1 else "si"
        digits = (state >> 9) % 7
        separator = "" if (state >> 12) & 1 else " "
        text = format_size(num_bytes, standard=standard, digits=digits, separator=separator)
        try:
            back = str(parse_size(text, standard=standard))
        except ValueError as error:
            back = "RangeError" if "safe integer" in str(error) else "SyntaxError"
        log += f"{text}|{back}\n"
    return fnv1a(log)


def test_js_python_parity_checksum() -> None:
    # The same generator and checksum run in test/adversarial.test.ts with the same expected value.
    assert digest() == 633196467
