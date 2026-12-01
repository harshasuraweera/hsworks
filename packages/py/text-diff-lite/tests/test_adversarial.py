"""Adversarial tests: parity vectors, Unicode, hostile input, invariants and wrong types."""

from __future__ import annotations

import time

import pytest
from hsworks.text_diff_lite import (
    Change,
    diff_chars,
    diff_lines,
    diff_words,
    format_unified,
)

COMB = "é"
FAM_G = "\U0001f468‍\U0001f469‍\U0001f467"
FAM_B = "\U0001f468‍\U0001f469‍\U0001f466"
SMILE = "\U0001f600"

# Shared with packages/js/text-diff-lite/test/adversarial.test.ts (same order, same hashes).
PAIRS: list[tuple[str, str]] = [
    ("", ""),
    ("", "a\n"),
    ("a", "a\n"),
    ("a\r\nb", "a\nb"),
    ("a\rb\n", "a\nb\n"),
    (COMB + "x", "éx"),
    (FAM_G + " x", FAM_B + " x"),
    (
        "שלום עולם\n",
        "שלום עולם!\n",
    ),
    ("‮abc", "abc"),
    ("İstanbul\n", "istanbul\n"),
    ("ΑΣ ΑΣΑ\n", "ας ασα\n"),
    ("K\n", "k\n"),
    ("a b c", "a b c"),
    ("a​b", "a b"),
    ("a\x1fb", "a b"),
    ("a﻿b", "ab"),
    ("x y\n", "x\ny\n"),
    ("a  b\t\nc\n", "a b\nc\n"),
    (SMILE + "\n\U0001f643\n", "\U0001f643\n" + SMILE + "\n"),
    ("abc\n" * 5, "abd\n" * 5),
    ("\n\n\n", "\n\n"),
    ("à́", "á̀"),
]
EXPECTED_HASHES: list[int] = [
    2352539911,
    1498834116,
    3895119132,
    978001326,
    3530426674,
    3851277115,
    2994296072,
    3846879401,
    4073015100,
    1063639126,
    4109530554,
    2133001575,
    53520242,
    3742422798,
    2430821498,
    2588949188,
    2327136325,
    2971774758,
    4040531205,
    1957930310,
    4201380032,
    2887652570,
]


def _ser(parts: list[Change]) -> str:
    return "".join(f"{p.type[0]}:{p.value}\x01" for p in parts)


def _hash(s: str) -> int:
    h = 7
    for ch in s:
        h = (h * 31 + ord(ch)) % 4294967296
    return h


def _digest(a: str, b: str) -> int:
    out: list[str] = []
    for ic in (False, True):
        for iw in (False, True):
            out.append(_ser(diff_lines(a, b, ignore_case=ic, ignore_whitespace=iw)))
            out.append(_ser(diff_words(a, b, ignore_case=ic, ignore_whitespace=iw)))
            for ctx in (0, 1, 3):
                out.append(
                    format_unified(
                        a, b, context=ctx, ignore_case=ic, ignore_whitespace=iw, from_file="f"
                    )
                )
    out.append(_ser(diff_chars(a, b)))
    return _hash("\x02".join(out))


class _Rng:
    """Park-Miller generator; identical in the JavaScript suite."""

    def __init__(self, seed: int) -> None:
        self.x = seed

    def below(self, n: int) -> int:
        self.x = (self.x * 48271) % 2147483647
        return self.x % n


_ALPHA = ["a", "b", "B", "\n", "\r\n", " ", "\t", SMILE, "é", COMB, "　", "İ", "‍"]


def _rand_text(r: _Rng) -> str:
    return "".join(_ALPHA[r.below(len(_ALPHA))] for _ in range(r.below(14)))


FUZZ_CASES = 250
FUZZ_EXPECTED = 1149317371


def _fuzz_hash(seed: int, cases: int) -> int:
    r = _Rng(seed)
    h = 0
    for _ in range(cases):
        a = _rand_text(r)
        b = _rand_text(r)
        h = (h * 31 + _digest(a, b)) % 4294967296
    return h


def _lcs(a: list[str], b: list[str]) -> int:
    prev = [0] * (len(b) + 1)
    for x in a:
        cur = [0]
        for j, y in enumerate(b):
            cur.append(prev[j] + 1 if x == y else max(prev[j + 1], cur[j]))
        prev = cur
    return prev[-1]


