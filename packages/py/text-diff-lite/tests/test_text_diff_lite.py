"""Spec:
diff_lines(a, b, *, ignore_case=False, ignore_whitespace=False) -> list[Change]
diff_words(a, b, *, ignore_case=False, ignore_whitespace=False) -> list[Change]
diff_chars(a, b) -> list[Change]                         (by code point)
format_unified(a, b, *, context=3, from_file=None, to_file=None,
               ignore_case=False, ignore_whitespace=False) -> str
Change(type: 'equal' | 'insert' | 'delete', value: str) is a frozen dataclass; adjacent
same-type parts are merged; deletes come before inserts.
Errors: TypeError for non-str input or wrongly typed option; ValueError for a bad context.
Same vectors as packages/js/text-diff-lite/test/index.test.ts.
"""

from __future__ import annotations

import dataclasses
import random
import time

import pytest
from hsworks.text_diff_lite import (
    Change,
    diff_chars,
    diff_lines,
    diff_words,
    format_unified,
)

T = {"e": "equal", "i": "insert", "d": "delete"}
P = list[tuple[str, str]]


def parts(ps: P) -> list[Change]:
    return [Change(T[t], v) for t, v in ps]


LINE_VECTORS = [
    ("a\nb\nc\n", "a\nc\nd\n", [("e", "a\n"), ("d", "b\n"), ("e", "c\n"), ("i", "d\n")]),
    ("", "", []),
    ("", "x\n", [("i", "x\n")]),
    ("x\n", "", [("d", "x\n")]),
    ("same\n", "same\n", [("e", "same\n")]),
    ("a\r\nb", "a\nb", [("d", "a\r\n"), ("i", "a\n"), ("e", "b")]),
    ("a\r\nb\r\n", "a\r\nc\r\n", [("e", "a\r\n"), ("d", "b\r\n"), ("i", "c\r\n")]),
    ("a\nb", "a\nb\n", [("e", "a\n"), ("d", "b"), ("i", "b\n")]),
    ("a\n\n\nb\n", "a\nb\n", [("e", "a\n"), ("d", "\n\n"), ("e", "b\n")]),
    ("1\n2\n3\n", "x\ny\n", [("d", "1\n2\n3\n"), ("i", "x\ny\n")]),
]

WORD_VECTORS = [
    (
        "the quick  fox",
        "the slow fox",
        [("e", "the "), ("d", "quick  "), ("i", "slow "), ("e", "fox")],
    ),
    ("", "", []),
    ("a", "", [("d", "a")]),
    ("", " a", [("i", " a")]),
    ("one two", "one two", [("e", "one two")]),
    ("a\tb", "a b", [("e", "a"), ("d", "\t"), ("i", " "), ("e", "b")]),
]

CHAR_VECTORS = [
    (
        "kitten",
        "sitting",
        [("d", "k"), ("i", "s"), ("e", "itt"), ("d", "e"), ("i", "i"), ("e", "n"), ("i", "g")],
    ),
    (
        "a\U0001f600b",
        "a\U0001f601b",
        [("e", "a"), ("d", "\U0001f600"), ("i", "\U0001f601"), ("e", "b")],
    ),
    ("\U0001f600", "\U0001f600\U0001f600", [("e", "\U0001f600"), ("i", "\U0001f600")]),
    ("", "é", [("i", "é")]),
    ("abc", "abc", [("e", "abc")]),
    ("abc", "", [("d", "abc")]),
]


def join(ds: list[Change], skip: str) -> str:
    return "".join(p.value for p in ds if p.type != skip)


def check_invariant(a: str, b: str, ds: list[Change]) -> None:
    assert join(ds, "insert") == a
    assert join(ds, "delete") == b
    for i in range(1, len(ds)):
        assert ds[i].type != ds[i - 1].type
    assert all(p.value != "" for p in ds)


@pytest.mark.parametrize(("a", "b", "expected"), LINE_VECTORS)
def test_line_vectors(a: str, b: str, expected: P) -> None:
    assert diff_lines(a, b) == parts(expected)


@pytest.mark.parametrize(("a", "b", "expected"), WORD_VECTORS)
def test_word_vectors(a: str, b: str, expected: P) -> None:
    assert diff_words(a, b) == parts(expected)


@pytest.mark.parametrize(("a", "b", "expected"), CHAR_VECTORS)
def test_char_vectors(a: str, b: str, expected: P) -> None:
    assert diff_chars(a, b) == parts(expected)


