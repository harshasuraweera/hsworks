"""Mask emails, card numbers, phone numbers and tokens in text."""

from __future__ import annotations

import re
import unicodedata
from collections.abc import Iterable

__all__ = ["mask_card", "mask_email", "mask_string", "mask_text"]

_ALL_TYPES = ("jwt", "token", "email", "card", "phone", "ipv4")
_MAX_COUNT = 2**53 - 1

# Patterns use explicit ASCII classes (plus a non-ASCII range for IDN domains) and no flags.
# Lookbehinds stop a match from starting inside a run it cannot match, which keeps scanning
# linear.
_ATEXT = r"-A-Za-z0-9!#$%&'*+/=?^_`{|}~"
_LABEL = r"A-Za-z0-9_\u0080-\U0010FFFF-"
_OCTET = "(?:25[0-5]|2[0-4][0-9]|1[0-9]{2}|[1-9]?[0-9])"
_PHONE_SOURCE = "|".join(
    [
        r"(?<![A-Za-z0-9])\+[0-9]{7,15}(?![0-9])",
        r"(?<![A-Za-z0-9])\+[0-9]{1,3}(?:[ -]?\([0-9]{1,5}\)[ -]?[0-9]{1,6}"
        r"(?:[ -][0-9]{1,6}){0,4}|(?:[ -][0-9]{1,6}){1,5})(?![0-9])",
        r"(?<![A-Za-z0-9])\([0-9]{2,5}\)[ -]?[0-9]{2,6}(?:[ -][0-9]{1,6}){0,3}(?![0-9])",
        r"(?<![0-9A-Za-z+-])1(?:-[0-9]{3}-[0-9]{3}-|\.[0-9]{3}\.[0-9]{3}\.| [0-9]{3} [0-9]{3} )"
        r"[0-9]{4}(?![0-9])",
        r"(?<![0-9A-Za-z+-])[0-9]{3}(?:-[0-9]{3}-|\.[0-9]{3}\.| [0-9]{3} )[0-9]{4}(?![0-9])",
    ]
)
_EMAIL_RE = re.compile(
    rf"(?<![{_ATEXT}.])[{_ATEXT}]+(?:\.[{_ATEXT}]+)*@[{_LABEL}]+(?:\.[{_LABEL}]+)+"
)
_CARD_RE = re.compile(r"(?<![0-9])[0-9]+(?:(?:-|(?<=[0-9]{3})\.(?=[0-9]{3})| {1,2})[0-9]+)*")
_PHONE_RE = re.compile(_PHONE_SOURCE)
_PHONE_FULL_RE = re.compile(f"(?:{_PHONE_SOURCE})")
_IPV4_RE = re.compile(rf"(?<![0-9])(?<![0-9]\.){_OCTET}(?:\.{_OCTET}){{3}}(?![0-9]|\.[0-9])")
_JWT_RE = re.compile(r"(?<![A-Za-z0-9_-])eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]*")
_TOKEN_PREFIXES = (
    "sk_live_",
    "sk_test_",
    "ghp_",
    "gho_",
    "ghs_",
    "ghu_",
    "ghr_",
    "github_pat_",
    "xoxb-",
    "xoxp-",
)
_TOKEN_RE = re.compile(
    r"(?:sk_live_|sk_test_|ghp_|gho_|ghs_|ghu_|ghr_|github_pat_|xoxb-|xoxp-)[A-Za-z0-9_-]{8,}"
)
_AKIA_RE = re.compile(r"(?<![A-Za-z0-9])AKIA[A-Z0-9]{16}(?![A-Za-z0-9])")
_BEARER_RE = re.compile(r"(?<![A-Za-z0-9])[Bb][Ee][Aa][Rr][Ee][Rr] [A-Za-z0-9._~+/=-]{8,}")
_BEARER_PREFIX = 7


def _check_mask_char(value: object) -> str:
    if not isinstance(value, str):
        raise TypeError("mask_char must be a string")
    if len(value) != 1:
        raise ValueError("mask_char must be exactly one character")
    return value


