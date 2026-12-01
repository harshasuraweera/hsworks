# Shared test vectors matching specs/safe-json.md and packages/js/safe-json/test/index.test.ts.
from __future__ import annotations

import math
from typing import Any

import pytest
from hsworks.safe_json import JsonError, Result, parse_or, safe_parse, safe_stringify


def test_safe_parse_valid_vectors() -> None:
    assert safe_parse('{"a":[1,2,{"b":null}]}') == Result(
        ok=True, value={"a": [1, 2, {"b": None}]}, error=None
    )
    assert safe_parse(" [1] ") == Result(ok=True, value=[1], error=None)
    assert safe_parse('"a\\u00e9"') == Result(ok=True, value="aé", error=None)
    assert safe_parse('{"a":1,"a":2}') == Result(ok=True, value={"a": 2}, error=None)

    neg_zero = safe_parse("-0")
    assert neg_zero.ok is True
    assert neg_zero.value == 0
    assert type(neg_zero.value) is int


@pytest.mark.parametrize(
    ("text", "code", "index"),
    [
        ("", "syntax", 0),
        ("   ", "syntax", 3),
        ("\ufeff1", "syntax", 0),
        ('{"a":1,}', "syntax", 7),
        ("[1,2", "syntax", 4),
        ("NaN", "syntax", 0),
        ("01", "syntax", 1),
        ("12345678901234567890", "unsafe_integer", 0),
        ("1e400", "number_range", 0),
    ],
)
def test_safe_parse_error_vectors(text: str, code: str, index: int) -> None:
    res = safe_parse(text)
    assert res.ok is False
    assert isinstance(res.error, JsonError)
    assert res.error.code == code
    assert res.error.index == index
    assert isinstance(res.error.message, str)


def test_safe_parse_unsafe_integers_modes() -> None:
    raw = "12345678901234567890"
    assert safe_parse(raw, unsafe_integers="string") == Result(ok=True, value=raw)
    assert safe_parse(raw, unsafe_integers="bigint") == Result(ok=True, value=12345678901234567890)
    res_num = safe_parse(raw, unsafe_integers="number")
    assert res_num == Result(ok=True, value=float(raw))
    assert type(res_num.value) is float


def test_safe_parse_literals_escapes_and_types() -> None:
    assert safe_parse("true") == Result(ok=True, value=True)
    assert safe_parse("false") == Result(ok=True, value=False)
    assert safe_parse("null") == Result(ok=True, value=None)
    assert safe_parse("1e-400") == Result(ok=True, value=0.0)
    res_one = safe_parse("1.0")
    assert res_one.ok is True
    assert res_one.value == 1.0
    assert type(res_one.value) is float
    assert safe_parse('"\\"\\\\\\/\\b\\f\\n\\r\\t\\u0041"') == Result(
        ok=True, value='"\\/\b\f\n\r\tA'
    )


def test_safe_parse_duplicate_key_order() -> None:
    res = safe_parse('{"a":1,"b":2,"a":3}')
    assert res.ok is True
    assert list(res.value.keys()) == ["a", "b"]
    assert res.value == {"a": 3, "b": 2}


def test_parse_or() -> None:
    assert parse_or('{"x":1}', None) == {"x": 1}
    assert parse_or("nope", None) is None
    assert parse_or("12345678901234567890", "fallback") == "fallback"
    assert parse_or("12345678901234567890", None, unsafe_integers="bigint") == 12345678901234567890


def test_safe_stringify_vectors() -> None:
    assert safe_stringify({"a": 1, "b": [True, None, "x"]}) == Result(
        ok=True, value='{"a":1,"b":[true,null,"x"]}'
    )

    o: dict[str, Any] = {"name": "x"}
    o["self"] = o
    assert safe_stringify(o) == Result(ok=True, value='{"name":"x","self":"[Circular]"}')
    assert safe_stringify(o, circular="omit") == Result(ok=True, value='{"name":"x"}')
    err_circ = safe_stringify(o, circular="error")
    assert err_circ.ok is False
    assert err_circ.error is not None
    assert err_circ.error.code == "circular"

    arr: list[Any] = [1]
    arr.append(arr)
    assert safe_stringify(arr, circular="omit") == Result(ok=True, value="[1,null]")

    shared: dict[str, Any] = {}
    assert safe_stringify({"a": shared, "b": shared}) == Result(ok=True, value='{"a":{},"b":{}}')


