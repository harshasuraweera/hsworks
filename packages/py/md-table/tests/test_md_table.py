# Spec: md_table(header, rows, *, align=None) -> str and display_width(text) -> int
# Same vectors as packages/js/md-table/test/index.test.ts.
from __future__ import annotations

from typing import Any

import pytest
from hsworks.md_table import display_width, md_table

TABLE_VECTORS: list[tuple[str, list[str], list[list[Any]], list[str] | None, str]] = [
    (
        "plain",
        ["Name", "Qty"],
        [["apple", 3], ["kiwi", 12]],
        None,
        "| Name  | Qty |\n| ----- | --- |\n| apple | 3   |\n| kiwi  | 12  |",
    ),
    (
        "left and right",
        ["Name", "Qty"],
        [["apple", 3], ["kiwi", 12]],
        ["left", "right"],
        "| Name  | Qty |\n| :---- | --: |\n| apple |   3 |\n| kiwi  |  12 |",
    ),
    (
        "center",
        ["A"],
        [["x"], ["abcd"]],
        ["center"],
        "|  A   |\n| :--: |\n|  x   |\n| abcd |",
    ),
    (
        "wide",
        ["名前", "n"],
        [["日本語", "1"]],
        None,
        "| 名前   | n   |\n| ------ | --- |\n| 日本語 | 1   |",
    ),
    ("pipe", ["h"], [["a|b"]], None, "| h    |\n| ---- |\n| a\\|b |"),
    ("null cell", ["a", "b"], [[None, "x"]], None, "| a   | b   |\n| --- | --- |\n|     | x   |"),
    ("short row", ["a", "b"], [["x"]], None, "| a   | b   |\n| --- | --- |\n| x   |     |"),
    ("no rows", ["a", "b"], [], None, "| a   | b   |\n| --- | --- |"),
    ("line feed", ["h"], [["a\nb"]], None, "| h      |\n| ------ |\n| a<br>b |"),
    (
        "crlf and cr",
        ["h"],
        [["a\r\nb\rc"]],
        None,
        "| h           |\n| ----------- |\n| a<br>b<br>c |",
    ),
    (
        "backslash pipe",
        ["h"],
        [["a\\|b"]],
        None,
        "| h      |\n| ------ |\n| a\\\\\\|b |",
    ),
    ("trim", ["h"], [["  pad  "]], None, "| h   |\n| --- |\n| pad |"),
    ("tab", ["h"], [["a\tb"]], None, "| h   |\n| --- |\n| a b |"),
    ("control chars", ["h"], [["a\x00b\x7fc\x1b"]], None, "| h   |\n| --- |\n| abc |"),
    (
        "booleans and big ints",
        ["h"],
        [[True], [False], [-0], [2**53 - 1]],
        None,
        "| h                |\n| ---------------- |\n"
        "| true             |\n| false            |\n| 0                |\n| 9007199254740991 |",
    ),
    (
        "center and right header",
        ["abcdef", "x"],
        [["a", "b"]],
        ["center", "right"],
        "| abcdef |   x |\n| :----: | --: |\n|   a    |   b |",
    ),
    (
        "emoji and combining",
        ["h"],
        [["😀"], ["é"]],
        None,
        "| h   |\n| --- |\n| 😀  |\n| é   |",
    ),
    ("other chars untouched", ["h"], [["<*>"]], None, "| h   |\n| --- |\n| <*> |"),
    (
        "double backslash pipe",
        ["h"],
        [["\\\\|"]],
        None,
        "| h     |\n| ----- |\n| \\\\\\\\| |",
    ),
]

WIDTH_VECTORS = [
    ("a日", 3),
    ("Ａ", 2),
    ("😀", 2),
    ("한", 2),
    ("é", 1),
    ("é", 1),
    ("‍", 0),
    ("ｱ", 1),
    ("", 0),
    ("日本a", 5),
    ("️", 0),
    ("\U000e0100", 0),
    ("🇯🇵", 2),
    ("👨‍👩", 4),
    ("שלום", 4),
    ("\ud800", 1),
    ("a\ud800b", 3),
    ("\U00030000", 2),
    ("\U00040000", 1),
    ("ÿ̀", 1),
]