def _check_count(name: str, value: object) -> int:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise TypeError(f"{name} must be a number")
    if isinstance(value, float) and not value.is_integer():
        raise ValueError(f"{name} must be an integer between 0 and {_MAX_COUNT}")
    if value < 0 or value > _MAX_COUNT:
        raise ValueError(f"{name} must be an integer between 0 and {_MAX_COUNT}")
    return int(value)


def _check_types(value: object) -> frozenset[str]:
    if not isinstance(value, (list, tuple, set, frozenset)):
        raise TypeError("types must be a list, tuple or set of strings")
    out = set()
    for name in value:
        if not isinstance(name, str):
            raise TypeError("types must contain only strings")
        if name not in _ALL_TYPES:
            raise ValueError(f"Unknown type: {name}")
        out.add(name)
    return frozenset(out)


def _is_combining(ch: str) -> bool:
    code = ord(ch)
    return (
        0x300 <= code <= 0x36F
        or 0x1AB0 <= code <= 0x1AFF
        or 0x1DC0 <= code <= 0x1DFF
        or 0x20D0 <= code <= 0x20FF
        or 0xFE00 <= code <= 0xFE0F
        or 0xFE20 <= code <= 0xFE2F
    )


def _clusters(value: str) -> list[str]:
    """Split into code points, attaching combining marks to the preceding one."""
    out: list[str] = []
    for ch in value:
        if out and _is_combining(ch):
            out[-1] += ch
        else:
            out.append(ch)
    return out


def _mask_clusters(parts: list[str], keep_start: int, keep_end: int, ch: str) -> str:
    n = len(parts)
    if keep_start + keep_end >= n:
        return ch * n
    tail = "".join(parts[n - keep_end :]) if keep_end else ""
    return "".join(parts[:keep_start]) + ch * (n - keep_start - keep_end) + tail


def _mask_digits(value: str, keep_last: int, ch: str) -> str:
    digits = sum(1 for c in value if "0" <= c <= "9")
    masked = digits if keep_last >= digits else digits - keep_last
    seen = 0
    out = []
    for c in value:
        if "0" <= c <= "9":
            out.append(ch if seen < masked else c)
            seen += 1
        else:
            out.append(c)
    return "".join(out)


def _mask_email(email: str, ch: str) -> str:
    at = email.rfind("@")
    if at <= 0:
        return _mask_clusters(_clusters(email), 0, 0, ch)
    return _mask_clusters(_clusters(email[:at]), 1, 0, ch) + email[at:]


class _Marks:
    """Characters to mask: ``all`` marks every character, ``dig`` marks ASCII digits only."""

    def __init__(self, n: int) -> None:
        self.all = bytearray(n)
        self.dig = [0] * (n + 1)
        self.any = False

    def range(self, a: int, b: int) -> None:
        if b > a:
            self.all[a:b] = b"\x01" * (b - a)
            self.any = True

    def digits(self, a: int, b: int) -> None:
        if b > a:
            self.dig[a] += 1
            self.dig[b] -= 1
            self.any = True


def _count_digits(text: str) -> int:
    return sum(1 for c in text if "0" <= c <= "9")


def _mark_keep_last(marks: _Marks, text: str, a: int, b: int, keep: int) -> None:
    """Mark every digit in ``text[a:b]`` except the last ``keep``."""
    n = _count_digits(text[a:b])
    if n <= keep:
        marks.digits(a, b)
        return
    to_mask = n - keep
    i = a
    while to_mask > 0:
        if "0" <= text[i] <= "9":
            to_mask -= 1
        i += 1
    marks.digits(a, i)


def _domain_ok(domain: str) -> bool:
    """True when the domain stays a valid dotted name after cutting at the first bad char."""
    cut = domain
    for i, ch in enumerate(domain):
        if ord(ch) >= 0x80 and unicodedata.category(ch)[0] not in "LNM":
            cut = domain[:i]
            break
    parts = cut.rstrip(".").split(".")
    return len(parts) >= 2 and all(parts)


def _mark_emails(text: str, marks: _Marks) -> None:
    for m in _EMAIL_RE.finditer(text):
        s = m.start()
        found = m.group(0)
        at = found.index("@")
        if not _domain_ok(found[at + 1 :]):
            continue
        marks.range(s if at == 1 else s + 1, s + at)


