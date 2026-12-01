"""Parse `.env` text and validate environment maps against a small schema."""

from __future__ import annotations

import math
import re
from collections.abc import Mapping
from dataclasses import dataclass

__all__ = ["EnvIssue", "EnvResult", "EnvRule", "parse_dotenv", "validate_env"]

_KEY_RE = re.compile(r"[A-Za-z_][A-Za-z0-9_]*", re.ASCII)
_INT_RE = re.compile(r"[+-]?[0-9]+", re.ASCII)
_NUMBER_RE = re.compile(r"[+-]?([0-9]+(\.[0-9]*)?|\.[0-9]+)([eE][+-]?[0-9]+)?", re.ASCII)
_MAX_SAFE_INT = 9007199254740991
_MAX_SAFE_INT_DIGITS = 16
_VALID_TYPES = frozenset({"string", "integer", "number", "boolean"})
_TRUE_BOOLEANS = frozenset({"true", "1", "yes", "on"})
_FALSE_BOOLEANS = frozenset({"false", "0", "no", "off"})


@dataclass(frozen=True)
class EnvRule:
    """Validation and coercion rule for a single environment key."""

    type: str = "string"
    required: bool = True
    default: str | None = None
    allow_empty: bool = False
    min: float | None = None
    max: float | None = None
    one_of: tuple[str, ...] | None = None


@dataclass(frozen=True)
class EnvIssue:
    """Single validation problem collected by :func:`validate_env`."""

    key: str
    code: str
    message: str


@dataclass(frozen=True)
class EnvResult:
    """Aggregated validation result returned by :func:`validate_env`."""

    ok: bool
    values: dict[str, str | int | float | bool]
    errors: tuple[EnvIssue, ...]


def _is_horiz_space(ch: str) -> bool:
    return ch == " " or ch == "\t"


def _skip_horiz_space(text: str, index: int) -> int:
    length = len(text)
    i = index
    while i < length and _is_horiz_space(text[i]):
        i += 1
    return i


def _skip_to_line_end(text: str, index: int) -> int:
    length = len(text)
    i = index
    while i < length:
        ch = text[i]
        if ch == "\r" or ch == "\n":
            break
        i += 1
    return i


def _parse_double_quoted(text: str, start_index: int, start_line: int) -> tuple[str, int, int, int]:
    length = len(text)
    open_line = start_line
    i = start_index + 1
    line = start_line
    parts: list[str] = []
    chunk_start = i

    while i < length:
        ch = text[i]
        if ch == '"':
            if i > chunk_start:
                parts.append(text[chunk_start:i])
            return "".join(parts), i + 1, line, line
        if ch == "\\":
            if i > chunk_start:
                parts.append(text[chunk_start:i])
            i += 1
            if i >= length:
                raise ValueError(f"parse_dotenv: unterminated quote at line {open_line}")
            esc = text[i]
            if esc == "n":
                parts.append("\n")
                i += 1
            elif esc == "r":
                parts.append("\r")
                i += 1
            elif esc == "t":
                parts.append("\t")
                i += 1
            elif esc == '"':
                parts.append('"')
                i += 1
            elif esc == "\\":
                parts.append("\\")
                i += 1
            elif esc == "\r":
                line += 1
                i += 2 if i + 1 < length and text[i + 1] == "\n" else 1
                parts.append("\\\n")
            elif esc == "\n":
                line += 1
                i += 1
                parts.append("\\\n")
            else:
                parts.append(f"\\{esc}")
                i += 1
            chunk_start = i
        elif ch == "\r":
            if i > chunk_start:
                parts.append(text[chunk_start:i])
            line += 1
            i += 2 if i + 1 < length and text[i + 1] == "\n" else 1
            parts.append("\n")
            chunk_start = i
        elif ch == "\n":
            if i > chunk_start:
                parts.append(text[chunk_start:i])
            line += 1
            i += 1
            parts.append("\n")
            chunk_start = i
        else:
            i += 1

    raise ValueError(f"parse_dotenv: unterminated quote at line {open_line}")


