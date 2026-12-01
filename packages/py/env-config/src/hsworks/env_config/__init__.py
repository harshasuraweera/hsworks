"""Load typed, validated configuration from environment variables and ``.env`` text."""

from __future__ import annotations

import math
import os
import re
from collections.abc import Mapping
from dataclasses import dataclass
from types import MappingProxyType
from typing import Any

__all__ = ["ConfigError", "ConfigIssue", "Field", "load_config"]

_VALID_TYPES = frozenset({"string", "integer", "number", "boolean", "list"})
_FORBIDDEN_KEYS = frozenset({"__proto__", "constructor", "prototype"})
_KEY_PATTERN = re.compile(r"[A-Za-z_][A-Za-z0-9_]*")
_INT_PATTERN = re.compile(r"[+-]?[0-9]+")
_NUMBER_PATTERN = re.compile(r"[+-]?([0-9]+(?:\.[0-9]*)?|\.[0-9]+)(?:[eE][+-]?[0-9]+)?")
_CAMEL_BOUNDARY = re.compile(r"([a-z0-9])([A-Z])")
_MAX_SAFE_INT = 9007199254740991
_TRUE_VALUES = frozenset({"true", "1", "yes", "on"})
_FALSE_VALUES = frozenset({"false", "0", "no", "off"})


@dataclass(frozen=True)
class Field:
    """Schema definition for a single configuration field."""

    type: str = "string"
    env: str | None = None
    default: object = None
    optional: bool = False
    allow_empty: bool = False
    min: float | None = None
    max: float | None = None
    one_of: tuple[str, ...] | None = None


@dataclass(frozen=True)
class ConfigIssue:
    """Validation issue reported for a single configuration field."""

    env: str
    code: str
    message: str


class ConfigError(ValueError):
    """Raised when one or more configuration fields are missing or invalid."""

    issues: tuple[ConfigIssue, ...]

    def __init__(self, message: str, issues: tuple[ConfigIssue, ...] = ()) -> None:
        super().__init__(message)
        self.issues = tuple(issues)


@dataclass(frozen=True)
class _ValidatedField:
    key: str
    env_name: str
    type: str
    has_default: bool
    default_value: object
    optional: bool
    allow_empty: bool
    min: float | None
    max: float | None
    one_of: tuple[str, ...] | None


def _to_env_name(key: str) -> str:
    return _CAMEL_BOUNDARY.sub(r"\1_\2", key).upper()


def _ascii_lower(text: str) -> str:
    return "".join(chr(ord(ch) + 32) if "A" <= ch <= "Z" else ch for ch in text)


def _trim_ascii_space_tab(text: str) -> str:
    start = 0
    end = len(text)
    while start < end and text[start] in (" ", "\t"):
        start += 1
    while end > start and text[end - 1] in (" ", "\t"):
        end -= 1
    return text[start:end]


