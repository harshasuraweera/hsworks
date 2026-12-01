from __future__ import annotations

import datetime
import decimal
import math
import time
from typing import Any

import pytest
from hsworks.sort_by_keys import SortKey, is_sorted_by, sort_by


def test_stability_multi_key_desc_ties() -> None:
    items = [{"a": 10 if i % 3 == 0 else 5, "b": "same", "c": i < 10, "i": i} for i in range(20)]
    keys: list[SortKey[dict[str, Any]]] = [
        {"key": "a", "order": "desc"},
        {"key": "b", "order": "desc"},
        {"key": "c", "order": "desc"},
    ]
    sorted_items = sort_by(items, keys)
    assert [x["i"] for x in sorted_items] == [
        0,
        3,
        6,
        9,
        12,
        15,
        18,
        1,
        2,
        4,
        5,
        7,
        8,
        10,
        11,
        13,
        14,
        16,
        17,
        19,
    ]
    assert is_sorted_by(sorted_items, keys) is True


def test_all_equal_and_all_null_columns() -> None:
    items = [{"k": 1, "i": i} for i in range(50)]
    assert [x["i"] for x in sort_by(items, ["k"])] == list(range(50))
    assert [x["i"] for x in sort_by(items, [{"key": "k", "order": "desc"}])] == list(range(50))
    assert is_sorted_by(items, ["k"]) is True
    assert is_sorted_by(items, [{"key": "k", "order": "desc"}]) is True

    null_items: list[dict[str, Any]] = [{"a": None, "b": 2}, {"b": 1}, {"a": None, "b": 3}]
    keys: list[SortKey[dict[str, Any]]] = [{"key": "a", "order": "desc", "nulls": "first"}, "b"]
    assert [x["b"] for x in sort_by(null_items, keys)] == [1, 2, 3]
    assert is_sorted_by(null_items, keys) is False
    assert is_sorted_by(sort_by(null_items, keys), keys) is True


def test_null_placement_all_combinations() -> None:
    nums: list[dict[str, Any]] = [{"v": 1}, {"v": None}, {"v": 2}, {}]
    assert sort_by(nums, [{"key": "v", "order": "asc", "nulls": "first"}]) == [
        {"v": None},
        {},
        {"v": 1},
        {"v": 2},
    ]
    assert sort_by(nums, [{"key": "v", "order": "desc", "nulls": "first"}]) == [
        {"v": None},
        {},
        {"v": 2},
        {"v": 1},
    ]
    assert sort_by(nums, [{"key": "v", "order": "asc", "nulls": "last"}]) == [
        {"v": 1},
        {"v": 2},
        {"v": None},
        {},
    ]
    assert sort_by(nums, [{"key": "v", "order": "desc", "nulls": "last"}]) == [
        {"v": 2},
        {"v": 1},
        {"v": None},
        {},
    ]

    for order in ("asc", "desc"):
        for nulls in ("first", "last"):
            spec: SortKey[dict[str, Any]] = {
                "key": "v",
                "order": order,  # type: ignore[typeddict-item]
                "nulls": nulls,  # type: ignore[typeddict-item]
            }
            sorted_nums = sort_by(nums, [spec])
            assert is_sorted_by(sorted_nums, [spec]) is True
            assert is_sorted_by(nums, [spec]) is False


def test_is_sorted_by_null_edges() -> None:
    assert is_sorted_by([None, 1], [lambda x: x]) is False
    assert is_sorted_by([1, None], [lambda x: x]) is True
    assert is_sorted_by([None, 1], [{"key": lambda x: x, "nulls": "first"}]) is True
    assert is_sorted_by([1, None], [{"key": lambda x: x, "nulls": "first"}]) is False
    assert is_sorted_by([None, None], [lambda x: x]) is True


