# Adversarial tests for deep_merge. Parity vectors mirror
# packages/js/deep-merge/test/adversarial.test.ts and must stay identical.
from __future__ import annotations

import copy
from collections import OrderedDict
from typing import Any

import pytest
from hsworks.deep_merge import deep_merge, deep_merge_all


def test_readme_examples() -> None:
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


def test_python_keeps_js_forbidden_keys() -> None:
    # Documented difference: the JS version drops these keys, Python has no prototype chain.
    out = deep_merge({}, {"__proto__": {"a": 1}, "constructor": 2, "prototype": 3})
    assert out == {"__proto__": {"a": 1}, "constructor": 2, "prototype": 3}
    assert not hasattr({}, "a")


def test_shadowing_keys_are_ordinary() -> None:
    assert deep_merge({}, {"__class__": 1, "keys": 2, "items": {"a": 1}}) == {
        "__class__": 1,
        "keys": 2,
        "items": {"a": 1},
    }


def test_value_semantics() -> None:
    assert deep_merge({"a": 1, "b": 2}, {"a": None}) == {"a": None, "b": 2}
    assert deep_merge({"a": {"b": 1}}, {"a": None}) == {"a": None}
    assert deep_merge({"a": 1, "b": 1, "c": 1}, {"a": 0, "b": "", "c": False}) == {
        "a": 0,
        "b": "",
        "c": False,
    }
    nan = deep_merge({"a": 1}, {"a": float("nan")})["a"]
    assert nan != nan


def test_mixed_type_pairs_replace() -> None:
    assert deep_merge({"a": [1]}, {"a": "x"}) == {"a": "x"}
    assert deep_merge({"a": "x"}, {"a": [1]}) == {"a": [1]}
    assert deep_merge({"a": [1]}, {"a": {"k": 1}}) == {"a": {"k": 1}}
    assert deep_merge({"a": {"k": 1}}, {"a": [1]}) == {"a": [1]}


def test_tuples_and_sets_are_atomic() -> None:
    assert deep_merge({"a": [1]}, {"a": (2,)}, arrays="concat") == {"a": (2,)}
    assert deep_merge({"a": (1,)}, {"a": [2]}, arrays="concat") == {"a": [2]}
    assert deep_merge({"a": {1}}, {"a": {2}}) == {"a": {2}}


def test_lists_of_dicts_are_not_merged() -> None:
    assert deep_merge({"a": [{"x": 1}]}, {"a": [{"y": 2}]}) == {"a": [{"y": 2}]}
    assert deep_merge({"a": [{"x": 1}]}, {"a": [{"y": 2}]}, arrays="concat") == {
        "a": [{"x": 1}, {"y": 2}]
    }


def test_dict_subclasses_merge_as_dicts() -> None:
    out = deep_merge(OrderedDict(a={"x": 1}), OrderedDict(a={"y": 2}))
    assert out == {"a": {"x": 1, "y": 2}}


def test_union_equality_semantics() -> None:
    # Documented: Python compares with ==, so 1, 1.0 and True collapse; dicts compare by value.
    assert deep_merge({"a": [1]}, {"a": [True, 1.0]}, arrays="union") == {"a": [1]}
    assert deep_merge({"a": [{"k": 1}]}, {"a": [{"k": 1}]}, arrays="union") == {"a": [{"k": 1}]}
    assert deep_merge({"a": [0]}, {"a": [-0.0]}, arrays="union") == {"a": [0]}
    assert deep_merge({"a": [1, 1, 2]}, {"a": [2, 3, 3]}, arrays="union") == {"a": [1, 2, 3]}


def test_empty_arrays() -> None:
    for strategy in ("replace", "concat", "union"):
        assert deep_merge({"a": []}, {"a": []}, arrays=strategy) == {"a": []}
    assert deep_merge({"a": [1]}, {"a": []}) == {"a": []}
    assert deep_merge({"a": [1]}, {"a": []}, arrays="concat") == {"a": [1]}
    assert deep_merge({}, {"a": [1, 1]}, arrays="union") == {"a": [1, 1]}


