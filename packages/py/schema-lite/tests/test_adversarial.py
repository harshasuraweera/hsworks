from __future__ import annotations

import math
import time
from types import MappingProxyType
from typing import Any

import pytest
from hsworks.schema_lite import ValidationError, assert_valid, is_valid, validate


def test_circular_value_no_recursion_error() -> None:
    circ_arr: list[Any] = []
    circ_arr.append(circ_arr)
    assert validate({"type": "array", "items": {"type": "any"}}, circ_arr).ok is True

    schema: dict[str, Any] = {"type": "string"}
    for _ in range(64):
        schema = {"type": "array", "items": schema}
    res64 = validate(schema, circ_arr)
    assert res64.ok is False
    assert len(res64.errors) == 1
    assert res64.errors[0].code == "type"
    assert res64.errors[0].path == "$" + ("[0]" * 64)

    circ_obj: dict[str, Any] = {}
    circ_obj["self"] = circ_obj
    obj_schema: dict[str, Any] = {"type": "any"}
    for _ in range(64):
        obj_schema = {"type": "object", "properties": {"self": obj_schema}}
    assert validate(obj_schema, circ_obj).ok is True


def test_exact_64_schema_depth_and_circular_schema() -> None:
    schema64: dict[str, Any] = {"type": "string"}
    val64: Any = "ok"
    for _ in range(64):
        schema64 = {"type": "array", "items": schema64}
        val64 = [val64]
    assert validate(schema64, val64).ok is True

    schema65: dict[str, Any] = {"type": "array", "items": schema64}
    with pytest.raises(ValueError):
        validate(schema65, [])
    with pytest.raises(ValueError):
        is_valid(schema65, [])

    circ_schema: dict[str, Any] = {"type": "array"}
    circ_schema["items"] = circ_schema
    with pytest.raises(ValueError):
        validate(circ_schema, [])


def test_100k_array_early_stop_linear_time() -> None:
    arr = [1] * 100_000
    t0 = time.monotonic()
    res = validate({"type": "array", "items": {"type": "string"}}, arr, max_errors=100)
    elapsed = time.monotonic() - t0
    assert res.ok is False
    assert len(res.errors) == 100
    assert res.errors[0].path == "$[0]"
    assert res.errors[99].path == "$[99]"
    assert elapsed < 1.0

    t1 = time.monotonic()
    assert is_valid({"type": "array", "items": {"type": "string"}}, arr) is False
    assert (time.monotonic() - t1) < 1.0


def test_100k_unicode_strings_linear_time() -> None:
    big_ascii = "a" * 120_000
    big_emoji = "😀" * 100_000
    t0 = time.monotonic()
    assert validate({"type": "string", "minLength": 100_000, "maxLength": 100_000}, big_emoji).ok
    assert not validate({"type": "string", "maxLength": 99_999}, big_emoji).ok
    assert validate({"type": "string", "minLength": 120_000, "maxLength": 120_000}, big_ascii).ok
    assert (time.monotonic() - t0) < 1.0


def test_code_point_property_sorting() -> None:
    schema = {
        "type": "object",
        "properties": {
            "😀": {"type": "string"},
            "\ue000": {"type": "string"},
        },
        "additionalProperties": False,
    }
    data = {"😀": 1, "\ue000": 2, "🚀": 3, "\ue001": 4}
    res = validate(schema, data)
    assert res.ok is False
    assert [e.path for e in res.errors] == [
        '$["\ue000"]',
        '$["😀"]',
        '$["\ue001"]',
        '$["🚀"]',
    ]


def test_number_parity_and_unsupported_values() -> None:
    max_safe = (1 << 53) - 1
    assert is_valid({"type": "integer"}, max_safe) is True
    assert is_valid({"type": "integer"}, -max_safe) is True
    assert is_valid({"type": "number"}, max_safe) is True

    unsupported: list[object] = [
        max_safe + 1,
        -(max_safe + 1),
        10**400,
        float("nan"),
        float("inf"),
        float("-inf"),
        1 + 2j,
        b"bytes",
        {1, 2},
        {1: "non-str-key"},
        MappingProxyType({"a": 1}),
    ]
    for val in unsupported:
        res_num = validate({"type": "number"}, val)
        assert res_num.ok is False
        assert res_num.errors[0].message == "expected number, got unsupported"

        res_int = validate({"type": "integer"}, val)
        assert res_int.ok is False
        assert res_int.errors[0].message == "expected integer, got unsupported"

        assert is_valid({"type": "any"}, val) is True

    # Bool is never number or integer
    assert validate({"type": "number"}, True).errors[0].message == "expected number, got boolean"
    assert validate({"type": "integer"}, False).errors[0].message == "expected integer, got boolean"
    assert is_valid({"type": "integer"}, -0.0) is True


