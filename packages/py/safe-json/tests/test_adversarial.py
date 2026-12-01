from __future__ import annotations

import math
import time
from typing import Any

from hsworks.safe_json import parse_or, safe_parse, safe_stringify


def test_exact_syntax_error_indices() -> None:
    cases = [
        ("tru", 3),
        ("trux", 3),
        ("fal", 3),
        ("falsx", 4),
        ("nul", 3),
        ("nulx", 3),
        ('"\\u12x4"', 5),
        ('"\\u12"', 5),
        ('"\\a"', 2),
        ('"\\', 2),
        ('"unclosed', 9),
        ('"a\nb"', 2),
        ('"a\tb"', 2),
        ("1.", 2),
        ("1.e5", 2),
        ("1e", 2),
        ("1e+", 3),
        ("1ex", 2),
        ("+1", 0),
        (".5", 0),
        ("-", 1),
        ("-a", 1),
        ("-01", 2),
        ("00", 1),
        ("1 2", 2),
        ("[1,]", 3),
        ('{"a"}', 4),
        ('{"a":}', 5),
        ("{1:2}", 1),
        ("// comment\n1", 0),
        ("'single'", 0),
        ("\u00a01", 0),
        ("\x0b1", 0),
        ("\x0c1", 0),
    ]
    for text, expected_index in cases:
        res = safe_parse(text)
        assert res.ok is False, f"Expected failure for {text!r}"
        assert res.error is not None
        assert res.error.code == "syntax"
        assert res.error.index == expected_index


def test_safe_integer_boundaries_and_huge_integers() -> None:
    assert safe_parse("9007199254740991").value == 9_007_199_254_740_991
    assert safe_parse("-9007199254740991").value == -9_007_199_254_740_991

    r_pos = safe_parse("  9007199254740992")
    assert r_pos.ok is False
    assert r_pos.error is not None
    assert r_pos.error.code == "unsafe_integer"
    assert r_pos.error.index == 2

    r_neg = safe_parse("  -9007199254740992")
    assert r_neg.ok is False
    assert r_neg.error is not None
    assert r_neg.error.code == "unsafe_integer"
    assert r_neg.error.index == 2

    # > 4300 digits (Python 3.11+ int_max_str_digits limit)
    huge = "1" + ("0" * 5000)
    r_err = safe_parse(huge)
    assert r_err.ok is False
    assert r_err.error is not None
    assert r_err.error.code == "unsafe_integer"
    assert r_err.error.index == 0

    r_str = safe_parse(huge, unsafe_integers="string")
    assert r_str.ok is True
    assert r_str.value == huge

    r_big = safe_parse(huge, unsafe_integers="bigint")
    assert r_big.ok is True
    assert r_big.value == 10**5000

    r_num = safe_parse(huge, unsafe_integers="number")
    assert r_num.ok is False
    assert r_num.error is not None
    assert r_num.error.code == "number_range"
    assert r_num.error.index == 0

    # Stringify > 4300 digit int cleanly without ValueError
    s_huge = safe_stringify(10**5000, bigint="number")
    assert s_huge.ok is True
    assert s_huge.value == huge


def test_depth_limits_and_100k_brackets() -> None:
    ok_128 = ("[" * 128) + "1" + ("]" * 128)
    assert safe_parse(ok_128).ok is True

    bad_129 = ("[" * 129) + "1" + ("]" * 129)
    res_bad = safe_parse(bad_129)
    assert res_bad.ok is False
    assert res_bad.error is not None
    assert res_bad.error.code == "depth"
    assert res_bad.error.index == 128

    ok_obj_128 = ('{"a":' * 128) + "1" + ("}" * 128)
    assert safe_parse(ok_obj_128).ok is True

    bad_obj_129 = ('{"a":' * 129) + "1" + ("}" * 129)
    res_obj_bad = safe_parse(bad_obj_129)
    assert res_obj_bad.ok is False
    assert res_obj_bad.error is not None
    assert res_obj_bad.error.code == "depth"
    assert res_obj_bad.error.index == 128 * 5

    t0 = time.monotonic()
    res_100k = safe_parse("[" * 100_000)
    assert (time.monotonic() - t0) < 1.0
    assert res_100k.ok is False
    assert res_100k.error is not None
    assert res_100k.error.code == "depth"
    assert res_100k.error.index == 128


