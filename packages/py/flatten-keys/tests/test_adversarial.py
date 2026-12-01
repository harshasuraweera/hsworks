"""Adversarial tests: parity vectors, round trips, hostile input and wrong types."""

from __future__ import annotations

import time
from typing import Any

import pytest
from hsworks.flatten_keys import flatten, unflatten

SMILE = "\U0001f600"

# Shared with packages/js/flatten-keys/test/adversarial.test.ts. (input, options, expected)
FLATTEN_VECTORS: list[tuple[Any, dict[str, Any], dict[str, Any]]] = [
    ({"a": {"b": {"c": 1}}}, {}, {"a.b.c": 1}),
    ({"a.b": 1, "c": {"d.e": 2}}, {}, {"a\\.b": 1, "c.d\\.e": 2}),
    ({"a[0]": 1}, {}, {"a\\[0]": 1}),
    ({"a\\b": 1}, {}, {"a\\\\b": 1}),
    ({"": 1, "x": {"": 2}}, {}, {"": 1, "x.": 2}),
    ({"a": [[1, 2], [3]]}, {}, {"a.0.0": 1, "a.0.1": 2, "a.1.0": 3}),
    ({"a": [[1, 2], [3]]}, {"arrays": "bracket"}, {"a[0][0]": 1, "a[0][1]": 2, "a[1][0]": 3}),
    ([{"a": [1]}, 2], {"arrays": "bracket"}, {"0.a[0]": 1, "1": 2}),
    ([[1, 2], [3]], {"arrays": "bracket"}, {"0[0]": 1, "0[1]": 2, "1[0]": 3}),
    ({"x": {"a:b": 1}}, {"delimiter": "::"}, {"x::a\\:b": 1}),
    ({"x": {"a-b": 1}}, {"delimiter": "->"}, {"x->a\\-b": 1}),
    ({"a": {"b": []}, "c": {}}, {}, {"a.b": [], "c": {}}),
    ({"a": [{"b": 1}]}, {"max_depth": 2}, {"a.0": {"b": 1}}),
    ({"a": {"b": {"c": 1}}}, {"max_depth": 1}, {"a": {"b": {"c": 1}}}),
    ({"a": {"b": {"c": 1}}}, {"max_depth": 2}, {"a.b": {"c": 1}}),
    ({"é": {SMILE: 1}}, {}, {"é." + SMILE: 1}),
    ({"a": {SMILE: 1}}, {"delimiter": SMILE}, {"a" + SMILE + "\\" + SMILE: 1}),
    ({"é": {"x": 1}}, {}, {"é.x": 1}),
    ({"שלום": {"‮": 1}}, {}, {"שלום.‮": 1}),
    ({"a": None, "b": {"c": None}}, {}, {"a": None, "b.c": None}),
    ({"a\nb": {"c\r\n": 1}}, {}, {"a\nb.c\r\n": 1}),
    ({"a": [1, [2]], "b": {"c": [3]}}, {"arrays": "keep"}, {"a": [1, [2]], "b.c": [3]}),
    ({"a": [1, [2]]}, {"safe": True}, {"a": [1, [2]]}),
    ({"a.": {"b": 1}}, {"delimiter": ".."}, {"a\\...b": 1}),
    (
        {"a": {"b": True, "c": False, "d": 0, "e": ""}},
        {},
        {"a.b": True, "a.c": False, "a.d": 0, "a.e": ""},
    ),
    ({"a": {"b": {}}}, {"max_depth": 2}, {"a.b": {}}),
]

