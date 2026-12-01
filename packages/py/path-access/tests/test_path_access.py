"""Spec (identical in JS: get, has, set, unset, parsePath)

parse_path(path): list of str/int keys. "a.b[0].c", 'a["k.d"]', "l[-1]"; bracket
    integers become ints; quotes allow backslash escapes; "" is the key ""; []
    is the root. ValueError on malformed strings, TypeError on invalid types.
get(obj, path, default=None): default when missing. Never raises on missing.
has(obj, path): True if present; [] is always present.
set_value(obj, path, value): in place, returns root; creates list if the next key
    is a non-negative index, else dict. Pads with None. TypeError: non-container
    root, tuple in the way, non-index key on list. ValueError: empty path,
    index > 1000000, negative out of range.
unset(obj, path): True if removed; list removal shifts.
"""

from __future__ import annotations

import json
from types import MappingProxyType
from typing import Any

import pytest
from hsworks.path_access import get, has, parse_path, set_value, unset

PARSE_VECTORS = [
    ("a.b[0].c", ["a", "b", 0, "c"]),
    ('a["key.with.dots"]', ["a", "key.with.dots"]),
    ("a['x']", ["a", "x"]),
    ("list[-1]", ["list", -1]),
    ("[0][1]", [0, 1]),
    ("a.0", ["a", "0"]),
    ("", [""]),
    ("a.", ["a", ""]),
    (".a", ["", "a"]),
    ("a..b", ["a", "", "b"]),
    ('a["q\\"uote"]', ["a", 'q"uote']),
    ("a['it\\'s']", ["a", "it's"]),
    ('a["back\\\\slash"]', ["a", "back\\slash"]),
    ('a["]"]', ["a", "]"]),
    ('a[""]', ["a", ""]),
    ("héllo.日本[0]", ["héllo", "日本", 0]),
    ("a[-0]", ["a", 0]),
    ("a.[0]", ["a", 0]),
]

BAD_STRINGS = [
    "a[0",
    "a[",
    "a[]",
    "a[abc]",
    "a[1.5]",
    'a["x]',
    'a["x',
    'a["x\\',
    'a["x"',
    'a["x"y]',
    "a[0]b",
    "a]",
    "a[99999999999999999999]",
]


@pytest.mark.parametrize(("path", "expected"), PARSE_VECTORS)
def test_parse_vectors(path: str, expected: list[Any]) -> None:
    assert parse_path(path) == expected


def test_parse_copies_sequences() -> None:
    src = ["a", 0]
    out = parse_path(src)
    assert out == src
    assert out is not src
    assert parse_path(("a", 1)) == ["a", 1]
    assert parse_path([]) == []


@pytest.mark.parametrize("bad", BAD_STRINGS)
def test_parse_bad_strings(bad: str) -> None:
    with pytest.raises(ValueError):
        parse_path(bad)


def test_parse_type_errors() -> None:
    for bad in (5, None, {"a": 1}):
        with pytest.raises(TypeError):
            parse_path(bad)  # type: ignore[arg-type]
    for keys in ([1.5], [None], [True], [[1]]):
        with pytest.raises(TypeError):
            parse_path(keys)  # type: ignore[arg-type]


def data() -> dict[str, Any]:
    return {
        "user": {"name": "Ada", "tags": ["a", "b", "c"], "nothing": None, "zero": 0},
        "a.b": 1,
        "list": [{"id": 1}, {"id": 2}],
    }


def test_get_reads_nested_values() -> None:
    d = data()
    assert get(d, "user.name") == "Ada"
    assert get(d, "user.tags[1]") == "b"
    assert get(d, "user.tags[-1]") == "c"
    assert get(d, "user.tags[-3]") == "a"
    assert get(d, "user.tags.1") == "b"
    assert get(d, '["a.b"]') == 1
    assert get(d, "list[1].id") == 2
    assert get(d, ["list", -1, "id"]) == 2
    assert get(d, "user.zero") == 0
    assert get(d, "user.nothing", "x") is None


def test_get_tuples_and_root() -> None:
    d = {"t": (1, (2, 3))}
    assert get(d, "t[1][0]") == 2
    assert get(d, "t[-1][-1]") == 3
    assert get(d, []) is d
    assert get(MappingProxyType({"a": 1}), "a") == 1


def test_get_missing_returns_default() -> None:
    d = data()
    assert get(d, "missing.deep.er", "n/a") == "n/a"
    assert get(d, "user.tags[3]", "x") == "x"
    assert get(d, "user.tags[-4]", "x") == "x"
    assert get(d, "user.tags.length", "x") == "x"
    assert get(d, "user.tags.01", "x") == "x"
    assert get(d, "user.name.first", "x") == "x"
    assert get(d, "user.nothing.x", "x") == "x"
    assert get(None, "a", "x") == "x"
    assert get(None, "a") is None
    assert get("abc", "length", "x") == "x"
    assert get(d, "") is None