def test_invariants_on_vectors() -> None:
    for a, b, _ in LINE_VECTORS:
        check_invariant(a, b, diff_lines(a, b))
    for a, b, _ in WORD_VECTORS:
        check_invariant(a, b, diff_words(a, b))
    for a, b, _ in CHAR_VECTORS:
        check_invariant(a, b, diff_chars(a, b))


def random_text(r: random.Random, alphabet: list[str], n: int) -> str:
    return "".join(r.choice(alphabet) for _ in range(n))


def test_invariants_random() -> None:
    r = random.Random(42)
    alpha = ["a", "b", "c", " ", "\n", "\r\n", "\t", "\U0001f600", "é"]
    for _ in range(150):
        a = random_text(r, alpha, r.randrange(30))
        b = random_text(r, alpha, r.randrange(30))
        check_invariant(a, b, diff_lines(a, b))
        check_invariant(a, b, diff_words(a, b))
        check_invariant(a, b, diff_chars(a, b))


def test_minimal_edit_script() -> None:
    r = random.Random(7)
    for _ in range(60):
        a = random_text(r, ["a", "b", "c"], r.randrange(12))
        b = random_text(r, ["a", "b", "c"], r.randrange(12))
        ds = diff_chars(a, b)
        edits = sum(len(p.value) for p in ds if p.type != "equal")
        lcs = sum(len(p.value) for p in ds if p.type == "equal")
        assert edits == len(a) + len(b) - 2 * lcs
        dp = [[0] * (len(b) + 1) for _ in range(len(a) + 1)]
        for i in range(1, len(a) + 1):
            for j in range(1, len(b) + 1):
                dp[i][j] = (
                    dp[i - 1][j - 1] + 1
                    if a[i - 1] == b[j - 1]
                    else max(dp[i - 1][j], dp[i][j - 1])
                )
        assert lcs == dp[len(a)][len(b)]


def test_change_is_frozen() -> None:
    c = Change("equal", "a")
    with pytest.raises(dataclasses.FrozenInstanceError):
        c.value = "b"  # type: ignore[misc]


def test_options() -> None:
    assert diff_lines("Hello\nWorld\n", "hello\nworld\n", ignore_case=True) == parts(
        [("e", "hello\nworld\n")]
    )
    assert diff_lines("Hello\n", "hello\n") == parts([("d", "Hello\n"), ("i", "hello\n")])
    assert diff_lines("a  b\nc\n", "a b\r\nc\n", ignore_whitespace=True) == parts(
        [("e", "a b\r\nc\n")]
    )
    assert diff_lines("  a\n", "a  \n", ignore_whitespace=True) == parts([("e", "a  \n")])
    assert diff_lines("a b\n", "ab\n", ignore_whitespace=True) == parts(
        [("d", "a b\n"), ("i", "ab\n")]
    )
    assert diff_words("a  b", "a b", ignore_whitespace=True) == parts([("e", "a b")])
    assert diff_words("Foo bar", "foo BAR", ignore_case=True) == parts([("e", "foo BAR")])
    assert diff_words("a b", "a b", ignore_whitespace=True) == parts([("e", "a b")])
    assert diff_lines("a", "a", ignore_case=False, ignore_whitespace=False) == parts([("e", "a")])


def numbered(n: int) -> str:
    return "".join(f"l{i + 1}\n" for i in range(n))


A20 = numbered(20)
B20 = A20.replace("l10\n", "X\n").replace("l15\n", "Y\n")


def test_unified_basics() -> None:
    assert format_unified("a\n", "a\n") == ""
    assert format_unified("", "") == ""
    assert (
        format_unified("a\nb\nc\n", "a\nB\nc", from_file="x", to_file="y")
        == "--- x\n+++ y\n@@ -1,3 +1,3 @@\n a\n-b\n-c\n+B\n+c\n\\ No newline at end of file\n"
    )
    assert format_unified("a\n", "b\n", from_file="x") == "--- x\n+++ b\n@@ -1 +1 @@\n-a\n+b\n"
    assert format_unified("a\n", "b\n", to_file="y") == "--- a\n+++ y\n@@ -1 +1 @@\n-a\n+b\n"


def test_unified_empty_ranges() -> None:
    assert format_unified("", "x\n") == "@@ -0,0 +1 @@\n+x\n"
    assert format_unified("x\n", "") == "@@ -1 +0,0 @@\n-x\n"
    assert format_unified("a\n", "a\nb\n", context=0) == "@@ -1,0 +2 @@\n+b\n"


