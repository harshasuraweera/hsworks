"""Line, word and character diffs using the Myers O(ND) algorithm."""

from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Callable

__all__ = ["Change", "diff_chars", "diff_lines", "diff_words", "format_unified"]

_WS_CHARS = "\\x09-\\x0d \\x85\\xa0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000"
_WS_RUN = re.compile(f"[{_WS_CHARS}]+")
_TOKEN_RE = re.compile(f"[{_WS_CHARS}]+|[^{_WS_CHARS}]+")
_WS_START = re.compile(f"[{_WS_CHARS}]")

_EQ = 0
_INS = 1
_DEL = 2
_NAMES = ("equal", "insert", "delete")
_MAX_SAFE = 2**53 - 1

Op = tuple[int, str]


@dataclass(frozen=True)
class Change:
    """One merged run of a diff: ``type`` is ``'equal'``, ``'insert'`` or ``'delete'``."""

    type: str
    value: str


def _require_string(value: object, name: str) -> None:
    if not isinstance(value, str):
        raise TypeError(f"{name} must be a str, got {type(value).__name__}")


def _require_bool(value: object, name: str) -> bool:
    if not isinstance(value, bool):
        raise TypeError(f"{name} must be a bool, got {type(value).__name__}")
    return value


def _collapse(s: str) -> str:
    r = _WS_RUN.sub(" ", s)
    if r.startswith(" "):
        r = r[1:]
    if r.endswith(" "):
        r = r[:-1]
    return r


def _split_lines(s: str) -> list[str]:
    out: list[str] = []
    start = 0
    while start < len(s):
        i = s.find("\n", start)
        if i == -1:
            out.append(s[start:])
            break
        out.append(s[start : i + 1])
        start = i + 1
    return out


def _linear_myers(a: list[str], b: list[str]) -> list[int]:
    """Linear-space Myers (middle snake). Time O((N+M)D), memory O(N+M)."""
    codes: list[int] = []
    off = len(a) + len(b) + 2
    vf = [0] * (2 * off + 4)
    vb = [0] * (2 * off + 4)

    def mid_snake(a_lo: int, n: int, b_lo: int, m: int) -> tuple[int, int, int, int]:
        delta = n - m
        odd = (delta & 1) != 0
        vf[off + 1] = 0
        vb[off + 1] = 0
        d = 0
        while True:
            for k in range(-d, d + 1, 2):
                if k == -d or (k != d and vf[off + k - 1] < vf[off + k + 1]):
                    x = vf[off + k + 1]
                else:
                    x = vf[off + k - 1] + 1
                y = x - k
                xs = x
                ys = y
                while x < n and y < m and a[a_lo + x] == b[b_lo + y]:
                    x += 1
                    y += 1
                vf[off + k] = x
                if odd and delta - (d - 1) <= k <= delta + (d - 1) and x + vb[off + delta - k] >= n:
                    return (xs, ys, x, y)
            for k in range(-d, d + 1, 2):
                if k == -d or (k != d and vb[off + k - 1] < vb[off + k + 1]):
                    x = vb[off + k + 1]
                else:
                    x = vb[off + k - 1] + 1
                y = x - k
                xs = x
                ys = y
                while x < n and y < m and a[a_lo + n - 1 - x] == b[b_lo + m - 1 - y]:
                    x += 1
                    y += 1
                vb[off + k] = x
                if not odd and delta - d <= k <= delta + d and x + vf[off + delta - k] >= n:
                    return (n - x, m - y, n - xs, m - ys)
            d += 1

    def solve(a_lo: int, a_hi: int, b_lo: int, b_hi: int) -> None:
        while a_lo < a_hi and b_lo < b_hi and a[a_lo] == b[b_lo]:
            codes.append(_EQ)
            a_lo += 1
            b_lo += 1
        suffix = 0
        while a_lo < a_hi and b_lo < b_hi and a[a_hi - 1] == b[b_hi - 1]:
            suffix += 1
            a_hi -= 1
            b_hi -= 1
        n = a_hi - a_lo
        m = b_hi - b_lo
        if n == 0:
            codes.extend([_INS] * m)
        elif m == 0:
            codes.extend([_DEL] * n)
        else:
            xs, ys, xe, ye = mid_snake(a_lo, n, b_lo, m)
            solve(a_lo, a_lo + xs, b_lo, b_lo + ys)
            codes.extend([_EQ] * (xe - xs))
            solve(a_lo + xe, a_hi, b_lo + ye, b_hi)
        codes.extend([_EQ] * suffix)

    solve(0, len(a), 0, len(b))
    return codes


