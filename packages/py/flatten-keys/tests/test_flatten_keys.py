# Spec
# flatten(obj, *, delimiter=".", max_depth=None, arrays="index"|"bracket"|"keep", safe=False)
#   -> flat dict. dicts, lists and tuples are descended; empty ones are kept as values.
#   Keys escape "\", "[" and the first delimiter character with a backslash.
#   Errors: TypeError (bad input/option type, non-str dict key), ValueError (bad option value,
#   circular reference).
# unflatten(obj, *, delimiter=".", arrays="auto"|"never") -> nested dict/list.
#   Errors: TypeError (bad input/option type), ValueError (bad option value, conflicting keys).
# Same vectors as packages/js/flatten-keys/test/index.test.ts.
from __future__ import annotations

import time
from collections import OrderedDict
from datetime import datetime
from typing import Any

import pytest
from hsworks.flatten_keys import flatten, unflatten

FLATTEN_VECTORS: list[Any] = [
    ({"a": {"b": {"c": 1}}}, {}, {"a.b.c": 1}),
    ({"a": 1, "b": "x", "c": None, "d": True}, {}, {"a": 1, "b": "x", "c": None, "d": True}),
    (
        {"items": [{"name": "x"}, {"name": "y"}]},
        {},
        {"items.0.name": "x", "items.1.name": "y"},
    ),
    (
        {"items": [{"name": "x"}, {"name": "y"}]},
        {"arrays": "bracket"},
        {"items[0].name": "x", "items[1].name": "y"},
    ),
    ({"items": [1, 2]}, {"arrays": "keep"}, {"items": [1, 2]}),
    ({"items": [1, 2]}, {"safe": True}, {"items": [1, 2]}),
    ({"a": {}, "b": [], "c": {"d": {}}}, {}, {"a": {}, "b": [], "c.d": {}}),
    ({"a.b": 1}, {}, {"a\\.b": 1}),
    ({"a\\b": 1}, {}, {"a\\\\b": 1}),
    ({"a[0]": 1}, {}, {"a\\[0]": 1}),
    ({"a": {"b.c": {"d": 1}}}, {}, {"a.b\\.c.d": 1}),
    ({"a": {"b": {"c": 1}}}, {"max_depth": 1}, {"a": {"b": {"c": 1}}}),
    ({"a": {"b": {"c": 1}}}, {"max_depth": 2}, {"a.b": {"c": 1}}),
    ({"a": {"b": {"c": 1}}}, {"max_depth": 3}, {"a.b.c": 1}),
    ({"a": [1, 2]}, {"max_depth": 1}, {"a": [1, 2]}),
    (
        {"m": [[1, 2], [3]]},
        {"arrays": "bracket"},
        {"m[0][0]": 1, "m[0][1]": 2, "m[1][0]": 3},
    ),
    ([[1], {"a": 2}], {"arrays": "bracket"}, {"0[0]": 1, "1.a": 2}),
    ([1, [2]], {}, {"0": 1, "1.0": 2}),
    ({"a": {"b:c": 1}}, {"delimiter": "::"}, {"a::b\\:c": 1}),
    ({"a": {"b": 1}}, {"delimiter": "/"}, {"a/b": 1}),
    ({"": {"": 1}}, {}, {".": 1}),
    ({"a": {"": [1]}}, {"arrays": "bracket"}, {"a.[0]": 1}),
    ({"ключ": {"キー": "значение"}}, {}, {"ключ.キー": "значение"}),
    ({}, {}, {}),
    ([], {}, {}),
]