def test_unified_hunks() -> None:
    assert format_unified(A20, B20, context=1) == (
        "@@ -9,3 +9,3 @@\n l9\n-l10\n+X\n l11\n@@ -14,3 +14,3 @@\n l14\n-l15\n+Y\n l16\n"
    )
    assert format_unified(A20, B20, context=0) == (
        "@@ -10 +10 @@\n-l10\n+X\n@@ -15 +15 @@\n-l15\n+Y\n"
    )
    merged = format_unified(A20, B20)
    assert merged.startswith("@@ -7,12 +7,12 @@\n")
    assert merged.count("\n@@") == 0


def test_unified_crlf_and_ignore() -> None:
    assert (
        format_unified("a\r\nb", "c\r\nb")
        == "@@ -1,2 +1,2 @@\n-a\r\n+c\r\n b\n\\ No newline at end of file\n"
    )
    assert format_unified("A\n", "a\n", ignore_case=True) == ""
    assert format_unified("a  b\n", "a b\n", ignore_whitespace=True) == ""


def test_readme_examples() -> None:
    assert diff_lines("a\nb\nc\n", "a\nc\nd\n") == parts(
        [("e", "a\n"), ("d", "b\n"), ("e", "c\n"), ("i", "d\n")]
    )
    assert diff_words("the quick  fox", "the slow fox") == parts(
        [("e", "the "), ("d", "quick  "), ("i", "slow "), ("e", "fox")]
    )
    assert diff_chars("a\U0001f600b", "a\U0001f601b") == parts(
        [("e", "a"), ("d", "\U0001f600"), ("i", "\U0001f601"), ("e", "b")]
    )
    assert (
        format_unified("a\nb\nc\n", "a\nB\nc", from_file="old.txt", to_file="new.txt")
        == "--- old.txt\n+++ new.txt\n@@ -1,3 +1,3 @@\n a\n-b\n-c\n+B\n+c\n"
        "\\ No newline at end of file\n"
    )


@pytest.mark.parametrize("bad", [None, 1, b"a", [], {}, True])
def test_non_string_inputs(bad: object) -> None:
    for fn in (diff_lines, diff_words, diff_chars, format_unified):
        with pytest.raises(TypeError):
            fn(bad, "a")  # type: ignore[operator]
        with pytest.raises(TypeError):
            fn("a", bad)  # type: ignore[operator]


def test_bad_options() -> None:
    with pytest.raises(TypeError):
        diff_lines("a", "b", ignore_case=1)  # type: ignore[arg-type]
    with pytest.raises(TypeError):
        diff_words("a", "b", ignore_whitespace=None)  # type: ignore[arg-type]
    with pytest.raises(ValueError):
        format_unified("a", "b", context=-1)
    with pytest.raises(ValueError):
        format_unified("a", "b", context=2**53)
    with pytest.raises(TypeError):
        format_unified("a", "b", context=1.5)  # type: ignore[arg-type]
    with pytest.raises(TypeError):
        format_unified("a", "b", context=True)
    with pytest.raises(TypeError):
        format_unified("a", "b", from_file=1)  # type: ignore[arg-type]
    with pytest.raises(TypeError):
        format_unified("a", "b", to_file=b"x")  # type: ignore[arg-type]


def test_performance_10k_lines() -> None:
    lines = [f"line {i}\n" for i in range(10000)]
    changed = lines[:]
    changed[100] = "changed\n"
    del changed[5000]
    changed.insert(7000, "new\n")
    a, b = "".join(lines), "".join(changed)
    start = time.time()
    ds = diff_lines(a, b)
    format_unified(a, b)
    assert time.time() - start < 10
    check_invariant(a, b, ds)
    assert len([p for p in ds if p.type != "equal"]) == 4

    spread = ["".join(f"edited {i}\n" if i % 250 == 0 else line for i, line in enumerate(lines))]
    check_invariant(a, spread[0], diff_lines(a, spread[0]))


def test_large_inputs() -> None:
    big = "x" * 200000
    start = time.time()
    ds = diff_chars(big, big[:100000] + "y" + big[100000:])
    assert len(ds) == 3
    assert len(diff_words(" \t" * 100000, "a" * 100000)) == 2
    r = random.Random(1)
    diff_chars(random_text(r, ["a", "b", "c"], 300), random_text(r, ["a", "b", "c"], 300))
    assert time.time() - start < 20