def test_numbers_neg_zero_infinities_int_float_and_safe_range() -> None:
    items = [{"v": -0.0, "id": "neg"}, {"v": 0.0, "id": "pos"}, {"v": -1, "id": "m1"}]
    sorted_items = sort_by(items, ["v"])
    assert [x["id"] for x in sorted_items] == ["m1", "neg", "pos"]
    assert math.copysign(1.0, sorted_items[1]["v"]) == -1.0  # type: ignore[arg-type]
    assert is_sorted_by([0.0, -0.0], [lambda x: x]) is True
    assert is_sorted_by([-0.0, 0.0], [lambda x: x]) is True

    max_safe = 2**53 - 1
    min_safe = -(2**53 - 1)
    vals: list[int | float] = [
        float("inf"),
        0,
        float("-inf"),
        max_safe,
        min_safe,
        -0.5,
        0.5,
    ]
    assert sort_by(vals, [lambda x: x]) == [
        float("-inf"),
        min_safe,
        -0.5,
        0,
        0.5,
        max_safe,
        float("inf"),
    ]
    assert sort_by(vals, [{"key": lambda x: x, "order": "desc"}]) == [
        float("inf"),
        max_safe,
        0.5,
        0,
        -0.5,
        min_safe,
        float("-inf"),
    ]

    for bad_int in (2**53, -(2**53), 10**100, -(10**100)):
        with pytest.raises(ValueError):
            sort_by([bad_int, 1], [lambda x: x])
        with pytest.raises(ValueError):
            is_sorted_by([1, bad_int], [lambda x: x])


def test_bool_never_treated_as_int() -> None:
    with pytest.raises(TypeError):
        sort_by([True, 1], [lambda x: x])
    with pytest.raises(TypeError):
        is_sorted_by([False, 0], [lambda x: x])


def test_unicode_code_point_ordering() -> None:
    vals = [
        "\U0010ffff",
        "\U0001f600",
        "～",
        "\ue000",
        "é",
        "e\u0301",
        "z",
        "a",
        "ab",
        "B",
        "\x00\x00",
        "\x00",
        "",
    ]
    expected = [
        "",
        "\x00",
        "\x00\x00",
        "B",
        "a",
        "ab",
        "e\u0301",
        "z",
        "é",
        "\ue000",
        "～",
        "\U0001f600",
        "\U0010ffff",
    ]
    assert sort_by(vals, [lambda x: x]) == expected
    assert is_sorted_by(expected, [lambda x: x]) is True
    assert is_sorted_by(["\U0001f600", "～"], [lambda x: x]) is False


def test_long_strings_linear_time() -> None:
    prefix = "a" * 100_000
    items = [f"{prefix}～", f"{prefix}\U0001f600", f"{prefix}b", f"{prefix}a"]
    start = time.monotonic()
    sorted_items = sort_by(items, [lambda x: x])
    elapsed = time.monotonic() - start
    assert sorted_items == [
        f"{prefix}a",
        f"{prefix}b",
        f"{prefix}～",
        f"{prefix}\U0001f600",
    ]
    assert elapsed < 1.0


def test_decorate_first_order_and_exception_propagation() -> None:
    log: list[str] = []
    items = ["x", "y", "z"]

    def k1(s: str) -> str:
        log.append(f"k1:{s}")
        return s

    def k2(s: str) -> int:
        log.append(f"k2:{s}")
        return len(s)

    sort_by(items, [k1, k2])
    assert log == ["k1:x", "k2:x", "k1:y", "k2:y", "k1:z", "k2:z"]

    log.clear()
    is_sorted_by(items, [k1, k2])
    assert log == ["k1:x", "k2:x", "k1:y", "k2:y", "k1:z", "k2:z"]

    class CustomErr(Exception):
        pass

    def boom(_x: Any) -> Any:
        raise CustomErr("boom")

    with pytest.raises(CustomErr):
        sort_by([1, 2], [boom])
    with pytest.raises(CustomErr):
        is_sorted_by([1, 2], [boom])


def test_subclass_values_and_dict_keys() -> None:
    class WeirdStr(str):
        def __lt__(self, other: str) -> bool:
            return not super().__lt__(other)

    class WeirdInt(int):
        def __lt__(self, other: int) -> bool:
            return not super().__lt__(other)

    assert sort_by([WeirdStr("b"), WeirdStr("a")], [lambda x: x]) == ["a", "b"]
    assert sort_by([WeirdInt(2), WeirdInt(1)], [lambda x: x]) == [1, 2]

    # Empty string key and literal dots in dict
    items: list[dict[str, Any]] = [{"": 2}, {"": 1}, {}]
    assert sort_by(items, [""]) == [{"": 1}, {"": 2}, {}]