def _parse_dotenv(text: str) -> dict[str, str]:
    result: dict[str, str] = {}
    length = len(text)
    i = 1 if length > 0 and text[0] == "\ufeff" else 0
    line = 1

    while i < length:
        while i < length:
            ch = text[i]
            if ch in (" ", "\t"):
                i += 1
            elif ch == "\r":
                i += 2 if i + 1 < length and text[i + 1] == "\n" else 1
                line += 1
            elif ch == "\n":
                i += 1
                line += 1
            else:
                break
        if i >= length:
            break

        if text[i] == "#":
            while i < length and text[i] not in ("\r", "\n"):
                i += 1
            continue

        # Optional `export` prefix only when followed by at least one space or tab.
        if text.startswith("export", i) and i + 6 < length and text[i + 6] in (" ", "\t"):
            i += 6
            while i < length and text[i] in (" ", "\t"):
                i += 1

        key_line = line
        key_start = i
        while i < length and text[i] not in (" ", "\t", "=", "\r", "\n"):
            i += 1
        key = text[key_start:i]
        if _KEY_PATTERN.fullmatch(key) is None:
            raise ValueError(f"parse_dotenv: invalid key at line {key_line}")

        while i < length and text[i] in (" ", "\t"):
            i += 1
        if i >= length or text[i] != "=":
            raise ValueError(f"parse_dotenv: missing '=' at line {key_line}")
        i += 1  # consume '='
        while i < length and text[i] in (" ", "\t"):
            i += 1

        quote = text[i] if i < length else None
        if quote in ('"', "'"):
            open_line = line
            i += 1  # consume opening quote
            chunks: list[str] = []
            seg_start = i
            closed = False

            if quote == '"':
                while i < length:
                    ch = text[i]
                    if ch == '"':
                        chunks.append(text[seg_start:i])
                        i += 1
                        closed = True
                        break
                    if ch == "\\":
                        chunks.append(text[seg_start:i])
                        i += 1
                        if i >= length:
                            chunks.append("\\")
                            seg_start = i
                            break
                        nxt = text[i]
                        if nxt == "n":
                            chunks.append("\n")
                            i += 1
                        elif nxt == "r":
                            chunks.append("\r")
                            i += 1
                        elif nxt == "t":
                            chunks.append("\t")
                            i += 1
                        elif nxt in ('"', "\\"):
                            chunks.append(nxt)
                            i += 1
                        elif nxt == "\r":
                            chunks.append("\\\n")
                            i += 2 if i + 1 < length and text[i + 1] == "\n" else 1
                            line += 1
                        elif nxt == "\n":
                            chunks.append("\\\n")
                            i += 1
                            line += 1
                        else:
                            chunks.append(f"\\{nxt}")
                            i += 1
                        seg_start = i
                    elif ch == "\r":
                        chunks.append(text[seg_start:i])
                        chunks.append("\n")
                        i += 2 if i + 1 < length and text[i + 1] == "\n" else 1
                        line += 1
                        seg_start = i
                    elif ch == "\n":
                        chunks.append(text[seg_start:i])
                        chunks.append("\n")
                        i += 1
                        line += 1
                        seg_start = i
                    else:
                        i += 1
            else:
                while i < length:
                    ch = text[i]
                    if ch == "'":
                        chunks.append(text[seg_start:i])
                        i += 1
                        closed = True
                        break
                    if ch == "\r":
                        chunks.append(text[seg_start:i])
                        chunks.append("\n")
                        i += 2 if i + 1 < length and text[i + 1] == "\n" else 1
                        line += 1
                        seg_start = i
                    elif ch == "\n":
                        chunks.append(text[seg_start:i])
                        chunks.append("\n")
                        i += 1
                        line += 1
                        seg_start = i
                    else:
                        i += 1

            if not closed:
                raise ValueError(f"parse_dotenv: unterminated quote at line {open_line}")
            value = "".join(chunks)

            while i < length and text[i] in (" ", "\t"):
                i += 1
            if i < length and text[i] not in ("\r", "\n", "#"):
                raise ValueError(
                    f"parse_dotenv: unexpected characters after quoted value at line {line}"
                )
            if i < length and text[i] == "#":
                while i < length and text[i] not in ("\r", "\n"):
                    i += 1
            if i < length and text[i] == "\r":
                i += 2 if i + 1 < length and text[i + 1] == "\n" else 1
                line += 1
            elif i < length and text[i] == "\n":
                i += 1
                line += 1
        else:
            val_start = i
            while i < length:
                ch = text[i]
                if ch in ("\r", "\n"):
                    break
                if ch == "#" and (i == val_start or text[i - 1] in (" ", "\t")):
                    break
                i += 1
            val_end = i
            while val_end > val_start and text[val_end - 1] in (" ", "\t"):
                val_end -= 1
            value = text[val_start:val_end]

            if i < length and text[i] == "#":
                while i < length and text[i] not in ("\r", "\n"):
                    i += 1
            if i < length and text[i] == "\r":
                i += 2 if i + 1 < length and text[i + 1] == "\n" else 1
                line += 1
            elif i < length and text[i] == "\n":
                i += 1
                line += 1

        result[key] = value

    return result


def _validate_default(key: str, field_type: str, value: object) -> object:
    if field_type == "string":
        if not isinstance(value, str):
            raise TypeError(f'load_config: default for "{key}" must be a str')
        return value
    if field_type == "integer":
        if isinstance(value, bool) or not isinstance(value, int):
            raise TypeError(f'load_config: default for "{key}" must be a safe int')
        if abs(value) > _MAX_SAFE_INT:
            raise TypeError(f'load_config: default for "{key}" must be a safe int')
        return value
    if field_type == "number":
        if isinstance(value, bool) or not isinstance(value, (int, float)):
            raise TypeError(f'load_config: default for "{key}" must be a number')
        if not math.isfinite(value):
            raise ValueError(f'load_config: default for "{key}" must be finite')
        return 0.0 if isinstance(value, float) and value == 0.0 else value
    if field_type == "boolean":
        if not isinstance(value, bool):
            raise TypeError(f'load_config: default for "{key}" must be a bool')
        return value
    if not isinstance(value, (list, tuple)) or not all(isinstance(item, str) for item in value):
        raise TypeError(f'load_config: default for "{key}" must be a sequence of str')
    return list(value)