def test_surrogate_pairs_lone_surrogates_and_code_point_index() -> None:
    assert safe_parse('"\\ud83d\\ude00"').value == "😀"
    assert safe_parse('"\\ud800"').value == "\ud800"
    assert safe_parse('"\\udc00"').value == "\udc00"
    assert safe_parse('"\\ud800\\u0041"').value == "\ud800A"
    res_bad = safe_parse('"\\ud800\\uzzzz"')
    assert res_bad.ok is False
    assert res_bad.error is not None
    assert res_bad.error.code == "syntax"
    assert res_bad.error.index == 9

    # Astral character is 1 code point in Python (index 3 for '!')
    res_astral = safe_parse('"😀"!')
    assert res_astral.ok is False
    assert res_astral.error is not None
    assert res_astral.error.code == "syntax"
    assert res_astral.error.index == 3


def test_linear_time_large_input() -> None:
    count = 500_000
    arr = list(range(count))
    t0 = time.monotonic()
    s_res = safe_stringify(arr)
    assert (time.monotonic() - t0) < 60.0
    assert s_res.ok is True

    t1 = time.monotonic()
    p_res = safe_parse(s_res.value)
    assert (time.monotonic() - t1) < 60.0
    assert p_res.ok is True
    assert len(p_res.value) == count


def test_stringify_code_point_sort_and_escaping() -> None:
    obj = {"😀": 1, "\ufffd": 2, "a": 3}
    assert safe_stringify(obj, sort_keys=True).value == '{"a":3,"\ufffd":2,"😀":1}'

    text = "\u0000\u0008\u0009\u000a\u000c\u000d\u001f\u007f\u2028\u2029😀\udfff\ud800"
    assert (
        safe_stringify(text).value
        == '"\\u0000\\b\\t\\n\\f\\r\\u001f\u007f\u2028\u2029😀\\udfff\\ud800"'
    )


def test_stringify_ecmascript_floats_and_bool_before_int() -> None:
    assert safe_stringify(True).value == "true"
    assert safe_stringify(False).value == "false"
    floats = [
        (1.0, "1"),
        (-0.0, "0"),
        (1e21, "1e+21"),
        (1e20, "100000000000000000000"),
        (1e16, "10000000000000000"),
        (1e-6, "0.000001"),
        (1e-7, "1e-7"),
        (-1.5e-6, "-0.0000015"),
        (5e-324, "5e-324"),
        (1.7976931348623157e308, "1.7976931348623157e+308"),
        (9007199254740992.0, "9007199254740992"),
    ]
    for num, expected in floats:
        assert safe_stringify(num).value == expected
    assert math.isfinite(1.0)


def test_stringify_circular_omit_depth_and_tuples() -> None:
    o: dict[str, Any] = {}
    o["self"] = o
    assert safe_stringify(o, circular="omit", space=2).value == "{}"

    parent: dict[str, Any] = {"a": {}}
    parent["a"]["up"] = parent
    assert safe_stringify(parent, circular="omit", space=2).value == '{\n  "a": {}\n}'

    # Tuple support and circular tuple via list
    assert safe_stringify((1, "x", (True, None))).value == '[1,"x",[true,null]]'
    cyc_inner: list[Any] = []
    cyc_tuple = (cyc_inner,)
    cyc_inner.append(cyc_tuple)
    assert safe_stringify(cyc_tuple).value == '[["[Circular]"]]'
    assert safe_stringify(cyc_tuple, circular="error").error is not None

    ok_128: Any = 1
    for _ in range(128):
        ok_128 = [ok_128]
    assert safe_stringify(ok_128).ok is True
    bad_129 = [ok_128]
    res_depth = safe_stringify(bad_129)
    assert res_depth.ok is False
    assert res_depth.error is not None
    assert res_depth.error.code == "depth"


def test_stringify_unsupported_values_and_keys() -> None:
    class Custom:
        pass

    for val in [b"bytes", bytearray(b"a"), {1, 2}, Custom(), 1 + 2j, {1: "a"}, {None: "a"}]:
        res = safe_stringify(val)
        assert res.ok is False
        assert res.error is not None
        assert res.error.code == "unsupported"

    # Non-str dict key with sort_keys=True must return unsupported, never raise TypeError
    res_sort = safe_stringify({1: "a", "b": "c"}, sort_keys=True)  # type: ignore[dict-item]
    assert res_sort.ok is False
    assert res_sort.error is not None
    assert res_sort.error.code == "unsupported"


def test_parse_or_edge_cases() -> None:
    assert parse_or('{"a":', "fallback") == "fallback"
    assert parse_or("[" * 200, 42) == 42