def test_get_empty_string_key() -> None:
    assert get({"": 7}, "") == 7
    assert get({"a": {"": 8}}, "a.") == 8


def test_has() -> None:
    d = data()
    assert has(d, "user.name")
    assert has(d, "user.nothing")
    assert has(d, "user.tags[-1]")
    assert has(d, '["a.b"]')
    assert has(d, [])
    assert not has(d, "user.age")
    assert not has(d, "user.tags[3]")
    assert not has(d, "user.name.x")
    assert not has(None, "a")
    assert not has(d, "")


def test_set_existing_and_new() -> None:
    d = data()
    assert set_value(d, "user.name", "Bob") is d
    assert d["user"]["name"] == "Bob"
    set_value(d, "user.tags[-1]", "z")
    assert d["user"]["tags"] == ["a", "b", "z"]
    set_value(d, "user.tags.0", "y")
    assert d["user"]["tags"][0] == "y"


def test_set_creates_intermediates() -> None:
    assert set_value({}, "a.b[0].c", 1) == {"a": {"b": [{"c": 1}]}}
    assert set_value({}, "a.b", 1) == {"a": {"b": 1}}
    assert set_value({}, "a.0", 1) == {"a": [1]}
    assert set_value({}, "a[-1]", 1) == {"a": {"-1": 1}}
    assert set_value({}, ["a", "x.y", 2], 1) == {"a": {"x.y": [None, None, 1]}}
    assert set_value({}, "", 5) == {"": 5}


def test_set_replaces_non_containers() -> None:
    assert set_value({"a": 5}, "a.b", 1) == {"a": {"b": 1}}
    assert set_value({"a": None}, "a[0]", 1) == {"a": [1]}


def test_set_pads_and_appends() -> None:
    arr: list[Any] = [1]
    set_value(arr, "[3]", "x")
    assert arr == [1, None, None, "x"]
    set_value(arr, "[4]", "y")
    assert len(arr) == 5
    assert set_value([], "[0].a", 1) == [{"a": 1}]


def test_set_type_errors() -> None:
    for root in (None, "str", 5, (1, 2)):
        with pytest.raises(TypeError):
            set_value(root, "a", 1)
    with pytest.raises(TypeError):
        set_value({"a": []}, "a.foo", 1)
    with pytest.raises(TypeError):
        set_value({"a": (1, 2)}, "a[0].x", 1)
    with pytest.raises(TypeError):
        set_value({"a": MappingProxyType({})}, "a.b.c", 1)


def test_set_value_errors() -> None:
    with pytest.raises(ValueError):
        set_value({}, [], 1)
    with pytest.raises(ValueError):
        set_value({"a": [1]}, "a[-2]", 1)
    with pytest.raises(ValueError):
        set_value({}, "a[1000001]", 1)
    with pytest.raises(ValueError):
        set_value({}, "a[", 1)


def test_set_does_not_mutate_on_error() -> None:
    d: dict[str, Any] = {}
    with pytest.raises(ValueError):
        set_value(d, "a.b[1000001]", 1)
    assert d == {}


def test_unset_removes() -> None:
    d = data()
    assert unset(d, "user.name") is True
    assert "name" not in d["user"]
    assert unset(d, "user.tags[0]") is True
    assert d["user"]["tags"] == ["b", "c"]
    assert unset(d, "user.tags[-1]") is True
    assert d["user"]["tags"] == ["b"]
    assert unset(d, ["a.b"]) is True


def test_unset_nothing_removed() -> None:
    d = data()
    assert unset(d, "user.age") is False
    assert unset(d, "user.tags[9]") is False
    assert unset(d, "x.y.z") is False
    assert unset(d, "user.name.first") is False
    assert unset(d, []) is False
    assert unset(None, "a") is False


def test_unset_immutable_parent() -> None:
    with pytest.raises(TypeError):
        unset({"t": (1, 2)}, "t[0]")


def test_unsafe_names_are_plain_keys_in_python() -> None:
    parsed = json.loads('{"__proto__": {"x": 1}}')
    assert get(parsed, "__proto__.x") == 1
    assert set_value({}, "constructor.prototype", 1) == {"constructor": {"prototype": 1}}


def test_readme_examples() -> None:
    user: dict[str, Any] = {"name": "Ada", "tags": ["x", "y"], "a.b": 1}
    assert get(user, "name") == "Ada"
    assert get(user, "tags[-1]") == "y"
    assert get(user, '["a.b"]') == 1
    assert get(user, "address.city", "unknown") == "unknown"
    assert has(user, "tags[1]") is True
    assert set_value({}, "a.b[0].c", 1) == {"a": {"b": [{"c": 1}]}}
    assert unset(user, "tags[0]") is True
    assert user["tags"] == ["y"]
    assert parse_path('a["x.y"][-1]') == ["a", "x.y", -1]
