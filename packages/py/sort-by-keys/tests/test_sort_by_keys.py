# Spec: sort_by / is_sorted_by
# Same shared vectors as packages/js/sort-by-keys/test/index.test.ts.
from __future__ import annotations

import math
from typing import Any

import pytest
from hsworks.sort_by_keys import SortKey, is_sorted_by, sort_by


def test_vector_1_asc_numbers() -> None:
    assert sort_by([3, 1, 2], [lambda x: x]) == [1, 2, 3]


def test_vector_2_desc_numbers() -> None:
    assert sort_by([3, 1, 2], [{"key": lambda x: x, "order": "desc"}]) == [3, 2, 1]


def test_vector_3_stable_asc_prop() -> None:
    items = [{"a": 1, "i": 0}, {"a": 0, "i": 1}, {"a": 1, "i": 2}, {"a": 0, "i": 3}]
    assert [x["i"] for x in sort_by(items, ["a"])] == [1, 3, 0, 2]


def test_vector_4_stable_desc_prop() -> None:
    items = [{"a": 1, "i": 0}, {"a": 0, "i": 1}, {"a": 1, "i": 2}, {"a": 0, "i": 3}]
    assert [x["i"] for x in sort_by(items, [{"key": "a", "order": "desc"}])] == [0, 2, 1, 3]


def test_vector_5_multi_key_mixed_order() -> None:
    items = [{"n": "b", "a": 2}, {"n": "a", "a": 2}, {"n": "c", "a": 1}]
    assert [x["n"] for x in sort_by(items, [{"key": "a", "order": "desc"}, "n"])] == [
        "a",
        "b",
        "c",
    ]


def test_vector_6_nulls_last_default() -> None:
    items: list[dict[str, Any]] = [{"v": 2}, {}, {"v": None}, {"v": 1}]
    assert sort_by(items, ["v"]) == [{"v": 1}, {"v": 2}, {}, {"v": None}]


def test_vector_7_nulls_first() -> None:
    items: list[dict[str, Any]] = [{"v": 2}, {}, {"v": None}, {"v": 1}]
    assert sort_by(items, [{"key": "v", "nulls": "first"}]) == [
        {},
        {"v": None},
        {"v": 1},
        {"v": 2},
    ]


def test_vector_8_desc_nulls_still_last() -> None:
    items: list[dict[str, Any]] = [{"v": 2}, {}, {"v": 1}]
    assert sort_by(items, [{"key": "v", "order": "desc"}]) == [{"v": 2}, {"v": 1}, {}]


def test_vector_9_strings_code_point() -> None:
    assert sort_by(["b", "B", "a", "é", "z"], [lambda x: x]) == ["B", "a", "b", "z", "é"]


def test_vector_10_astral_strings() -> None:
    assert sort_by(["\U0001f600", "～"], [lambda x: x]) == ["～", "\U0001f600"]


def test_vector_11_booleans() -> None:
    assert sort_by([False, True, False], [lambda x: x]) == [False, False, True]


def test_vector_12_mixed_types_raises_type_error() -> None:
    with pytest.raises(TypeError):
        sort_by([1, "1"], [lambda x: x])


def test_vector_13_nan_raises_type_error() -> None:
    with pytest.raises(TypeError):
        sort_by([math.nan, 1], [lambda x: x])


def test_vector_14_is_sorted_by_true_with_ties() -> None:
    assert is_sorted_by([1, 1, 2], [lambda x: x]) is True


def test_vector_15_is_sorted_by_false() -> None:
    assert is_sorted_by([2, 1], [lambda x: x]) is False


def test_vector_16_is_sorted_by_empty() -> None:
    assert is_sorted_by([], ["a"]) is True


def test_readme_example() -> None:
    people = [
        {"name": "Bo", "age": 30},
        {"name": "Al", "age": 25},
        {"name": "Cy", "age": 30},
    ]
    assert sort_by(people, [{"key": "age", "order": "desc"}, "name"]) == [
        {"name": "Bo", "age": 30},
        {"name": "Cy", "age": 30},
        {"name": "Al", "age": 25},
    ]
    assert sort_by(
        people,
        [lambda p: len(p["name"]), {"key": lambda p: p["name"], "order": "desc"}],
    ) == [
        {"name": "Cy", "age": 30},
        {"name": "Bo", "age": 30},
        {"name": "Al", "age": 25},
    ]
    assert is_sorted_by(people, ["name"]) is False


def test_non_mutating_and_identity() -> None:
    a = {"id": 1, "k": 2}
    b = {"id": 2, "k": 1}
    items = (a, b)
    out = sort_by(items, ("k",))
    assert isinstance(out, list)
    assert out[0] is b
    assert out[1] is a


def test_empty_single_and_empty_keys() -> None:
    calls = 0

    def spy(x: int) -> int:
        nonlocal calls
        calls += 1
        return x

    assert sort_by([], [spy]) == []
    assert sort_by([42], [spy]) == [42]
    assert is_sorted_by([], [spy]) is True
    assert is_sorted_by([42], [spy]) is True
    assert calls == 0

    two = [2, 1]
    copy = sort_by(two, [])
    assert copy == [2, 1]
    assert copy is not two
    assert is_sorted_by(two, []) is True


def test_literal_dots_and_all_null_column() -> None:
    items = [{"a.b": 2, "a": {"b": 1}}, {"a.b": 1, "a": {"b": 2}}]
    assert [x["a.b"] for x in sort_by(items, ["a.b"])] == [1, 2]

    keys: list[SortKey[dict[str, int]]] = ["missing", "a.b", "a.b"]
    assert [x["a.b"] for x in sort_by(items, keys)] == [1, 2]
    assert is_sorted_by([{"a.b": 1}, {"a.b": 2}], keys) is True
