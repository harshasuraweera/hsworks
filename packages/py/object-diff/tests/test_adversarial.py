from __future__ import annotations

import time
from typing import Any

import pytest
from hsworks.object_diff import Change, diff, is_equal


def _wrap_depth(levels: int, leaf: object) -> object:
    current = leaf
    for _ in range(levels):
        current = {"a": current}
    return current


def test_unicode_code_point_key_ordering() -> None:
    a: dict[str, Any] = {}
    b = {"\U0001f600": 1, "\uff5e": 2, "2": 3, "10": 4, "a": 5}
    changes = diff(a, b)
    assert [c.path[0] for c in changes] == ["10", "2", "a", "\uff5e", "\U0001f600"]


def test_no_unicode_normalization_on_strings() -> None:
    assert diff("\u00e9", "e\u0301") == [
        Change(op="change", path=(), old_value="\u00e9", new_value="e\u0301")
    ]
    assert is_equal("\u00e9", "e\u0301") is False


def test_special_keys_and_ignore_keys() -> None:
    a = {"__proto__": 1, "constructor": 2, "prototype": 3, "": 4, "a.b": 5}
    b = {"__proto__": 9, "constructor": 2, "prototype": 3, "": 4, "a.b": 6}
    assert diff(a, b) == [
        Change(op="change", path=("__proto__",), old_value=1, new_value=9),
        Change(op="change", path=("a.b",), old_value=5, new_value=6),
    ]

    nested_a = {"": 1, "nested": {"id": 1, "": 2, "arr": [10, 20]}}
    nested_b = {"": 9, "nested": {"id": 2, "": 8, "arr": [10, 99]}}
    assert diff(nested_a, nested_b, ignore_keys=(k for k in ("", "id", "0", "1"))) == [
        Change(op="change", path=("nested", "arr", 1), old_value=20, new_value=99)
    ]

    # Ignored keys skip unsupported values under them
    assert diff({"id": {1, 2}, "x": 1}, {"id": b"bytes", "x": 2}, ignore_keys=["id"]) == [
        Change(op="change", path=("x",), old_value=1, new_value=2)
    ]


def test_depth_first_ordering() -> None:
    a = {"a": [1, {"z": 10}], "b": 2}
    b = {"a": [2, {"z": 20}], "b": 3}
    assert diff(a, b) == [
        Change(op="change", path=("a", 0), old_value=1, new_value=2),
        Change(op="change", path=("a", 1, "z"), old_value=10, new_value=20),
        Change(op="change", path=("b",), old_value=2, new_value=3),
    ]


def test_max_safe_int_parity() -> None:
    max_safe = 2**53 - 1
    assert diff(max_safe, max_safe) == []
    assert diff(-max_safe, -max_safe) == []
    assert diff(max_safe, float(max_safe)) == []
    assert diff(True, 1) == [Change(op="change", path=(), old_value=True, new_value=1)]
    assert diff(False, 0) == [Change(op="change", path=(), old_value=False, new_value=0)]

    for bad in (2**53, -(2**53), 10**100, -(10**1000)):
        with pytest.raises(ValueError):
            diff(bad, bad)
        with pytest.raises(ValueError):
            diff(1, bad)
        with pytest.raises(ValueError):
            is_equal(bad, bad)


def test_depth_limit_without_recursion_overflow() -> None:
    ok_a = _wrap_depth(100, 1)
    ok_b = _wrap_depth(100, 2)
    changes = diff(ok_a, ok_b)
    assert len(changes) == 1
    assert len(changes[0].path) == 100

    too_deep_a = _wrap_depth(101, 1)
    too_deep_b = _wrap_depth(101, 2)
    with pytest.raises(ValueError):
        diff(too_deep_a, too_deep_b)
    with pytest.raises(ValueError):
        diff(too_deep_a, {})
    with pytest.raises(ValueError):
        diff(too_deep_a, too_deep_a)
    with pytest.raises(ValueError):
        is_equal(too_deep_a, too_deep_b)

    # Hostile 100k-deep chain must fail fast without RecursionError
    hostile: Any = 1
    for _ in range(100_000):
        hostile = [hostile]
    start = time.monotonic()
    with pytest.raises(ValueError):
        diff(hostile, [])
    assert time.monotonic() - start < 1.0


