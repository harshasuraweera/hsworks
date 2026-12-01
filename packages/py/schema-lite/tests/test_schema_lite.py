# Shared test vectors matching packages/js/schema-lite/test/index.test.ts and specs/schema-lite.md.
from __future__ import annotations

from typing import Any

import pytest
from hsworks.schema_lite import Issue, Result, ValidationError, assert_valid, is_valid, validate

U: dict[str, Any] = {
    "type": "object",
    "properties": {
        "name": {"type": "string", "minLength": 1},
        "age": {"type": "integer", "min": 0, "optional": True},
    },
}

VECTORS: list[tuple[str, dict[str, Any], object, list[Issue]]] = [
    ("string ok", {"type": "string"}, "hi", []),
    (
        "string type mismatch",
        {"type": "string"},
        5,
        [Issue(path="$", code="type", message="expected string, got number")],
    ),
    ("object U valid", U, {"name": "Ada"}, []),
    (
        "object U missing required",
        U,
        {},
        [Issue(path="$.name", code="required", message="required property is missing")],
    ),
    (
        "object U sorted fields & multiple errors",
        U,
        {"name": "", "age": -1.5},
        [
            Issue(path="$.age", code="type", message="expected integer, got number"),
            Issue(path="$.name", code="minLength", message="string is too short"),
        ],
    ),
    (
        "object U integer min",
        U,
        {"name": "a", "age": -1},
        [Issue(path="$.age", code="min", message="number is below the minimum")],
    ),
    (
        "object additionalProperties sorted",
        {"type": "object", "properties": {"a": {"type": "any"}}, "additionalProperties": False},
        {"a": 1, "z": 2, "b": 3},
        [
            Issue(path="$.b", code="additional", message="unexpected property"),
            Issue(path="$.z", code="additional", message="unexpected property"),
        ],
    ),
    (
        "array maxItems and element error",
        {"type": "array", "items": {"type": "number"}, "maxItems": 2},
        [1, "x", 3],
        [
            Issue(path="$", code="maxItems", message="array has too many items"),
            Issue(path="$[1]", code="type", message="expected number, got string"),
        ],
    ),
    ("nullable string accepts null", {"type": "string", "nullable": True}, None, []),
    (
        "non-nullable string rejects null",
        {"type": "string"},
        None,
        [Issue(path="$", code="type", message="expected string, got null")],
    ),
    (
        "enum mismatch",
        {"type": "string", "enum": ["a", "b"]},
        "c",
        [Issue(path="$", code="enum", message="value is not one of the allowed values")],
    ),
    (
        "anyOf mismatch",
        {"anyOf": [{"type": "string"}, {"type": "number"}]},
        True,
        [Issue(path="$", code="anyOf", message="value matches none of the alternatives")],
    ),
    (
        "quoted path with space",
        {"type": "object", "properties": {"a b": {"type": "string"}}},
        {"a b": 1},
        [Issue(path='$["a b"]', code="type", message="expected string, got number")],
    ),
    ("emoji code point length 1", {"type": "string", "maxLength": 1}, "😀", []),
    (
        "integer rejects boolean",
        {"type": "integer"},
        True,
        [Issue(path="$", code="type", message="expected integer, got boolean")],
    ),
    ("integer accepts 3.0", {"type": "integer"}, 3.0, []),
    (
        "nested array of objects path",
        {"type": "array", "items": {"type": "object", "properties": {"id": {"type": "integer"}}}},
        [{"id": 1}, {"id": "x"}],
        [Issue(path="$[1].id", code="type", message="expected integer, got string")],
    ),
]


@pytest.mark.parametrize(("label", "schema", "value", "expected"), VECTORS)
def test_vectors(
    label: str,
    schema: dict[str, Any],
    value: object,
    expected: list[Issue],
) -> None:
    del label
    res = validate(schema, value)
    if not expected:
        assert res == Result(ok=True, errors=())
        assert is_valid(schema, value) is True
        assert_valid(schema, value)
    else:
        assert res == Result(ok=False, errors=tuple(expected))
        assert is_valid(schema, value) is False


def test_unknown_schema_type_vector() -> None:
    with pytest.raises(ValueError):
        validate({"type": "strng"}, "anything")


