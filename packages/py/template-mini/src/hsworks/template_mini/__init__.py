"""Tiny, safe string templating. Templates are parsed, never evaluated."""

from __future__ import annotations

from decimal import Decimal
from typing import Any, Callable, NamedTuple, NoReturn

__all__ = ["MissingValueError", "compile_template", "render"]

_MAX_SAFE_INT = 2**53 - 1


class _Tag(NamedTuple):
    path: str
    segments: list[str | int]
    fallback: str | None


class MissingValueError(KeyError):
    """Raised in strict mode when a path is missing and has no default."""

    def __init__(self, path: str) -> None:
        super().__init__(path)
        self.path = path

    def __str__(self) -> str:
        return f'Missing value for "{self.path}"'


def _is_ws(c: str) -> bool:
    return c in (" ", "\t", "\n", "\r")


def _is_id_start(c: str) -> bool:
    return ("a" <= c <= "z") or ("A" <= c <= "Z") or c == "_"


def _is_digit(c: str) -> bool:
    return "0" <= c <= "9"


def _is_id_part(c: str) -> bool:
    return _is_id_start(c) or _is_digit(c)


def _fail(index: int, message: str) -> NoReturn:
    raise ValueError(f"{message} at position {index}")


def _parse_tag(s: str, n: int, start: int) -> tuple[_Tag, int]:
    # `s` is the template plus two sentinel characters, padded once by the caller.
    i = start + 2

    def err(at: int, message: str) -> NoReturn:
        if at >= n:
            _fail(start, "Unclosed tag")
        _fail(at, message)

    def skip_ws() -> None:
        nonlocal i
        while _is_ws(s[i]):
            i += 1

    def ident() -> str:
        nonlocal i
        frm = i
        if not _is_id_start(s[i]):
            err(i, "Expected a name")
        while _is_id_part(s[i]):
            i += 1
        return s[frm:i]

    skip_ws()
    path_start = i
    segments: list[str | int] = [ident()]
    while True:
        c = s[i]
        if c == ".":
            i += 1
            segments.append(ident())
        elif c == "[":
            i += 1
            frm = i
            while _is_digit(s[i]):
                i += 1
            if i == frm:
                err(i, "Expected an index")
            # Oversized indices can never exist; avoid int() digit-limit errors.
            digits = s[frm:i].lstrip("0") or "0"
            segments.append(int(digits) if len(digits) <= 20 else 1 << 64)
            if s[i] != "]":
                err(i, 'Expected "]"')
            i += 1
        else:
            break
    path = s[path_start:i]
    skip_ws()
    fallback: str | None = None
    if s[i] == "|":
        i += 1
        skip_ws()
        quote = s[i]
        if quote not in ('"', "'"):
            err(i, "Expected a quoted default string")
        end = s.find(quote, i + 1)
        if end < 0:
            _fail(i, "Unterminated string literal")
        fallback = s[i + 1 : end]
        i = end + 1
        skip_ws()
    if s[i] != "}" or s[i + 1] != "}":
        err(i, "Unexpected character in tag")
    return _Tag(path, segments, fallback), i + 2


def _parse(t: str) -> list[str | _Tag]:
    padded = t + "\0\0"
    n = len(t)
    out: list[str | _Tag] = []
    run = 0
    i = 0
    while i < n:
        c = t[i]
        if c == "\\" and t.startswith("{{", i + 1):
            out.extend((t[run:i], "{{"))
            i += 3
            run = i
        elif c == "{" and t.startswith("{{", i):
            out.append(t[run:i])
            tag, i = _parse_tag(padded, len(t), i)
            out.append(tag)
            run = i
        else:
            i += 1
    out.append(t[run:])
    return [x for x in out if x != ""]


_MISSING = object()


def _lookup(data: dict[str, Any], segments: list[str | int]) -> Any:
    cur: Any = data
    for seg in segments:
        if isinstance(seg, int):
            if not isinstance(cur, (list, tuple)) or seg >= len(cur):
                return _MISSING
            cur = cur[seg]
        else:
            if not isinstance(cur, dict) or seg not in cur:
                return _MISSING
            cur = cur[seg]
    return cur


def _format_float(x: float) -> str:
    """Format a float exactly like JavaScript's ``String(number)``."""
    if x != x:
        return "NaN"
    if x == float("inf"):
        return "Infinity"
    if x == float("-inf"):
        return "-Infinity"
    if x == 0:
        return "0"
    sign = "-" if x < 0 else ""
    # repr() is the shortest round-trip form, as in JavaScript.
    _, digit_tuple, exponent = Decimal(repr(abs(x))).as_tuple()
    assert isinstance(exponent, int)
    digits = "".join(map(str, digit_tuple)).rstrip("0")
    k = len(digits)
    # The value is 0.<digits> * 10**n.
    n = len(digit_tuple) + exponent
    if k <= n <= 21:
        body = digits + "0" * (n - k)
    elif 0 < n <= 21:
        body = digits[:n] + "." + digits[n:]
    elif -6 < n <= 0:
        body = "0." + "0" * (-n) + digits
    else:
        e = n - 1
        mantissa = digits[0] + ("." + digits[1:] if k > 1 else "")
        body = f"{mantissa}e{'+' if e >= 0 else '-'}{abs(e)}"
    return sign + body


def _format(value: Any, path: str) -> str:
    if isinstance(value, str):
        return value
    if isinstance(value, bool):
        return "true" if value else "false"
    if value is None:
        return ""
    if isinstance(value, int):
        if abs(value) > _MAX_SAFE_INT:
            raise TypeError(f'Integer for "{path}" exceeds 2**53 - 1')
        return str(value)
    if isinstance(value, float):
        return _format_float(value)
    raise TypeError(f'Cannot render value of type {type(value).__name__} for "{path}"')


_HTML = str.maketrans({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"})


def compile_template(
    template: str, *, strict: bool = False, escape: str = "none"
) -> Callable[[dict[str, Any]], str]:
    """Compile ``template`` into a reusable ``render(data) -> str`` callable.

    Raises ``TypeError`` for a non-string template or wrongly typed options,
    ``ValueError`` if ``escape`` is not ``"html"``/``"none"`` or a tag is unclosed
    or malformed (the message includes the position). The returned callable
    raises ``TypeError`` for non-dict data or dict/list/tuple/unsupported values,
    and ``MissingValueError`` in strict mode.
    """
    if not isinstance(template, str):
        raise TypeError("template must be a string")
    if not isinstance(strict, bool):
        raise TypeError("strict must be a boolean")
    if not isinstance(escape, str):
        raise TypeError("escape must be a string")
    if escape not in ("html", "none"):
        raise ValueError('escape must be "html" or "none"')
    tokens = _parse(template)
    html = escape == "html"

    def run(data: dict[str, Any]) -> str:
        if not isinstance(data, dict):
            raise TypeError("data must be a dict")
        out: list[str] = []
        for token in tokens:
            if isinstance(token, str):
                out.append(token)
                continue
            path, segments, fallback = token
            value = _lookup(data, segments)
            if value is _MISSING:
                if fallback is not None:
                    out.append(fallback)
                elif strict:
                    raise MissingValueError(path)
                continue
            text = _format(value, path)
            out.append(text.translate(_HTML) if html else text)
        return "".join(out)

    return run


def render(
    template: str, data: dict[str, Any], *, strict: bool = False, escape: str = "none"
) -> str:
    """Render ``template`` with ``data``. See ``compile_template`` for errors."""
    return compile_template(template, strict=strict, escape=escape)(data)
