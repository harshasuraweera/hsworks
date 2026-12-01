"""Generate UUID v4/v7, ULID and nanoid-style IDs."""

from __future__ import annotations

import secrets
import time
from collections.abc import Callable

__all__ = [
    "DEFAULT_ALPHABET",
    "RandomBytes",
    "nanoid",
    "ulid",
    "ulid_generator",
    "uuid_v4",
    "uuid_v7",
    "uuid_v7_generator",
]

RandomBytes = Callable[[int], bytes]

DEFAULT_ALPHABET = "useandom-26T198340PX75pxJACKVERYMINDBUSHWOLF_GQZbfghjklqvwyzrict"

_CROCKFORD_ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"
_MAX_TIMESTAMP = 2**48
_MAX_NANOID_SIZE = 65536
_MASK_74_BITS = (1 << 74) - 1
_MASK_62_BITS = (1 << 62) - 1
_MASK_80_BITS = (1 << 80) - 1


def _default_now() -> int:
    return time.time_ns() // 1_000_000


def _default_random(length: int) -> bytes:
    return secrets.token_bytes(length)


def _resolve_random(fn_name: str, random: RandomBytes | None) -> RandomBytes:
    if random is None:
        return _default_random
    if not callable(random):
        raise TypeError(f"{fn_name}: random must be callable")
    return random


def _resolve_now(fn_name: str, now: Callable[[], int] | None) -> Callable[[], int]:
    if now is None:
        return _default_now
    if not callable(now):
        raise TypeError(f"{fn_name}: now must be callable")
    return now


def _read_timestamp(fn_name: str, now_fn: Callable[[], int]) -> int:
    ts = now_fn()
    if isinstance(ts, bool) or not isinstance(ts, int):
        raise TypeError(f"{fn_name}: now() must return an int")
    if ts < 0 or ts >= _MAX_TIMESTAMP:
        raise ValueError(f"{fn_name}: now() must return an integer in [0, 2**48 - 1]")
    return ts


def _read_random_bytes(fn_name: str, random_fn: RandomBytes, length: int) -> bytes:
    data = random_fn(length)
    if not isinstance(data, bytes):
        raise TypeError(f"{fn_name}: random({length}) must return bytes")
    if len(data) != length:
        raise TypeError(f"{fn_name}: random({length}) must return {length} bytes, got {len(data)}")
    return data


def _format_uuid_bytes(data: bytearray | bytes) -> str:
    h = data.hex()
    return f"{h[0:8]}-{h[8:12]}-{h[12:16]}-{h[16:20]}-{h[20:32]}"


def _bytes_to_rand74(data: bytes) -> int:
    rand_a = ((data[0] & 0x0F) << 8) | data[1]
    rand_b = ((data[2] & 0x3F) << 56) | int.from_bytes(data[3:10], "big")
    return (rand_a << 62) | rand_b


def _format_uuid_v7_from_state(ts: int, rand74: int) -> str:
    out = bytearray(16)
    out[0:6] = ts.to_bytes(6, "big")
    rand_a = (rand74 >> 62) & 0xFFF
    rand_b = rand74 & _MASK_62_BITS
    out[6] = 0x70 | ((rand_a >> 8) & 0x0F)
    out[7] = rand_a & 0xFF
    out[8] = 0x80 | ((rand_b >> 56) & 0x3F)
    out[9:16] = (rand_b & 0x00FF_FFFF_FFFF_FFFF).to_bytes(7, "big")
    return _format_uuid_bytes(out)


def _encode_crockford(value: int, length: int) -> str:
    chars = ["0"] * length
    remaining = value
    for i in range(length - 1, -1, -1):
        chars[i] = _CROCKFORD_ALPHABET[remaining & 31]
        remaining >>= 5
    return "".join(chars)


def _format_ulid(ts: int, rand80: int) -> str:
    return _encode_crockford(ts, 10) + _encode_crockford(rand80, 16)