def _parse_single_quoted(text: str, start_index: int, start_line: int) -> tuple[str, int, int, int]:
    length = len(text)
    open_line = start_line
    i = start_index + 1
    line = start_line
    parts: list[str] = []
    chunk_start = i

    while i < length:
        ch = text[i]
        if ch == "'":
            if i > chunk_start:
                parts.append(text[chunk_start:i])
            return "".join(parts), i + 1, line, line
        if ch == "\r":
            if i > chunk_start:
                parts.append(text[chunk_start:i])
            line += 1
            i += 2 if i + 1 < length and text[i + 1] == "\n" else 1
            parts.append("\n")
            chunk_start = i
        elif ch == "\n":
            if i > chunk_start:
                parts.append(text[chunk_start:i])
            line += 1
            i += 1
            parts.append("\n")
            chunk_start = i
        else:
            i += 1

    raise ValueError(f"parse_dotenv: unterminated quote at line {open_line}")


def _skip_after_quoted_value(text: str, index: int, close_line: int) -> int:
    i = _skip_horiz_space(text, index)
    if i >= len(text):
        return i
    ch = text[i]
    if ch == "\r" or ch == "\n":
        return i
    if ch == "#":
        return _skip_to_line_end(text, i)
    raise ValueError(f"parse_dotenv: unexpected characters after quoted value at line {close_line}")


def _parse_unquoted_value(text: str, start_index: int) -> tuple[str, int]:
    length = len(text)
    i = start_index
    end = start_index

    while i < length:
        ch = text[i]
        if ch == "\r" or ch == "\n":
            break
        if ch == "#" and (i == start_index or _is_horiz_space(text[i - 1])):
            i = _skip_to_line_end(text, i)
            break
        if not _is_horiz_space(ch):
            end = i + 1
        i += 1

    return text[start_index:end], i


def parse_dotenv(text: str) -> dict[str, str]:
    """Parse `.env` formatted text into a dictionary.

    Supports comments (`#`), optional `export ` prefix, single- and double-quoted
    multiline values, and unquoted values with inline `#` comments. Does not
    perform variable expansion or command substitution.

    Raises:
        TypeError: If ``text`` is not a ``str``.
        ValueError: If ``text`` violates the `.env` grammar.
    """
    if not isinstance(text, str):
        raise TypeError(f"parse_dotenv: expected a str, got {type(text).__name__}")

    result: dict[str, str] = {}
    length = len(text)
    i = 1 if length > 0 and text[0] == "\ufeff" else 0
    line = 1

    while i < length:
        ch = text[i]
        if _is_horiz_space(ch):
            i += 1
            continue
        if ch == "\r":
            line += 1
            i += 2 if i + 1 < length and text[i + 1] == "\n" else 1
            continue
        if ch == "\n":
            line += 1
            i += 1
            continue
        if ch == "#":
            i = _skip_to_line_end(text, i)
            continue

        if text.startswith("export", i) and i + 6 < length and _is_horiz_space(text[i + 6]):
            i = _skip_horiz_space(text, i + 6)

        key_line = line
        key_start = i
        while i < length:
            c = text[i]
            if _is_horiz_space(c) or c == "=" or c == "\r" or c == "\n":
                break
            i += 1
        key = text[key_start:i]
        if _KEY_RE.fullmatch(key) is None:
            raise ValueError(f"parse_dotenv: invalid key at line {key_line}")

        i = _skip_horiz_space(text, i)
        if i >= length or text[i] != "=":
            raise ValueError(f"parse_dotenv: missing '=' at line {key_line}")

        i = _skip_horiz_space(text, i + 1)
        val_char = text[i] if i < length else ""
        if val_char == '"':
            value, next_idx, next_line, close_line = _parse_double_quoted(text, i, line)
            i = _skip_after_quoted_value(text, next_idx, close_line)
            line = next_line
            result[key] = value
        elif val_char == "'":
            value, next_idx, next_line, close_line = _parse_single_quoted(text, i, line)
            i = _skip_after_quoted_value(text, next_idx, close_line)
            line = next_line
            result[key] = value
        else:
            value, i = _parse_unquoted_value(text, i)
            result[key] = value

    return result