UNFLATTEN_VECTORS: list[Any] = [
    ({"a.b.c": 1}, {}, {"a": {"b": {"c": 1}}}),
    (
        {"items.0.name": "x", "items.1.name": "y"},
        {},
        {"items": [{"name": "x"}, {"name": "y"}]},
    ),
    (
        {"items[0].name": "x", "items[1].name": "y"},
        {},
        {"items": [{"name": "x"}, {"name": "y"}]},
    ),
    ({"items.1": "y", "items.0": "x"}, {}, {"items": ["x", "y"]}),
    ({"items.0": "x", "items.2": "z"}, {}, {"items": {"0": "x", "2": "z"}}),
    ({"items.1": "x"}, {}, {"items": {"1": "x"}}),
    ({"items.00": "x"}, {}, {"items": {"00": "x"}}),
    ({"items.0": "x", "items.k": "z"}, {}, {"items": {"0": "x", "k": "z"}}),
    ({"items.0": "x"}, {"arrays": "never"}, {"items": {"0": "x"}}),
    ({"items[0]": "x"}, {"arrays": "never"}, {"items": {"0": "x"}}),
    ({"0": "a", "1": "b"}, {}, ["a", "b"]),
    ({"a\\.b": 1}, {}, {"a.b": 1}),
    ({"a\\\\b": 1}, {}, {"a\\b": 1}),
    ({"a\\[0]": 1}, {}, {"a[0]": 1}),
    ({"a::b\\:c": 1}, {"delimiter": "::"}, {"a": {"b:c": 1}}),
    (
        {"a[x]": 1, "b[": 2, "c[1": 3, "d\\q": 4, "e\\": 5},
        {},
        {"a[x]": 1, "b[": 2, "c[1": 3, "d\\q": 4, "e\\": 5},
    ),
    ({"a[0]b": 1}, {}, {"a": [{"b": 1}]}),
    ({".": 1}, {}, {"": {"": 1}}),
    ({"a[0].": 1}, {}, {"a": [{"": 1}]}),
    ({"[0]": 1}, {}, {"": [1]}),
    ({"a": {}, "b": []}, {}, {"a": {}, "b": []}),
    ({"a.b": {}, "a.c": []}, {}, {"a": {"b": {}, "c": []}}),
    ({}, {}, {}),
]


@pytest.mark.parametrize(("obj", "opts", "expected"), FLATTEN_VECTORS)
def test_flatten_vectors(obj: Any, opts: dict[str, Any], expected: Any) -> None:
    result = flatten(obj, **opts)
    assert result == expected
    assert list(result) == list(expected)


@pytest.mark.parametrize(("obj", "opts", "expected"), UNFLATTEN_VECTORS)
def test_unflatten_vectors(obj: Any, opts: dict[str, Any], expected: Any) -> None:
    assert unflatten(obj, **opts) == expected


ROUND_TRIPS: list[Any] = [
    ({"a": {"b": [1, {"c": [2, [3, 4]]}]}, "d": {}, "e": []}, {}),
    ({"a": {"b": [1, {"c": [2, [3, 4]]}]}, "d": {}, "e": []}, {"arrays": "bracket"}),
    ({"a.b": {"c\\d": {"[0]": 1, "e[1]": [2], "\\": 3, "": 4}}}, {}),
    ({"a.b": {"c\\d": {"[0]": 1, "e[1]": [2], "\\": 3, "": 4}}}, {"arrays": "bracket"}),
    ({"": [1, {"": [2]}]}, {"arrays": "bracket"}),
    ({"a::b": {"c:d": 1, ":": 2, "::": 3}}, {"delimiter": "::"}),
    ({"x/y": {"/": 1}, "z": ["/"]}, {"delimiter": "/"}),
    ({"__nothing": "ключ.キー", "🎉.🎉": {"🎉": [1]}}, {}),
    ({"a": None, "b": [None], "c": ""}, {}),
]


@pytest.mark.parametrize(("obj", "opts"), ROUND_TRIPS)
def test_round_trip(obj: Any, opts: dict[str, Any]) -> None:
    flat = flatten(obj, **opts)
    delim = {"delimiter": opts["delimiter"]} if "delimiter" in opts else {}
    assert unflatten(flat, **delim) == obj


def test_non_container_values_are_leaves() -> None:
    class Foo:
        pass

    d = datetime(2020, 1, 1)
    s = {1}
    f = Foo()
    out = flatten({"d": d, "s": s, "f": f, "fn": len, "a": {"d": d}, "fs": frozenset([1])})
    assert out["d"] is d
    assert out["s"] is s
    assert out["f"] is f
    assert out["a.d"] is d
    assert list(out) == ["d", "s", "f", "fn", "a.d", "fs"]


def test_tuples_are_arrays() -> None:
    assert flatten({"a": (1, (2, 3))}) == {"a.0": 1, "a.1.0": 2, "a.1.1": 3}
    assert flatten((1, 2)) == {"0": 1, "1": 2}
    assert flatten({"a": ()}) == {"a": []}
    assert flatten({"a": (1, 2)}, arrays="keep") == {"a": (1, 2)}