def _validate_alphabet(alphabet: str) -> str:
    if not isinstance(alphabet, str):
        raise TypeError("nanoid: alphabet must be a str")
    if len(alphabet) < 2 or len(alphabet) > 95:
        raise ValueError("nanoid: alphabet length must be between 2 and 95")
    seen: set[int] = set()
    for ch in alphabet:
        code = ord(ch)
        if code < 0x20 or code > 0x7E:
            raise ValueError("nanoid: alphabet must contain only printable ASCII characters")
        if code in seen:
            raise ValueError("nanoid: alphabet characters must be distinct")
        seen.add(code)
    return alphabet


def uuid_v4(*, random: RandomBytes | None = None) -> str:
    """Generate a random UUID v4 string in lowercase ``8-4-4-4-12`` hex format.

    Args:
        random: Optional byte source returning 16 bytes. Defaults to ``secrets.token_bytes``.

    Raises:
        TypeError: If ``random`` is not callable or returns wrong type or length.
    """
    random_fn = _resolve_random("uuid_v4", random)
    raw = _read_random_bytes("uuid_v4", random_fn, 16)
    buf = bytearray(raw)
    buf[6] = (buf[6] & 0x0F) | 0x40
    buf[8] = (buf[8] & 0x3F) | 0x80
    return _format_uuid_bytes(buf)


def uuid_v7(
    *,
    now: Callable[[], int] | None = None,
    random: RandomBytes | None = None,
) -> str:
    """Generate a time-ordered UUID v7 string (RFC 9562 section 5.7).

    Args:
        now: Optional clock returning integer milliseconds since Unix epoch in ``[0, 2**48 - 1]``.
        random: Optional byte source returning 10 bytes. Defaults to ``secrets.token_bytes``.

    Raises:
        TypeError: If ``now`` or ``random`` is not callable, ``now()`` is not an ``int``,
            or ``random(10)`` returns wrong type or length.
        ValueError: If ``now()`` is negative or ``>= 2**48``.
    """
    now_fn = _resolve_now("uuid_v7", now)
    random_fn = _resolve_random("uuid_v7", random)
    ts = _read_timestamp("uuid_v7", now_fn)
    rand_bytes = _read_random_bytes("uuid_v7", random_fn, 10)
    buf = bytearray(16)
    buf[0:6] = ts.to_bytes(6, "big")
    buf[6:16] = rand_bytes
    buf[6] = (buf[6] & 0x0F) | 0x70
    buf[8] = (buf[8] & 0x3F) | 0x80
    return _format_uuid_bytes(buf)


def uuid_v7_generator(
    *,
    now: Callable[[], int] | None = None,
    random: RandomBytes | None = None,
) -> Callable[[], str]:
    """Create a monotonic UUID v7 generator function with per-closure state.

    When ``now()`` returns a timestamp less than or equal to the previous timestamp,
    the 74-bit random field is incremented; on 74-bit overflow, the timestamp
    advances by 1 ms and fresh random bytes are drawn.

    Raises:
        TypeError: If ``now`` or ``random`` is not callable, or (when called)
            ``now()`` / ``random(10)`` return an invalid type or length.
        ValueError: When called, if ``now()`` is outside ``[0, 2**48 - 1]`` or
            timestamp overflows 48 bits.
    """
    now_fn = _resolve_now("uuid_v7_generator", now)
    random_fn = _resolve_random("uuid_v7_generator", random)
    last_ts: int | None = None
    last_rand = 0

    def _next() -> str:
        nonlocal last_ts, last_rand
        ts = _read_timestamp("uuid_v7_generator", now_fn)
        if last_ts is not None and ts <= last_ts:
            next_rand = last_rand + 1
            if next_rand <= _MASK_74_BITS:
                ts = last_ts
                rand = next_rand
            else:
                ts = last_ts + 1
                if ts >= _MAX_TIMESTAMP:
                    raise ValueError("uuid_v7: timestamp overflow")
                rand = _bytes_to_rand74(_read_random_bytes("uuid_v7_generator", random_fn, 10))
        else:
            rand = _bytes_to_rand74(_read_random_bytes("uuid_v7_generator", random_fn, 10))
        last_ts = ts
        last_rand = rand
        return _format_uuid_v7_from_state(ts, rand)

    return _next


