"""Parse and stringify JSON safely: no throws on bad data, circular refs, BigInt."""

from __future__ import annotations

import math
from dataclasses import dataclass
from typing import Any, TypeVar

T = TypeVar("T")

__all__ = ["JsonError", "Result", "parse_or", "safe_parse", "safe_stringify"]

_MAX_DEPTH = 128
_MAX_SAFE_INT = 9_007_199_254_740_991
_MAX_SAFE_DIGITS = "9007199254740991"

_UNSAFE_INTEGER_MODES = frozenset({"error", "number", "bigint", "string"})
_CIRCULAR_MODES = frozenset({"placeholder", "omit", "error"})
_BIGINT_MODES = frozenset({"string", "number", "error"})
_NON_FINITE_MODES = frozenset({"null", "error"})


@dataclass(frozen=True)
class JsonError:
    """Structured error returned when parsing or stringification fails on bad data."""

    code: str
    message: str
    index: int | None = None


@dataclass(frozen=True)
class Result:
    """Result container returned by :func:`safe_parse` and :func:`safe_stringify`."""

    ok: bool
    value: Any = None
    error: JsonError | None = None


def _validate_parse_args(text: object, unsafe_integers: object) -> str:
    if not isinstance(text, str):
        raise TypeError(f"Expected text to be a str, got {type(text).__name__}")
    if not isinstance(unsafe_integers, str):
        raise TypeError(
            f"Expected unsafe_integers to be a str, got {type(unsafe_integers).__name__}"
        )
    if unsafe_integers not in _UNSAFE_INTEGER_MODES:
        raise ValueError(
            f"Invalid unsafe_integers: {unsafe_integers!r} "
            "(expected 'error', 'number', 'bigint', or 'string')"
        )
    return unsafe_integers


def _validate_enum_option(value: object, name: str, allowed: frozenset[str], desc: str) -> str:
    if not isinstance(value, str):
        raise TypeError(f"Expected {name} to be a str, got {type(value).__name__}")
    if value not in allowed:
        raise ValueError(f"Invalid {name}: {value!r} (expected {desc})")
    return value


def _validate_stringify_args(
    space: object,
    circular: object,
    bigint: object,
    non_finite: object,
    sort_keys: object,
) -> tuple[int, str, str, str, bool]:
    if isinstance(space, bool) or not isinstance(space, int):
        raise TypeError(f"Expected space to be an int, got {type(space).__name__}")
    if space < 0 or space > 10:
        raise ValueError(f"Invalid space: {space} (expected an integer between 0 and 10)")

    circ_mode = _validate_enum_option(
        circular, "circular", _CIRCULAR_MODES, "'placeholder', 'omit', or 'error'"
    )
    big_mode = _validate_enum_option(
        bigint, "bigint", _BIGINT_MODES, "'string', 'number', or 'error'"
    )
    nf_mode = _validate_enum_option(
        non_finite, "non_finite", _NON_FINITE_MODES, "'null' or 'error'"
    )
    if not isinstance(sort_keys, bool):
        raise TypeError(f"Expected sort_keys to be a bool, got {type(sort_keys).__name__}")

    return space, circ_mode, big_mode, nf_mode, sort_keys


def _is_whitespace(ch: str) -> bool:
    return ch in (" ", "\t", "\n", "\r")


def _is_ascii_digit(ch: str) -> bool:
    return "0" <= ch <= "9"


def _hex_value(ch: str) -> int:
    code = ord(ch)
    if 0x30 <= code <= 0x39:
        return code - 0x30
    if 0x41 <= code <= 0x46:
        return code - 0x37
    if 0x61 <= code <= 0x66:
        return code - 0x57
    return -1


def _is_safe_integer_digits(digits: str) -> bool:
    return len(digits) < 16 or (len(digits) == 16 and digits <= _MAX_SAFE_DIGITS)


def _str_to_int(s: str) -> int:
    try:
        return int(s)
    except ValueError:
        neg = s.startswith("-")
        digits = s[1:] if neg else s
        val = 0
        chunk_size = 1000
        base = 10**chunk_size
        i = 0
        n = len(digits)
        while i + chunk_size <= n:
            val = val * base + int(digits[i : i + chunk_size])
            i += chunk_size
        if i < n:
            val = val * (10 ** (n - i)) + int(digits[i:])
        return -val if neg else val