def test_dict_subclasses_are_dicts() -> None:
    assert flatten({"a": OrderedDict(b=1)}) == {"a.b": 1}
    assert unflatten(OrderedDict([("a.b", 1)])) == {"a": {"b": 1}}


def test_does_not_mutate_and_returns_fresh_empties() -> None:
    obj = {"a": {"b": [1, {"c": 2}]}, "e": {}, "f": []}
    snapshot = repr(obj)
    flat = flatten(obj)
    assert repr(obj) == snapshot
    assert flat["e"] is not obj["e"]
    assert flat["f"] is not obj["f"]
    flat_snapshot = repr(flat)
    back = unflatten(flat)
    assert repr(flat) == flat_snapshot
    assert back == obj


def test_shared_non_circular_references() -> None:
    shared = {"x": 1}
    assert flatten({"a": shared, "b": shared}) == {"a.x": 1, "b.x": 1}


def test_dunder_keys_are_ordinary_in_python() -> None:
    assert unflatten({"__proto__.x": 1, "constructor.prototype": 2}) == {
        "__proto__": {"x": 1},
        "constructor": {"prototype": 2},
    }
    assert unflatten({"a.__proto__x": 1}) == {"a": {"__proto__x": 1}}


@pytest.mark.parametrize("bad", [None, 1, "str", True, 1.5, {1}, datetime(2020, 1, 1), len])
def test_flatten_rejects_invalid_input(bad: Any) -> None:
    with pytest.raises(TypeError):
        flatten(bad)


@pytest.mark.parametrize("bad", [None, 1, "str", [], (), datetime(2020, 1, 1)])
def test_unflatten_rejects_invalid_input(bad: Any) -> None:
    with pytest.raises(TypeError):
        unflatten(bad)


def test_non_string_keys_rejected() -> None:
    with pytest.raises(TypeError):
        flatten({1: "a"})
    with pytest.raises(TypeError):
        flatten({"a": {None: 1}})
    with pytest.raises(TypeError):
        unflatten({1: "a"})


def test_invalid_options() -> None:
    for kwargs, exc in [
        ({"delimiter": 1}, TypeError),
        ({"delimiter": None}, TypeError),
        ({"delimiter": ""}, ValueError),
        ({"delimiter": "\\"}, ValueError),
        ({"delimiter": "a["}, ValueError),
        ({"delimiter": "]"}, ValueError),
        ({"arrays": 1}, TypeError),
        ({"arrays": None}, TypeError),
        ({"arrays": "nope"}, ValueError),
        ({"arrays": "auto"}, ValueError),
        ({"safe": 1}, TypeError),
        ({"max_depth": "2"}, TypeError),
        ({"max_depth": 1.5}, TypeError),
        ({"max_depth": True}, TypeError),
        ({"max_depth": 0}, ValueError),
        ({"max_depth": -1}, ValueError),
    ]:
        with pytest.raises(exc):
            flatten({"a": 1}, **kwargs)  # type: ignore[arg-type]
    for kwargs, exc in [
        ({"delimiter": 5}, TypeError),
        ({"delimiter": ""}, ValueError),
        ({"arrays": "keep"}, ValueError),
        ({"arrays": False}, TypeError),
    ]:
        with pytest.raises(exc):
            unflatten({"a": 1}, **kwargs)  # type: ignore[arg-type]


def test_max_depth_none_is_unlimited() -> None:
    assert flatten({"a": {"b": 1}}, max_depth=None) == {"a.b": 1}


def test_unflatten_conflicts_name_the_key() -> None:
    with pytest.raises(ValueError, match=r'"a\.b"'):
        unflatten({"a": 1, "a.b": 2})
    with pytest.raises(ValueError, match=r'"a"'):
        unflatten({"a.b": 2, "a": 1})
    with pytest.raises(ValueError):
        unflatten({"a.b.c": 1, "a.b": 2})
    with pytest.raises(ValueError, match=r'"a\[0\]"'):
        unflatten({"a.0": 1, "a[0]": 2})
    with pytest.raises(ValueError):
        unflatten({"a": {}, "a.b": 2})
    with pytest.raises(ValueError, match=r'"a\.b\.c"'):
        unflatten({"a.b": 2, "a.b.c": 1})


