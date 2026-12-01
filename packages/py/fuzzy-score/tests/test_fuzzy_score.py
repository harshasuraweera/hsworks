# Spec
# score(query, candidate, *, case_sensitive=None) -> Match(score, positions) | None
#   None when query is not a subsequence. Empty query -> Match(0, ()).
#   Smart case by default: case-sensitive only if the query has an uppercase letter.
#   Raises TypeError for non-str query/candidate or non-bool case_sensitive.
# rank(query, candidates, *, case_sensitive=None, limit=None, key=None) -> list[Ranked]
#   Sorted by score desc, then index asc. Non-matches dropped.
#   Raises TypeError for non-iterable candidates, non-str items/key results, bad key;
#   ValueError for a limit that is not a non-negative integer <= 2**53 - 1.
# Same vectors as packages/js/fuzzy-score/test/index.test.ts.
from __future__ import annotations

import dataclasses
import time
from typing import Any

import pytest
from hsworks.fuzzy_score import Match, Ranked, rank, score

VECTORS: list[tuple[str, str, tuple[int, tuple[int, ...]] | None]] = [
    ("abc", "abc", (80, (0, 1, 2))),
    ("abc", "a_b_c", (78, (0, 2, 4))),
    ("fb", "FooBar", (52, (0, 3))),
    ("fb", "foo-bar", (53, (0, 4))),
    ("fb", "xfoobar", (23, (1, 4))),
    ("gp", "get_page", (53, (0, 4))),
    ("ab", "aXXb", (42, (0, 3))),
    ("ab", "ba", None),
    ("A", "a", None),
    ("a", "A", (32, (0,))),
    ("", "xyz", (0, ())),
    ("é", "Café", (7, (3,))),
    ("😀b", "a😀b", (37, (1, 2))),
    ("ab", "abab", (56, (0, 1))),
    ("ab", "a b ab", (55, (0, 2))),
    ("fzf", "fuzzy finder zf", (68, (0, 13, 14))),
    ("abc", "xxaxxbxxc", (30, (2, 5, 8))),
    ("ss", "ß ss", (46, (2, 3))),
    ("i", "İ i", (22, (2,))),
    ("abc", "ab", None),
    ("x", "", None),
    ("", "", (0, ())),
]


@pytest.mark.parametrize(("query", "candidate", "expected"), VECTORS)
def test_vectors(query: str, candidate: str, expected: tuple[int, tuple[int, ...]] | None) -> None:
    result = score(query, candidate)
    if expected is None:
        assert result is None
    else:
        assert result == Match(*expected)


def test_formula() -> None:
    assert score("abc", "abc") == Match(80, (0, 1, 2))
    m = score("b", "a-b")
    assert m is not None and m.score == 16 + 12 - 3 * 2
    m = score("b", "aB")
    assert m is not None and m.score == 16 + 10 - 3
    m = score("z", "aaaaaaaaaaz")
    assert m is not None and m.score == 16 - 15


def test_gap_penalties() -> None:
    m = score("ab", "a.b")
    assert m is not None and m.score == 16 + 16 + 16 + 12 - 5
    m = score("ab", "axxxb")
    assert m is not None and m.score == 16 + 16 + 16 - (5 + 2)


def test_optimal_alignment() -> None:
    assert score("ab", "a b ab") == Match(55, (0, 2))
    m = score("ab", "xaxabx")
    assert m is not None and m.positions == (3, 4)


def test_tie_breaking() -> None:
    m = score("a", "xaxa")
    assert m is not None and m.positions == (1,)
    m = score("a", "ZaZa")
    assert m is not None and m.positions == (1,)


def test_smart_case() -> None:
    assert score("abc", "ABC") is not None
    assert score("Abc", "abc") is None
    assert score("Abc", "Abc") is not None


def test_explicit_case_sensitive() -> None:
    assert score("abc", "ABC", case_sensitive=True) is None
    assert score("ABC", "abc", case_sensitive=False) is not None
    assert score("abc", "abc", case_sensitive=True) is not None


def test_code_point_positions() -> None:
    m = score("c", "😀😀c")
    assert m is not None and m.positions == (2,)
    m = score("😀", "a😀")
    assert m is not None and m.positions == (1,)


def test_match_is_frozen() -> None:
    m = score("a", "a")
    assert m is not None
    with pytest.raises(dataclasses.FrozenInstanceError):
        m.score = 1  # type: ignore[misc]
    assert hash(m) == hash(Match(m.score, m.positions))


def test_score_invalid_input() -> None:
    bad: Any = 1
    with pytest.raises(TypeError):
        score(bad, "a")
    with pytest.raises(TypeError):
        score("a", None)  # type: ignore[arg-type]
    with pytest.raises(TypeError):
        score("a", "a", case_sensitive=bad)
    with pytest.raises(TypeError):
        score(b"a", "a")  # type: ignore[arg-type]


def test_query_length_cap() -> None:
    assert score("a" * 256, "a" * 256) is not None
    assert score("a" * 256, "a" * 10) is None
    with pytest.raises(ValueError):
        score("a" * 257, "a" * 300)
    with pytest.raises(ValueError):
        score("a" * 257, "")
    with pytest.raises(ValueError):
        rank("a" * 257, [])
    assert len(rank("a" * 256, ["a" * 256])) == 1
    assert score("😀" * 256, "😀" * 256) is not None
    with pytest.raises(ValueError):
        score("😀" * 257, "😀")