def _myers(a: list[str], b: list[str]) -> list[int]:
    """Myers shortest edit script.

    Tokens present on only one side can never match, so they are removed first
    and re-inserted afterwards; this keeps completely different inputs linear.
    """
    in_a = set(a)
    in_b = set(b)
    kept_a = [i for i, t in enumerate(a) if t in in_b]
    kept_b = [i for i, t in enumerate(b) if t in in_a]
    inner = _linear_myers([a[i] for i in kept_a], [b[i] for i in kept_b])
    codes: list[int] = []
    pa = pb = ia = ib = 0
    for c in inner:
        if c != _INS:
            target = kept_a[ia]
            ia += 1
            codes.extend([_DEL] * (target - pa))
            pa = target
        if c != _DEL:
            target = kept_b[ib]
            ib += 1
            codes.extend([_INS] * (target - pb))
            pb = target
        codes.append(c)
        if c != _INS:
            pa += 1
        if c != _DEL:
            pb += 1
    codes.extend([_DEL] * (len(a) - pa))
    codes.extend([_INS] * (len(b) - pb))
    return codes


def _diff_ops(at: list[str], bt: list[str], ak: list[str], bk: list[str]) -> list[Op]:
    codes = _myers(ak, bk)
    ops: list[Op] = []
    i = j = p = 0
    total = len(codes)
    while p < total:
        if codes[p] == _EQ:
            ops.append((_EQ, bt[j]))
            i += 1
            j += 1
            p += 1
            continue
        dels: list[Op] = []
        inss: list[Op] = []
        while p < total and codes[p] != _EQ:
            if codes[p] == _DEL:
                dels.append((_DEL, at[i]))
                i += 1
            else:
                inss.append((_INS, bt[j]))
                j += 1
            p += 1
        ops.extend(dels)
        ops.extend(inss)
    return ops


def _merge(ops: list[Op]) -> list[Change]:
    parts: list[tuple[int, list[str]]] = []
    for t, v in ops:
        if parts and parts[-1][0] == t:
            parts[-1][1].append(v)
        else:
            parts.append((t, [v]))
    return [Change(_NAMES[t], "".join(vs)) for t, vs in parts]


def _keyer(ic: bool, iw: bool, token_ws: bool) -> Callable[[str], str]:
    def key(t: str) -> str:
        k = t
        if ic:
            k = k.lower()
        if iw:
            if not token_ws:
                k = _collapse(k)
            elif _WS_START.match(t):
                k = " "
        return k

    return key


def _flags(ignore_case: object, ignore_whitespace: object) -> tuple[bool, bool]:
    return (
        _require_bool(ignore_case, "ignore_case"),
        _require_bool(ignore_whitespace, "ignore_whitespace"),
    )


def _line_ops(a: str, b: str, ic: bool, iw: bool) -> list[Op]:
    key = _keyer(ic, iw, False)
    at = _split_lines(a)
    bt = _split_lines(b)
    return _diff_ops(at, bt, [key(x) for x in at], [key(x) for x in bt])


def diff_lines(
    a: str, b: str, *, ignore_case: bool = False, ignore_whitespace: bool = False
) -> list[Change]:
    """Diff two strings line by line.

    Lines keep their line endings (``\\n`` or ``\\r\\n``); a missing final newline
    makes the last line distinct. With ``ignore_whitespace`` runs of whitespace
    are collapsed and trimmed before comparing. Equal parts carry the text of
    ``b``, so reconstructing ``a`` from equal and delete parts is exact only when
    no ignore option is set. Worst case time is O((N+M)D) for edit distance D.

    Raises:
        TypeError: If ``a`` or ``b`` is not a str, or an option is not a bool.
    """
    _require_string(a, "a")
    _require_string(b, "b")
    ic, iw = _flags(ignore_case, ignore_whitespace)
    return _merge(_line_ops(a, b, ic, iw))


