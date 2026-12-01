"""Practical email address syntax validation and normalization."""

from __future__ import annotations

import unicodedata
from dataclasses import dataclass
from typing import Literal

__all__ = [
    "EmailCheck",
    "EmailReason",
    "check_email",
    "is_email",
    "normalize_email",
]

EmailReason = Literal[
    "empty",
    "too-long",
    "no-at",
    "multiple-at",
    "local-empty",
    "local-invalid",
    "local-too-long",
    "domain-empty",
    "domain-invalid",
    "domain-too-long",
    "domain-no-tld",
    "ip-literal-not-allowed",
]


@dataclass(frozen=True)
class EmailCheck:
    """Detailed result returned by :func:`check_email`.

    Attributes:
        valid: Whether the email address is valid under the given options.
        reason: Failure reason when ``valid`` is ``False``, otherwise ``None``.
        local: Normalized local part when valid, otherwise ``None``.
        domain: Normalized ASCII domain when valid, otherwise ``None``.
        normalized: Normalized ``local@domain`` string when valid, otherwise ``None``.
    """

    valid: bool
    reason: EmailReason | None
    local: str | None
    domain: str | None
    normalized: str | None


_ASCII_ATOM_CHARS = (
    "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!#$%&'*+/=?^_`{|}~-"
)
_ASCII_ATOM_TABLE = bytearray(128)
for _ch in _ASCII_ATOM_CHARS:
    _ASCII_ATOM_TABLE[ord(_ch)] = 1

_ASCII_LOWER_TABLE = str.maketrans("ABCDEFGHIJKLMNOPQRSTUVWXYZ", "abcdefghijklmnopqrstuvwxyz")

_PUNY_BASE = 36
_PUNY_TMIN = 1
_PUNY_TMAX = 26
_PUNY_SKEW = 38
_PUNY_DAMP = 700
_PUNY_INITIAL_BIAS = 72
_PUNY_INITIAL_N = 128
_PUNY_MAX_INT = 0x7FFFFFFF


def _fail(reason: EmailReason) -> EmailCheck:
    return EmailCheck(valid=False, reason=reason, local=None, domain=None, normalized=None)


def _check_bool(value: object, name: str) -> None:
    if not isinstance(value, bool):
        raise TypeError(f'email_check: option "{name}" must be a bool')


def _is_excluded_unicode_local(cp: int) -> bool:
    return (
        (0x0080 <= cp <= 0x009F)
        or cp == 0x00A0
        or cp == 0x1680
        or (0x2000 <= cp <= 0x200F)
        or (0x2028 <= cp <= 0x202F)
        or (0x205F <= cp <= 0x206F)
        or cp == 0x3000
        or cp == 0xFEFF
        or (0xD800 <= cp <= 0xDFFF)
        or cp == 0xFFFE
        or cp == 0xFFFF
    )


def _validate_local(local: str, allow_unicode_local: bool) -> int | EmailCheck:
    atom_len = 0
    utf8_bytes = 0

    for ch in local:
        cp = ord(ch)
        if cp == 0x2E:
            if atom_len == 0:
                return _fail("local-invalid")
            atom_len = 0
            utf8_bytes += 1
        elif cp < 0x80:
            if _ASCII_ATOM_TABLE[cp] != 1:
                return _fail("local-invalid")
            atom_len += 1
            utf8_bytes += 1
        else:
            if not allow_unicode_local or _is_excluded_unicode_local(cp):
                return _fail("local-invalid")
            atom_len += 1
            utf8_bytes += 2 if cp <= 0x7FF else 3 if cp <= 0xFFFF else 4

    if atom_len == 0:
        return _fail("local-invalid")
    if utf8_bytes > 64:
        return _fail("local-too-long")
    return utf8_bytes


def _is_ascii_label_char(cp: int) -> bool:
    return (
        (0x61 <= cp <= 0x7A)
        or (0x41 <= cp <= 0x5A)
        or (0x30 <= cp <= 0x39)
        or cp == 0x2D
    )


def _ascii_lower(text: str) -> str:
    return text.translate(_ASCII_LOWER_TABLE)


