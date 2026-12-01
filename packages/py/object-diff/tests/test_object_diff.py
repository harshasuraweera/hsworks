# Spec: diff(a, b, *, ignore_keys=()), is_equal(a, b, *, ignore_keys=())
# Same vectors as packages/js/object-diff/test/index.test.ts.
from __future__ import annotations

import math
from typing import Any

import pytest
from hsworks.object_diff import Change, diff, is_equal

VECTORS: list[tuple[str, Any, Any, tuple[str, ...], list[Change]]] = [
    ("equal objects", {"a": 1}, {"a": 1}, (), []),
    (
        "changed scalar",
        {"a": 1},
        {"a": 2},
        (),
        [Change(op="change", path=("a",), old_value=1, new_value=2)],
    ),
    (
        "remove and add",
        {"a": 1, "b": 2},
        {"b": 2, "c": 3},
        (),
        [
            Change(op="remove", path=("a",), old_value=1, new_value=None),
            Change(op="add", path=("c",), old_value=None, new_value=3),
        ],
    ),
    (
        "sorted keys on add",
        {},
        {"b": 1, "a": 2},
        (),
        [
            Change(op="add", path=("a",), old_value=None, new_value=2),
            Change(op="add", path=("b",), old_value=None, new_value=1),
        ],
    ),
    (
        "nested array shrink and change",
        {"x": {"y": [1, 2, 3]}},
        {"x": {"y": [1, 5]}},
        (),
        [
            Change(op="change", path=("x", "y", 1), old_value=2, new_value=5),
            Change(op="remove", path=("x", "y", 2), old_value=3, new_value=None),
        ],
    ),
    (
        "array vs object kind change",
        {"a": [1]},
        {"a": {"0": 1}},
        (),
        [Change(op="change", path=("a",), old_value=[1], new_value={"0": 1})],
    ),
    ("int and float equal", 1, 1.0, (), []),
    (
        "boolean vs number",
        True,
        1,
        (),
        [Change(op="change", path=(), old_value=True, new_value=1)],
    ),
    ("NaN equals NaN", float("nan"), float("nan"), (), []),
    (
        "null vs missing key",
        {"a": None},
        {},
        (),
        [Change(op="remove", path=("a",), old_value=None, new_value=None)],
    ),
    (
        "ignore_keys skips key",
        {"a": 1, "id": 1},
        {"a": 2, "id": 2},
        ("id",),
        [Change(op="change", path=("a",), old_value=1, new_value=2)],
    ),
    (
        "empty array to single element",
        [],
        [1],
        (),
        [Change(op="add", path=(0,), old_value=None, new_value=1)],
    ),
    (
        "nested key order independent",
        {"b": {"z": 1}, "a": 1},
        {"a": 1, "b": {"z": 2}},
        (),
        [Change(op="change", path=("b", "z"), old_value=1, new_value=2)],
    ),
]


@pytest.mark.parametrize(
    ("name", "a", "b", "ignore_keys", "expected"),
    VECTORS,
    ids=lambda v: v if isinstance(v, str) else None,
)
def test_vectors(
    name: str,
    a: Any,
    b: Any,
    ignore_keys: tuple[str, ...],
    expected: list[Change],
) -> None:
    _ = name
    assert diff(a, b, ignore_keys=ignore_keys) == expected
    assert is_equal(a, b, ignore_keys=ignore_keys) is (len(expected) == 0)


def test_readme_examples() -> None:
    assert diff({"a": 1, "b": 2}, {"b": 3, "c": 4}) == [
        Change(op="remove", path=("a",), old_value=1, new_value=None),
        Change(op="change", path=("b",), old_value=2, new_value=3),
        Change(op="add", path=("c",), old_value=None, new_value=4),
    ]
    assert diff({"x": [1, 2, 3]}, {"x": [1, 5]}) == [
        Change(op="change", path=("x", 1), old_value=2, new_value=5),
        Change(op="remove", path=("x", 2), old_value=3, new_value=None),
    ]
    assert diff({"a": 1, "id": 1}, {"a": 2, "id": 2}, ignore_keys=["id"]) == [
        Change(op="change", path=("a",), old_value=1, new_value=2),
    ]
    assert is_equal({"a": [1]}, {"a": [1]}) is True


def test_empty_containers_and_numbers() -> None:
    assert diff({}, {}) == []
    assert diff([], []) == []
    assert diff((), []) == []
    assert diff([1, 2], (1, 2)) == []
    assert diff((1, 2), [1, 3]) == [Change(op="change", path=(1,), old_value=2, new_value=3)]
    assert diff({}, []) == [Change(op="change", path=(), old_value={}, new_value=[])]
    assert diff(None, None) == []
    assert diff(0, -0.0) == []
    assert is_equal(0, -0.0) is True
    assert diff(math.inf, math.inf) == []
    assert diff(math.inf, -math.inf) == [
        Change(op="change", path=(), old_value=math.inf, new_value=-math.inf)
    ]


def test_preserves_original_references_and_does_not_mutate() -> None:
    nested = {"inner": [1, 2]}
    a: dict[str, Any] = {"x": 1}
    b: dict[str, Any] = {"x": 1, "y": nested}
    changes = diff(a, b)
    assert len(changes) == 1
    assert changes[0].new_value is nested
    assert a == {"x": 1}
    assert b == {"x": 1, "y": {"inner": [1, 2]}}
