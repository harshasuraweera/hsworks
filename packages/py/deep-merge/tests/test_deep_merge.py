# Spec: deep_merge(target, source, *, arrays="replace") -> dict
#       deep_merge_all(objects, *, arrays="replace") -> dict
# dicts merge recursively; everything else from source replaces. Inputs are never mutated.
# arrays: "replace" | "concat" | "union" (== equality). TypeError for invalid arguments,
# ValueError for an unknown arrays value.
# Same vectors as packages/js/deep-merge/test/index.test.ts.
from __future__ import annotations

import copy
from typing import Any

import pytest
from hsworks.deep_merge import deep_merge, deep_merge_all

VECTORS: list[tuple[Any, Any, str, Any]] = [
    ({}, {}, "replace", {}),
    ({"a": 1}, {}, "replace", {"a": 1}),
    ({}, {"a": 1}, "replace", {"a": 1}),
    ({"a": 1}, {"a": 2}, "replace", {"a": 2}),
    ({"a": {"b": 1, "c": 2}}, {"a": {"b": 3, "d": 4}}, "replace", {"a": {"b": 3, "c": 2, "d": 4}}),
    ({"a": {"b": 1}}, {"a": 5}, "replace", {"a": 5}),
    ({"a": 5}, {"a": {"b": 1}}, "replace", {"a": {"b": 1}}),
    ({"a": {"b": 1}}, {"a": None}, "replace", {"a": None}),
    ({"a": None}, {"a": {"b": 1}}, "replace", {"a": {"b": 1}}),
    ({"a": [1, 2]}, {"a": [3]}, "replace", {"a": [3]}),
    ({"a": [1, 2]}, {"a": [2, 3]}, "concat", {"a": [1, 2, 2, 3]}),
    ({"a": [1, 2]}, {"a": [2, 3, 3]}, "union", {"a": [1, 2, 3]}),
    ({"a": [{"x": 1}]}, {"a": [{"x": 1}]}, "concat", {"a": [{"x": 1}, {"x": 1}]}),
    ({"a": 1}, {"a": [1]}, "concat", {"a": [1]}),
    ({"a": [1]}, {"a": "x"}, "union", {"a": "x"}),
    ({"a": []}, {"a": []}, "union", {"a": []}),
    ({"ключ": "a", "😀": [1]}, {"ключ": "b", "😀": [2]}, "concat", {"ключ": "b", "😀": [1, 2]}),
]


@pytest.mark.parametrize(("target", "source", "arrays", "expected"), VECTORS)
def test_vectors(target: Any, source: Any, arrays: str, expected: Any) -> None:
    assert deep_merge(target, source, arrays=arrays) == expected


def test_readme_example() -> None:
    assert deep_merge({"a": {"x": 1}, "tags": ["a"]}, {"a": {"y": 2}, "tags": ["b"]}) == {
        "a": {"x": 1, "y": 2},
        "tags": ["b"],
    }
    assert deep_merge({"tags": ["a", "b"]}, {"tags": ["b", "c"]}, arrays="concat") == {
        "tags": ["a", "b", "b", "c"]
    }
    assert deep_merge({"tags": ["a", "b"]}, {"tags": ["b", "c"]}, arrays="union") == {
        "tags": ["a", "b", "c"]
    }
    assert deep_merge_all([{"a": 1}, {"b": 2}, {"a": 3}]) == {"a": 3, "b": 2}


def test_never_mutates_and_does_not_share_structure() -> None:
    target: dict[str, Any] = {"a": {"b": [1]}, "c": {"d": 1}}
    source: dict[str, Any] = {"a": {"b": [2]}, "e": {"f": [3]}}
    t, s = copy.deepcopy(target), copy.deepcopy(source)
    out = deep_merge(target, source, arrays="concat")
    assert target == t
    assert source == s
    out["c"]["d"] = 99
    out["e"]["f"].append(4)
    out["a"]["b"].append(5)
    assert target == t
    assert source == s
    assert deep_merge(target, {}) is not target


def test_non_dict_values_replace() -> None:
    class Foo:
        pass

    foo = Foo()
    out = deep_merge({"f": {"a": 1}, "t": {"a": 1}}, {"f": foo, "t": (1, 2)})
    assert isinstance(out["f"], Foo)
    assert out["t"] == (1, 2)


def test_union_uses_equality_for_unhashable() -> None:
    assert deep_merge({"a": [{"x": 1}]}, {"a": [{"x": 1}, {"x": 2}]}, arrays="union") == {
        "a": [{"x": 1}, {"x": 2}]
    }


def test_large_input() -> None:
    big = {f"k{i}": i for i in range(10000)}
    assert len(deep_merge(big, {"extra": 1})) == 10001


@pytest.mark.parametrize("bad", [None, 1, "s", [1], (1,)])
def test_rejects_invalid_target_and_source(bad: Any) -> None:
    with pytest.raises(TypeError):
        deep_merge(bad, {})
    with pytest.raises(TypeError):
        deep_merge({}, bad)


@pytest.mark.parametrize("bad", ["nope", 1, None])
def test_rejects_unknown_arrays(bad: Any) -> None:
    with pytest.raises(ValueError):
        deep_merge({}, {}, arrays=bad)
    with pytest.raises(ValueError):
        deep_merge_all([], arrays=bad)


def test_merge_all() -> None:
    assert deep_merge_all([{"a": {"x": 1}}, {"a": {"y": 2}}, {"a": {"x": 3}}]) == {
        "a": {"x": 3, "y": 2}
    }
    assert deep_merge_all([]) == {}
    one = {"a": {"b": 1}}
    out = deep_merge_all([one])
    assert out == one
    assert out is not one
    assert deep_merge_all([{"a": [1]}, {"a": [1, 2]}, {"a": [3]}], arrays="union") == {
        "a": [1, 2, 3]
    }
    assert deep_merge_all(({"a": [1]}, {"a": [2]}), arrays="concat") == {"a": [1, 2]}


def test_merge_all_errors() -> None:
    for bad in (None, {}, "ab", iter([{}])):
        with pytest.raises(TypeError):
            deep_merge_all(bad)  # type: ignore[arg-type]
    with pytest.raises(TypeError):
        deep_merge_all([{}, 1])  # type: ignore[list-item]