def _int_to_str(n: int) -> str:
    try:
        return str(n)
    except ValueError:
        neg = n < 0
        if neg:
            n = -n
        base = 10**1000
        chunks: list[str] = []
        while n > 0:
            n, rem = divmod(n, base)
            chunks.append(str(rem).zfill(1000) if n > 0 else str(rem))
        chunks.reverse()
        return ("-" if neg else "") + "".join(chunks)


def _parse_fail(code: str, message: str, index: int) -> Result:
    return Result(ok=False, error=JsonError(code=code, message=message, index=index))


def safe_parse(text: str, *, unsafe_integers: str = "error") -> Result:
    """Safely parse a strict RFC 8259 JSON string without raising on malformed input.

    Args:
        text: The JSON string to parse.
        unsafe_integers: How to handle integer literals outside ``±(2**53 - 1)``
            (``"error"``, ``"number"``, ``"bigint"``, or ``"string"``).

    Returns:
        A :class:`Result` with ``ok=True`` and ``value`` on success, or ``ok=False``
        and ``error`` (:class:`JsonError`) on failure.

    Raises:
        TypeError: If ``text`` or ``unsafe_integers`` is not a ``str``.
        ValueError: If ``unsafe_integers`` is not one of the allowed modes.
    """
    unsafe_mode = _validate_parse_args(text, unsafe_integers)
    length = len(text)
    pos = 0

    def skip_ws() -> None:
        nonlocal pos
        while pos < length and text[pos] in (" ", "\t", "\n", "\r"):
            pos += 1

    def parse_string() -> tuple[bool, str | JsonError]:
        nonlocal pos
        pos += 1  # consume opening '"'
        parts: list[str] = []
        chunk_start = pos

        while pos < length:
            ch = text[pos]
            code = ord(ch)
            if code == 0x22:
                result = (
                    text[chunk_start:pos] if not parts else "".join(parts) + text[chunk_start:pos]
                )
                pos += 1
                return True, result
            if code < 0x20:
                return (
                    False,
                    JsonError(
                        code="syntax",
                        message=f"Unescaped control character U+{code:04X} in string",
                        index=pos,
                    ),
                )
            if code == 0x5C:
                if pos > chunk_start:
                    parts.append(text[chunk_start:pos])
                pos += 1
                if pos >= length:
                    return (
                        False,
                        JsonError(
                            code="syntax",
                            message="Unterminated escape sequence in string",
                            index=length,
                        ),
                    )
                esc = text[pos]
                if esc == '"':
                    parts.append('"')
                    pos += 1
                elif esc == "\\":
                    parts.append("\\")
                    pos += 1
                elif esc == "/":
                    parts.append("/")
                    pos += 1
                elif esc == "b":
                    parts.append("\b")
                    pos += 1
                elif esc == "f":
                    parts.append("\f")
                    pos += 1
                elif esc == "n":
                    parts.append("\n")
                    pos += 1
                elif esc == "r":
                    parts.append("\r")
                    pos += 1
                elif esc == "t":
                    parts.append("\t")
                    pos += 1
                elif esc == "u":
                    pos += 1
                    code_unit = 0
                    for _ in range(4):
                        if pos >= length:
                            return (
                                False,
                                JsonError(
                                    code="syntax",
                                    message="Incomplete Unicode escape sequence in string",
                                    index=length,
                                ),
                            )
                        hv = _hex_value(text[pos])
                        if hv < 0:
                            return (
                                False,
                                JsonError(
                                    code="syntax",
                                    message="Invalid hexadecimal digit in Unicode escape",
                                    index=pos,
                                ),
                            )
                        code_unit = (code_unit << 4) | hv
                        pos += 1

                    # Combine valid UTF-16 surrogate pairs; keep lone surrogates as-is.
                    if (
                        0xD800 <= code_unit <= 0xDBFF
                        and pos + 6 <= length
                        and text[pos] == "\\"
                        and text[pos + 1] == "u"
                    ):
                        h0 = _hex_value(text[pos + 2])
                        h1 = _hex_value(text[pos + 3])
                        h2 = _hex_value(text[pos + 4])
                        h3 = _hex_value(text[pos + 5])
                        if h0 >= 0 and h1 >= 0 and h2 >= 0 and h3 >= 0:
                            low_unit = (h0 << 12) | (h1 << 8) | (h2 << 4) | h3
                            if 0xDC00 <= low_unit <= 0xDFFF:
                                combined = (
                                    0x10000 + ((code_unit - 0xD800) << 10) + (low_unit - 0xDC00)
                                )
                                parts.append(chr(combined))
                                pos += 6
                                chunk_start = pos
                                continue

                    parts.append(chr(code_unit))
                else:
                    return (
                        False,
                        JsonError(
                            code="syntax",
                            message=f"Invalid escape sequence '\\{esc}'",
                            index=pos,
                        ),
                    )
                chunk_start = pos
            else:
                pos += 1

        return (
            False,
            JsonError(code="syntax", message="Unterminated string literal", index=length),
        )

    def parse_literal(expected: str, literal_value: Any) -> Result | None:
        nonlocal pos
        for exp_ch in expected:
            if pos >= length:
                return _parse_fail("syntax", f"Unexpected end of input in '{expected}'", length)
            if text[pos] != exp_ch:
                return _parse_fail(
                    "syntax", f"Unexpected character while reading '{expected}'", pos
                )
            pos += 1
        attach_value(literal_value)
        return None

    def parse_number() -> tuple[bool, Any]:
        nonlocal pos
        start = pos
        negative = False
        if text[pos] == "-":
            negative = True
            pos += 1
            if pos >= length:
                return False, JsonError(
                    code="syntax", message="Expected digit after minus sign", index=pos
                )

        first = text[pos]
        if first == "0":
            pos += 1
            if pos < length and _is_ascii_digit(text[pos]):
                return False, JsonError(
                    code="syntax",
                    message="Leading zeros are not allowed in JSON numbers",
                    index=pos,
                )
        elif "1" <= first <= "9":
            pos += 1
            while pos < length and _is_ascii_digit(text[pos]):
                pos += 1
        else:
            return False, JsonError(code="syntax", message="Invalid number literal", index=pos)

        is_float = False
        if pos < length and text[pos] == ".":
            is_float = True
            pos += 1
            if pos >= length or not _is_ascii_digit(text[pos]):
                return False, JsonError(
                    code="syntax", message="Expected digit after decimal point", index=pos
                )
            while pos < length and _is_ascii_digit(text[pos]):
                pos += 1

        if pos < length and text[pos] in ("e", "E"):
            is_float = True
            pos += 1
            if pos < length and text[pos] in ("+", "-"):
                pos += 1
            if pos >= length or not _is_ascii_digit(text[pos]):
                return False, JsonError(
                    code="syntax", message="Expected digit in exponent", index=pos
                )
            while pos < length and _is_ascii_digit(text[pos]):
                pos += 1

        raw = text[start:pos]
        if not is_float:
            if raw == "-0":
                return True, 0
            digits = raw[1:] if negative else raw
            if _is_safe_integer_digits(digits):
                return True, int(raw)
            if unsafe_mode == "error":
                return False, JsonError(
                    code="unsafe_integer",
                    message=f"Integer literal exceeds safe range: {raw}",
                    index=start,
                )
            if unsafe_mode == "string":
                return True, raw
            if unsafe_mode == "bigint":
                return True, _str_to_int(raw)
            num_val = float(raw)
            if not math.isfinite(num_val):
                return False, JsonError(
                    code="number_range",
                    message=f"Number literal out of finite range: {raw}",
                    index=start,
                )
            return True, num_val

        num_val = float(raw)
        if not math.isfinite(num_val):
            return False, JsonError(
                code="number_range",
                message=f"Number literal out of finite range: {raw}",
                index=start,
            )
        return True, num_val

    # Stack frames:
    # ["array", list_obj, state] where state in ("first", "after_value", "after_comma")
    # ["object", dict_obj, state, key] where state in
    #   ("first", "after_key", "after_colon", "after_value", "after_comma")
    stack: list[list[Any]] = []
    has_root = False
    root: Any = None

    def attach_value(val: Any) -> None:
        nonlocal has_root, root
        if not stack:
            root = val
            has_root = True
        else:
            top = stack[-1]
            if top[0] == "array":
                top[1].append(val)
                top[2] = "after_value"
            else:
                top[1][top[3]] = val
                top[2] = "after_value"

    while True:
        skip_ws()

        if not stack and has_root:
            if pos < length:
                return _parse_fail("syntax", "Unexpected trailing content after JSON value", pos)
            return Result(ok=True, value=root)

        if stack:
            top = stack[-1]
            if top[0] == "array":
                state = top[2]
                if state == "first":
                    if pos >= length:
                        return _parse_fail(
                            "syntax", "Unexpected end of input, expected value or ']'", length
                        )
                    if text[pos] == "]":
                        pos += 1
                        stack.pop()
                        continue
                elif state == "after_value":
                    if pos >= length:
                        return _parse_fail(
                            "syntax", "Unexpected end of input, expected ',' or ']'", length
                        )
                    ch = text[pos]
                    if ch == ",":
                        pos += 1
                        top[2] = "after_comma"
                        continue
                    if ch == "]":
                        pos += 1
                        stack.pop()
                        continue
                    return _parse_fail("syntax", "Expected ',' or ']' in array", pos)
                else:
                    if pos >= length:
                        return _parse_fail(
                            "syntax", "Unexpected end of input after comma in array", length
                        )
            else:
                state = top[2]
                if state == "first":
                    if pos >= length:
                        return _parse_fail(
                            "syntax", "Unexpected end of input, expected key or '}'", length
                        )
                    ch = text[pos]
                    if ch == "}":
                        pos += 1
                        stack.pop()
                        continue
                    if ch != '"':
                        return _parse_fail("syntax", "Expected string key in object", pos)
                    ok, key_or_err = parse_string()
                    if not ok:
                        return Result(ok=False, error=key_or_err)  # type: ignore[arg-type]
                    top[3] = key_or_err
                    top[2] = "after_key"
                    continue
                if state == "after_key":
                    if pos >= length:
                        return _parse_fail(
                            "syntax", "Unexpected end of input, expected ':'", length
                        )
                    if text[pos] != ":":
                        return _parse_fail("syntax", "Expected ':' after object key", pos)
                    pos += 1
                    top[2] = "after_colon"
                    continue
                if state == "after_value":
                    if pos >= length:
                        return _parse_fail(
                            "syntax", "Unexpected end of input, expected ',' or '}'", length
                        )
                    ch = text[pos]
                    if ch == ",":
                        pos += 1
                        top[2] = "after_comma"
                        continue
                    if ch == "}":
                        pos += 1
                        stack.pop()
                        continue
                    return _parse_fail("syntax", "Expected ',' or '}' in object", pos)
                if state == "after_comma":
                    if pos >= length:
                        return _parse_fail(
                            "syntax", "Unexpected end of input after comma in object", length
                        )
                    if text[pos] != '"':
                        return _parse_fail("syntax", "Expected string key in object", pos)
                    ok, key_or_err = parse_string()
                    if not ok:
                        return Result(ok=False, error=key_or_err)  # type: ignore[arg-type]
                    top[3] = key_or_err
                    top[2] = "after_key"
                    continue
                if pos >= length:
                    return _parse_fail(
                        "syntax", "Unexpected end of input after colon in object", length
                    )
        elif pos >= length:
            return _parse_fail("syntax", "Unexpected end of JSON input", length)

        ch = text[pos]
        if ch == "{":
            if len(stack) >= _MAX_DEPTH:
                return _parse_fail("depth", f"Maximum nesting depth ({_MAX_DEPTH}) exceeded", pos)
            pos += 1
            obj: dict[str, Any] = {}
            attach_value(obj)
            stack.append(["object", obj, "first", ""])
            continue
        if ch == "[":
            if len(stack) >= _MAX_DEPTH:
                return _parse_fail("depth", f"Maximum nesting depth ({_MAX_DEPTH}) exceeded", pos)
            pos += 1
            arr: list[Any] = []
            attach_value(arr)
            stack.append(["array", arr, "first"])
            continue
        if ch == '"':
            ok, str_or_err = parse_string()
            if not ok:
                return Result(ok=False, error=str_or_err)  # type: ignore[arg-type]
            attach_value(str_or_err)
            continue
        if ch == "t":
            err_res = parse_literal("true", True)
            if err_res is not None:
                return err_res
            continue
        if ch == "f":
            err_res = parse_literal("false", False)
            if err_res is not None:
                return err_res
            continue
        if ch == "n":
            err_res = parse_literal("null", None)
            if err_res is not None:
                return err_res
            continue
        if ch == "-" or _is_ascii_digit(ch):
            ok, num_or_err = parse_number()
            if not ok:
                return Result(ok=False, error=num_or_err)
            attach_value(num_or_err)
            continue

        return _parse_fail("syntax", f"Unexpected character '{ch}'", pos)