def _validate_field(key: str, field: object, prefix: str) -> _ValidatedField:
    if not isinstance(field, Field):
        raise TypeError(f'load_config: schema field "{key}" must be a Field')

    if not isinstance(field.type, str):
        raise TypeError(f'load_config: field "{key}".type must be a str')
    if field.type not in _VALID_TYPES:
        raise ValueError(f'load_config: unknown field type "{field.type}" for "{key}"')

    if field.env is not None:
        if not isinstance(field.env, str):
            raise TypeError(f'load_config: field "{key}".env must be a str')
        if len(field.env) == 0:
            raise ValueError(f'load_config: field "{key}".env must not be empty')
        env_name = field.env
    else:
        env_name = prefix + _to_env_name(key)

    if not isinstance(field.optional, bool):
        raise TypeError(f'load_config: field "{key}".optional must be a bool')
    if not isinstance(field.allow_empty, bool):
        raise TypeError(f'load_config: field "{key}".allow_empty must be a bool')

    if field.min is not None:
        if isinstance(field.min, bool) or not isinstance(field.min, (int, float)):
            raise TypeError(f'load_config: field "{key}".min must be a number')
        if not math.isfinite(field.min):
            raise ValueError(f'load_config: field "{key}".min must be finite')
    if field.max is not None:
        if isinstance(field.max, bool) or not isinstance(field.max, (int, float)):
            raise TypeError(f'load_config: field "{key}".max must be a number')
        if not math.isfinite(field.max):
            raise ValueError(f'load_config: field "{key}".max must be finite')

    if (field.min is not None or field.max is not None) and field.type not in (
        "integer",
        "number",
        "list",
    ):
        raise ValueError(f'load_config: min/max is not supported for type "{field.type}" on "{key}"')
    if field.min is not None and field.max is not None and field.min > field.max:
        raise ValueError(f'load_config: min ({field.min}) exceeds max ({field.max}) on "{key}"')

    one_of: tuple[str, ...] | None = None
    if field.one_of is not None:
        if not isinstance(field.one_of, (tuple, list)) or not all(
            isinstance(item, str) for item in field.one_of
        ):
            raise TypeError(f'load_config: field "{key}".one_of must be a tuple or list of str')
        if field.type not in ("string", "list"):
            raise ValueError(
                f'load_config: one_of is not supported for type "{field.type}" on "{key}"'
            )
        one_of = tuple(field.one_of)

    has_default = field.default is not None
    default_value = _validate_default(key, field.type, field.default) if has_default else None

    return _ValidatedField(
        key=key,
        env_name=env_name,
        type=field.type,
        has_default=has_default,
        default_value=default_value,
        optional=field.optional,
        allow_empty=field.allow_empty,
        min=field.min,
        max=field.max,
        one_of=one_of,
    )


def _parse_safe_int(raw: str) -> int | None:
    if _INT_PATTERN.fullmatch(raw) is None:
        return None
    idx = 1 if raw[0] in ("+", "-") else 0
    while idx < len(raw) and raw[idx] == "0":
        idx += 1
    if len(raw) - idx > 16:
        return None
    parsed = int(raw)
    if abs(parsed) > _MAX_SAFE_INT:
        return None
    return 0 if parsed == 0 else parsed


def _coerce_and_check(field: _ValidatedField, raw: str) -> tuple[bool, Any]:
    env_name = field.env_name
    field_type = field.type

    if field_type == "string":
        if field.one_of is not None and raw not in field.one_of:
            allowed = ", ".join(field.one_of)
            return False, ConfigIssue(
                env=env_name,
                code="not_allowed",
                message=f"{env_name} must be one of: {allowed}",
            )
        return True, raw

    if field_type == "integer":
        parsed = _parse_safe_int(raw)
        if parsed is None:
            return False, ConfigIssue(
                env=env_name,
                code="invalid_type",
                message=f"{env_name} must be an integer",
            )
        if (field.min is not None and parsed < field.min) or (
            field.max is not None and parsed > field.max
        ):
            return False, ConfigIssue(
                env=env_name,
                code="out_of_range",
                message=f"{env_name} is out of range",
            )
        return True, parsed

    if field_type == "number":
        if _NUMBER_PATTERN.fullmatch(raw) is None:
            return False, ConfigIssue(
                env=env_name,
                code="invalid_type",
                message=f"{env_name} must be a number",
            )
        parsed_num = float(raw)
        if not math.isfinite(parsed_num):
            return False, ConfigIssue(
                env=env_name,
                code="invalid_type",
                message=f"{env_name} must be a number",
            )
        if parsed_num == 0.0:
            parsed_num = 0.0
        if (field.min is not None and parsed_num < field.min) or (
            field.max is not None and parsed_num > field.max
        ):
            return False, ConfigIssue(
                env=env_name,
                code="out_of_range",
                message=f"{env_name} is out of range",
            )
        return True, parsed_num

    if field_type == "boolean":
        if len(raw) <= 5:
            lowered = _ascii_lower(raw)
            if lowered in _TRUE_VALUES:
                return True, True
            if lowered in _FALSE_VALUES:
                return True, False
        return False, ConfigIssue(
            env=env_name,
            code="invalid_type",
            message=f"{env_name} must be a boolean",
        )

    # field_type == "list"
    items = [trimmed for part in raw.split(",") if (trimmed := _trim_ascii_space_tab(part))]
    if (field.min is not None and len(items) < field.min) or (
        field.max is not None and len(items) > field.max
    ):
        return False, ConfigIssue(
            env=env_name,
            code="out_of_range",
            message=f"{env_name} is out of range",
        )
    if field.one_of is not None:
        allowed_set = set(field.one_of)
        for item in items:
            if item not in allowed_set:
                allowed = ", ".join(field.one_of)
                return False, ConfigIssue(
                    env=env_name,
                    code="not_allowed",
                    message=f"{env_name} must be one of: {allowed}",
                )
    return True, items