def diff_words(
    a: str, b: str, *, ignore_case: bool = False, ignore_whitespace: bool = False
) -> list[Change]:
    """Diff two strings word by word.

    Tokens are runs of non-whitespace and runs of whitespace. With
    ``ignore_whitespace`` all whitespace runs compare equal. Equal parts carry
    the text of ``b``.

    Raises:
        TypeError: If ``a`` or ``b`` is not a str, or an option is not a bool.
    """
    _require_string(a, "a")
    _require_string(b, "b")
    ic, iw = _flags(ignore_case, ignore_whitespace)
    key = _keyer(ic, iw, True)
    at = _TOKEN_RE.findall(a)
    bt = _TOKEN_RE.findall(b)
    return _merge(_diff_ops(at, bt, [key(x) for x in at], [key(x) for x in bt]))


def diff_chars(a: str, b: str) -> list[Change]:
    """Diff two strings by Unicode code point.

    Raises:
        TypeError: If ``a`` or ``b`` is not a str.
    """
    _require_string(a, "a")
    _require_string(b, "b")
    at = list(a)
    bt = list(b)
    return _merge(_diff_ops(at, bt, at, bt))


def _hunk_range(start: int, count: int) -> str:
    s = start if count == 0 else start + 1
    return str(s) if count == 1 else f"{s},{count}"


def format_unified(
    a: str,
    b: str,
    *,
    context: int = 3,
    from_file: str | None = None,
    to_file: str | None = None,
    ignore_case: bool = False,
    ignore_whitespace: bool = False,
) -> str:
    """Format a line diff as a unified diff (GNU style).

    Returns ``''`` when the inputs are equal. A range of one line is written
    ``-l`` rather than ``-l,1``, as GNU diff does. Lines without a final newline
    are followed by ``\\ No newline at end of file``. Headers are printed when
    ``from_file`` or ``to_file`` is given.

    Raises:
        TypeError: If an input or option has the wrong type.
        ValueError: If ``context`` is negative or above 2**53 - 1.
    """
    _require_string(a, "a")
    _require_string(b, "b")
    if isinstance(context, bool) or not isinstance(context, int):
        raise TypeError("context must be an int")
    if context < 0 or context > _MAX_SAFE:
        raise ValueError("context must be a non-negative integer no larger than 2**53 - 1")
    if from_file is not None:
        _require_string(from_file, "from_file")
    if to_file is not None:
        _require_string(to_file, "to_file")
    ic, iw = _flags(ignore_case, ignore_whitespace)
    ops = _line_ops(a, b, ic, iw)
    a_line: list[int] = []
    b_line: list[int] = []
    ai = bi = 0
    changed: list[int] = []
    for idx, (t, _v) in enumerate(ops):
        a_line.append(ai)
        b_line.append(bi)
        if t != _INS:
            ai += 1
        if t != _DEL:
            bi += 1
        if t != _EQ:
            changed.append(idx)
    if not changed:
        return ""
    ranges: list[list[int]] = []
    for c in changed:
        s = max(0, c - context)
        e = min(len(ops), c + context + 1)
        if ranges and s <= ranges[-1][1]:
            ranges[-1][1] = e
        else:
            ranges.append([s, e])
    out: list[str] = []
    if from_file is not None or to_file is not None:
        out.append(f"--- {from_file if from_file is not None else 'a'}\n")
        out.append(f"+++ {to_file if to_file is not None else 'b'}\n")
    prefix = (" ", "+", "-")
    for s, e in ranges:
        ac = bc = 0
        body: list[str] = []
        for i in range(s, e):
            t, v = ops[i]
            if t != _INS:
                ac += 1
            if t != _DEL:
                bc += 1
            body.append(prefix[t] + v)
            if not v.endswith("\n"):
                body.append("\n\\ No newline at end of file\n")
        out.append(f"@@ -{_hunk_range(a_line[s], ac)} +{_hunk_range(b_line[s], bc)} @@\n")
        out.extend(body)
    return "".join(out)
