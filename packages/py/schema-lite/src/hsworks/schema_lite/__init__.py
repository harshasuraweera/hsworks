"""Minimal runtime schema validation with readable error paths."""

from __future__ import annotations

import math
import re
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from typing import Any, Union

__all__ = [
    "Issue",
    "Result",
    "ValidationError",
    "assert_valid",
    "is_valid",
    "validate",
]

EnumPrimitive = Union[str, int, float, bool, None]

_MAX_SCHEMA_DEPTH = 64
_MAX_VALUE_DEPTH = 128
_DEFAULT_MAX_ERRORS = 100
_MAX_SAFE_INT = (1 << 53) - 1

_ASCII_IDENT_RE = re.compile(r"[A-Za-z_][A-Za-z0-9_]*")

_COMMON_KEYS = ("optional", "nullable", "enum")
_ALLOWED_KEYS_BY_TYPE: dict[str, frozenset[str]] = {
    "any": frozenset(("type", *_COMMON_KEYS)),
    "string": frozenset(("type", *_COMMON_KEYS, "minLength", "maxLength")),
    "number": frozenset(("type", *_COMMON_KEYS, "min", "max")),
    "integer": frozenset(("type", *_COMMON_KEYS, "min", "max")),
    "boolean": frozenset(("type", *_COMMON_KEYS)),
    "null": frozenset(("type", *_COMMON_KEYS)),
    "array": frozenset(("type", *_COMMON_KEYS, "items", "minItems", "maxItems")),
    "object": frozenset(("type", *_COMMON_KEYS, "properties", "additionalProperties")),
}
_ALLOWED_ANY_OF_KEYS = frozenset(("anyOf", *_COMMON_KEYS))


@dataclass(frozen=True)
class Issue:
    """A single validation failure with its JSON-like path, error code, and message."""

    path: str
    code: str
    message: str


@dataclass(frozen=True)
class Result:
    """Validation outcome returned by :func:`validate`."""

    ok: bool
    errors: tuple[Issue, ...] = ()


class ValidationError(ValueError):
    """Error raised by :func:`assert_valid` when a value fails validation."""

    errors: tuple[Issue, ...]

    def __init__(self, errors: Sequence[Issue]) -> None:
        self.errors = tuple(errors)
        if self.errors:
            first = self.errors[0]
            suffix = f" (and {len(self.errors) - 1} more)" if len(self.errors) > 1 else ""
            msg = f"{first.path}: {first.message}{suffix}"
        else:
            msg = "validation failed"
        super().__init__(msg)


@dataclass(frozen=True)
class _CompiledNode:
    kind: str
    optional: bool = False
    nullable: bool = False
    enum_values: tuple[EnumPrimitive, ...] | None = None
    min_length: int | None = None
    max_length: int | None = None
    min_num: int | float | None = None
    max_num: int | float | None = None
    items: _CompiledNode | None = None
    min_items: int | None = None
    max_items: int | None = None
    properties: tuple[tuple[str, _CompiledNode], ...] = ()
    property_set: frozenset[str] = frozenset()
    additional_properties: bool = True
    alternatives: tuple[_CompiledNode, ...] = ()


_DEFAULT_ANY_NODE = _CompiledNode(kind="any")


def _format_prop_path(base: str, key: str) -> str:
    if _ASCII_IDENT_RE.fullmatch(key) is not None:
        return f"{base}.{key}"
    escaped = key.replace("\\", "\\\\").replace('"', '\\"')
    return f'{base}["{escaped}"]'


def _parse_bool(value: object, name: str) -> bool:
    if not isinstance(value, bool):
        raise TypeError(f"schema-lite: {name} must be a boolean")
    return value


def _parse_non_neg_safe_int(value: object, name: str) -> int:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise TypeError(f"schema-lite: {name} must be a number")
    if isinstance(value, float):
        if not math.isfinite(value) or not value.is_integer() or value < 0 or value > _MAX_SAFE_INT:
            raise ValueError(f"schema-lite: {name} must be a non-negative integer")
        return int(value)
    if value < 0 or value > _MAX_SAFE_INT:
        raise ValueError(f"schema-lite: {name} must be a non-negative integer")
    return value


