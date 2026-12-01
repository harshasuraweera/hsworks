from __future__ import annotations

import time
from enum import IntEnum
from typing import Any

import pytest
from hsworks.group_by_multi import count_by, group_by


def test_preserves_first_seen_order_for_integer_like_strings_and_refs() -> None:
    items = [{"k": "10"}, {"k": "2"}, {"k": 1}, {"k": "0"}, {"k": "a"}, {"k": 2}]
    res = group_by(items, ["k"])
    assert list(res.keys()) == ["10", "2", "1", "0", "a"]
    assert res["2"][0] is items[1]
    assert res["2"][1] is items[5]


def test_tuple_items_and_tuple_keys_supported() -> None:
    items = ({"a": "x", "b": 1}, {"a": "x", "b": 2})
    res = group_by(items, ("a", "b"))
    assert res == {"x": {"1": [items[0]], "2": [items[1]]}}


def test_dots_and_brackets_are_literal() -> None:
    items: list[dict[str, Any]] = [
        {"a.b": "dot", "a[0]": "bracket", "a": {"b": "nested"}},
        {"a.b": "dot2", "a[0]": "bracket"},
    ]
    res = group_by(items, ["a.b", "a[0]"])
    assert list(res.keys()) == ["dot", "dot2"]
    assert res["dot"]["bracket"] == [items[0]]
    with pytest.raises(TypeError):
        group_by([{"a": {"b": "nested"}}], ["a.b"])


def test_integer_normalization_and_safe_bounds() -> None:
    max_safe = 2**53 - 1
    min_safe = -(2**53 - 1)
    items = [{"k": -0}, {"k": 0}, {"k": "0"}, {"k": -42}, {"k": max_safe}, {"k": min_safe}]
    res = group_by(items, ["k"])
    assert list(res.keys()) == ["0", "-42", str(max_safe), str(min_safe)]
    assert res["0"] == [items[0], items[1], items[2]]


def test_int_subclass_and_str_subclass() -> None:
    class Code(IntEnum):
        OK = 200

    class Tag(str):
        pass

    items = [{"k": Code.OK}, {"k": Tag("tag")}]
    res = group_by(items, ["k"], missing_key=Tag("none"))
    assert list(res.keys()) == ["200", "tag"]
    assert type(next(iter(res.keys()))) is str


def test_rejects_unsafe_integers_with_value_error() -> None:
    for bad in (2**53, -(2**53), 10**20, -(10**20)):
        with pytest.raises(ValueError):
            group_by([{"k": bad}], ["k"])
        with pytest.raises(ValueError):
            count_by([{"k": bad}], ["k"])


@pytest.mark.parametrize(
    "bad_key",
    [
        1.5,
        2.0,
        -0.0,
        float("nan"),
        float("inf"),
        float("-inf"),
        True,
        False,
        [],
        {},
        b"bytes",
        1 + 2j,
        object(),
    ],
)
def test_rejects_unsupported_key_values_with_type_error(bad_key: Any) -> None:
    with pytest.raises(TypeError):
        group_by([{"k": bad_key}], ["k"])
    with pytest.raises(TypeError):
        count_by([{"k": bad_key}], ["k"])
    with pytest.raises(TypeError):
        group_by([1], [lambda _x: bad_key])


def test_empty_string_key_vs_missing_key() -> None:
    items: list[dict[str, Any]] = [{"k": ""}, {}, {"k": None}]
    res = group_by(items, ["k"], missing_key="missing")
    assert list(res.keys()) == ["", "missing"]
    assert res[""] == [items[0]]
    assert res["missing"] == [items[1], items[2]]

    res_empty_fallback = group_by([{"k": "a"}, {}], ["k"], missing_key="")
    assert res_empty_fallback == {"a": [{"k": "a"}], "": [{}]}