def test_pairs_non_empty() -> None:
    assert len(PAIRS) > 20
    assert len(EXPECTED_HASHES) == len(PAIRS)


@pytest.mark.parametrize("idx", range(len(PAIRS)))
def test_parity_vectors(idx: int) -> None:
    a, b = PAIRS[idx]
    assert _digest(a, b) == EXPECTED_HASHES[idx]


def test_fuzz_parity_fixed_seed() -> None:
    assert _fuzz_hash(20240601, FUZZ_CASES) == FUZZ_EXPECTED


def test_fuzz_invariants_and_minimality() -> None:
    r = _Rng(777)
    for _ in range(200):
        a = _rand_text(r)
        b = _rand_text(r)
        for fn in (diff_lines, diff_words, diff_chars):
            parts = fn(a, b)
            assert "".join(p.value for p in parts if p.type != "insert") == a
            assert "".join(p.value for p in parts if p.type != "delete") == b
            for p, q in zip(parts, parts[1:]):
                assert p.type != q.type
                assert not (p.type == "insert" and q.type == "delete")
            assert all(p.value for p in parts)
        chars = diff_chars(a, b)
        eq = sum(len(p.value) for p in chars if p.type == "equal")
        assert eq == _lcs(list(a), list(b))


def test_unified_edges() -> None:
    assert format_unified("x\ny\n", "x\ny\n") == ""
    assert format_unified("", "") == ""
    assert format_unified("", "x\n") == "@@ -0,0 +1 @@\n+x\n"
    assert format_unified("x\n", "") == "@@ -1 +0,0 @@\n-x\n"


def test_unicode_not_split() -> None:
    assert diff_chars(SMILE, "\U0001f601") == [
        Change("delete", SMILE),
        Change("insert", "\U0001f601"),
    ]
    # Combining marks are separate code points, per the documented behaviour.
    assert diff_chars(COMB, "e") == [Change("equal", "e"), Change("delete", "́")]
    assert diff_chars(FAM_G, FAM_B) == [
        Change("equal", FAM_G[:-1]),
        Change("delete", FAM_G[-1]),
        Change("insert", FAM_B[-1]),
    ]


def test_crlf_and_lone_cr() -> None:
    assert diff_lines("a\r\nb", "a\nb") == [
        Change("delete", "a\r\n"),
        Change("insert", "a\n"),
        Change("equal", "b"),
    ]
    assert diff_lines("a\rb", "a\rb") == [Change("equal", "a\rb")]
    assert diff_lines("a\rb\n", "a\nb\n")[0].type == "delete"


def test_non_whitespace_look_alikes_are_word_characters() -> None:
    for ch in ("​", "﻿", "᠎", "\x1f", "\x1c"):
        assert diff_words("a" + ch + "b", "a b") == [
            Change("delete", "a" + ch + "b"),
            Change("insert", "a b"),
        ]
    for ch in (" ", " ", "　", "\x0b", "\x85"):
        assert diff_words("a" + ch + "b", "a b", ignore_whitespace=True) == [Change("equal", "a b")]


def test_ignore_flags_carry_b_text() -> None:
    assert diff_lines("Hello  \n", "hello\n", ignore_case=True, ignore_whitespace=True) == [
        Change("equal", "hello\n")
    ]
    assert format_unified("a\n", "A\n", ignore_case=True) == ""


@pytest.mark.parametrize("bad", [None, 1, 1.5, b"a", ["a"], object()])
def test_wrong_input_types(bad: object) -> None:
    for fn in (diff_lines, diff_words, diff_chars, format_unified):
        with pytest.raises(TypeError):
            fn(bad, "a")  # type: ignore[operator]
        with pytest.raises(TypeError):
            fn("a", bad)  # type: ignore[operator]


@pytest.mark.parametrize("bad", [None, 0, 1, "yes", [], 1.0])
def test_wrong_option_types(bad: object) -> None:
    for fn in (diff_lines, diff_words, format_unified):
        with pytest.raises(TypeError):
            fn("a", "b", ignore_case=bad)  # type: ignore[operator]
        with pytest.raises(TypeError):
            fn("a", "b", ignore_whitespace=bad)  # type: ignore[operator]