def _parse_finite_number(value: object, name: str) -> int | float:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise TypeError(f"schema-lite: {name} must be a number")
    if isinstance(value, float):
        if not math.isfinite(value):
            raise ValueError(f"schema-lite: {name} must be a finite number")
        return value
    try:
        as_float = float(value)
    except OverflowError as exc:
        raise ValueError(f"schema-lite: {name} must be a finite number") from exc
    if not math.isfinite(as_float):
        raise ValueError(f"schema-lite: {name} must be a finite number")
    return value


def _parse_enum(value: object) -> tuple[EnumPrimitive, ...]:
    if not isinstance(value, (list, tuple)):
        raise TypeError("schema-lite: enum must be a list or tuple")
    if len(value) == 0:
        raise ValueError("schema-lite: enum must not be empty")
    out: list[EnumPrimitive] = []
    for item in value:
        if item is None or isinstance(item, (bool, str)):
            out.append(item)
        elif isinstance(item, (int, float)):
            out.append(_parse_finite_number(item, "enum element"))
        else:
            raise TypeError("schema-lite: enum values must be str, int, float, bool, or None")
    return tuple(out)


def _compile_schema(node: object, depth: int) -> _CompiledNode:
    if not isinstance(node, Mapping):
        raise TypeError("schema-lite: schema must be a mapping")
    if depth > _MAX_SCHEMA_DEPTH:
        raise ValueError(
            f"schema-lite: schema nesting exceeds maximum depth of {_MAX_SCHEMA_DEPTH}"
        )

    for key in node:
        if not isinstance(key, str):
            raise TypeError("schema-lite: schema keys must be strings")

    has_type = "type" in node
    has_any_of = "anyOf" in node

    if has_type and has_any_of:
        raise ValueError('schema-lite: schema node cannot have both "type" and "anyOf"')
    if not has_type and not has_any_of:
        raise ValueError('schema-lite: schema node must specify "type" or "anyOf"')

    if has_type:
        raw_type = node["type"]
        if not isinstance(raw_type, str):
            raise TypeError("schema-lite: type must be a string")
        if raw_type not in _ALLOWED_KEYS_BY_TYPE:
            raise ValueError(f'schema-lite: unknown schema type "{raw_type}"')
        kind = raw_type
        allowed = _ALLOWED_KEYS_BY_TYPE[kind]
    else:
        kind = "anyOf"
        allowed = _ALLOWED_ANY_OF_KEYS

    for key in node:
        if key not in allowed:
            raise ValueError(f'schema-lite: unknown or misplaced keyword "{key}"')

    optional = _parse_bool(node["optional"], "optional") if "optional" in node else False
    nullable = _parse_bool(node["nullable"], "nullable") if "nullable" in node else False
    enum_values = _parse_enum(node["enum"]) if "enum" in node else None

    if kind in ("any", "boolean", "null"):
        return _CompiledNode(
            kind=kind, optional=optional, nullable=nullable, enum_values=enum_values
        )

    if kind == "string":
        min_length = (
            _parse_non_neg_safe_int(node["minLength"], "minLength") if "minLength" in node else None
        )
        max_length = (
            _parse_non_neg_safe_int(node["maxLength"], "maxLength") if "maxLength" in node else None
        )
        return _CompiledNode(
            kind=kind,
            optional=optional,
            nullable=nullable,
            enum_values=enum_values,
            min_length=min_length,
            max_length=max_length,
        )

    if kind in ("number", "integer"):
        min_num = _parse_finite_number(node["min"], "min") if "min" in node else None
        max_num = _parse_finite_number(node["max"], "max") if "max" in node else None
        return _CompiledNode(
            kind=kind,
            optional=optional,
            nullable=nullable,
            enum_values=enum_values,
            min_num=min_num,
            max_num=max_num,
        )

    if kind == "array":
        items = _compile_schema(node["items"], depth + 1) if "items" in node else _DEFAULT_ANY_NODE
        min_items = (
            _parse_non_neg_safe_int(node["minItems"], "minItems") if "minItems" in node else None
        )
        max_items = (
            _parse_non_neg_safe_int(node["maxItems"], "maxItems") if "maxItems" in node else None
        )
        return _CompiledNode(
            kind=kind,
            optional=optional,
            nullable=nullable,
            enum_values=enum_values,
            items=items,
            min_items=min_items,
            max_items=max_items,
        )

    if kind == "object":
        props: list[tuple[str, _CompiledNode]] = []
        prop_names: set[str] = set()
        if "properties" in node:
            raw_props = node["properties"]
            if not isinstance(raw_props, Mapping):
                raise TypeError("schema-lite: properties must be a mapping")
            for prop_name, prop_schema in raw_props.items():
                if not isinstance(prop_name, str):
                    raise TypeError("schema-lite: property names must be strings")
                prop_names.add(prop_name)
                props.append((prop_name, _compile_schema(prop_schema, depth + 1)))
            props.sort(key=lambda pair: pair[0])
        additional = (
            _parse_bool(node["additionalProperties"], "additionalProperties")
            if "additionalProperties" in node
            else True
        )
        return _CompiledNode(
            kind=kind,
            optional=optional,
            nullable=nullable,
            enum_values=enum_values,
            properties=tuple(props),
            property_set=frozenset(prop_names),
            additional_properties=additional,
        )

    raw_any_of = node["anyOf"]
    if not isinstance(raw_any_of, (list, tuple)):
        raise TypeError("schema-lite: anyOf must be a list or tuple")
    if len(raw_any_of) == 0:
        raise ValueError("schema-lite: anyOf must not be empty")
    alternatives = tuple(_compile_schema(alt, depth + 1) for alt in raw_any_of)
    return _CompiledNode(
        kind="anyOf",
        optional=optional,
        nullable=nullable,
        enum_values=enum_values,
        alternatives=alternatives,
    )