def ulid(
    *,
    now: Callable[[], int] | None = None,
    random: RandomBytes | None = None,
) -> str:
    """Generate a 26-character uppercase Crockford base32 ULID string.

    Args:
        now: Optional clock returning integer milliseconds since Unix epoch in ``[0, 2**48 - 1]``.
        random: Optional byte source returning 10 bytes. Defaults to ``secrets.token_bytes``.

    Raises:
        TypeError: If ``now`` or ``random`` is not callable, ``now()`` is not an ``int``,
            or ``random(10)`` returns wrong type or length.
        ValueError: If ``now()`` is negative or ``>= 2**48``.
    """
    now_fn = _resolve_now("ulid", now)
    random_fn = _resolve_random("ulid", random)
    ts = _read_timestamp("ulid", now_fn)
    rand_bytes = _read_random_bytes("ulid", random_fn, 10)
    return _format_ulid(ts, int.from_bytes(rand_bytes, "big"))


def ulid_generator(
    *,
    now: Callable[[], int] | None = None,
    random: RandomBytes | None = None,
) -> Callable[[], str]:
    """Create a monotonic ULID generator function with per-closure state.

    When ``now()`` returns a timestamp less than or equal to the previous timestamp,
    the 80-bit random field is incremented; on 80-bit overflow, ``ValueError`` is raised.

    Raises:
        TypeError: If ``now`` or ``random`` is not callable, or (when called)
            ``now()`` / ``random(10)`` return an invalid type or length.
        ValueError: When called, if ``now()`` is outside ``[0, 2**48 - 1]`` or
            80-bit randomness overflows.
    """
    now_fn = _resolve_now("ulid_generator", now)
    random_fn = _resolve_random("ulid_generator", random)
    last_ts: int | None = None
    last_rand = 0

    def _next() -> str:
        nonlocal last_ts, last_rand
        ts = _read_timestamp("ulid_generator", now_fn)
        if last_ts is not None and ts <= last_ts:
            ts = last_ts
            next_rand = last_rand + 1
            if next_rand > _MASK_80_BITS:
                raise ValueError("ulid: randomness overflow")
            rand = next_rand
        else:
            rand = int.from_bytes(_read_random_bytes("ulid_generator", random_fn, 10), "big")
        last_ts = ts
        last_rand = rand
        return _format_ulid(ts, rand)

    return _next


def nanoid(
    size: int = 21,
    *,
    alphabet: str = DEFAULT_ALPHABET,
    random: RandomBytes | None = None,
) -> str:
    """Generate a URL-safe nanoid-style random string of ``size`` characters.

    Uses rejection sampling over ``alphabet`` (2 to 95 distinct printable ASCII characters)
    for uniform distribution.

    Raises:
        TypeError: If ``size`` is not an ``int`` (excluding ``bool``), ``alphabet`` is not
            a ``str``, ``random`` is not callable, or ``random(step)`` returns wrong type or length.
        ValueError: If ``size`` is outside ``[1, 65536]``, or ``alphabet`` does not have
            2 to 95 distinct printable ASCII characters (``0x20``-``0x7E``).
    """
    if isinstance(size, bool) or not isinstance(size, int):
        raise TypeError("nanoid: size must be an int")
    if size < 1 or size > _MAX_NANOID_SIZE:
        raise ValueError("nanoid: size must be between 1 and 65536")
    _validate_alphabet(alphabet)
    random_fn = _resolve_random("nanoid", random)

    n = len(alphabet)
    mask = (2 << ((n - 1).bit_length() - 1)) - 1
    step = (8 * mask * size + 5 * n - 1) // (5 * n)

    out: list[str] = []
    while len(out) < size:
        data = _read_random_bytes("nanoid", random_fn, step)
        for b in data:
            idx = b & mask
            if idx < n:
                out.append(alphabet[idx])
                if len(out) == size:
                    return "".join(out)
    return "".join(out)  # pragma: no cover