def test_safe_stringify_bigint_and_numbers() -> None:
    assert safe_stringify({"n": 123}) == Result(ok=True, value='{"n":123}')
    big = 2**64
    assert safe_stringify({"n": big}) == Result(ok=True, value='{"n":"18446744073709551616"}')
    assert safe_stringify({"n": big}, bigint="number") == Result(
        ok=True, value='{"n":18446744073709551616}'
    )
    err_big = safe_stringify({"n": big}, bigint="error")
    assert err_big.ok is False
    assert err_big.error is not None
    assert err_big.error.code == "bigint"

    assert safe_stringify([math.nan, math.inf, -math.inf]) == Result(
        ok=True, value="[null,null,null]"
    )
    err_nf = safe_stringify([math.nan], non_finite="error")
    assert err_nf.ok is False
    assert err_nf.error is not None
    assert err_nf.error.code == "non_finite"

    assert safe_stringify(
        [1e21, 1e-7, 0.000001, 0.1 + 0.2, -0.0, 123456789012345680000.0]
    ) == Result(
        ok=True,
        value="[1e+21,1e-7,0.000001,0.30000000000000004,0,123456789012345680000]",
    )
    assert safe_stringify(1.0) == Result(ok=True, value="1")


def test_safe_stringify_formatting_escaping_sort_and_unsupported() -> None:
    assert safe_stringify({"a": [1, 2], "b": {}}, space=2) == Result(
        ok=True, value='{\n  "a": [\n    1,\n    2\n  ],\n  "b": {}\n}'
    )
    assert safe_stringify('a"b\\c\n\u0001é') == Result(ok=True, value='"a\\"b\\\\c\\n\\u0001é"')
    assert safe_stringify({"b": 1, "a": 2}, sort_keys=True) == Result(
        ok=True, value='{"a":2,"b":1}'
    )

    err_set = safe_stringify({1, 2})
    assert err_set.ok is False
    assert err_set.error is not None
    assert err_set.error.code == "unsupported"

    err_fn = safe_stringify({"f": lambda: None})
    assert err_fn.ok is False
    assert err_fn.error is not None
    assert err_fn.error.code == "unsupported"


def test_readme_examples() -> None:
    r = safe_parse('{"a":[1,2]}')
    assert r == Result(ok=True, value={"a": [1, 2]}, error=None)
    assert safe_stringify({"n": 2**64}) == Result(
        ok=True, value='{"n":"18446744073709551616"}', error=None
    )
    assert parse_or("nope", None) is None


@pytest.mark.parametrize(
    ("fn_args", "error"),
    [
        ((123,), TypeError),
        ((None,), TypeError),
    ],
)
def test_parse_invalid_text(fn_args: tuple[Any, ...], error: type[Exception]) -> None:
    with pytest.raises(error):
        safe_parse(*fn_args)
    with pytest.raises(error):
        parse_or(fn_args[0], None)


def test_invalid_options() -> None:
    with pytest.raises(TypeError):
        safe_parse("{}", unsafe_integers=None)  # type: ignore[arg-type]
    with pytest.raises(ValueError):
        safe_parse("{}", unsafe_integers="bad")

    with pytest.raises(TypeError):
        safe_stringify({}, space="2")  # type: ignore[arg-type]
    with pytest.raises(TypeError):
        safe_stringify({}, space=True)
    with pytest.raises(ValueError):
        safe_stringify({}, space=-1)
    with pytest.raises(ValueError):
        safe_stringify({}, space=11)
    with pytest.raises(TypeError):
        safe_stringify({}, circular=None)  # type: ignore[arg-type]
    with pytest.raises(ValueError):
        safe_stringify({}, circular="bad")
    with pytest.raises(TypeError):
        safe_stringify({}, bigint=1)  # type: ignore[arg-type]
    with pytest.raises(ValueError):
        safe_stringify({}, bigint="bad")
    with pytest.raises(TypeError):
        safe_stringify({}, non_finite=None)  # type: ignore[arg-type]
    with pytest.raises(ValueError):
        safe_stringify({}, non_finite="bad")
    with pytest.raises(TypeError):
        safe_stringify({}, sort_keys="yes")  # type: ignore[arg-type]