def _value_type_name(value: object) -> str:
    if value is None:
        return "null"
    if isinstance(value, bool):
        return "boolean"
    if isinstance(value, int):
        return "number" if abs(value) <= _MAX_SAFE_INT else "unsupported"
    if isinstance(value, float):
        return "number" if math.isfinite(value) else "unsupported"
    if isinstance(value, str):
        return "string"
    if isinstance(value, (list, tuple)):
        return "array"
    if isinstance(value, dict) and all(isinstance(k, str) for k in value):
        return "object"
    return "unsupported"


def _matches_enum(value: object, allowed: tuple[EnumPrimitive, ...]) -> bool:
    if value is None:
        return any(item is None for item in allowed)
    if isinstance(value, bool):
        return any(isinstance(item, bool) and item is value for item in allowed)
    if isinstance(value, str):
        return any(isinstance(item, str) and item == value for item in allowed)
    if isinstance(value, int):
        if abs(value) > _MAX_SAFE_INT:
            return False
        return any(
            not isinstance(item, bool) and isinstance(item, (int, float)) and value == item
            for item in allowed
        )
    if isinstance(value, float):
        if not math.isfinite(value):
            return False
        return any(
            not isinstance(item, bool) and isinstance(item, (int, float)) and value == item
            for item in allowed
        )
    return False