def load_config(
    schema: Mapping[str, Field],
    *,
    env: Mapping[str, str | None] | None = None,
    dotenv: str | None = None,
    prefix: str = "",
) -> Mapping[str, Any]:
    """Load, coerce, and validate typed configuration from environment variables.

    Optionally layers ``env`` (defaulting to ``os.environ``) over parsed ``dotenv``
    text. Evaluates every field in ``schema`` and raises :class:`ConfigError` once
    if any field is missing or invalid. Returns a read-only ``MappingProxyType``
    preserving schema key order.

    Raises:
        TypeError: If ``schema``, ``env``, ``dotenv``, ``prefix``, a field, or a
            field ``default`` has the wrong type.
        ValueError: If a schema key is invalid, a field type is unknown, constraints
            are misplaced, ``min > max``, ``field.env`` is empty, or ``dotenv`` text
            is malformed.
        ConfigError: If one or more fields are missing or fail validation.
    """
    if not isinstance(schema, Mapping):
        raise TypeError("load_config: schema must be a mapping")
    if env is not None and not isinstance(env, Mapping):
        raise TypeError("load_config: env must be a mapping or None")
    if dotenv is not None and not isinstance(dotenv, str):
        raise TypeError("load_config: dotenv must be a str or None")
    if not isinstance(prefix, str):
        raise TypeError("load_config: prefix must be a str")

    env_map: Mapping[str, str | None] = os.environ if env is None else env

    fields: list[_ValidatedField] = []
    for key, raw_field in schema.items():
        if not isinstance(key, str):
            raise TypeError("load_config: schema keys must be str")
        if key in _FORBIDDEN_KEYS or _KEY_PATTERN.fullmatch(key) is None:
            raise ValueError(f'load_config: invalid schema key "{key}"')
        fields.append(_validate_field(key, raw_field, prefix))

    dotenv_map = _parse_dotenv(dotenv) if dotenv is not None else None

    result: dict[str, Any] = {}
    issues: list[ConfigIssue] = []

    for field in fields:
        raw: str | None = None
        if field.env_name in env_map:
            env_val = env_map[field.env_name]
            if env_val is not None:
                if not isinstance(env_val, str):
                    raise TypeError(
                        f'load_config: env["{field.env_name}"] must be a str or None'
                    )
                raw = env_val
            elif dotenv_map is not None and field.env_name in dotenv_map:
                raw = dotenv_map[field.env_name]
        elif dotenv_map is not None and field.env_name in dotenv_map:
            raw = dotenv_map[field.env_name]

        if raw is None or (raw == "" and not field.allow_empty):
            if field.has_default:
                result[field.key] = (
                    list(field.default_value)  # type: ignore[arg-type]
                    if field.type == "list"
                    else field.default_value
                )
            elif field.optional:
                result[field.key] = None
            else:
                issues.append(
                    ConfigIssue(
                        env=field.env_name,
                        code="missing",
                        message=f"{field.env_name} is required",
                    )
                )
            continue

        ok, value_or_issue = _coerce_and_check(field, raw)
        if ok:
            result[field.key] = value_or_issue
        else:
            issues.append(value_or_issue)

    if issues:
        joined = "; ".join(issue.message for issue in issues)
        raise ConfigError(f"load_config: invalid configuration: {joined}", tuple(issues))

    return MappingProxyType(result)
