# Adversarial cases. Same inputs and expectations as packages/js/md-table/test/adversarial.test.ts.
from __future__ import annotations

import re
import time
from typing import Any

import pytest
from hsworks.md_table import display_width, md_table

# Very generous absolute bound (a linear run takes well under a second).
LIMIT_S = 20.0
N = 200_000

INPUTS = [
    ("spaces then text", " " * N + "x"),
    ("text then spaces", "x" + " " * N + "x"),
    ("only spaces", " " * N),
    ("backslashes", "\\" * N),
    ("backslash pipe runs", "\\|" * (N // 2)),
    ("pipes", "|" * N),
    ("newlines", "\r\n" * (N // 2)),
    ("mixed breaks", "\r\n\r\r\n\n" * (N // 8)),
    ("control characters", "\x00\x01\t\x7f" * (N // 4)),
    ("combining marks", "e" + "́" * N),
    ("wide characters", "日" * N),
    ("astral characters", "😀" * (N // 2)),
    ("lone surrogates", "\ud800" * N),
]


@pytest.mark.parametrize(("name", "text"), INPUTS, ids=[i[0] for i in INPUTS])
def test_hostile_input_stays_linear(name: str, text: str) -> None:
    start = time.perf_counter()
    md_table(["h"], [[text]], align=["center"])
    display_width(text)
    assert time.perf_counter() - start < LIMIT_S


def test_many_columns_and_rows() -> None:
    header = [f"h{i}" for i in range(300)]
    rows = [["x|y"] * 300 for _ in range(300)]
    start = time.perf_counter()
    md_table(header, rows)
    assert time.perf_counter() - start < LIMIT_S


def test_escaped_result_is_well_formed() -> None:
    out = md_table(["h"], [["\\|" * 1000]])
    line = out.split("\n")[2]
    assert line.startswith("| ")
    assert line.endswith(" |")
    assert re.search(r"(?<!\\)(?:\\\\)*\|", line[1:-1]) is None


@pytest.mark.parametrize(
    "key", ["__proto__", "constructor", "prototype", "toString", "hasOwnProperty"]
)
def test_prototype_names_are_plain_text(key: str) -> None:
    assert key in md_table([key], [[key]])


@pytest.mark.parametrize("name", ["__proto__", "constructor", "toString", "hasOwnProperty"])
def test_prototype_names_are_not_alignments(name: str) -> None:
    with pytest.raises(ValueError):
        md_table(["a"], [], align=[name])


def test_objects_with_hostile_str_are_rejected() -> None:
    class Evil:
        def __str__(self) -> str:
            return "boom"

    with pytest.raises(TypeError):
        md_table(["a"], [[Evil()]])  # type: ignore[list-item]


@pytest.mark.parametrize("n", [2**53, -(2**53), 2**60, 10**400])
def test_unsafe_integers_are_value_errors(n: int) -> None:
    with pytest.raises(ValueError):
        md_table(["a"], [[n]])


@pytest.mark.parametrize("n", [1.5, float("nan"), float("inf"), float("-inf"), 1e-7, 1e21, 2.0**60])
def test_floats_are_type_errors(n: float) -> None:
    with pytest.raises(TypeError):
        md_table(["a"], [[n]])  # type: ignore[list-item]


def test_safe_boundary_and_zero() -> None:
    out = md_table(["a"], [[2**53 - 1], [-(2**53 - 1)], [-0], [0]])
    assert "9007199254740991" in out
    assert "-9007199254740991" in out
    assert out.split("\n")[4] == "| 0                 |"


def test_js_python_parity_table() -> None:
    header = ["日本", "a|b", "x"]
    rows: list[list[Any]] = [
        ["😀\n😀", "\\|", 1],
        ["é\t", None, True],
        [" pad ", "Ａ"],
    ]
    expected = "\n".join(
        [
            "|   日本   | a\\|b | x    |",
            "| :------: | ---: | :--- |",
            "| 😀<br>😀 | \\\\\\| | 1    |",
            "|    é     |      | true |",
            "|   pad    |   Ａ |      |",
        ]
    )
    assert md_table(header, rows, align=["center", "right", "left"]) == expected