def parse_or(text: str, fallback: T, *, unsafe_integers: str = "error") -> Any | T:
    """Parse a JSON string and return the parsed value on success, or ``fallback`` on failure.

    Args:
        text: The JSON string to parse.
        fallback: Value returned when ``text`` is invalid JSON or exceeds limits.
        unsafe_integers: How to handle integer literals outside ``±(2**53 - 1)``.

    Returns:
        The parsed value on success, or ``fallback``.

    Raises:
        TypeError: If ``text`` or ``unsafe_integers`` is not a ``str``.
        ValueError: If ``unsafe_integers`` is not one of the allowed modes.
    """
    result = safe_parse(text, unsafe_integers=unsafe_integers)
    return result.value if result.ok else fallback


def _format_ecmascript_float(num: float) -> str:
    if num == 0.0:
        return "0"
    neg = num < 0.0
    s = repr(abs(num))
    if "e" in s:
        mant, exp_str = s.split("e")
        n = int(exp_str) + 1
        digits = mant.replace(".", "").rstrip("0")
    else:
        int_part, frac_part = s.split(".")
        if int_part != "0":
            n = len(int_part)
            digits = (int_part + frac_part).rstrip("0")
        else:
            stripped = frac_part.lstrip("0")
            lz = len(frac_part) - len(stripped)
            n = -lz
            digits = stripped.rstrip("0")

    k = len(digits)
    if k <= n <= 21:
        out = digits + "0" * (n - k)
    elif 0 < n <= 21:
        out = f"{digits[:n]}.{digits[n:]}"
    elif -6 < n <= 0:
        out = f"0.{'0' * (-n)}{digits}"
    else:
        mantissa = digits[0] if k == 1 else f"{digits[0]}.{digits[1:]}"
        e = n - 1
        sign = "+" if e >= 0 else "-"
        out = f"{mantissa}e{sign}{abs(e)}"
    return f"-{out}" if neg else out