# (flat input, options, expected nested or None for an error)
UNFLATTEN_VECTORS: list[tuple[dict[str, Any], dict[str, Any], Any]] = [
    ({"a.b": 1, "a.c": 2}, {}, {"a": {"b": 1, "c": 2}}),
    ({"a.0": 1, "a.1": 2}, {}, {"a": [1, 2]}),
    ({"a.1": 1, "a.0": 2}, {}, {"a": [2, 1]}),
    ({"a.0": 1, "a.2": 2}, {}, {"a": {"0": 1, "2": 2}}),
    ({"a.01": 1}, {}, {"a": {"01": 1}}),
    ({"a[0].b": 1, "a[1].b": 2}, {}, {"a": [{"b": 1}, {"b": 2}]}),
    ({"a[0]b": 1}, {}, {"a": [{"b": 1}]}),
    ({"a[x]": 1}, {}, {"a[x]": 1}),
    ({"a[": 1}, {}, {"a[": 1}),
    ({"a[1": 1}, {}, {"a[1": 1}),
    ({"a[]": 1}, {}, {"a[]": 1}),
    ({"a\\.b": 1}, {}, {"a.b": 1}),
    ({"a\\x": 1}, {}, {"a\\x": 1}),
    ({"a\\": 1}, {}, {"a\\": 1}),
    ({"\\\\": 1}, {}, {"\\": 1}),
    ({"": 1}, {}, {"": 1}),
    ({".": 1}, {}, {"": {"": 1}}),
    ({"a.": 1}, {}, {"a": {"": 1}}),
    ({"0": 1, "1": 2}, {}, [1, 2]),
    ({"0": 1, "1": 2}, {"arrays": "never"}, {"0": 1, "1": 2}),
    ({"a.9007199254740993": 1}, {}, {"a": {"9007199254740993": 1}}),
    ({}, {}, {}),
    ({"a/b": 1, "a/c": {"d": 1}}, {"delimiter": "/"}, {"a": {"b": 1, "c": {"d": 1}}}),
    ({"a::b": 1}, {"delimiter": "::"}, {"a": {"b": 1}}),
    ({"a:b": 1}, {"delimiter": "::"}, {"a:b": 1}),
    ({"a\\:b": 1}, {"delimiter": "::"}, {"a:b": 1}),
    ({"[0]": 1}, {}, {"": [1]}),
    ({"a[0][1]": 1, "a[0][0]": 2}, {}, {"a": [[2, 1]]}),
    ({"a": 1, "a.b": 2}, {}, None),
    ({"a.b": 1, "a": 2}, {}, None),
    ({"a\\x": 1, "a\\\\x": 2}, {}, None),
    ({"a.0": 1, "a[0]": 2}, {}, None),
    ({"a": {"x": 1}, "a.b": 2}, {}, None),
]


class _Rng:
    """Park-Miller generator; identical in the JavaScript suite."""

    def __init__(self, seed: int) -> None:
        self.x = seed

    def below(self, n: int) -> int:
        self.x = (self.x * 48271) % 2147483647
        return self.x % n


def _hash(s: str) -> int:
    h = 7
    for ch in s:
        h = (h * 31 + ord(ch)) % 4294967296
    return h


def _ser(v: Any) -> str:
    if v is None:
        return "z"
    if isinstance(v, bool):
        return "b1" if v else "b0"
    if isinstance(v, int):
        return f"n{v}"
    if isinstance(v, str):
        return "s" + v
    if isinstance(v, list):
        return "[" + ",".join(_ser(x) for x in v) + "]"
    total = 0
    for k, x in v.items():
        total = (total + _hash(k + "\x01" + _ser(x))) % 4294967296
    return f"{{{total}}}"


def _flat_hash(flat: dict[str, Any]) -> int:
    total = 0
    for k, x in flat.items():
        total = (total + _hash(k + "\x01" + _ser(x))) % 4294967296
    return total


_KEY_ALPHA = ["a", "b", ".", "[", "]", "\\", "0", "1", "é", SMILE, " ", "/"]
_RAW_ALPHA = ["a", "b", ".", "[", "]", "\\", "0", "1", "2", "x", "/", ":"]
_DELIMS = [".", "/", "::", SMILE, "->"]


def _is_index_key(k: str) -> bool:
    return k != "" and k.isascii() and k.isdigit() and (k == "0" or k[0] != "0")


def _gen_key(r: _Rng) -> str:
    k = "".join(_KEY_ALPHA[r.below(len(_KEY_ALPHA))] for _ in range(r.below(4)))
    return "k" + k if _is_index_key(k) else k


def _gen_leaf(r: _Rng) -> Any:
    t = r.below(5)
    if t == 0:
        return _gen_key(r)
    if t == 1:
        return r.below(100)
    if t == 2:
        return None
    return r.below(2) == 0


def _gen(r: _Rng, depth: int) -> Any:
    t = r.below(10)
    if depth >= 3 or t < 4:
        return _gen_leaf(r)
    if t == 4:
        return {}
    if t == 5:
        return []
    if t < 8:
        return _gen_obj(r, depth + 1, 1 + r.below(3))
    return [_gen(r, depth + 1) for _ in range(1 + r.below(3))]


def _gen_obj(r: _Rng, depth: int, n: int) -> dict[str, Any]:
    out: dict[str, Any] = {}
    for _ in range(n):
        key = _gen_key(r)
        out[key] = _gen(r, depth)
    return out


