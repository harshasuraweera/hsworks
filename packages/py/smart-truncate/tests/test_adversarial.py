# Adversarial tests for smart_truncate. Parity vectors mirror
# packages/js/smart-truncate/test/adversarial.test.ts and must stay identical.
from __future__ import annotations

import itertools
from typing import Any

import pytest
from hsworks.smart_truncate import truncate


def test_readme_examples() -> None:
    assert truncate("The quick brown fox jumps", 15) == "The quick…"
    assert truncate("The quick brown fox", 12, ellipsis="...") == "The quick..."
    assert truncate("The quick brown fox", 9, position="start") == "…fox"
    assert truncate("The quick brown fox jumps over", 20, position="middle") == "The quick…over"
    assert truncate("The quick brown", 12, word_boundary=False) == "The quick b…"


def test_max_length_zero_and_one() -> None:
    assert truncate("abc", 0) == ""
    assert truncate("", 0) == ""
    assert truncate("abc", 1) == "…"
    assert truncate("abc", 1, ellipsis="...") == "."
    assert truncate("abc", 0, ellipsis="") == ""
    assert truncate("abc", 1, ellipsis="") == "a"


def test_exact_fit_is_unchanged() -> None:
    assert truncate("abc", 3) == "abc"
    assert truncate("abc", 4) == "abc"
    assert truncate("abc", 2, word_boundary=False) == "a…"


def test_ellipsis_longer_than_limit() -> None:
    assert truncate("abcdef", 2, ellipsis="....") == ".."
    assert truncate("abcdef", 3, ellipsis="...") == "..."
    assert truncate("abcdef", 2, ellipsis="😀😀😀") == "😀😀"


def test_empty_ellipsis() -> None:
    assert truncate("hello world", 8, ellipsis="") == "hello"
    assert truncate("hello world", 8, ellipsis="", position="start") == "world"
    assert truncate("hello world", 6, ellipsis="", position="middle") == "helrld"


def test_trailing_punctuation_dropped() -> None:
    assert truncate("Hello, world foo", 9) == "Hello…"
    assert truncate("Hello...   world foo", 12) == "Hello…"
    assert truncate("...... foo", 4) == "…"


def test_hard_cut_without_boundary() -> None:
    assert truncate("supercalifragilistic", 8) == "superca…"
    assert truncate("   hello world", 8) == "   hell…"


def test_invariants_for_all_short_strings() -> None:
    alphabet = ["a", " ", ".", "😀"]
    strings = [""]
    for n in range(1, 5):
        strings.extend("".join(p) for p in itertools.product(alphabet, repeat=n))
    for s in strings:
        for mx in range(6):
            for position in ("end", "start", "middle"):
                for wb in (True, False):
                    for ell in ("…", "", ".."):
                        out = truncate(s, mx, position=position, word_boundary=wb, ellipsis=ell)
                        assert len(out) <= mx
                        if len(s) <= mx:
                            assert out == s
                        if len(s) > mx and len(ell) < mx:
                            if position == "end":
                                assert out.endswith(ell)
                                assert s.startswith(out[: len(out) - len(ell)])
                            elif position == "start":
                                assert out.startswith(ell)
                                assert s.endswith(out[len(ell) :])


def test_code_points_and_astral_characters() -> None:
    assert truncate("😀😀😀😀", 3, ellipsis="", word_boundary=False) == "😀😀😀"
    assert truncate("😀😀😀😀", 3, word_boundary=False) == "😀😀…"
    assert truncate("😀😀😀😀", 3, word_boundary=False, position="start") == "…😀😀"
    assert truncate("abcdef", 3, ellipsis="😀") == "ab😀"
    assert truncate("😀😀😀", 3) == "😀😀😀"


def test_combining_marks_and_zwj_count_as_code_points() -> None:
    assert truncate("ééé", 3, word_boundary=False, ellipsis="") == "ée"
    assert truncate("👨‍👩‍👧", 4, word_boundary=False, ellipsis="") == "👨‍👩‍"


def test_rtl_and_exotic_whitespace() -> None:
    assert truncate("שלום עולם טוב", 10) == "שלום עולם…"
    assert truncate("日本　語テスト", 5) == "日本…"
    assert truncate("aaa bbbb cc", 7) == "aaa…"
    assert truncate("a​b cde", 3, word_boundary=False) == "a​…"
    assert truncate("你好。 世界和平", 5) == "你好…"


def test_large_inputs() -> None:
    text = "word " * 200_000
    out = truncate(text, 100)
    assert len(out) <= 100
    assert out.endswith("…")
    assert truncate(text, 2**53) == text
    assert len(truncate(text, 1000, position="middle")) <= 1000
    assert truncate("x" * 1_000_000, 10) == "xxxxxxxxx…"


@pytest.mark.parametrize("bad", [None, 123, ["a"], {}, b"abc"])
def test_text_must_be_str(bad: Any) -> None:
    with pytest.raises(TypeError):
        truncate(bad, 5)


@pytest.mark.parametrize("bad", [None, 1, ["x"], b"."])
def test_ellipsis_must_be_str(bad: Any) -> None:
    with pytest.raises(TypeError):
        truncate("abc", 1, ellipsis=bad)


@pytest.mark.parametrize(
    "bad", [-1, 1.5, float("nan"), float("inf"), -float("inf"), "5", None, True, {}, -0.5]
)
def test_invalid_max_length(bad: Any) -> None:
    with pytest.raises(ValueError):
        truncate("abc", bad)


@pytest.mark.parametrize("bad", ["END", "center", "", None, 1])
def test_invalid_position(bad: Any) -> None:
    with pytest.raises(ValueError):
        truncate("abc", 1, position=bad)


PARITY: list[tuple[str, int, str, bool, str, str]] = [
    ("The quick brown fox", 10, "middle", True, "…", "The…fox"),
    ("The quick brown fox", 10, "start", True, "...", "...fox"),
    ("a b c d e f g", 6, "end", True, "…", "a b c…"),
    ("a b c d e f g", 6, "middle", False, "--", "a -- g"),
    ("😀 😀 😀 😀", 5, "middle", True, "…", "😀…😀"),
    ("  lead and trail  ", 9, "end", True, "…", "  lead…"),
    ("one,two;three", 8, "end", False, "…", "one,two…"),
    ("שלום עולם טוב", 8, "start", True, "…", "…טוב"),
    ("x\ty\nz w", 4, "end", True, "", "x\ty"),
]


@pytest.mark.parametrize(("text", "mx", "position", "wb", "ell", "expected"), PARITY)
def test_parity_vectors(
    text: str, mx: int, position: str, wb: bool, ell: str, expected: str
) -> None:
    assert truncate(text, mx, position=position, word_boundary=wb, ellipsis=ell) == expected