def test_dunder_property_names_and_mapping_schema() -> None:
    schema = MappingProxyType(
        {
            "type": "object",
            "properties": MappingProxyType(
                {
                    "__proto__": {"type": "string"},
                    "constructor": {"type": "number"},
                }
            ),
            "additionalProperties": False,
        }
    )
    assert is_valid(schema, {"__proto__": "ok", "constructor": 1}) is True
    res = validate(schema, {"constructor": 1, "extra": 2})
    assert [(e.path, e.code) for e in res.errors] == [
        ("$.__proto__", "required"),
        ("$.extra", "additional"),
    ]


def test_check_ordering_and_short_circuiting() -> None:
    # Type mismatch skips enum and minLength
    res_type = validate({"type": "string", "enum": ["a"], "minLength": 5}, 123)
    assert [(e.code, e.message) for e in res_type.errors] == [
        ("type", "expected string, got number")
    ]

    # Enum mismatch does not skip minLength
    res_enum = validate({"type": "string", "enum": ["aaaa"], "minLength": 5}, "b")
    assert [e.code for e in res_enum.errors] == ["enum", "minLength"]

    # min before max
    res_bounds = validate({"type": "number", "min": 10, "max": 5}, 7)
    assert [e.code for e in res_bounds.errors] == ["min", "max"]

    # Nullable anyOf and enum on anyOf
    assert is_valid({"anyOf": [{"type": "string"}], "nullable": True}, None) is True
    res_any_of_enum = validate(
        {"anyOf": [{"type": "string"}, {"type": "number"}], "enum": ["a"]}, 1
    )
    assert [e.code for e in res_any_of_enum.errors] == ["enum"]


def test_path_escaping_raw_control_chars() -> None:
    res = validate(
        {"type": "object", "properties": {'a\nb\tc"\\': {"type": "string"}}},
        {'a\nb\tc"\\': 1},
    )
    assert res.ok is False
    assert res.errors[0].path == '$["a\nb\tc\\"\\\\"]'


@pytest.mark.parametrize(
    "bad_schema",
    [
        None,
        42,
        "string",
        [],
        {1: "string"},
        {"type": 123},
        {"type": None},
        {"type": "string", "optional": "true"},
        {"type": "string", "nullable": 1},
        {"type": "string", "enum": "ab"},
        {"type": "string", "enum": [{}]},
        {"type": "string", "minLength": "1"},
        {"type": "string", "maxLength": None},
        {"type": "number", "min": "0"},
        {"type": "number", "max": None},
        {"type": "array", "minItems": True},
        {"type": "array", "maxItems": []},
        {"type": "array", "items": "string"},
        {"type": "object", "properties": []},
        {"type": "object", "properties": {1: {"type": "string"}}},
        {"type": "object", "additionalProperties": "false"},
        {"anyOf": "bad"},
    ],
)
def test_schema_type_errors(bad_schema: Any) -> None:
    with pytest.raises(TypeError):
        validate(bad_schema, None)


@pytest.mark.parametrize(
    "bad_schema",
    [
        {},
        {"type": "string", "anyOf": [{"type": "string"}]},
        {"type": "string", "unknownKey": 1},
        {"type": "number", "minLength": 1},
        {"type": "string", "min": 0},
        {"type": "string", "minLength": -1},
        {"type": "string", "maxLength": 1.5},
        {"type": "string", "minLength": float("nan")},
        {"type": "string", "maxLength": float("inf")},
        {"type": "string", "minLength": 1 << 53},
        {"type": "number", "min": float("nan")},
        {"type": "number", "max": float("inf")},
        {"type": "number", "min": float("-inf")},
        {"type": "number", "min": 10**400},
        {"type": "array", "minItems": -1},
        {"type": "array", "maxItems": 2.5},
        {"type": "string", "enum": []},
        {"type": "number", "enum": [float("nan")]},
        {"type": "number", "enum": [float("inf")]},
        {"type": "number", "enum": [10**400]},
        {"anyOf": []},
        {"anyOf": [{"type": "bogus"}]},
    ],
)
def test_schema_value_errors(bad_schema: Any) -> None:
    with pytest.raises(ValueError):
        validate(bad_schema, None)


def test_invalid_max_errors_and_validation_error_fallback() -> None:
    with pytest.raises(TypeError):
        validate({"type": "any"}, 1, max_errors="1")  # type: ignore[arg-type]
    with pytest.raises(TypeError):
        validate({"type": "any"}, 1, max_errors=True)
    for bad in (0, -1, 1 << 53):
        with pytest.raises(ValueError):
            validate({"type": "any"}, 1, max_errors=bad)

    with pytest.raises(ValueError):
        assert_valid({"type": "bad"}, None)

    empty_err = ValidationError(())
    assert str(empty_err) == "validation failed"
    assert empty_err.errors == ()
    assert math.isfinite(1.0)