def test_inputs_not_mutated_and_result_not_shared() -> None:
    t = {"a": {"b": [1, {"c": 1}]}, "x": {"y": 1}}
    s = {"a": {"b": [2, {"d": 2}]}, "x": {"z": 2}}
    t0, s0 = copy.deepcopy(t), copy.deepcopy(s)
    out = deep_merge(t, s, arrays="concat")
    assert t == t0
    assert s == s0
    out["a"]["b"][1]["c"] = 99
    out["a"]["b"][3]["d"] = 99
    out["x"]["z"] = 99
    assert t == t0
    assert s == s0
    first = {"a": {"n": 1}}
    assert deep_merge_all([first])["a"] is not first["a"]
    assert deep_merge_all([]) == {}
    assert deep_merge_all(()) == {}


def test_large_inputs() -> None:
    t = {f"k{i}": i for i in range(100_000)}
    s = {f"j{i}": i for i in range(100_000)}
    assert len(deep_merge(t, s)) == 200_000
    big = list(range(2_000))
    assert deep_merge({"a": big}, {"a": big}, arrays="union")["a"] == big


def test_moderate_nesting() -> None:
    a: dict[str, Any] = {"leaf": 1}
    b: dict[str, Any] = {"other": 2}
    for _ in range(200):
        a, b = {"n": a}, {"n": b}
    cur = deep_merge(a, b)
    for _ in range(200):
        cur = cur["n"]
    assert cur == {"leaf": 1, "other": 2}


@pytest.mark.parametrize("bad", [None, 1, "x", [], (), {1}, b"x"])
def test_non_dict_arguments(bad: Any) -> None:
    with pytest.raises(TypeError):
        deep_merge(bad, {})
    with pytest.raises(TypeError):
        deep_merge({}, bad)
    with pytest.raises(TypeError):
        deep_merge_all([bad])


@pytest.mark.parametrize("bad", [None, {}, "abc", 1, {1}, iter([{}])])
def test_deep_merge_all_requires_list_or_tuple(bad: Any) -> None:
    with pytest.raises(TypeError):
        deep_merge_all(bad)


@pytest.mark.parametrize("bad", ["Replace", "", "merge", None, 1, ["union"]])
def test_invalid_strategy(bad: Any) -> None:
    with pytest.raises(ValueError):
        deep_merge({}, {}, arrays=bad)
    with pytest.raises(ValueError):
        deep_merge_all([], arrays=bad)


PARITY: list[tuple[Any, Any, str, Any]] = [
    ({"a": {"b": 1}}, {"a": {"c": 2}}, "replace", {"a": {"b": 1, "c": 2}}),
    ({"a": [1, 2]}, {"a": [2, 3]}, "union", {"a": [1, 2, 3]}),
    ({"a": [1, 1]}, {"a": [1]}, "union", {"a": [1]}),
    ({"a": ["x", "x"]}, {"a": ["y"]}, "concat", {"a": ["x", "x", "y"]}),
    ({"a": {"b": 1}}, {"a": None}, "replace", {"a": None}),
    ({"a": None}, {"a": {"b": 1}}, "replace", {"a": {"b": 1}}),
    ({"a": [[1], [2]]}, {"a": [[2], [3]]}, "concat", {"a": [[1], [2], [2], [3]]}),
    ({"": 1, " ": 2}, {"": 3}, "replace", {"": 3, " ": 2}),
    ({"é": {"😀": 1}}, {"é": {"😀": 2, "א": 3}}, "replace", {"é": {"😀": 2, "א": 3}}),
    ({"a": 1.5}, {"a": "x", "b": [True, False]}, "union", {"a": "x", "b": [True, False]}),
    ({"a": [0, "0"]}, {"a": [0, "", None]}, "union", {"a": [0, "0", "", None]}),
    ({"a": 1}, {"a": {"b": 1}}, "replace", {"a": {"b": 1}}),
]


@pytest.mark.parametrize(("target", "source", "strategy", "expected"), PARITY)
def test_parity_vectors(target: Any, source: Any, strategy: str, expected: Any) -> None:
    assert deep_merge(target, source, arrays=strategy) == expected