def _validate_node(
    node: _CompiledNode,
    value: object,
    path: str,
    depth: int,
    errors: list[Issue],
    max_errors: int,
) -> None:
    if len(errors) >= max_errors:
        return

    if depth > _MAX_VALUE_DEPTH:
        errors.append(Issue(path=path, code="depth", message="value is nested too deeply"))
        return

    if value is None and node.nullable:
        return

    if node.kind not in ("anyOf", "any"):
        actual = _value_type_name(value)
        if node.kind == "integer":
            if isinstance(value, bool):
                type_match = False
            elif isinstance(value, int):
                type_match = abs(value) <= _MAX_SAFE_INT
            elif isinstance(value, float):
                type_match = math.isfinite(value) and value.is_integer()
            else:
                type_match = False
        else:
            type_match = actual == node.kind
        if not type_match:
            errors.append(
                Issue(path=path, code="type", message=f"expected {node.kind}, got {actual}")
            )
            return

    if node.enum_values is not None and not _matches_enum(value, node.enum_values):
        errors.append(
            Issue(path=path, code="enum", message="value is not one of the allowed values")
        )
        if len(errors) >= max_errors:
            return

    if node.kind in ("any", "boolean", "null"):
        return

    if node.kind == "string":
        assert isinstance(value, str)
        length = len(value)
        if node.min_length is not None and length < node.min_length:
            errors.append(Issue(path=path, code="minLength", message="string is too short"))
            if len(errors) >= max_errors:
                return
        if node.max_length is not None and length > node.max_length:
            errors.append(Issue(path=path, code="maxLength", message="string is too long"))
        return

    if node.kind in ("number", "integer"):
        assert isinstance(value, (int, float)) and not isinstance(value, bool)
        if node.min_num is not None and value < node.min_num:
            errors.append(Issue(path=path, code="min", message="number is below the minimum"))
            if len(errors) >= max_errors:
                return
        if node.max_num is not None and value > node.max_num:
            errors.append(Issue(path=path, code="max", message="number is above the maximum"))
        return

    if node.kind == "array":
        assert isinstance(value, (list, tuple))
        item_node = node.items if node.items is not None else _DEFAULT_ANY_NODE
        if node.min_items is not None and len(value) < node.min_items:
            errors.append(Issue(path=path, code="minItems", message="array has too few items"))
            if len(errors) >= max_errors:
                return
        if node.max_items is not None and len(value) > node.max_items:
            errors.append(Issue(path=path, code="maxItems", message="array has too many items"))
            if len(errors) >= max_errors:
                return
        for idx, item in enumerate(value):
            if len(errors) >= max_errors:
                return
            _validate_node(item_node, item, f"{path}[{idx}]", depth + 1, errors, max_errors)
        return

    if node.kind == "object":
        assert isinstance(value, dict)
        for prop_name, prop_node in node.properties:
            if len(errors) >= max_errors:
                return
            child_path = _format_prop_path(path, prop_name)
            if prop_name not in value:
                if not prop_node.optional:
                    errors.append(
                        Issue(
                            path=child_path,
                            code="required",
                            message="required property is missing",
                        )
                    )
                continue
            _validate_node(prop_node, value[prop_name], child_path, depth + 1, errors, max_errors)

        if not node.additional_properties:
            extra_keys = sorted(k for k in value if k not in node.property_set)
            for extra_key in extra_keys:
                if len(errors) >= max_errors:
                    return
                errors.append(
                    Issue(
                        path=_format_prop_path(path, extra_key),
                        code="additional",
                        message="unexpected property",
                    )
                )
        return

    for alt in node.alternatives:
        probe: list[Issue] = []
        _validate_node(alt, value, path, depth, probe, 1)
        if not probe:
            return
    errors.append(Issue(path=path, code="anyOf", message="value matches none of the alternatives"))


def validate(
    schema: Mapping[str, Any],
    value: object,
    *,
    max_errors: int = _DEFAULT_MAX_ERRORS,
) -> Result:
    """Validate ``value`` against ``schema`` and collect up to ``max_errors`` issues.

    Raises:
        TypeError: If ``schema`` is not a mapping, or a keyword / ``max_errors`` has the wrong type.
        ValueError: If ``schema`` is structurally invalid or ``max_errors`` is not a positive
            safe integer.
    """
    if isinstance(max_errors, bool) or not isinstance(max_errors, int):
        raise TypeError("schema-lite: max_errors must be an integer")
    if max_errors < 1 or max_errors > _MAX_SAFE_INT:
        raise ValueError("schema-lite: max_errors must be a positive safe integer")

    compiled = _compile_schema(schema, 0)
    errors: list[Issue] = []
    _validate_node(compiled, value, "$", 0, errors, max_errors)
    if not errors:
        return Result(ok=True)
    return Result(ok=False, errors=tuple(errors))


def is_valid(schema: Mapping[str, Any], value: object) -> bool:
    """Return ``True`` if ``value`` satisfies ``schema``, ``False`` otherwise.

    Raises:
        TypeError: If ``schema`` is not a mapping or a keyword has the wrong type.
        ValueError: If ``schema`` is structurally invalid.
    """
    return validate(schema, value, max_errors=1).ok


def assert_valid(
    schema: Mapping[str, Any],
    value: object,
    *,
    max_errors: int = _DEFAULT_MAX_ERRORS,
) -> None:
    """Validate ``value`` against ``schema`` and raise :class:`ValidationError` on failure.

    Raises:
        TypeError: If ``schema`` is not a mapping, or a keyword / ``max_errors`` has the wrong type.
        ValueError: If ``schema`` is structurally invalid or ``max_errors`` is not a positive
            safe integer.
        ValidationError: If ``value`` fails validation.
    """
    result = validate(schema, value, max_errors=max_errors)
    if not result.ok:
        raise ValidationError(result.errors)