@pytest.mark.parametrize("bad", [True, 1.5, float("nan"), float("inf"), "1", None])
def test_bad_context_type(bad: object) -> None:
    with pytest.raises(TypeError):
        format_unified("a\n", "b\n", context=bad)  # type: ignore[arg-type]


@pytest.mark.parametrize("bad", [-1, 2**53, 10**30])
def test_bad_context_range(bad: int) -> None:
    with pytest.raises(ValueError):
        format_unified("a\n", "b\n", context=bad)


def test_context_max_safe_ok() -> None:
    out = format_unified("a\nb\n", "a\nc\n", context=2**53 - 1)
    assert out == "@@ -1,2 +1,2 @@\n a\n-b\n+c\n"


def test_bad_file_names() -> None:
    for bad in (1, b"x", ["x"]):
        with pytest.raises(TypeError):
            format_unified("a\n", "b\n", from_file=bad)  # type: ignore[arg-type]
        with pytest.raises(TypeError):
            format_unified("a\n", "b\n", to_file=bad)  # type: ignore[arg-type]
    assert format_unified("a\n", "b\n", to_file="n").startswith("--- a\n+++ n\n")


def test_readme_examples() -> None:
    assert diff_lines("a\nb\nc\n", "a\nc\nd\n") == [
        Change("equal", "a\n"),
        Change("delete", "b\n"),
        Change("equal", "c\n"),
        Change("insert", "d\n"),
    ]
    assert diff_words("the quick  fox", "the slow fox") == [
        Change("equal", "the "),
        Change("delete", "quick  "),
        Change("insert", "slow "),
        Change("equal", "fox"),
    ]
    assert diff_chars("a😀b", "a😁b") == [
        Change("equal", "a"),
        Change("delete", "😀"),
        Change("insert", "😁"),
        Change("equal", "b"),
    ]
    expected = (
        "--- old.txt\n+++ new.txt\n@@ -1,3 +1,3 @@\n a\n-b\n-c\n+B\n+c\n"
        "\\ No newline at end of file\n"
    )
    actual = format_unified("a\nb\nc\n", "a\nB\nc", from_file="old.txt", to_file="new.txt")
    assert actual == expected


def test_large_inputs_linear_time() -> None:
    n = 100_000
    a = "".join(f"line {i}\n" for i in range(n))
    b = a.replace("line 50000\n", "changed\n")
    t = time.perf_counter()
    parts = diff_lines(a, b)
    assert [p.type for p in parts] == ["equal", "delete", "insert", "equal"]
    assert "@@ -49998,7 +49998,7 @@" in format_unified(a, b)
    assert time.perf_counter() - t < 20
    t = time.perf_counter()
    assert diff_chars("ab" * 100_000, "ba" * 100_000) != []
    words = " ".join(["w"] * 200_000)
    assert diff_words(words, words + " z")[-1].type == "insert"
    assert time.perf_counter() - t < 20


def test_large_single_hunk_formats() -> None:
    a = "".join(f"{i}\n" for i in range(200_000))
    b = a.replace("100000\n", "x\n")
    t = time.perf_counter()
    out = format_unified(a, b, context=1_000_000)
    assert out.startswith("@@ -1,200000 +1,200000 @@\n")
    assert time.perf_counter() - t < 30


def test_completely_different_10k_lines() -> None:
    a = "".join(f"a{i}\n" for i in range(10_000))
    b = "".join(f"b{i}\n" for i in range(10_000))
    t = time.perf_counter()
    parts = diff_lines(a, b)
    assert [p.type for p in parts] == ["delete", "insert"]
    format_unified(a, b)
    assert time.perf_counter() - t < 20


def test_dissimilar_with_shared_lines_10k() -> None:
    a = "".join(f"{i % 7}\n" for i in range(1500))
    b = "".join(f"{(i * 3) % 7}\n" for i in range(1500))
    t = time.perf_counter()
    parts = diff_lines(a, b)
    assert "".join(p.value for p in parts if p.type != "insert") == a
    assert "".join(p.value for p in parts if p.type != "delete") == b
    assert time.perf_counter() - t < 60


def test_moderately_dissimilar_inputs_finish() -> None:
    a = "".join(f"a{i}\n" for i in range(600))
    b = "".join(f"b{i}\n" for i in range(600))
    t = time.perf_counter()
    parts = diff_lines(a, b)
    assert [p.type for p in parts] == ["delete", "insert"]
    assert time.perf_counter() - t < 20