def _is_valid_ipv4_literal(domain: str) -> bool:
    if not (domain.startswith("[") and domain.endswith("]")):
        return False
    parts = domain[1:-1].split(".")
    if len(parts) != 4:
        return False
    for part in parts:
        if not (1 <= len(part) <= 3):
            return False
        if len(part) > 1 and part[0] == "0":
            return False
        for ch in part:
            if not (0x30 <= ord(ch) <= 0x39):
                return False
        if int(part) > 255:
            return False
    return True


def _punycode_digit(d: int) -> str:
    return chr(97 + d if d < 26 else 48 + (d - 26))


def _punycode_adapt(delta: int, num_points: int, first_time: bool) -> int:
    d = delta // _PUNY_DAMP if first_time else delta >> 1
    d += d // num_points
    k = 0
    while d > (((_PUNY_BASE - _PUNY_TMIN) * _PUNY_TMAX) >> 1):
        d //= _PUNY_BASE - _PUNY_TMIN
        k += _PUNY_BASE
    return k + (((_PUNY_BASE - _PUNY_TMIN + 1) * d) // (d + _PUNY_SKEW))


def _punycode_encode(code_points: list[int]) -> str | None:
    output = [chr(cp) for cp in code_points if cp < 0x80]
    basic_len = len(output)
    handled = basic_len
    if basic_len > 0:
        output.append("-")

    n = _PUNY_INITIAL_N
    delta = 0
    bias = _PUNY_INITIAL_BIAS

    while handled < len(code_points):
        m = _PUNY_MAX_INT
        for cp in code_points:
            if n <= cp < m:
                m = cp

        if m - n > (_PUNY_MAX_INT - delta) // (handled + 1):
            return None
        delta += (m - n) * (handled + 1)
        n = m

        for cp in code_points:
            if cp < n:
                if delta == _PUNY_MAX_INT:
                    return None
                delta += 1
            elif cp == n:
                q = delta
                k = _PUNY_BASE
                while True:
                    t = (
                        _PUNY_TMIN
                        if k <= bias
                        else _PUNY_TMAX
                        if k >= bias + _PUNY_TMAX
                        else k - bias
                    )
                    if q < t:
                        break
                    digit = t + ((q - t) % (_PUNY_BASE - t))
                    output.append(_punycode_digit(digit))
                    q = (q - t) // (_PUNY_BASE - t)
                    k += _PUNY_BASE
                output.append(_punycode_digit(q))
                bias = _punycode_adapt(delta, handled + 1, handled == basic_len)
                delta = 0
                handled += 1

        delta += 1
        n += 1

    return "".join(output)


def _is_all_ascii_digits(label: str) -> bool:
    return len(label) > 0 and all(0x30 <= ord(ch) <= 0x39 for ch in label)


def _is_valid_ascii_hostname_label(label: str) -> bool:
    if not (1 <= len(label) <= 63):
        return False
    if label[0] == "-" or label[-1] == "-":
        return False
    return all(_is_ascii_label_char(ord(ch)) for ch in label)


def _normalize_label(label: str) -> str | None:
    if not label:
        return None

    has_non_ascii = False
    for ch in label:
        cp = ord(ch)
        if 0xD800 <= cp <= 0xDFFF:
            return None
        if cp >= 0x80:
            has_non_ascii = True

    if not has_non_ascii:
        if not _is_valid_ascii_hostname_label(label):
            return None
        return _ascii_lower(label)

    norm = unicodedata.normalize("NFC", unicodedata.normalize("NFC", label).lower())
    if not norm or norm[0] == "-" or norm[-1] == "-":
        return None

    code_points: list[int] = []
    norm_has_non_ascii = False
    for ch in norm:
        cp = ord(ch)
        if 0xD800 <= cp <= 0xDFFF:
            return None
        if cp < 0x80:
            if not _is_ascii_label_char(cp):
                return None
        else:
            norm_has_non_ascii = True
        code_points.append(cp)

    if norm_has_non_ascii:
        encoded = _punycode_encode(code_points)
        if encoded is None:
            return None
        ascii_label = f"xn--{encoded}"
    else:
        ascii_label = _ascii_lower(norm)

    if not _is_valid_ascii_hostname_label(ascii_label):
        return None
    return ascii_label


def _normalize_domain(
    raw_domain: str, allow_ip_literal: bool, require_tld: bool
) -> str | EmailCheck:
    if raw_domain.startswith("["):
        if not allow_ip_literal:
            return _fail("ip-literal-not-allowed")
        if not _is_valid_ipv4_literal(raw_domain):
            return _fail("domain-invalid")
        return raw_domain

    if len(raw_domain) > 253:
        return _fail("domain-too-long")

    ascii_labels: list[str] = []
    for raw_label in raw_domain.split("."):
        norm_label = _normalize_label(raw_label)
        if norm_label is None:
            return _fail("domain-invalid")
        ascii_labels.append(norm_label)

    domain = ".".join(ascii_labels)
    if len(domain) > 253:
        return _fail("domain-too-long")

    if require_tld:
        if len(ascii_labels) < 2:
            return _fail("domain-no-tld")
        if _is_all_ascii_digits(ascii_labels[-1]):
            return _fail("domain-invalid")

    return domain


def check_email(
    value: str,
    *,
    allow_unicode_local: bool = False,
    allow_ip_literal: bool = False,
    require_tld: bool = True,
    lowercase_local: bool = False,
    strip_plus_tag: bool = False,
) -> EmailCheck:
    """Validate and normalize an email address, returning an :class:`EmailCheck` result.

    Raises:
        TypeError: If ``value`` is not a ``str`` or any option is not a ``bool``.
    """
    if not isinstance(value, str):
        raise TypeError(f"email_check: expected a str, got {type(value).__name__}")
    _check_bool(allow_unicode_local, "allow_unicode_local")
    _check_bool(allow_ip_literal, "allow_ip_literal")
    _check_bool(require_tld, "require_tld")
    _check_bool(lowercase_local, "lowercase_local")
    _check_bool(strip_plus_tag, "strip_plus_tag")

    if value == "":
        return _fail("empty")

    at_idx = value.find("@")
    if at_idx == -1:
        return _fail("no-at")
    if value.find("@", at_idx + 1) != -1:
        return _fail("multiple-at")

    raw_local = value[:at_idx]
    raw_domain = value[at_idx + 1 :]

    if raw_local == "":
        return _fail("local-empty")
    if raw_domain == "":
        return _fail("domain-empty")

    local_bytes = _validate_local(raw_local, allow_unicode_local)
    if isinstance(local_bytes, EmailCheck):
        return local_bytes

    domain_val = _normalize_domain(raw_domain, allow_ip_literal, require_tld)
    if isinstance(domain_val, EmailCheck):
        return domain_val

    if local_bytes + 1 + len(domain_val) > 254:
        return _fail("too-long")

    local = raw_local
    if strip_plus_tag:
        plus_idx = local.find("+")
        if plus_idx != -1:
            local = local[:plus_idx]
        if local == "":
            return _fail("local-empty")
    if lowercase_local:
        local = _ascii_lower(local)

    return EmailCheck(
        valid=True,
        reason=None,
        local=local,
        domain=domain_val,
        normalized=f"{local}@{domain_val}",
    )


def is_email(
    value: str,
    *,
    allow_unicode_local: bool = False,
    allow_ip_literal: bool = False,
    require_tld: bool = True,
    lowercase_local: bool = False,
    strip_plus_tag: bool = False,
) -> bool:
    """Return ``True`` if ``value`` is a valid email address under the given options.

    Raises:
        TypeError: If ``value`` is not a ``str`` or any option is not a ``bool``.
    """
    return check_email(
        value,
        allow_unicode_local=allow_unicode_local,
        allow_ip_literal=allow_ip_literal,
        require_tld=require_tld,
        lowercase_local=lowercase_local,
        strip_plus_tag=strip_plus_tag,
    ).valid


def normalize_email(
    value: str,
    *,
    allow_unicode_local: bool = False,
    allow_ip_literal: bool = False,
    require_tld: bool = True,
    lowercase_local: bool = False,
    strip_plus_tag: bool = False,
) -> str:
    """Validate and normalize an email address, returning the normalized string.

    Raises:
        TypeError: If ``value`` is not a ``str`` or any option is not a ``bool``.
        ValueError: If ``value`` is not a valid email address (message names the reason).
    """
    result = check_email(
        value,
        allow_unicode_local=allow_unicode_local,
        allow_ip_literal=allow_ip_literal,
        require_tld=require_tld,
        lowercase_local=lowercase_local,
        strip_plus_tag=strip_plus_tag,
    )
    if not result.valid or result.normalized is None:
        raise ValueError(f"email_check: invalid email address ({result.reason})")
    return result.normalized
