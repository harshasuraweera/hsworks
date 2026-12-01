"""Normalize http and https URLs into one canonical string for comparison."""

from __future__ import annotations

import re
import unicodedata
from collections.abc import Sequence
from typing import Any

__all__ = ["is_same_url", "normalize_url"]

_HEX_DIGITS = "0123456789ABCDEF"
_ASCII_WS = " \t\n\r\f"
_MULTI_SLASH_RE = re.compile(r"/+")

_PUNYCODE_BASE = 36
_PUNYCODE_TMIN = 1
_PUNYCODE_TMAX = 26
_PUNYCODE_SKEW = 38
_PUNYCODE_DAMP = 700
_PUNYCODE_INITIAL_BIAS = 72
_PUNYCODE_INITIAL_N = 128

_ALLOWED_ASCII_BASE = frozenset(
    "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~!$&'()*+,;=:@/%"
)
_ALLOWED_ASCII_QF = _ALLOWED_ASCII_BASE | {"?"}
_UNRESERVED_BYTES = frozenset(b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~")
_HEX_CHARS = frozenset("0123456789ABCDEFabcdef")
_IPV6_CHARS = frozenset("0123456789ABCDEFabcdef:.")
_HOST_ASCII_CHARS = frozenset("abcdefghijklmnopqrstuvwxyz0123456789_-")


def _ascii_lower(text: str) -> str:
    out: list[str] = []
    last = 0
    for i, ch in enumerate(text):
        code = ord(ch)
        if 0x41 <= code <= 0x5A:
            if i > last:
                out.append(text[last:i])
            out.append(chr(code + 32))
            last = i + 1
    if last == 0:
        return text
    if last < len(text):
        out.append(text[last:])
    return "".join(out)


def _to_hex_byte(byte_val: int) -> str:
    return f"%{_HEX_DIGITS[byte_val >> 4]}{_HEX_DIGITS[byte_val & 0x0F]}"


def _is_scheme_char(code: int, *, first: bool) -> bool:
    if (0x41 <= code <= 0x5A) or (0x61 <= code <= 0x7A):
        return True
    if first:
        return False
    return (0x30 <= code <= 0x39) or code in (0x2B, 0x2D, 0x2E)


def _validate_bool(value: object, name: str) -> bool:
    if not isinstance(value, bool):
        raise TypeError(f'normalizeUrl: option "{name}" must be a boolean')
    return value


def _preprocess_input(url: str) -> str:
    trimmed = url.strip(_ASCII_WS)
    if not trimmed:
        raise ValueError("normalizeUrl: empty input")

    first_q_or_hash = -1
    has_backslash = False
    for i, ch in enumerate(trimmed):
        code = ord(ch)
        if 0xD800 <= code <= 0xDFFF:
            raise ValueError("normalizeUrl: unpaired surrogate in input")
        if code <= 0x20 or code == 0x7F:
            raise ValueError("normalizeUrl: forbidden character in input")
        if first_q_or_hash == -1:
            if ch in ("?", "#"):
                first_q_or_hash = i
            elif ch == "\\":
                has_backslash = True

    if not has_backslash:
        return trimmed
    if first_q_or_hash == -1:
        return trimmed.replace("\\", "/")
    return trimmed[:first_q_or_hash].replace("\\", "/") + trimmed[first_q_or_hash:]


def _parse_scheme(
    text: str,
    default_scheme: str | None,
    *,
    force_https: bool,
) -> tuple[str, str]:
    if text.startswith("//"):
        if default_scheme is None:
            raise ValueError("normalizeUrl: scheme-less input requires defaultScheme")
        return ("https" if force_https else default_scheme, text[2:])

    if text and _is_scheme_char(ord(text[0]), first=True):
        i = 1
        while i < len(text) and _is_scheme_char(ord(text[i]), first=False):
            i += 1
        if text.startswith("://", i):
            scheme = _ascii_lower(text[:i])
            if scheme not in ("http", "https"):
                raise ValueError(f'normalizeUrl: unsupported scheme "{scheme}"')
            return ("https" if force_https else scheme, text[i + 3 :])

    if default_scheme is None:
        raise ValueError("normalizeUrl: scheme-less input requires defaultScheme")
    return ("https" if force_https else default_scheme, text)


def _parse_port(port_str: str, scheme: str) -> str:
    if port_str == "":
        return ""
    first_non_zero = -1
    for i, ch in enumerate(port_str):
        code = ord(ch)
        if code < 0x30 or code > 0x39:
            raise ValueError("normalizeUrl: bad port")
        if first_non_zero == -1 and code != 0x30:
            first_non_zero = i
    stripped = "0" if first_non_zero == -1 else port_str[first_non_zero:]
    if len(stripped) > 5:
        raise ValueError("normalizeUrl: bad port (out of range)")
    port_num = int(stripped)
    if port_num > 65535:
        raise ValueError("normalizeUrl: bad port (out of range)")
    if (scheme == "http" and port_num == 80) or (scheme == "https" and port_num == 443):
        return ""
    return stripped


def _encode_digit(d: int) -> str:
    return chr(d + 97 if d < 26 else d - 26 + 48)


def _punycode_adapt(delta: int, num_points: int, *, first_time: bool) -> int:
    d = delta // _PUNYCODE_DAMP if first_time else delta >> 1
    d += d // num_points
    k = 0
    limit = ((_PUNYCODE_BASE - _PUNYCODE_TMIN) * _PUNYCODE_TMAX) >> 1
    while d > limit:
        d //= _PUNYCODE_BASE - _PUNYCODE_TMIN
        k += _PUNYCODE_BASE
    return k + ((_PUNYCODE_BASE - _PUNYCODE_TMIN + 1) * d) // (d + _PUNYCODE_SKEW)


def _encode_punycode(label: str) -> str:
    code_points = [ord(ch) for ch in label]
    basic_chars = [ch for ch in label if ord(ch) < 0x80]
    output = list(basic_chars)
    basic_count = len(basic_chars)
    handled = basic_count
    if basic_count > 0:
        output.append("-")

    n = _PUNYCODE_INITIAL_N
    delta = 0
    bias = _PUNYCODE_INITIAL_BIAS

    while handled < len(code_points):
        min_cp = 0x110000
        for cp in code_points:
            if n <= cp < min_cp:
                min_cp = cp

        delta += (min_cp - n) * (handled + 1)
        n = min_cp

        for cp in code_points:
            if cp < n:
                delta += 1
            elif cp == n:
                q = delta
                k = _PUNYCODE_BASE
                while True:
                    if k <= bias:
                        t = _PUNYCODE_TMIN
                    elif k >= bias + _PUNYCODE_TMAX:
                        t = _PUNYCODE_TMAX
                    else:
                        t = k - bias
                    if q < t:
                        break
                    output.append(_encode_digit(t + ((q - t) % (_PUNYCODE_BASE - t))))
                    q = (q - t) // (_PUNYCODE_BASE - t)
                    k += _PUNYCODE_BASE
                output.append(_encode_digit(q))
                bias = _punycode_adapt(delta, handled + 1, first_time=(handled == basic_count))
                delta = 0
                handled += 1

        delta += 1
        n += 1

    return "".join(output)


def _normalize_host(raw_host: str, *, strip_www: bool) -> str:
    if raw_host == "":
        raise ValueError("normalizeUrl: bad host (empty)")
    if "%" in raw_host:
        raise ValueError("normalizeUrl: bad host (percent sign not allowed)")

    trimmed = raw_host[:-1] if raw_host.endswith(".") else raw_host
    if trimmed == "":
        raise ValueError("normalizeUrl: bad host (empty)")
    if len(trimmed) > 253:
        raise ValueError("normalizeUrl: bad host (exceeds 253 characters)")

    raw_labels = trimmed.split(".")
    normalized_labels: list[str] = []

    for raw_label in raw_labels:
        label = unicodedata.normalize("NFC", unicodedata.normalize("NFC", raw_label).lower())
        if not label:
            raise ValueError("normalizeUrl: bad host (empty label)")
        if label.startswith("-") or label.endswith("-"):
            raise ValueError('normalizeUrl: bad host (label cannot start or end with "-")')

        has_non_ascii = False
        for ch in label:
            if ord(ch) < 0x80:
                if ch not in _HOST_ASCII_CHARS:
                    raise ValueError("normalizeUrl: bad host (invalid character in label)")
            else:
                has_non_ascii = True

        ascii_label = f"xn--{_encode_punycode(label)}" if has_non_ascii else label
        if len(ascii_label) < 1 or len(ascii_label) > 63:
            raise ValueError("normalizeUrl: bad host (label must be 1-63 characters)")
        normalized_labels.append(ascii_label)

    joined = ".".join(normalized_labels)
    if len(joined) > 253:
        raise ValueError("normalizeUrl: bad host (exceeds 253 characters)")

    if strip_www and len(normalized_labels) >= 3 and normalized_labels[0] == "www":
        return ".".join(normalized_labels[1:])
    return joined


def _normalize_percent(text: str, *, allow_question: bool) -> str:
    allowed = _ALLOWED_ASCII_QF if allow_question else _ALLOWED_ASCII_BASE
    parts: list[str] = []
    i = 0
    length = len(text)
    while i < length:
        ch = text[i]
        code = ord(ch)
        if code == 0x25:
            if i + 2 < length and text[i + 1] in _HEX_CHARS and text[i + 2] in _HEX_CHARS:
                byte_val = int(text[i + 1 : i + 3], 16)
                if byte_val in _UNRESERVED_BYTES:
                    parts.append(chr(byte_val))
                else:
                    parts.append(_to_hex_byte(byte_val))
                i += 3
            else:
                parts.append("%25")
                i += 1
        elif code < 0x80:
            parts.append(ch if ch in allowed else _to_hex_byte(code))
            i += 1
        else:
            for b in ch.encode("utf-8"):
                parts.append(_to_hex_byte(b))
            i += 1
    return "".join(parts)


def _normalize_path(raw_path: str, *, collapse_slashes: bool, trailing_slash: str) -> str:
    path = _normalize_percent(raw_path, allow_question=False)

    if path != "":
        segments = path[1:].split("/")
        out: list[str] = []
        last_idx = len(segments) - 1
        for idx, seg in enumerate(segments):
            is_last = idx == last_idx
            if seg == ".":
                if is_last:
                    out.append("")
            elif seg == "..":
                if out:
                    out.pop()
                if is_last:
                    out.append("")
            else:
                out.append(seg)
        path = "/" + "/".join(out)

    if collapse_slashes and "//" in path:
        path = _MULTI_SLASH_RE.sub("/", path)

    if trailing_slash == "remove":
        if path.endswith("/"):
            path = path[:-1]
    elif path == "":
        path = "/"

    return path


def _normalize_query(
    raw_query: str,
    *,
    sort_query: bool,
    remove_query_params: Sequence[str],
) -> str:
    if raw_query == "":
        return ""

    exact_remove: set[str] = set()
    prefix_remove: list[str] = []
    for raw_pattern in remove_query_params:
        pattern = _ascii_lower(raw_pattern)
        if pattern.endswith("*"):
            prefix_remove.append(pattern[:-1])
        else:
            exact_remove.add(pattern)

    pairs: list[tuple[str, str, bool]] = []
    for part in raw_query.split("&"):
        if part == "":
            continue
        eq_idx = part.find("=")
        if eq_idx == -1:
            key = _normalize_percent(part, allow_question=True)
            value = ""
            has_eq = False
        else:
            key = _normalize_percent(part[:eq_idx], allow_question=True)
            value = _normalize_percent(part[eq_idx + 1 :], allow_question=True)
            has_eq = True

        if exact_remove or prefix_remove:
            key_lower = _ascii_lower(key)
            if key_lower in exact_remove:
                continue
            if any(key_lower.startswith(prefix) for prefix in prefix_remove):
                continue

        pairs.append((key, value, has_eq))

    if not pairs:
        return ""

    if sort_query:
        pairs.sort(key=lambda pair: pair[0])

    return "&".join(f"{k}={v}" if has_eq else k for k, v, has_eq in pairs)


def normalize_url(
    url: str,
    *,
    default_scheme: str | None = "https",
    force_https: bool = False,
    strip_www: bool = False,
    strip_auth: bool = False,
    strip_hash: bool = True,
    sort_query: bool = True,
    remove_query_params: Sequence[str] = (),
    collapse_slashes: bool = True,
    trailing_slash: str = "remove",
) -> str:
    """Normalize an http or https URL into a canonical string.

    Args:
        url: The URL string to normalize.
        default_scheme: Scheme applied to scheme-less input (``"http"``, ``"https"``, or ``None``
            to reject scheme-less input).
        force_https: Upgrade ``http`` URLs to ``https``.
        strip_www: Drop a leading ``www.`` label when the host has at least three labels.
        strip_auth: Drop ``user:password@`` userinfo from the authority.
        strip_hash: Drop the ``#fragment`` portion.
        sort_query: Stable-sort query parameters by normalized key in ASCII byte order.
        remove_query_params: Query parameter names to remove (``"utm_*"`` is a case-insensitive
            prefix match; other entries match whole keys).
        collapse_slashes: Collapse consecutive ``/`` characters in the path to one.
        trailing_slash: ``"remove"`` drops a final ``/`` (leaving root empty); ``"keep"`` turns
            an empty path into ``/`` and preserves existing trailing slashes.

    Raises:
        TypeError: If ``url`` is not a ``str`` or any option has an invalid type.
        ValueError: If ``url`` is empty, contains a forbidden character, has an unsupported
            scheme, has an invalid host or port, or an option has an invalid value.
    """
    if not isinstance(url, str):
        raise TypeError(f"normalizeUrl: expected a str, got {type(url).__name__}")
    if default_scheme is not None:
        if not isinstance(default_scheme, str):
            raise TypeError('normalizeUrl: option "defaultScheme" must be "http", "https", or None')
        if default_scheme not in ("http", "https"):
            raise ValueError(
                'normalizeUrl: option "defaultScheme" must be "http", "https", or None'
            )

    _validate_bool(force_https, "forceHttps")
    _validate_bool(strip_www, "stripWww")
    _validate_bool(strip_auth, "stripAuth")
    _validate_bool(strip_hash, "stripHash")
    _validate_bool(sort_query, "sortQuery")
    _validate_bool(collapse_slashes, "collapseSlashes")

    if isinstance(remove_query_params, (str, bytes, bytearray)) or not isinstance(
        remove_query_params, Sequence
    ):
        raise TypeError('normalizeUrl: option "removeQueryParams" must be a sequence of strings')
    for param in remove_query_params:
        if not isinstance(param, str):
            raise TypeError('normalizeUrl: option "removeQueryParams" must contain only strings')

    if not isinstance(trailing_slash, str):
        raise TypeError('normalizeUrl: option "trailingSlash" must be "remove" or "keep"')
    if trailing_slash not in ("remove", "keep"):
        raise ValueError('normalizeUrl: option "trailingSlash" must be "remove" or "keep"')

    preprocessed = _preprocess_input(url)
    scheme, rest = _parse_scheme(preprocessed, default_scheme, force_https=force_https)

    hash_idx = rest.find("#")
    before_hash = rest if hash_idx == -1 else rest[:hash_idx]
    raw_fragment = "" if hash_idx == -1 else rest[hash_idx + 1 :]

    query_idx = before_hash.find("?")
    before_query = before_hash if query_idx == -1 else before_hash[:query_idx]
    raw_query = "" if query_idx == -1 else before_hash[query_idx + 1 :]

    slash_idx = before_query.find("/")
    authority = before_query if slash_idx == -1 else before_query[:slash_idx]
    raw_path = "" if slash_idx == -1 else before_query[slash_idx:]

    at_idx = authority.rfind("@")
    raw_userinfo = "" if at_idx == -1 else authority[:at_idx]
    host_port = authority if at_idx == -1 else authority[at_idx + 1 :]

    port = ""
    if host_port.startswith("["):
        close_idx = host_port.find("]")
        if close_idx == -1:
            raise ValueError("normalizeUrl: bad host (unclosed IPv6 bracket)")
        inside = host_port[1:close_idx]
        after = host_port[close_idx + 1 :]
        if not inside:
            raise ValueError("normalizeUrl: bad host (empty IPv6 literal)")
        if any(ch not in _IPV6_CHARS for ch in inside):
            raise ValueError("normalizeUrl: bad host (invalid IPv6 literal)")
        host = f"[{_ascii_lower(inside)}]"
        if after:
            if not after.startswith(":"):
                raise ValueError(
                    "normalizeUrl: bad host (unexpected characters after IPv6 literal)"
                )
            port = _parse_port(after[1:], scheme)
    else:
        colon_idx = host_port.rfind(":")
        raw_host = host_port if colon_idx == -1 else host_port[:colon_idx]
        raw_port = "" if colon_idx == -1 else host_port[colon_idx + 1 :]
        if colon_idx != -1:
            port = _parse_port(raw_port, scheme)
        host = _normalize_host(raw_host, strip_www=strip_www)

    userinfo = (
        ""
        if strip_auth or raw_userinfo == ""
        else _normalize_percent(raw_userinfo, allow_question=False)
    )
    path = _normalize_path(
        raw_path, collapse_slashes=collapse_slashes, trailing_slash=trailing_slash
    )
    query = _normalize_query(
        raw_query, sort_query=sort_query, remove_query_params=remove_query_params
    )
    fragment = (
        ""
        if strip_hash or raw_fragment == ""
        else _normalize_percent(raw_fragment, allow_question=True)
    )

    parts = [f"{scheme}://"]
    if userinfo:
        parts.append(f"{userinfo}@")
    parts.append(host)
    if port:
        parts.append(f":{port}")
    parts.append(path)
    if query:
        parts.append(f"?{query}")
    if fragment:
        parts.append(f"#{fragment}")
    return "".join(parts)


def is_same_url(a: str, b: str, **options: Any) -> bool:
    """Return ``True`` when two URLs normalize to the exact same canonical string.

    Args:
        a: First URL string.
        b: Second URL string.
        **options: Keyword options forwarded to :func:`normalize_url`.

    Raises:
        TypeError: If ``a`` or ``b`` is not a ``str`` or any option has an invalid type.
        ValueError: If either URL is invalid or an option has an invalid value.
    """
    return normalize_url(a, **options) == normalize_url(b, **options)