def test_key_reads_only_instance_attributes() -> None:
    class Plain:
        """doc xyz"""

        @property
        def prop(self) -> str:
            return "xyz"

    class Slotted:
        __slots__ = ("name", "unset")

        def __init__(self) -> None:
            self.name = "xyz"

    class Child(Slotted):
        __slots__ = ()

    class StrSlot:
        __slots__ = "name"

        def __init__(self) -> None:
            self.name = "xyz"

    for key in ("__doc__", "prop", "missing"):
        with pytest.raises(TypeError):
            rank("xyz", [Plain()], key=key)
    assert len(rank("xyz", [Slotted()], key="name")) == 1
    assert len(rank("xyz", [Child()], key="name")) == 1
    assert len(rank("xyz", [StrSlot()], key="name")) == 1
    with pytest.raises(TypeError):
        rank("xyz", [Slotted()], key="unset")
    with pytest.raises(TypeError):
        rank("xyz", [Slotted()], key="__doc__")


def test_score_large_inputs() -> None:
    big = "a" * 100_000
    t = time.monotonic()
    assert score("b", big) is None
    m = score("aaaa", big[:2000])
    assert m is not None and m.positions == (0, 1, 2, 3)
    assert score("ab" * 128, big) is None
    m = score("a" * 50, big[:3000] + "b")
    assert m is not None and len(m.positions) == 50
    assert time.monotonic() - t < 60


FILES = ["src/index.ts", "README.md", "src/IndexParser.ts", "docs/intro.md", "package.json"]


def test_rank_order() -> None:
    r = rank("ind", FILES)
    assert [x.item for x in r] == ["src/index.ts", "src/IndexParser.ts", "docs/intro.md"]
    assert r[0] == Ranked("src/index.ts", 64, (4, 5, 6), 0)
    assert r[1] == Ranked("src/IndexParser.ts", 64, (4, 5, 6), 2)


def test_rank_ties_by_index() -> None:
    assert [x.index for x in rank("a", ["ba", "ca", "da"])] == [0, 1, 2]


def test_rank_no_matches_and_empty() -> None:
    assert rank("zzz", FILES) == []
    assert rank("a", []) == []


def test_rank_empty_query() -> None:
    assert rank("", ["b", "a"]) == [Ranked("b", 0, (), 0), Ranked("a", 0, (), 1)]


def test_rank_limit() -> None:
    assert [x.item for x in rank("a", ["xa", "a", "xxa"], limit=1)] == ["a"]
    assert rank("a", ["a", "a"], limit=0) == []
    assert len(rank("a", ["a"], limit=5)) == 1


def test_rank_accepts_any_iterable() -> None:
    assert [x.item for x in rank("a", (s for s in ["a", "b"]))] == ["a"]


def test_rank_key() -> None:
    items = [{"name": "foo-bar"}, {"name": "xfoobar"}]
    assert [x.index for x in rank("fb", items, key="name")] == [0, 1]
    assert len(rank("fb", items, key=lambda i: i["name"].upper(), case_sensitive=False)) == 2
    assert rank("fb", items, key="name")[0].item is items[0]

    class Obj:
        def __init__(self, name: str) -> None:
            self.name = name

    objs = [Obj("foo-bar"), Obj("xfoobar")]
    assert [x.index for x in rank("fb", objs, key="name")] == [0, 1]


def test_rank_case_sensitive() -> None:
    assert rank("a", ["A"], case_sensitive=True) == []
    assert len(rank("a", ["A"])) == 1


def test_rank_type_errors() -> None:
    bad: Any = 1
    with pytest.raises(TypeError):
        rank(bad, [])
    with pytest.raises(TypeError):
        rank("a", "abc")  # type: ignore[arg-type]
    with pytest.raises(TypeError):
        rank("a", bad)
    with pytest.raises(TypeError):
        rank("a", [1])
    with pytest.raises(TypeError):
        rank("a", [None])
    with pytest.raises(TypeError):
        rank("a", [{"n": 1}], key="n")
    with pytest.raises(TypeError):
        rank("a", [{"n": "a"}], key="missing")
    with pytest.raises(TypeError):
        rank("a", ["a"], key="__len__")
    with pytest.raises(TypeError):
        rank("a", [None], key="n")
    with pytest.raises(TypeError):
        rank("a", [{}], key=lambda _i: 3)  # type: ignore[arg-type,return-value]
    with pytest.raises(TypeError):
        rank("a", ["a"], key=5)  # type: ignore[arg-type]
    with pytest.raises(TypeError):
        rank("a", ["a"], case_sensitive="yes")  # type: ignore[arg-type]


@pytest.mark.parametrize("limit", [-1, 1.5, float("nan"), float("inf"), 2**53, "3", True, 2**80])
def test_rank_bad_limit(limit: Any) -> None:
    with pytest.raises(ValueError):
        rank("a", ["a"], limit=limit)


def test_rank_many_candidates() -> None:
    items = [f"item-{i}-file.ts" for i in range(20_000)]
    t = time.monotonic()
    assert len(rank("if", items, limit=3)) == 3
    assert time.monotonic() - t < 60


def test_readme_examples() -> None:
    assert score("fb", "foo-bar") == Match(53, (0, 4))
    assert score("fb", "xfoobar") == Match(23, (1, 4))
    assert score("ab", "ba") is None
    m = score("abc", "ABC")
    assert m is not None and m.positions == (0, 1, 2)
    assert score("Abc", "abc") is None
    assert score("", "anything") == Match(0, ())
    files = ["src/index.ts", "README.md", "src/IndexParser.ts", "docs/intro.md"]
    assert [(r.item, r.index) for r in rank("ind", files)] == [
        ("src/index.ts", 0),
        ("src/IndexParser.ts", 2),
        ("docs/intro.md", 3),
    ]
    users = [{"name": "Ada Lovelace"}, {"name": "Alan Turing"}]
    assert [r.item["name"] for r in rank("al", users, key="name")] == [
        "Alan Turing",
        "Ada Lovelace",
    ]
    assert [r.item for r in rank("a", ["xa", "a"], limit=1)] == ["a"]
