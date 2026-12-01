# Adversarial tests for strip_ansi. Parity vectors mirror
# packages/js/strip-ansi/test/adversarial.test.ts and must stay identical.
from __future__ import annotations

import time
from typing import Any

import pytest
from hsworks.strip_ansi import has_ansi, strip_ansi

E = "\x1b"
BEL = "\x07"
C1 = "\x9b"


def test_readme_examples() -> None:
    assert strip_ansi("\x1b[31mError\x1b[0m: failed") == "Error: failed"
    assert strip_ansi("\x1b]8;;https://example.com\x07docs\x1b]8;;\x07") == "docs"
    assert has_ansi("\x1b[1mbold\x1b[22m") is True
    assert has_ansi("plain") is False


def test_empty_and_single_characters() -> None:
    assert strip_ansi("") == ""
    assert strip_ansi(E) == E
    assert strip_ansi(C1) == C1
    assert has_ansi("") is False
    assert has_ansi(E) is False


@pytest.mark.parametrize(
    "s",
    [
        f"{E}[",
        f"{E}[31",
        f"{E}[31é",
        f"{E}]0;title",
        f"a{E}",
        f"{E}€",
        f"{E}{E}",
        f"{E}[ 1m",
        f"{C1}31",
    ],
)
def test_incomplete_sequences_left_alone(s: str) -> None:
    assert strip_ansi(s) == s
    assert has_ansi(s) is False


def test_shortest_complete_sequence_only() -> None:
    assert strip_ansi(f"{E}[{E}[31mX") == f"{E}[X"
    assert strip_ansi(f"{E}[31m{E}[") == f"{E}["
    assert strip_ansi(f"{E}[m") == ""
    assert strip_ansi(f"{E}[3~") == ""
    assert strip_ansi(f"{E}[1 q") == ""


def test_sequence_variants() -> None:
    assert strip_ansi(f"{E}[?25lx{E}[?25h") == "x"
    assert strip_ansi(f"{E}[38;2;1;2;3mX{E}[0m") == "X"
    assert strip_ansi(f"{C1}31mX") == "X"
    assert strip_ansi(f"{E}cX{E}7{E}(B") == "X"
    assert strip_ansi(f"{E} F") == ""
    assert strip_ansi(f"{E}]0;t{E}\\x") == "x"
    assert strip_ansi(f"{E}]0;t{BEL}x") == "x"
    assert strip_ansi(f"{E}]0;a{E}b{BEL}x") == "x"


def test_unicode_untouched() -> None:
    text = "é 😀 👨‍👩‍👧 שלום مرحبا 𝒳"
    assert strip_ansi(text) == text
    assert strip_ansi(f"{E}[1m{text}{E}[0m") == text
    assert has_ansi(text) is False
    assert strip_ansi(f"😀{E}[31m😀") == "😀😀"
    assert strip_ansi(f"e{E}[31ḿ") == "é"


def test_large_inputs() -> None:
    s = "x" * 1_000_000
    assert strip_ansi(s) == s
    assert strip_ansi(f"{E}[31m" * 200_000) == ""


def test_hostile_unterminated_input_is_fast() -> None:
    start = time.monotonic()
    for s in (
        f"{E}]" * 100_000,
        f"{E}[" * 100_000,
        f"{E}[" + "0" * 1_000_000,
        f"{E}]" + "a" * 1_000_000,
        f"{E} " * 100_000,
        C1 * 100_000,
    ):
        assert strip_ansi(s) == s
    assert time.monotonic() - start < 10


@pytest.mark.parametrize("bad", [None, 123, float("nan"), ["a"], {}, b"\x1b[31m", bytearray(b"a")])
def test_wrong_types(bad: Any) -> None:
    with pytest.raises(TypeError):
        strip_ansi(bad)
    with pytest.raises(TypeError):
        has_ansi(bad)


PARITY: list[tuple[str, str]] = [
    (f"{E}[31mred{E}[0m", "red"),
    (f"{E}]8;;http://x{BEL}link{E}]8;;{BEL}", "link"),
    (f"{E}]0;title{E}\\body", "body"),
    (f"{E}]0;unterminated {E}[31mred", f"{E}]0;unterminated red"),
    (f"{E}]0;t{BEL}{E}]unterminated", f"{E}]unterminated"),
    (f"{E}[1;2;3;4;5;6;7;8;9mx", "x"),
    (f"{E}[?1049h{E}[2J{E}[Hhi", "hi"),
    (f"{C1}0m{E}[0m", ""),
    (f"{E}#8{E}={E}>", ""),
    (f"{E}{E}[31mx", f"{E}x"),
    ("plain \x00\x07\x7f text", "plain \x00\x07\x7f text"),
    (f"{E}[31m😀{E}[0ḿ", "😀́"),
]


@pytest.mark.parametrize(("text", "expected"), PARITY)
def test_parity_vectors(text: str, expected: str) -> None:
    assert strip_ansi(text) == expected
    assert has_ansi(text) is (expected != text)
