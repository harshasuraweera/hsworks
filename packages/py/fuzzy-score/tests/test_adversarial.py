"""Adversarial tests: parity vectors, optimality oracle, Unicode, hostile input and wrong types."""

from __future__ import annotations

import time
from itertools import combinations
from typing import Any

import pytest
from hsworks.fuzzy_score import Match, rank, score

COMB = "é"
FAM = "\U0001f468‍\U0001f469‍\U0001f467"
SMILE = "\U0001f600"

# Shared with packages/js/fuzzy-score/test/adversarial.test.ts (same order, same expected results).
# (query, candidate, case_sensitive)
VECTORS: list[tuple[str, str, bool | None]] = [
    ("", "", None),
    ("", "abc", None),
    ("a", "", None),
    ("abc", "ab", None),
    ("fb", "foo-bar", None),
    ("fb", "xfoobar", None),
    ("ab", "ba", None),
    ("abc", "ABC", None),
    ("Abc", "abc", None),
    ("Abc", "abc", False),
    ("abc", "ABC", True),
    ("fB", "fooBar", None),
    ("fb", "fooBar", None),
    ("aaa", "aaaaaa", None),
    ("aaa", "a_a_a", None),
    ("ab", "a" + "x" * 30 + "b", None),
    ("ab", "x" * 30 + "ab", None),
    ("abcd", "a-b-c-d", None),
    ("abcd", "abxcxxdxxx", None),
    ("e", COMB, None),
    ("́", COMB, None),
    ("é", COMB, None),
    ("e", "é", None),
    ("x", SMILE + "x", None),
    ("sx", SMILE + "s" + SMILE + "x", None),
    ("a", FAM + "a", None),
    ("fa", FAM + "fa", None),
    ("i", "İ", None),
    ("İ", "i", None),
    ("İ", "İ", None),
    ("ss", "ß", None),
    ("ß", "SS", None),
    ("σ", "Σ", None),
    ("ς", "Σ", None),
    ("Σ", "ς", None),
    ("ǅ", "ǆ", None),
    ("ǆ", "ǅ", None),
    ("של", "שלום", None),
    ("a", "‮a", None),
    ("ab", "a\x00b", None),
    ("ab", "a​b", None),
    ("a b", "a b", None),
    ("a b", "a  b", None),
    ("/", "a/b", None),
    ("ab", "aXb", True),
    ("AB", "aXb", False),
    ("ab", "xAxBx", None),
    ("ab", "xAxBx", True),
    ("ab", "a b", None),
    ("kk", "KK", None),
    ("kk", "KK", None),
]
EXPECTED: list[str] = [
    "0|",
    "0|",
    "null",
    "null",
    "53|0,4",
    "23|1,4",
    "null",
    "80|0,1,2",
    "null",
    "80|0,1,2",
    "null",
    "52|0,3",
    "52|0,3",
    "80|0,1,2",
    "78|0,2,4",
    "14|0,31",
    "25|30,31",
    "101|0,2,4,6",
    "77|0,1,3,6",
    "32|0",
    "13|1",
    "null",
    "null",
    "13|1",
    "24|1,3",
    "1|5",
    "25|5,6",
    "null",
    "null",
    "32|0",
    "null",
    "null",
    "32|0",
    "null",
    "null",
    "null",
    "32|0",
    "56|0,1",
    "13|1",
    "43|0,2",
    "43|0,2",
    "92|0,1,2",
    "91|0,2,3",
    "13|1",
    "43|0,2",
    "43|0,2",
    "44|1,3",
    "null",
    "43|0,2",
    "56|0,1",
    "56|0,1",
]

_ALPHA = ["a", "b", "A", "B", " ", "-", "_", "/", ".", ":", SMILE, "é", "́", "İ"]
_ALPHA += ["ß", "Σ", "σ", "ς", "ǅ", "ǆ", "x"]
FUZZ_EXPECTED = 1127696834


class _Rng:
    """Park-Miller generator; identical in the JavaScript suite."""

    def __init__(self, seed: int) -> None:
        self.x = seed

    def below(self, n: int) -> int:
        self.x = (self.x * 48271) % 2147483647
        return self.x % n


def _hash(s: str) -> int:
    h = 7
    for ch in s:
        h = (h * 31 + ord(ch)) % 4294967296
    return h


def _fmt(m: Match | None) -> str:
    return "null" if m is None else f"{m.score}|{','.join(map(str, m.positions))}"


