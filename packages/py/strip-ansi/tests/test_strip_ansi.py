"""Spec:

strip_ansi(text: str) -> str: removes CSI (incl. private modes and 8-bit \\u009b),
    OSC (BEL or ESC \\ terminated, OSC 8 keeps link text) and two-character escapes.
    Incomplete/malformed sequences are left untouched.
has_ansi(text: str) -> bool: True if strip_ansi would change the text.
Both raise TypeError for non-string input. Linear time on hostile input.
Same vectors as packages/js/strip-ansi/test/index.test.ts.
"""

import time
from typing import Any

import pytest
from hsworks.strip_ansi import has_ansi, strip_ansi

E = "\x1b"

VECTORS = [
    ("", ""),
    ("plain text", "plain text"),
    (f"{E}[31mred{E}[0m", "red"),
    (f"{E}[1;38;5;196mbold{E}[m", "bold"),
    (f"{E}[38;2;10;20;30mrgb{E}[39m", "rgb"),
    (f"{E}[2K{E}[1Gline", "line"),
    (f"{E}[?25lhidden{E}[?25h", "hidden"),
    (f"{E}[?1049h{E}[H{E}[2Jscreen", "screen"),
    ("\u009b31mc1\u009b0m", "c1"),
    (f"{E}]0;window title\x07text", "text"),
    (f"{E}]0;window title{E}\\text", "text"),
    (f"{E}]8;;https://example.com\x07link{E}]8;;\x07", "link"),
    (f"{E}]8;;https://example.com{E}\\link{E}]8;;{E}\\", "link"),
    (f"a{E}cb{E}7c{E}8d", "abcd"),
    (f"{E}(Bcharset", "charset"),
    ("tab\there\nnewline\r\n", "tab\there\nnewline\r\n"),
    ("café 日本語 🎉", "café 日本語 🎉"),
    (f"{E}[31m日本語{E}[0m 🎉", "日本語 🎉"),
    (f"{E}[", f"{E}["),
    (f"{E}[31", f"{E}[31"),
    (f"{E}", f"{E}"),
    (f"{E}]0;no terminator", f"{E}]0;no terminator"),
    (f"{E}[1 qcursor", "cursor"),
    (f"{E}[31\nx", f"{E}[31\nx"),
    (f"x{E}", f"x{E}"),
]


@pytest.mark.parametrize(("text", "expected"), VECTORS)
def test_strip_ansi_vectors(text: str, expected: str) -> None:
    assert strip_ansi(text) == expected


@pytest.mark.parametrize(("text", "expected"), VECTORS)
def test_has_ansi_vectors(text: str, expected: str) -> None:
    assert has_ansi(text) is (text != expected)


def test_readme_example() -> None:
    assert strip_ansi(f"{E}[31mError{E}[0m: failed") == "Error: failed"
    assert strip_ansi(f"{E}]8;;https://example.com\x07docs{E}]8;;\x07") == "docs"
    assert has_ansi(f"{E}[1mbold{E}[22m") is True
    assert has_ansi("plain") is False


def test_idempotent() -> None:
    for text, _ in VECTORS:
        assert strip_ansi(strip_ansi(text)) == strip_ansi(text)


@pytest.mark.parametrize("bad", [None, 1, b"x", [], {}])
def test_type_errors(bad: Any) -> None:
    with pytest.raises(TypeError):
        strip_ansi(bad)
    with pytest.raises(TypeError):
        has_ansi(bad)


def test_type_error_message() -> None:
    with pytest.raises(TypeError, match="got NoneType"):
        strip_ansi(None)  # type: ignore[arg-type]


def test_large_input_linear_time() -> None:
    start = time.monotonic()
    big = f"{E}[31mred{E}[0m " * 100_000
    assert strip_ansi(big) == "red " * 100_000
    hostile = [
        f"{E}]" * 100_000,
        f"{E}[" * 100_000,
        f"{E}[" + "1" * 1_000_000,
        f"{E}]0;" + "x" * 1_000_000,
        f"{E}(" * 100_000,
        "\u009b" * 100_000,
    ]
    for h in hostile:
        strip_ansi(h)
    assert time.monotonic() - start < 20