def _validate_bound(key: str, name: str, bound: object, is_numeric: bool) -> float | None:
    if bound is None:
        return None
    if isinstance(bound, bool) or not isinstance(bound, (int, float)):
        raise TypeError(f'validate_env: rule.{name} for "{key}" must be a number')
    try:
        fbound = float(bound)
    except OverflowError as exc:
        raise ValueError(f'validate_env: rule.{name} for "{key}" must be finite') from exc
    if not math.isfinite(fbound):
        raise ValueError(f'validate_env: rule.{name} for "{key}" must be finite')
    if not is_numeric:
        raise ValueError(f'validate_env: rule.{name} is only valid on numeric types for "{key}"')
    return fbound


def _validate_rule(key: object, rule: object) -> tuple[str, EnvRule]:
    if not isinstance(key, str):
        raise TypeError(f"validate_env: schema key must be a str, got {type(key).__name__}")
    if _KEY_RE.fullmatch(key) is None:
        raise ValueError(f'validate_env: invalid schema key "{key}"')
    if not isinstance(rule, EnvRule):
        raise TypeError(f'validate_env: rule for "{key}" must be an EnvRule')

    if not isinstance(rule.type, str):
        raise TypeError(f'validate_env: rule.type for "{key}" must be a str')
    if rule.type not in _VALID_TYPES:
        raise ValueError(f'validate_env: unknown type "{rule.type}" for "{key}"')

    if not isinstance(rule.required, bool):
        raise TypeError(f'validate_env: rule.required for "{key}" must be a bool')
    if not isinstance(rule.allow_empty, bool):
        raise TypeError(f'validate_env: rule.allow_empty for "{key}" must be a bool')
    if rule.default is not None and not isinstance(rule.default, str):
        raise TypeError(f'validate_env: rule.default for "{key}" must be a str or None')

    is_numeric = rule.type in ("integer", "number")
    min_val = _validate_bound(key, "min", rule.min, is_numeric)
    max_val = _validate_bound(key, "max", rule.max, is_numeric)
    if min_val is not None and max_val is not None and min_val > max_val:
        raise ValueError(f'validate_env: rule.min cannot exceed rule.max for "{key}"')

    if rule.one_of is not None:
        if not isinstance(rule.one_of, (tuple, list)):
            raise TypeError(f'validate_env: rule.one_of for "{key}" must be a tuple of strings')
        for item in rule.one_of:
            if not isinstance(item, str):
                raise TypeError(f'validate_env: rule.one_of for "{key}" must contain only strings')
        if rule.type != "string":
            raise ValueError(f'validate_env: rule.one_of is only valid on string type for "{key}"')

    return key, rule


def _parse_integer_value(raw: str) -> int | None:
    if _INT_RE.fullmatch(raw) is None:
        return None
    pos = 1 if raw[0] in ("+", "-") else 0
    length = len(raw)
    while pos < length and raw[pos] == "0":
        pos += 1
    if pos == length:
        return 0
    if length - pos > _MAX_SAFE_INT_DIGITS:
        return None
    parsed = int(raw[pos:])
    if raw[0] == "-":
        parsed = -parsed
    if abs(parsed) > _MAX_SAFE_INT:
        return None
    return 0 if parsed == 0 else parsed


def _parse_number_value(raw: str) -> float | None:
    if _NUMBER_RE.fullmatch(raw) is None:
        return None
    parsed = float(raw)
    if not math.isfinite(parsed):
        return None
    return 0.0 if parsed == 0.0 else parsed