def test_assert_valid_vector() -> None:
    with pytest.raises(ValidationError) as exc_info:
        assert_valid({"type": "string", "minLength": 1}, "")
    assert str(exc_info.value) == "$: string is too short"
    assert exc_info.value.errors == (
        Issue(path="$", code="minLength", message="string is too short"),
    )


def test_readme_example() -> None:
    schema = {
        "type": "object",
        "properties": {
            "name": {"type": "string", "minLength": 1},
            "age": {"type": "integer", "min": 0, "optional": True},
            "tags": {"type": "array", "items": {"type": "string"}, "maxItems": 3},
        },
        "additionalProperties": False,
    }

    assert validate(schema, {"name": "Ada", "tags": ["x"]}) == Result(ok=True, errors=())
    assert validate(schema, {"name": "", "age": 1.5, "tags": ["x", 2], "extra": 1}) == Result(
        ok=False,
        errors=(
            Issue(path="$.age", code="type", message="expected integer, got number"),
            Issue(path="$.name", code="minLength", message="string is too short"),
            Issue(path="$.tags[1]", code="type", message="expected string, got number"),
            Issue(path="$.extra", code="additional", message="unexpected property"),
        ),
    )
    assert is_valid(schema, {}) is False
    with pytest.raises(ValidationError, match=r"\$\.name: string is too short \(and 1 more\)"):
        assert_valid(schema, {"name": ""})


def test_all_node_types_and_bounds() -> None:
    assert validate({"type": "any"}, {"x": 1}) == Result(ok=True)
    assert validate({"type": "any"}, float("nan")) == Result(ok=True)
    assert validate({"type": "boolean"}, False) == Result(ok=True)
    assert validate({"type": "null"}, None) == Result(ok=True)
    assert validate({"type": "number", "min": 1.5, "max": 2.5}, 2.0) == Result(ok=True)
    assert validate({"type": "number", "min": 1.5, "max": 2.5}, 1.0) == Result(
        ok=False,
        errors=(Issue(path="$", code="min", message="number is below the minimum"),),
    )
    assert validate({"type": "number", "min": 1.5, "max": 2.5}, 3.0) == Result(
        ok=False,
        errors=(Issue(path="$", code="max", message="number is above the maximum"),),
    )
    assert validate({"type": "string", "maxLength": 1}, "e\u0301") == Result(
        ok=False,
        errors=(Issue(path="$", code="maxLength", message="string is too long"),),
    )
    assert validate({"type": "array", "minItems": 2}, [1]) == Result(
        ok=False,
        errors=(Issue(path="$", code="minItems", message="array has too few items"),),
    )
    assert validate({"type": "array"}, (1, "two", None)) == Result(ok=True)
    assert validate({"type": "object"}, {}) == Result(ok=True)
    assert validate({"anyOf": [{"type": "string"}, {"type": "number"}]}, 42) == Result(ok=True)


def test_path_formatting() -> None:
    schema: dict[str, Any] = {
        "type": "object",
        "properties": {
            "user": {
                "type": "object",
                "properties": {"tags": {"type": "array", "items": {"type": "string"}}},
            },
            "x.y": {"type": "array", "items": {"type": "number"}},
            "": {"type": "boolean"},
            'a"b\\c': {"type": "string"},
            "0abc": {"type": "string"},
            "café": {"type": "string"},
        },
    }
    res = validate(
        schema,
        {
            "user": {"tags": ["a", "b", 3]},
            "x.y": ["bad"],
            "": "no",
            'a"b\\c': 1,
            "0abc": 2,
            "café": 3,
        },
    )
    assert res.ok is False
    assert [e.path for e in res.errors] == [
        '$[""]',
        '$["0abc"]',
        '$["a\\"b\\\\c"]',
        '$["café"]',
        "$.user.tags[2]",
        '$["x.y"][0]',
    ]


def test_enum_type_awareness() -> None:
    assert is_valid({"type": "number", "enum": [1]}, 1.0) is True
    assert is_valid({"type": "any", "enum": [1]}, True) is False
    assert is_valid({"type": "any", "enum": [True, None]}, None) is True
    assert is_valid({"type": "any", "enum": [True]}, None) is False