def test_validation_and_error_types() -> None:
    for bad_items in (None, "abc", b"abc", 123, {1, 2}, {"a": 1}, (x for x in range(3))):
        with pytest.raises(TypeError):
            sort_by(bad_items, ["a"])  # type: ignore[arg-type]
        with pytest.raises(TypeError):
            is_sorted_by(bad_items, ["a"])  # type: ignore[arg-type]

    for bad_keys in (None, "a", 123, {"a"}, {"key": "a"}):
        with pytest.raises(TypeError):
            sort_by([], bad_keys)  # type: ignore[arg-type]
        with pytest.raises(TypeError):
            is_sorted_by([], bad_keys)  # type: ignore[arg-type]

    for bad_spec in (None, 123, True, [], {}, {"key": 123}, {"key": None}, {"key": {}}):
        with pytest.raises(TypeError):
            sort_by([], [bad_spec])  # type: ignore[list-item]
        with pytest.raises(TypeError):
            sort_by([1], [bad_spec])  # type: ignore[list-item]
        with pytest.raises(TypeError):
            is_sorted_by([], [bad_spec])  # type: ignore[list-item]

    for bad_order in ("ASC", "ascending", "", None, 123, True):
        with pytest.raises(ValueError):
            sort_by([], [{"key": "a", "order": bad_order}])  # type: ignore[list-item,typeddict-item]
        with pytest.raises(ValueError):
            is_sorted_by([1], [{"key": "a", "order": bad_order}])  # type: ignore[list-item,typeddict-item]

    for bad_nulls in ("FIRST", "none", "", None, 0, False):
        with pytest.raises(ValueError):
            sort_by([], [{"key": "a", "nulls": bad_nulls}])  # type: ignore[list-item,typeddict-item]
        with pytest.raises(ValueError):
            is_sorted_by([1], [{"key": "a", "nulls": bad_nulls}])  # type: ignore[list-item,typeddict-item]

    for bad_item in (None, 42, "str", True, [1], (1,), object()):
        with pytest.raises(TypeError):
            sort_by([bad_item, {"a": 1}], ["a"])
        with pytest.raises(TypeError):
            is_sorted_by([{"a": 1}, bad_item], ["a"])

    unsupported: list[Any] = [
        float("nan"),
        float("-nan"),
        complex(1, 2),
        decimal.Decimal("1.5"),
        datetime.date(2026, 1, 1),
        b"bytes",
        [],
        {},
        object(),
    ]
    for val in unsupported:
        with pytest.raises(TypeError):
            sort_by([1, val], [lambda x: x])
        with pytest.raises(TypeError):
            is_sorted_by([1, val], [lambda x: x])

    # is_sorted_by must validate entire column even when first pair is unsorted
    with pytest.raises(TypeError):
        is_sorted_by([3, 1, "bad"], [lambda x: x])
    with pytest.raises(TypeError):
        is_sorted_by([None, 1, True], [lambda x: x])
    with pytest.raises(TypeError):
        is_sorted_by(["true", True], [lambda x: x])


def test_large_scale_100k_three_keys() -> None:
    n = 100_000
    items = [
        {
            "a": (i * 2654435761) % 1000,
            "b": f"k{(i * 17) % 500}",
            "c": None if i % 5 == 0 else (i % 2 == 0),
        }
        for i in range(n)
    ]
    keys: list[SortKey[dict[str, Any]]] = [
        {"key": "a", "order": "desc"},
        "b",
        {"key": "c", "nulls": "first"},
    ]
    start = time.monotonic()
    sorted_items = sort_by(items, keys)
    elapsed = time.monotonic() - start
    assert len(sorted_items) == n
    assert is_sorted_by(sorted_items, keys) is True
    assert elapsed < 5.0


def test_large_scale_all_equal_and_already_sorted() -> None:
    n = 100_000
    equal_items = [{"a": 1, "b": "x", "c": False} for _ in range(n)]
    ordered_items = [{"a": i, "b": "x", "c": True} for i in range(n)]

    start = time.monotonic()
    assert len(sort_by(equal_items, ["a", "b", "c"])) == n
    assert is_sorted_by(equal_items, ["a", "b", "c"]) is True
    assert len(sort_by(ordered_items, ["a", "b", "c"])) == n
    assert is_sorted_by(ordered_items, ["a", "b", "c"]) is True
    assert time.monotonic() - start < 5.0