def test_circular_references() -> None:
    a: dict[str, Any] = {"x": 1}
    a["self"] = a
    with pytest.raises(ValueError, match="self"):
        flatten(a)
    d: dict[str, Any] = {}
    b: list[Any] = [d]
    d["b"] = b
    with pytest.raises(ValueError, match="Circular"):
        flatten({"top": d})
    arr: list[Any] = [1]
    arr.append(arr)
    with pytest.raises(ValueError):
        flatten(arr, arrays="bracket")


def test_kept_cycles_are_not_descended() -> None:
    a: dict[str, Any] = {}
    arr = [a]
    a["arr"] = arr
    assert flatten({"a": a}, arrays="keep") == {"a.arr": arr}
    assert flatten({"a": a}, max_depth=1)["a"] is a


def test_deep_dicts_10k_levels() -> None:
    depth = 10_000
    root: dict[str, Any] = {"leaf": 1}
    for _ in range(depth):
        root = {"a": root}
    flat = flatten(root)
    keys = list(flat)
    assert len(keys) == 1
    assert len(keys[0]) == depth * 2 + 4
    node: Any = unflatten(flat)
    levels = 0
    while isinstance(node, dict) and "a" in node:
        node = node["a"]
        levels += 1
    assert levels == depth
    assert node == {"leaf": 1}


def test_deep_arrays_10k_levels_bracket() -> None:
    root: Any = "x"
    for _ in range(10_000):
        root = [root]
    flat = flatten(root, arrays="bracket")
    key = next(iter(flat))
    assert key.startswith("0[0][0]")
    assert len(key) == 1 + 3 * 9_999
    node: Any = unflatten(flat)
    levels = 0
    while isinstance(node, list):
        node = node[0]
        levels += 1
    assert levels == 10_000
    assert node == "x"


def test_cycle_at_10k_depth() -> None:
    top: dict[str, Any] = {}
    cur = top
    for _ in range(10_000):
        nxt: dict[str, Any] = {}
        cur["n"] = nxt
        cur = nxt
    cur["back"] = top
    with pytest.raises(ValueError):
        flatten(top)


def test_wide_input_is_linear() -> None:
    wide = {f"k{i}": {"v": i} for i in range(100_000)}
    start = time.time()
    flat = flatten(wide)
    assert len(flat) == 100_000
    assert len(unflatten(flat)) == 100_000
    assert time.time() - start < 10


def test_adversarial_keys_are_fast() -> None:
    start = time.time()
    keys = ["[" * 100_000, "\\" * 100_001, "[1" * 50_000, "[" * 50_000 + "0]"]
    for k in keys:
        unflatten({k: 1})
    unflatten({"a." * 100_000: 1})
    unflatten({"[0]" * 50_000: 1})
    assert time.time() - start < 10


def test_large_contiguous_index_range() -> None:
    obj = {f"a.{i}": i for i in range(50_000)}
    out: Any = unflatten(obj)
    assert len(out["a"]) == 50_000
    assert out["a"][49_999] == 49_999


def test_long_numeric_segment_is_not_an_index() -> None:
    assert unflatten({"a.1234567890123456": 1}) == {"a": {"1234567890123456": 1}}


def test_non_ascii_digits_are_not_indices() -> None:
    assert unflatten({"a.١": 1}) == {"a": {"١": 1}}
    assert unflatten({"a[١]": 1}) == {"a[١]": 1}


def test_readme_examples() -> None:
    assert flatten({"user": {"name": "Ada", "tags": ["x", "y"]}}) == {
        "user.name": "Ada",
        "user.tags.0": "x",
        "user.tags.1": "y",
    }
    assert flatten({"items": [{"name": "a"}]}, arrays="bracket") == {"items[0].name": "a"}
    assert flatten({"items": [1, 2]}, arrays="keep") == {"items": [1, 2]}
    assert flatten({"a": {"b": {"c": 1}}}, max_depth=2) == {"a.b": {"c": 1}}
    assert flatten({"a.b": 1}) == {"a\\.b": 1}
    assert flatten({"a": {}, "b": []}) == {"a": {}, "b": []}
    assert flatten({"a": {"b": 1}}, delimiter="/") == {"a/b": 1}
    assert unflatten({"user.name": "Ada", "user.tags.0": "x", "user.tags.1": "y"}) == {
        "user": {"name": "Ada", "tags": ["x", "y"]}
    }
    assert unflatten({"a.0": "x"}, arrays="never") == {"a": {"0": "x"}}
    with pytest.raises(ValueError):
        unflatten({"a": 1, "a.b": 2})