def _text(r: _Rng, hi: int) -> str:
    return "".join(_ALPHA[r.below(len(_ALPHA))] for _ in range(r.below(hi)))


def _fuzz_hash(seed: int, cases: int) -> int:
    r = _Rng(seed)
    h = 0
    for _ in range(cases):
        q = _text(r, 5)
        c = _text(r, 14)
        for cs in (None, True, False):
            h = (h * 31 + _hash(_fmt(score(q, c, case_sensitive=cs)))) % 4294967296
        items = [_text(r, 8) for _ in range(6)]
        res = rank(q, items)
        h = (h * 31 + _hash(";".join(f"{x.index}:{x.score}" for x in res))) % 4294967296
    return h


def _upper(c: str) -> bool:
    return c.lower() != c


def _lower(c: str) -> bool:
    return c.upper() != c and c.lower() == c


def _formula(cand: list[str], pos: tuple[int, ...]) -> int:
    total = -min(3 * pos[0], 15)
    for k, j in enumerate(pos):
        bonus = 0
        if j == 0:
            bonus = 16
        elif cand[j - 1] in " -_/.:":
            bonus = 12
        elif _upper(cand[j]) and _lower(cand[j - 1]):
            bonus = 10
        total += 16 + bonus
        if k > 0:
            gap = j - pos[k - 1] - 1
            total += 8 if gap == 0 else -(5 + gap - 1)
    return total


def _brute(q: str, c: str, sensitive: bool | None) -> tuple[int, ...] | None:
    if sensitive is None:
        sensitive = any(_upper(ch) for ch in q)
    cl = list(c)
    qf = list(q) if sensitive else [x.lower() for x in q]
    cf = cl if sensitive else [x.lower() for x in cl]
    best: int | None = None
    for pos in combinations(range(len(cl)), len(q)):
        if all(cf[j] == qf[k] for k, j in enumerate(pos)):
            s = _formula(cl, pos)
            if best is None or s > best:
                best = s
    return None if best is None else (best,)


def test_vectors_non_empty() -> None:
    assert len(VECTORS) > 40
    assert len(EXPECTED) == len(VECTORS)


@pytest.mark.parametrize("idx", range(len(VECTORS)))
def test_parity_vectors(idx: int) -> None:
    q, c, cs = VECTORS[idx]
    assert _fmt(score(q, c, case_sensitive=cs)) == EXPECTED[idx]


def test_fuzz_parity_fixed_seed() -> None:
    assert _fuzz_hash(31337, 400) == FUZZ_EXPECTED


def test_alignment_is_optimal_against_brute_force() -> None:
    r = _Rng(99)
    small = ["a", "b", "A", "B", " ", "-", "_", ".", "é", "x"]
    checked = 0
    for _ in range(400):
        q = "".join(small[r.below(len(small))] for _ in range(1 + r.below(4)))
        c = "".join(small[r.below(len(small))] for _ in range(r.below(10)))
        for cs in (None, True, False):
            expected = _brute(q, c, cs)
            got = score(q, c, case_sensitive=cs)
            if expected is None:
                assert got is None, (q, c, cs)
            else:
                assert got is not None, (q, c, cs)
                assert got.score == expected[0], (q, c, cs, got)
                assert _formula(list(c), got.positions) == got.score
                assert list(got.positions) == sorted(set(got.positions))
                checked += 1
    assert checked > 100


def test_readme_examples() -> None:
    assert score("fb", "foo-bar") == Match(53, (0, 4))
    assert score("fb", "xfoobar") == Match(23, (1, 4))
    assert score("ab", "ba") is None
    assert score("abc", "ABC") is not None
    assert score("Abc", "abc") is None
    assert score("", "anything") == Match(0, ())
    files = ["src/index.ts", "README.md", "src/IndexParser.ts", "docs/intro.md"]
    assert [r.item for r in rank("ind", files)] == [
        "src/index.ts",
        "src/IndexParser.ts",
        "docs/intro.md",
    ]
    users = [{"name": "Ada Lovelace"}, {"name": "Alan Turing"}]
    assert [r.item["name"] for r in rank("al", users, key="name")] == [
        "Alan Turing",
        "Ada Lovelace",
    ]
    assert [r.item for r in rank("a", ["xa", "a"], limit=1)] == ["a"]


