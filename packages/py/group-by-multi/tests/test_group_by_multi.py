# Spec: group_by / count_by
# Same shared vectors as packages/js/group-by-multi/test/index.test.ts.
from __future__ import annotations

from typing import Any

import pytest
from hsworks.group_by_multi import count_by, group_by

R1: dict[str, Any] = {"t": "a", "y": 1}
R2: dict[str, Any] = {"t": "b", "y": 1}
R3: dict[str, Any] = {"t": "a", "y": 2}
R4: dict[str, Any] = {"t": "a"}


def test_vector_single_key() -> None:
    res = group_by([R1, R2, R3], ["t"])
    assert res == {"a": [R1, R3], "b": [R2]}
    assert list(res.keys()) == ["a", "b"]


def test_vector_two_keys_t_y() -> None:
    res = group_by([R1, R2, R3], ["t", "y"])
    assert res == {"a": {"1": [R1], "2": [R3]}, "b": {"1": [R2]}}
    assert list(res.keys()) == ["a", "b"]
    assert list(res["a"].keys()) == ["1", "2"]


def test_vector_two_keys_y_t() -> None:
    res = group_by([R1, R2, R3], ["y", "t"])
    assert res == {"1": {"a": [R1], "b": [R2]}, "2": {"a": [R3]}}
    assert list(res.keys()) == ["1", "2"]
    assert list(res["1"].keys()) == ["a", "b"]


def test_vector_empty_items() -> None:
    assert group_by([], ["t"]) == {}


def test_vector_callable_spec() -> None:
    res = group_by([R1, R3], [lambda r: "odd" if r["y"] % 2 else "even"])
    assert res == {"odd": [R1], "even": [R3]}
    assert list(res.keys()) == ["odd", "even"]


def test_vector_missing_key_option() -> None:
    res = group_by([R1, R4], ["y"], missing_key="none")
    assert res == {"1": [R1], "none": [R4]}
    assert list(res.keys()) == ["1", "none"]


def test_vector_count_by_single_key_with_missing_key() -> None:
    res = count_by([R1, R2, R3, R4], ["t"], missing_key="x")
    assert res == {"a": 3, "b": 1}
    assert list(res.keys()) == ["a", "b"]


def test_vector_count_by_two_keys() -> None:
    res = count_by([R1, R2, R3], ["t", "y"])
    assert res == {"a": {"1": 1, "2": 1}, "b": {"1": 1}}
    assert list(res.keys()) == ["a", "b"]
    assert list(res["a"].keys()) == ["1", "2"]


def test_vector_int_and_str_merge() -> None:
    items = [{"k": "1"}, {"k": 1}]
    res = group_by(items, ["k"])
    assert res == {"1": [items[0], items[1]]}


def test_vector_missing_without_option_raises() -> None:
    with pytest.raises(TypeError):
        group_by([R4], ["y"])


def test_vector_float_key_raises() -> None:
    with pytest.raises(TypeError):
        group_by([{"k": 1.5}], ["k"])


def test_vector_bool_key_raises() -> None:
    with pytest.raises(TypeError):
        group_by([{"k": True}], ["k"])


def test_vector_empty_keys_raises() -> None:
    with pytest.raises(ValueError):
        group_by([R1], [])


def test_readme_examples() -> None:
    rows = [
        {"team": "a", "year": 2023, "n": 1},
        {"team": "b", "year": 2023, "n": 2},
        {"team": "a", "year": 2024, "n": 3},
    ]

    assert group_by(rows, ["team"]) == {
        "a": [rows[0], rows[2]],
        "b": [rows[1]],
    }
    assert group_by(rows, ["team", "year"]) == {
        "a": {"2023": [rows[0]], "2024": [rows[2]]},
        "b": {"2023": [rows[1]]},
    }
    assert count_by(rows, ["team", lambda r: "big" if r["n"] > 1 else "small"]) == {
        "a": {"small": 1, "big": 1},
        "b": {"big": 1},
    }