def test_unicode_exact_code_point_equality() -> None:
    nfc = "\u00e9"
    nfd = "e\u0301"
    items = [{"k": nfc}, {"k": nfd}, {"k": "🎉"}, {"k": "日本語"}]
    res = group_by(items, ["k"])
    assert len(res) == 4
    assert list(res.keys()) == [nfc, nfd, "🎉", "日本語"]


def test_callable_order_and_stop_on_first_error() -> None:
    calls: list[str] = []

    class BoomError(RuntimeError):
        pass

    def k1(n: int) -> str:
        calls.append(f"k1:{n}")
        return f"a{n}"

    def k2(n: int) -> str:
        calls.append(f"k2:{n}")
        if n == 2:
            raise BoomError("boom")
        return f"b{n}"

    with pytest.raises(BoomError, match="boom"):
        group_by([1, 2, 3], [k1, k2])
    assert calls == ["k1:1", "k2:1", "k1:2", "k2:2"]


def test_callable_returning_none_treated_as_missing() -> None:
    items = [{"v": "ok"}, {"v": None}]
    res = group_by(items, [lambda x: x["v"]], missing_key="miss")
    assert res == {"ok": [items[0]], "miss": [items[1]]}
    with pytest.raises(TypeError):
        group_by([{"v": None}], [lambda x: x["v"]])


def test_primitive_and_object_items() -> None:
    assert group_by([1, 2, 3, 4], [lambda n: "even" if n % 2 == 0 else "odd"]) == {
        "odd": [1, 3],
        "even": [2, 4],
    }

    class Obj:
        a = "x"

    obj = Obj()
    assert group_by([obj], [lambda o: o.a]) == {"x": [obj]}
    with pytest.raises(TypeError):
        group_by([obj], ["a"])
    for bad_item in (None, 42, "str", [1], True):
        with pytest.raises(TypeError):
            group_by([bad_item], ["a"])


@pytest.mark.parametrize(
    ("bad_items", "keys", "missing_key", "exc"),
    [
        (None, ["a"], None, TypeError),
        ("abc", ["a"], None, TypeError),
        (b"abc", ["a"], None, TypeError),
        ({1, 2}, ["a"], None, TypeError),
        ({"a": 1}, ["a"], None, TypeError),
        ((x for x in []), ["a"], None, TypeError),
        ([], None, None, TypeError),
        ([], "a", None, TypeError),
        ([], b"a", None, TypeError),
        ([], bytearray(b"a"), None, TypeError),
        ([], memoryview(b"a"), None, TypeError),
        ([], {"a"}, None, TypeError),
        ([], {"a": 1}, None, TypeError),
        ([], [], None, ValueError),
        ([], (), None, ValueError),
        ([], [123], None, TypeError),
        ([], [None], None, TypeError),
        ([], [True], None, TypeError),
        ([], ["a"], 123, TypeError),
        ([], ["a"], True, TypeError),
        ([], ["a"], b"x", TypeError),
    ],
)
def test_invalid_arguments(
    bad_items: Any, keys: Any, missing_key: Any, exc: type[Exception]
) -> None:
    with pytest.raises(exc):
        group_by(bad_items, keys, missing_key=missing_key)
    with pytest.raises(exc):
        count_by(bad_items, keys, missing_key=missing_key)


def test_deep_and_large_linear_time() -> None:
    deep = count_by(
        [{"a": "1", "b": "2", "c": "3", "d": "4"}, {"a": "1", "b": "2", "c": "3", "d": "4"}],
        ["a", "b", "c", "d"],
    )
    assert deep == {"1": {"2": {"3": {"4": 2}}}}

    n = 1_000_000
    big_items = [
        {"a": "even" if i % 2 == 0 else "odd", "b": i % 5, "c": "x" if i % 3 == 0 else "y"}
        for i in range(n)
    ]

    start = time.perf_counter()
    counted = count_by(big_items, ["a", "b", "c"])
    elapsed = time.perf_counter() - start

    assert elapsed < 10.0
    assert list(counted.keys()) == ["even", "odd"]
    assert counted["even"]["0"]["x"] == 33_334