def _escape_json_string(s: str) -> str:
    parts: list[str] = ['"']
    chunk_start = 0
    length = len(s)

    for i, ch in enumerate(s):
        code = ord(ch)
        if code == 0x22:
            if i > chunk_start:
                parts.append(s[chunk_start:i])
            parts.append('\\"')
            chunk_start = i + 1
        elif code == 0x5C:
            if i > chunk_start:
                parts.append(s[chunk_start:i])
            parts.append("\\\\")
            chunk_start = i + 1
        elif code < 0x20:
            if i > chunk_start:
                parts.append(s[chunk_start:i])
            if code == 0x08:
                parts.append("\\b")
            elif code == 0x09:
                parts.append("\\t")
            elif code == 0x0A:
                parts.append("\\n")
            elif code == 0x0C:
                parts.append("\\f")
            elif code == 0x0D:
                parts.append("\\r")
            else:
                parts.append(f"\\u{code:04x}")
            chunk_start = i + 1
        elif 0xD800 <= code <= 0xDFFF:
            if i > chunk_start:
                parts.append(s[chunk_start:i])
            parts.append(f"\\u{code:04x}")
            chunk_start = i + 1

    if chunk_start < length:
        parts.append(s[chunk_start:])
    parts.append('"')
    return "".join(parts)