def _fuzz_roundtrip_hash(seed: int, cases: int) -> int:
    r = _Rng(seed)
    h = 0
    for _ in range(cases):
        x = _gen_obj(r, 0, 1 + r.below(4))
        for delim in _DELIMS:
            for mode in ("index", "bracket"):
                flat = flatten(x, delimiter=delim, arrays=mode)
                back = unflatten(flat, delimiter=delim)
                assert _ser(back) == _ser(x), (x, delim, mode, flat)
                h = (h * 31 + _flat_hash(flat)) % 4294967296
            keep = flatten(x, delimiter=delim, arrays="keep")
            h = (h * 31 + _flat_hash(keep)) % 4294967296
    return h


def _fuzz_parse_hash(seed: int, cases: int) -> int:
    r = _Rng(seed)
    h = 0
    for _ in range(cases):
        raw: dict[str, Any] = {}
        for i in range(1 + r.below(5)):
            k = "".join(_RAW_ALPHA[r.below(len(_RAW_ALPHA))] for _ in range(r.below(9)))
            raw[k] = i
        for delim in (".", "::"):
            for mode in ("auto", "never"):
                try:
                    out = "OK" + _ser(unflatten(raw, delimiter=delim, arrays=mode))
                except (TypeError, ValueError):
                    out = "ERR"
                h = (h * 31 + _hash(out)) % 4294967296
    return h


FUZZ_ROUNDTRIP_EXPECTED = 11994920
FUZZ_PARSE_EXPECTED = 2233195447


def test_vector_lists_non_empty() -> None:
    assert len(FLATTEN_VECTORS) > 20
    assert len(UNFLATTEN_VECTORS) > 20


@pytest.mark.parametrize("idx", range(len(FLATTEN_VECTORS)))
def test_flatten_vectors(idx: int) -> None:
    value, opts, expected = FLATTEN_VECTORS[idx]
    assert flatten(value, **opts) == expected


@pytest.mark.parametrize("idx", range(len(UNFLATTEN_VECTORS)))
def test_unflatten_vectors(idx: int) -> None:
    flat, opts, expected = UNFLATTEN_VECTORS[idx]
    if expected is None:
        with pytest.raises(ValueError):
            unflatten(flat, **opts)
    else:
        assert unflatten(flat, **opts) == expected


def test_fuzz_round_trip_and_parity() -> None:
    assert _fuzz_roundtrip_hash(555, 300) == FUZZ_ROUNDTRIP_EXPECTED


def test_fuzz_parser_parity() -> None:
    assert _fuzz_parse_hash(777, 1500) == FUZZ_PARSE_EXPECTED


def test_input_never_mutated_and_leaves_by_reference() -> None:
    import copy

    class Obj:
        pass

    leaf = Obj()
    kept = [1, [2]]
    x = {"a": {"b": leaf, "c": kept, "d": {}, "e": []}}
    snapshot = copy.deepcopy({"a": {"d": {}, "e": []}})
    assert flatten(x, arrays="keep")["a.c"] is kept
    flat = flatten(x)
    assert flat["a.b"] is leaf
    assert flat["a.c.1.0"] == 2
    assert flat["a.d"] == {} and flat["a.d"] is not x["a"]["d"]
    assert flat["a.e"] == [] and flat["a.e"] is not x["a"]["e"]
    assert x["a"]["d"] == snapshot["a"]["d"]
    nested = unflatten({"p.q": leaf})
    assert nested["p"]["q"] is leaf  # type: ignore[call-overload]


def test_shared_references_are_not_cycles() -> None:
    shared = {"v": 1}
    assert flatten({"a": shared, "b": shared, "c": [shared, shared]}) == {
        "a.v": 1,
        "b.v": 1,
        "c.0.v": 1,
        "c.1.v": 1,
    }


def test_circular_references_raise() -> None:
    a: dict[str, Any] = {}
    a["self"] = a
    with pytest.raises(ValueError, match="self"):
        flatten(a)
    lst: list[Any] = []
    lst.append({"x": lst})
    with pytest.raises(ValueError):
        flatten(lst)


def test_dunder_keys_are_ordinary_in_python() -> None:
    out = unflatten({"__proto__.x": 1, "constructor": 2, "prototype.y": 3})
    assert out == {"__proto__": {"x": 1}, "constructor": 2, "prototype": {"y": 3}}
    assert flatten({"__proto__": {"x": 1}}) == {"__proto__.x": 1}
    assert {}.get("x") is None


def test_astral_delimiter_does_not_escape_sibling_emoji() -> None:
    # The first delimiter character is one code point, so a different emoji is not escaped.
    assert flatten({"\U0001f601": 1}, delimiter=SMILE) == {"\U0001f601": 1}
    assert unflatten({"\U0001f601": 1}, delimiter=SMILE) == {"\U0001f601": 1}