@pytest.mark.parametrize(
    ("name", "header", "rows", "align", "expected"),
    TABLE_VECTORS,
    ids=[v[0] for v in TABLE_VECTORS],
)
def test_table_vectors(
    name: str, header: list[str], rows: list[list[Any]], align: list[str] | None, expected: str
) -> None:
    assert md_table(header, rows, align=align) == expected


def test_readme_examples() -> None:
    assert md_table(["Name", "Qty"], [["apple", 3], ["kiwi", 12]], align=["left", "right"]) == (
        "| Name  | Qty |\n| :---- | --: |\n| apple |   3 |\n| kiwi  |  12 |"
    )
    assert md_table(["名前", "n"], [["日本語", "1"]]) == (
        "| 名前   | n   |\n| ------ | --- |\n| 日本語 | 1   |"
    )
    assert display_width("日本a") == 5
    assert md_table(["h"], [["a|b\nc"]]) == "| h         |\n| --------- |\n| a\\|b<br>c |"


@pytest.mark.parametrize(("text", "expected"), WIDTH_VECTORS)
def test_display_width(text: str, expected: int) -> None:
    assert display_width(text) == expected


def test_display_width_rejects_non_strings() -> None:
    with pytest.raises(TypeError):
        display_width(1)  # type: ignore[arg-type]


def test_missing_align_entries_mean_none() -> None:
    assert md_table(["a", "b"], [], align=["right"]) == "|   a | b   |\n| --: | --- |"


def test_empty_align_and_tuple_inputs() -> None:
    assert md_table(("a",), (), align=()) == "| a   |\n| --- |"
    assert md_table(["a"], iter([("x",)])) == "| a   |\n| --- |\n| x   |"


def test_large_table() -> None:
    header = [f"c{i}" for i in range(20)]
    rows = [[r * c for c in range(20)] for r in range(10000)]
    assert len(md_table(header, rows).split("\n")) == 10002


def test_type_errors() -> None:
    bad: list[Any] = [
        lambda: md_table("x", []),
        lambda: md_table(b"x", []),
        lambda: md_table(["a"], 5),
        lambda: md_table(["a"], "x"),
        lambda: md_table([1], []),
        lambda: md_table(["a"], ["x"]),
        lambda: md_table(["a"], [5]),
        lambda: md_table(["a"], [[1.5]]),
        lambda: md_table(["a"], [[float("nan")]]),
        lambda: md_table(["a"], [[float("inf")]]),
        lambda: md_table(["a"], [[{}]]),
        lambda: md_table(["a"], [[b"x"]]),
        lambda: md_table(["a"], [[1 + 2j]]),
        lambda: md_table(["a"], [], align="left"),
        lambda: md_table(["a"], [], align=5),
        lambda: md_table(["a"], [], align=[1]),
    ]
    for fn in bad:
        with pytest.raises(TypeError):
            fn()


def test_type_error_messages() -> None:
    with pytest.raises(TypeError, match="header cell 0"):
        md_table([1], [])  # type: ignore[list-item]
    with pytest.raises(TypeError, match="row 0, column 0"):
        md_table(["a"], [[1.5]])  # type: ignore[list-item]
    with pytest.raises(TypeError, match="align entry 0"):
        md_table(["a"], [], align=[1])  # type: ignore[list-item]


def test_value_errors() -> None:
    bad: list[Any] = [
        lambda: md_table([], []),
        lambda: md_table(["a", "b"], [["1", "2", "3"]]),
        lambda: md_table(["a"], [["1"], ["1", "2"]]),
        lambda: md_table(["a"], [], align=["left", "right"]),
        lambda: md_table(["a"], [], align=["middle"]),
        lambda: md_table(["a"], [[2**53]]),
        lambda: md_table(["a"], [[-(2**53)]]),
        lambda: md_table(["a"], [[10**30]]),
    ]
    for fn in bad:
        with pytest.raises(ValueError):
            fn()


def test_value_error_messages() -> None:
    with pytest.raises(ValueError, match="row 0 has 3 cells but the header has 2"):
        md_table(["a", "b"], [["1", "2", "3"]])
    with pytest.raises(ValueError, match="row 1 has 2 cells but the header has 1"):
        md_table(["a"], [["1"], ["1", "2"]])
    with pytest.raises(ValueError, match="middle"):
        md_table(["a"], [], align=["middle"])


def test_safe_boundary() -> None:
    out = md_table(["a"], [[2**53 - 1], [-(2**53 - 1)]])
    assert "9007199254740991" in out
    assert "-9007199254740991" in out