def _mark_card_run(run: str, base: int, keep_last: int, marks: _Marks) -> None:
    """Mask every window of whole digit groups with 13-19 digits that passes Luhn."""
    g_start: list[int] = []
    cum: list[int] = []
    dpos: list[int] = []
    sum_a = [0]
    sum_b = [0]
    digits = 0
    in_group = False
    for i, ch in enumerate(run):
        if "0" <= ch <= "9":
            if not in_group:
                in_group = True
                g_start.append(i)
                cum.append(digits)
            d = ord(ch) - 48
            dbl = d * 2 - 9 if d * 2 > 9 else d * 2
            even = digits % 2 == 0
            sum_a.append(sum_a[digits] + (dbl if even else d))
            sum_b.append(sum_b[digits] + (d if even else dbl))
            dpos.append(i)
            digits += 1
        else:
            in_group = False
    if digits < 13:
        return
    cum.append(digits)
    m = len(g_start)
    hi = 0
    lo = 0
    for i in range(m):
        b = cum[i]
        if digits - b < 13:
            break
        hi = max(hi, i)
        while hi + 1 < m and cum[hi + 2] - b <= 19:
            hi += 1
        lo = max(lo, i)
        while lo <= hi and cum[lo + 1] - b < 13:
            lo += 1
        for j in range(lo, hi + 1):
            e = cum[j + 1]
            total = e - b
            if total > 19:
                continue
            table = sum_a if e % 2 == 0 else sum_b
            if (table[e] - table[b]) % 10 != 0:
                continue
            masked = total if keep_last >= total else total - keep_last
            marks.digits(base + g_start[i], base + dpos[b + masked - 1] + 1)


def _mark_cards(text: str, keep_last: int, marks: _Marks) -> None:
    for m in _CARD_RE.finditer(text):
        if m.end() - m.start() >= 13:
            _mark_card_run(m.group(0), m.start(), keep_last, marks)


def _mark_phones(text: str, keep_last: int, marks: _Marks) -> None:
    pos = 0
    while pos <= len(text):
        m = _PHONE_RE.search(text, pos)
        if m is None:
            break
        s = m.start()
        found = m.group(0)
        n = _count_digits(found)
        pos = s + len(found)
        if 7 <= n <= 15:
            _mark_keep_last(marks, text, s, pos, keep_last)
        elif n > 15:
            # Too many digits: mask the longest whitespace-bounded prefix that is a phone on
            # its own, then rescan from the next token so a following phone is found too.
            first_space = found.find(" ")
            nxt = s + first_space + 1 if first_space > 0 else pos
            c = found.rfind(" ")
            while c > 0:
                cand = found[:c]
                d = _count_digits(cand)
                if 7 <= d <= 15 and _PHONE_FULL_RE.fullmatch(cand):
                    _mark_keep_last(marks, text, s, s + c, keep_last)
                    break
                c = found.rfind(" ", 0, c)
            pos = nxt


def _mark_ipv4(text: str, marks: _Marks) -> None:
    for m in _IPV4_RE.finditer(text):
        found = m.group(0)
        second = found.index(".", found.index(".") + 1)
        marks.digits(m.start() + second + 1, m.end())


def _mark_jwts(text: str, marks: _Marks) -> None:
    for m in _JWT_RE.finditer(text):
        s = m.start()
        found = m.group(0)
        for i in range(3, len(found)):
            if found[i] != ".":
                marks.range(s + i, s + i + 1)


def _mark_tokens(text: str, marks: _Marks) -> None:
    for m in _TOKEN_RE.finditer(text):
        found = m.group(0)
        prefix = next(p for p in _TOKEN_PREFIXES if found.startswith(p))
        marks.range(m.start() + len(prefix), m.end())
    for m in _AKIA_RE.finditer(text):
        marks.range(m.start() + 4, m.end())
    for m in _BEARER_RE.finditer(text):
        found = m.group(0)
        e = len(found)
        while found[e - 1] == ".":
            e -= 1
        if e - _BEARER_PREFIX < 8:
            continue
        marks.range(m.start() + _BEARER_PREFIX, m.start() + e)