def test_digit_delimiters_rejected() -> None:
    with pytest.raises(ValueError):
        flatten({"a": ["x"]}, delimiter="0")
    with pytest.raises(ValueError):
        flatten({}, delimiter="a1")
    with pytest.raises(ValueError):
        unflatten({}, delimiter="-9")


def test_root_empty_list_flattens_to_empty_dict() -> None:
    assert flatten([]) == {}
    assert unflatten(flatten([])) == {}


def test_constructor_and_prototype_round_trip() -> None:
    x = {"constructor": 1, "a": {"prototype": {"y": 1}, "constructor": [2]}}
    assert unflatten(flatten(x)) == x


@pytest.mark.parametrize("bad", [None, 1, "abc", b"x", object(), 1.5, {1, 2}])
def test_flatten_rejects_bad_input(bad: Any) -> None:
    with pytest.raises(TypeError):
        flatten(bad)


@pytest.mark.parametrize("bad", [None, 1, "abc", [1], ("a",), object()])
def test_unflatten_rejects_bad_input(bad: Any) -> None:
    with pytest.raises(TypeError):
        unflatten(bad)


def test_non_string_keys_rejected() -> None:
    for bad in ({1: "a"}, {None: 1}, {("a",): 1}, {"ok": {2: 1}}):
        with pytest.raises(TypeError):
            flatten(bad)
    with pytest.raises(TypeError):
        unflatten({1: "a"})


@pytest.mark.parametrize("bad", [None, 1, b".", ["."]])
def test_bad_delimiter_type(bad: Any) -> None:
    with pytest.raises(TypeError):
        flatten({}, delimiter=bad)
    with pytest.raises(TypeError):
        unflatten({}, delimiter=bad)


@pytest.mark.parametrize("bad", ["", "\\", "[", "]", "a[", ".]", "a\\"])
def test_bad_delimiter_value(bad: str) -> None:
    with pytest.raises(ValueError):
        flatten({}, delimiter=bad)
    with pytest.raises(ValueError):
        unflatten({}, delimiter=bad)


def test_bad_options() -> None:
    for bad in (None, 1, b"index", ["index"]):
        with pytest.raises(TypeError):
            flatten({}, arrays=bad)  # type: ignore[arg-type]
        with pytest.raises(TypeError):
            unflatten({}, arrays=bad)  # type: ignore[arg-type]
    for bad in ("", "INDEX", "keep ", "auto"):
        with pytest.raises(ValueError):
            flatten({}, arrays=bad)
    for bad in ("", "never ", "index"):
        with pytest.raises(ValueError):
            unflatten({}, arrays=bad)
    for bad in (None, 0, 1, "yes", []):
        with pytest.raises(TypeError):
            flatten({}, safe=bad)  # type: ignore[arg-type]
    for bad in (True, 1.5, "1", float("nan"), [1]):
        with pytest.raises(TypeError):
            flatten({}, max_depth=bad)  # type: ignore[arg-type]
    for bad in (0, -1, -(2**70)):
        with pytest.raises(ValueError):
            flatten({}, max_depth=bad)
    assert flatten({"a": {"b": 1}}, max_depth=2**70) == {"a.b": 1}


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


def test_large_and_deep_inputs() -> None:
    t = time.perf_counter()
    deep: dict[str, Any] = {"v": 1}
    for _ in range(100_000):
        deep = {"a": deep}
    flat = flatten(deep)
    (key,) = flat
    assert len(key) == 200_001
    back: Any = unflatten(flat)
    depth = 0
    while "a" in back:
        back = back["a"]
        depth += 1
    assert depth == 100_000 and back == {"v": 1}
    wide = {f"k{i}": {"x": i, "y": [i, i]} for i in range(100_000)}
    wf = flatten(wide)
    assert len(wf) == 300_000
    assert len(unflatten(wf)) == 100_000  # type: ignore[arg-type]
    arr = {f"items.{i}": i for i in range(200_000)}
    out: Any = unflatten(arr)
    assert out["items"][199_999] == 199_999
    assert time.perf_counter() - t < 60


def test_hostile_keys_parse_linearly() -> None:
    t = time.perf_counter()
    for key in (
        "[" * 300_000,
        "\\" * 300_000,
        "[0" * 150_000,
        "[0]" * 100_000,
        "." * 200_000,
        "a." * 100_000 + "\\",
        "[" + "9" * 300_000,
    ):
        unflatten({key: 1})
    assert len(flatten({"[" * 100_000: {"\\" * 100_000: 1}})) == 1
    assert time.perf_counter() - t < 60