def test_circular_references_and_shared_dags() -> None:
    circ_dict: dict[str, Any] = {}
    circ_dict["self"] = circ_dict
    with pytest.raises(TypeError):
        diff(circ_dict, {})
    with pytest.raises(TypeError):
        diff(circ_dict, circ_dict)
    with pytest.raises(TypeError):
        is_equal(circ_dict, circ_dict)

    circ_list: list[Any] = []
    circ_list.append(circ_list)
    with pytest.raises(TypeError):
        diff(circ_list, [])

    mutual_a: dict[str, Any] = {}
    mutual_b: dict[str, Any] = {"a": mutual_a}
    mutual_a["b"] = mutual_b
    with pytest.raises(TypeError):
        diff(mutual_a, {})

    shared = {"k": 1}
    assert diff({"x": shared, "y": shared}, {"x": shared, "y": {"k": 2}}) == [
        Change(op="change", path=("y", "k"), old_value=1, new_value=2)
    ]

    # Diamond DAG of depth 50 must run in linear time
    dag_a: Any = 1
    dag_b: Any = 1
    for _ in range(50):
        dag_a = [dag_a, dag_a]
        dag_b = [dag_b, dag_b]
    start = time.monotonic()
    assert diff(dag_a, dag_b) == []
    assert is_equal(dag_a, dag_b) is True
    assert time.monotonic() - start < 1.0

    # Shared subtree pushed past depth 100 on second occurrence
    leaf_50 = _wrap_depth(50, 1)
    top_60 = _wrap_depth(60, leaf_50)
    combo = {"shallow": leaf_50, "deep": top_60}
    with pytest.raises(ValueError):
        diff(combo, combo)


def test_large_inputs_linear_time() -> None:
    n = 100_000
    arr_a = list(range(n))
    arr_b = list(range(n))
    arr_b[-1] = -1

    start_arr = time.monotonic()
    assert diff(arr_a, arr_b) == [Change(op="change", path=(n - 1,), old_value=n - 1, new_value=-1)]
    assert is_equal(arr_a, arr_b) is False
    assert time.monotonic() - start_arr < 2.0

    obj_a = {f"k{i}": i for i in range(50_000)}
    obj_b = {f"k{i}": i for i in range(50_000)}
    obj_b["k49999"] = -1
    start_obj = time.monotonic()
    assert diff(obj_a, obj_b) == [
        Change(op="change", path=("k49999",), old_value=49999, new_value=-1)
    ]
    assert time.monotonic() - start_obj < 2.0


def test_rejects_unsupported_values_and_invalid_ignore_keys() -> None:
    class Custom:
        pass

    invalid_values: list[Any] = [
        {1, 2},
        frozenset({1}),
        b"bytes",
        bytearray(b"abc"),
        1 + 2j,
        {1: "non-str-key"},
        {None: "none-key"},
        Custom(),
        object(),
    ]
    for bad in invalid_values:
        with pytest.raises(TypeError):
            diff(bad, 1)
        with pytest.raises(TypeError):
            diff(1, bad)
        with pytest.raises(TypeError):
            diff({"a": 1, "b": bad}, {"a": 2, "b": 3})
        with pytest.raises(TypeError):
            is_equal({"a": 1, "b": bad}, {"a": 2, "b": 3})

    for bad_ik in (None, 123, "id", b"id", [1], [None]):
        with pytest.raises(TypeError):
            diff({}, {}, ignore_keys=bad_ik)  # type: ignore[arg-type]
        with pytest.raises(TypeError):
            is_equal({}, {}, ignore_keys=bad_ik)  # type: ignore[arg-type]