def mask_text(
    text: str,
    *,
    types: Iterable[str] = _ALL_TYPES,
    mask_char: str = "*",
    keep_last: int = 4,
) -> str:
    """Detect and mask sensitive values in free text. Non-sensitive text is never changed.

    Detected types: ``email``, ``card`` (13-19 digits passing the Luhn check), ``phone``,
    ``ipv4``, ``jwt`` and ``token``. Each detector scans the whole text on its own, and every
    character that any detector would mask is masked, so overlapping values can only
    increase masking.

    Args:
        text: The text to scan.
        types: Types to detect (list, tuple or set of names). Default: all of them.
        mask_char: Single character used for masking.
        keep_last: Digits kept visible at the end of cards and phone numbers.

    Returns:
        The text with every detected value masked.

    Raises:
        TypeError: If ``text`` is not a string or an option has the wrong type.
        ValueError: If a type name is unknown, ``mask_char`` is not one character, or
            ``keep_last`` is not an integer from 0 to ``2**53 - 1``.
    """
    if not isinstance(text, str):
        raise TypeError("text must be a string")
    enabled = _check_types(types)
    ch = _check_mask_char(mask_char)
    keep = _check_count("keep_last", keep_last)

    marks = _Marks(len(text))
    if "jwt" in enabled:
        _mark_jwts(text, marks)
    if "token" in enabled:
        _mark_tokens(text, marks)
    if "email" in enabled:
        _mark_emails(text, marks)
    if "card" in enabled:
        _mark_cards(text, keep, marks)
    if "phone" in enabled:
        _mark_phones(text, keep, marks)
    if "ipv4" in enabled:
        _mark_ipv4(text, marks)
    if not marks.any:
        return text

    out = []
    cover = 0
    dig = marks.dig
    flags = marks.all
    for i, c in enumerate(text):
        cover += dig[i]
        out.append(ch if flags[i] or (cover > 0 and "0" <= c <= "9") else c)
    return "".join(out)


def mask_email(email: str, *, mask_char: str = "*") -> str:
    """Mask an email address, keeping the first local-part character and the domain.

    ``john@example.com`` becomes ``j***@example.com``. A one-character local part is fully
    masked. A string without a usable ``@`` is masked entirely.

    Raises:
        TypeError: If ``email`` or ``mask_char`` is not a string.
        ValueError: If ``mask_char`` is not exactly one character.
    """
    if not isinstance(email, str):
        raise TypeError("email must be a string")
    return _mask_email(email, _check_mask_char(mask_char))


def mask_card(number: str, keep_last: int = 4, *, mask_char: str = "*") -> str:
    """Mask a card number, keeping the last ``keep_last`` digits and every separator.

    ``4242 4242 4242 4242`` becomes ``**** **** **** 4242``. The Luhn check is not applied.
    If ``keep_last`` is not smaller than the digit count, all digits are masked.

    Raises:
        TypeError: If an argument has the wrong type.
        ValueError: If ``keep_last`` is not an integer from 0 to ``2**53 - 1`` or
            ``mask_char`` is not exactly one character.
    """
    if not isinstance(number, str):
        raise TypeError("number must be a string")
    return _mask_digits(number, _check_count("keep_last", keep_last), _check_mask_char(mask_char))


def mask_string(
    value: str,
    *,
    keep_start: int = 0,
    keep_end: int = 0,
    mask_char: str = "*",
) -> str:
    """Mask a string, keeping the first ``keep_start`` and last ``keep_end`` characters.

    Characters are code points, with combining marks counted as part of the preceding one.
    If ``keep_start + keep_end`` is not smaller than the length, everything is masked.

    Raises:
        TypeError: If ``value`` is not a string or an option has the wrong type.
        ValueError: If a count is not an integer from 0 to ``2**53 - 1`` or ``mask_char``
            is not exactly one character.
    """
    if not isinstance(value, str):
        raise TypeError("value must be a string")
    start = _check_count("keep_start", keep_start)
    end = _check_count("keep_end", keep_end)
    ch = _check_mask_char(mask_char)
    return _mask_clusters(_clusters(value), start, end, ch)