def test_ranking_is_deterministic_and_stable() -> None:
    items = ["abc"] * 50 + ["xabc"] * 50 + ["a-b-c"] * 50
    first = rank("abc", items)
    assert first == rank("abc", items)
    assert [r.index for r in first if r.score == first[0].score] == list(range(50))
    for a, b in zip(first, first[1:]):
        assert (a.score, -a.index) >= (b.score, -b.index)
    assert [r.index for r in rank("abc", items, limit=3)] == [0, 1, 2]
    assert rank("abc", items, limit=0) == []
    assert [r.index for r in rank("abc", list(reversed(items)), limit=1)] == [100]


def test_positions_are_code_points() -> None:
    assert score("sx", SMILE + "s" + SMILE + "x").positions == (1, 3)  # type: ignore[union-attr]
    m = score("x", SMILE + "x")
    assert m is not None and m.positions == (1,)
    m = score("a", FAM + "a")
    assert m is not None and m.positions == (5,)
    m = score("́", COMB)
    assert m is not None and m.positions == (1,)


def test_case_folding_specials() -> None:
    assert score("i", "İ") is None
    assert score("kk", "KK") is not None
    assert score("σ", "Σ") is not None
    assert score("ς", "Σ") is None


def test_wrong_types() -> None:
    for bad in (None, 1, 1.5, b"a", ["a"], object()):
        with pytest.raises(TypeError):
            score(bad, "a")  # type: ignore[arg-type]
        with pytest.raises(TypeError):
            score("a", bad)  # type: ignore[arg-type]
        with pytest.raises(TypeError):
            rank(bad, ["a"])  # type: ignore[arg-type]
    for bad in (0, 1, "yes", [], 1.0):
        with pytest.raises(TypeError):
            score("a", "a", case_sensitive=bad)  # type: ignore[arg-type]
        with pytest.raises(TypeError):
            rank("a", ["a"], case_sensitive=bad)  # type: ignore[arg-type]
    for bad in ("abc", b"abc", 5, None, 1.5):
        with pytest.raises(TypeError):
            rank("a", bad)  # type: ignore[arg-type]
    for bad in (None, 1, b"a", ["a"], {"a": 1}):
        with pytest.raises(TypeError):
            rank("a", [bad])
    with pytest.raises(TypeError):
        rank("a", ["a"], key=5)  # type: ignore[arg-type]
    with pytest.raises(TypeError):
        rank("a", ["a"], key=True)  # type: ignore[arg-type]


@pytest.mark.parametrize("bad", [-1, 1.5, True, False, "1", 2**53, float("nan"), float("inf")])
def test_bad_limit(bad: Any) -> None:
    with pytest.raises(ValueError):
        rank("a", ["a"], limit=bad)


def test_limit_max_safe_and_empty_inputs() -> None:
    assert [r.index for r in rank("a", ["a", "ba"], limit=2**53 - 1)] == [0, 1]
    assert rank("a", []) == []
    assert [r.score for r in rank("", ["x", "y"])] == [0, 0]
    assert rank("a", iter(["a"]))[0].index == 0


def test_key_failures() -> None:
    with pytest.raises(TypeError):
        rank("a", [{"name": None}], key="name")
    with pytest.raises(TypeError):
        rank("a", [{"nope": "a"}], key="name")
    with pytest.raises(TypeError):
        rank("a", [{"name": 5}], key="name")
    with pytest.raises(TypeError):
        rank("a", [1], key=lambda x: x)
    assert [r.index for r in rank("a", [{"n": "a"}], key=lambda x: x["n"])] == [0]


# `key` reads only instance attributes (never inherited ones such as __doc__).
def test_key_does_not_read_inherited_attributes() -> None:
    class Item:
        """doc text xyz"""

    with pytest.raises(TypeError):
        rank("xyz", [Item()], key="__doc__")


def test_large_inputs() -> None:
    t = time.perf_counter()
    assert score("a" * 40, "a" * 4000 + "b") is not None
    assert score("z", "a" * 1_000_000) is None
    assert score("ab", "a" * 500_000) is None
    big = score("ab", "a" + "x" * 300_000 + "b")
    assert big is not None and big.positions == (0, 300_001)
    assert score("a" * 256, "ab" * 1500) is not None
    assert time.perf_counter() - t < 60


def test_many_candidates() -> None:
    items = [f"src/module{i}/file_{i % 97}.ts" for i in range(20_000)]
    t = time.perf_counter()
    res = rank("mf9", items, limit=5)
    assert len(res) == 5
    keys = [(-r.score, r.index) for r in res]
    assert keys == sorted(keys)
    assert time.perf_counter() - t < 60