def _ascii_lower(text: str) -> str:
    chars: list[str] = []
    for ch in text:
        code = ord(ch)
        chars.append(chr(code + 32) if 65 <= code <= 90 else ch)
    return "".join(chars)


def _parse_boolean_value(raw: str) -> bool | None:
    if len(raw) == 0 or len(raw) > 5:
        return None
    lower = _ascii_lower(raw)
    if lower in _TRUE_BOOLEANS:
        return True
    if lower in _FALSE_BOOLEANS:
        return False
    return None


def _coerce_and_validate_value(
    key: str,
    raw: str,
    rule: EnvRule,
) -> tuple[str | int | float | bool, EnvIssue | None]:
    coerced: str | int | float | bool
    if rule.type == "integer":
        int_val = _parse_integer_value(raw)
        if int_val is None:
            return 0, EnvIssue(key=key, code="invalid_type", message=f"{key} must be an integer")
        coerced = int_val
    elif rule.type == "number":
        num_val = _parse_number_value(raw)
        if num_val is None:
            return 0.0, EnvIssue(key=key, code="invalid_type", message=f"{key} must be a number")
        coerced = num_val
    elif rule.type == "boolean":
        bool_val = _parse_boolean_value(raw)
        if bool_val is None:
            return False, EnvIssue(key=key, code="invalid_type", message=f"{key} must be a boolean")
        coerced = bool_val
    else:
        coerced = raw

    if (
        isinstance(coerced, (int, float))
        and not isinstance(coerced, bool)
        and (
            (rule.min is not None and coerced < rule.min)
            or (rule.max is not None and coerced > rule.max)
        )
    ):
        return coerced, EnvIssue(key=key, code="out_of_range", message=f"{key} is out of range")

    if rule.one_of is not None and isinstance(coerced, str) and coerced not in rule.one_of:
        allowed = ", ".join(rule.one_of)
        return coerced, EnvIssue(
            key=key,
            code="not_allowed",
            message=f"{key} must be one of: {allowed}",
        )

    return coerced, None


def validate_env(env: Mapping[str, str | None], schema: Mapping[str, EnvRule]) -> EnvResult:
    """Validate and coerce an environment mapping against ``schema``.

    Extra keys in ``env`` not present in ``schema`` are ignored. ``values``
    contains only keys that passed validation, and ``errors`` preserves schema
    key order.

    Raises:
        TypeError: If ``env`` or ``schema`` is not a ``Mapping``, a rule has invalid
            field types, or an ``env`` value is not a ``str`` or ``None``.
        ValueError: If a schema key is invalid, a rule uses an unknown ``type``,
            ``min``/``max`` on a non-numeric type, ``one_of`` on a non-string type,
            non-finite bounds, or ``min > max``.
    """
    if not isinstance(env, Mapping):
        raise TypeError(f"validate_env: env must be a Mapping, got {type(env).__name__}")
    if not isinstance(schema, Mapping):
        raise TypeError(f"validate_env: schema must be a Mapping, got {type(schema).__name__}")

    rules = [_validate_rule(key, rule) for key, rule in schema.items()]

    values: dict[str, str | int | float | bool] = {}
    errors: list[EnvIssue] = []

    for key, rule in rules:
        raw: str | None = None
        if key in env:
            candidate = env[key]
            if candidate is not None and not isinstance(candidate, str):
                raise TypeError(f'validate_env: env["{key}"] must be a str or None')
            raw = candidate

        is_absent = raw is None or (raw == "" and not rule.allow_empty)
        if is_absent:
            if rule.default is not None:
                effective_raw = rule.default
            elif rule.required:
                errors.append(EnvIssue(key=key, code="missing", message=f"{key} is required"))
                continue
            else:
                continue
        else:
            assert raw is not None
            effective_raw = raw

        coerced, issue = _coerce_and_validate_value(key, effective_raw, rule)
        if issue is not None:
            errors.append(issue)
        else:
            values[key] = coerced

    return EnvResult(ok=len(errors) == 0, values=values, errors=tuple(errors))