def _stringify_fail(code: str, message: str) -> Result:
    return Result(ok=False, error=JsonError(code=code, message=message))


def safe_stringify(
    value: object,
    *,
    space: int = 0,
    circular: str = "placeholder",
    bigint: str = "string",
    non_finite: str = "null",
    sort_keys: bool = False,
) -> Result:
    """Safely serialize a Python value to JSON without raising on bad data.

    Args:
        value: The value to serialize (``None``, ``bool``, ``int``, ``float``,
            ``str``, ``list``, ``tuple``, or ``dict`` with ``str`` keys).
        space: Indentation width (integer ``0..10``). Defaults to ``0``.
        circular: Circular reference handling (``"placeholder"``, ``"omit"``, or ``"error"``).
        bigint: Handling for ``int`` values outside ``±(2**53 - 1)``
            (``"string"``, ``"number"``, or ``"error"``).
        non_finite: Handling for ``NaN`` and ``±inf`` floats (``"null"`` or ``"error"``).
        sort_keys: Whether to sort dict keys in code point order.

    Returns:
        A :class:`Result` containing the serialized JSON string or a :class:`JsonError`.

    Raises:
        TypeError: If any option has an invalid type.
        ValueError: If ``space`` is outside ``0..10`` or a string option has an invalid value.
    """
    space_n, circ_mode, big_mode, nf_mode, do_sort = _validate_stringify_args(
        space, circular, bigint, non_finite, sort_keys
    )
    indent_unit = " " * space_n if space_n > 0 else ""
    ancestors: set[int] = set()
    # Keep references alive on stack so id() cannot be reused while in ancestors.
    # Frame: ["array", seq, idx] or ["object", dict_obj, keys, idx, wrote_open]
    stack: list[list[Any]] = []
    out: list[str] = []

    def format_scalar(val: object) -> tuple[bool, str | JsonError]:
        if val is None:
            return True, "null"
        if isinstance(val, bool):
            return True, "true" if val else "false"
        if isinstance(val, int):
            if -_MAX_SAFE_INT <= val <= _MAX_SAFE_INT:
                return True, str(val)
            if big_mode == "string":
                return True, f'"{_int_to_str(val)}"'
            if big_mode == "number":
                return True, _int_to_str(val)
            return False, JsonError(
                code="bigint",
                message="Integer value outside safe range (±(2**53 - 1))",
            )
        if isinstance(val, float):
            if not math.isfinite(val):
                if nf_mode == "error":
                    return False, JsonError(
                        code="non_finite",
                        message=f"Cannot serialize non-finite float: {val}",
                    )
                return True, "null"
            return True, _format_ecmascript_float(val)
        if isinstance(val, str):
            return True, _escape_json_string(val)
        return False, JsonError(
            code="unsupported",
            message=f"Unsupported value of type {type(val).__name__}",
        )

    def push_value(val: object, prefix: str) -> Result | None:
        if not isinstance(val, (list, tuple, dict)):
            ok, text_or_err = format_scalar(val)
            if not ok:
                return Result(ok=False, error=text_or_err)  # type: ignore[arg-type]
            if prefix:
                out.append(prefix)
            out.append(text_or_err)  # type: ignore[arg-type]
            return None

        obj_id = id(val)
        if obj_id in ancestors:
            if circ_mode == "error":
                return _stringify_fail("circular", "Circular reference detected")
            if circ_mode == "placeholder":
                if prefix:
                    out.append(prefix)
                out.append('"[Circular]"')
                return None
            if prefix:
                out.append(prefix)
            out.append("null")
            return None

        if len(ancestors) >= _MAX_DEPTH:
            return _stringify_fail("depth", f"Maximum nesting depth ({_MAX_DEPTH}) exceeded")

        if prefix:
            out.append(prefix)

        if isinstance(val, (list, tuple)):
            if not val:
                out.append("[]")
                return None
            ancestors.add(obj_id)
            out.append("[")
            stack.append(["array", val, 0])
            return None

        keys: list[Any] = list(val.keys())
        for k in keys:
            if not isinstance(k, str):
                return _stringify_fail(
                    "unsupported",
                    f"Unsupported dict key of type {type(k).__name__} (expected str)",
                )
        if not keys:
            out.append("{}")
            return None
        if do_sort:
            keys.sort()
        ancestors.add(obj_id)
        stack.append(["object", val, keys, 0, False])
        return None

    root_err = push_value(value, "")
    if root_err is not None:
        return root_err

    while stack:
        frame = stack[-1]
        depth = len(stack)
        if frame[0] == "array":
            seq = frame[1]
            idx = frame[2]
            if idx >= len(seq):
                if space_n > 0:
                    out.append(f"\n{indent_unit * (depth - 1)}")
                out.append("]")
                ancestors.remove(id(seq))
                stack.pop()
                continue
            frame[2] = idx + 1
            prefix = "," if idx > 0 else ""
            if space_n > 0:
                prefix += f"\n{indent_unit * depth}"
            err = push_value(seq[idx], prefix)
            if err is not None:
                return err
        else:
            dict_obj = frame[1]
            keys = frame[2]
            idx = frame[3]
            if idx >= len(keys):
                if not frame[4]:
                    out.append("{}")
                else:
                    if space_n > 0:
                        out.append(f"\n{indent_unit * (depth - 1)}")
                    out.append("}")
                ancestors.remove(id(dict_obj))
                stack.pop()
                continue

            key: str = keys[idx]
            frame[3] = idx + 1
            prop_val = dict_obj[key]

            if (
                circ_mode == "omit"
                and isinstance(prop_val, (list, tuple, dict))
                and id(prop_val) in ancestors
            ):
                continue

            if not frame[4]:
                prefix = "{"
                frame[4] = True
            else:
                prefix = ","

            if space_n > 0:
                prefix += f"\n{indent_unit * depth}{_escape_json_string(key)}: "
            else:
                prefix += f"{_escape_json_string(key)}:"

            err = push_value(prop_val, prefix)
            if err is not None:
                return err

    return Result(ok=True, value="".join(out))
