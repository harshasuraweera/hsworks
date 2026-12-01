"""Format and parse byte sizes in SI and IEC units."""

from __future__ import annotations

__all__ = ["format_size", "parse_size"]

_MAX_SAFE = 9007199254740991
_MAX_TEXT = 100
_SI_UNITS = ("B", "kB", "MB", "GB", "TB", "PB")
_IEC_UNITS = ("B", "KiB", "MiB", "GiB", "TiB", "PiB")

_FIXED_1000 = 0
_FIXED_1024 = 1
_AMBIGUOUS = 2
_UNITS = {
    "": (_FIXED_1000, 0),
    "b": (_FIXED_1000, 0),
    "kib": (_FIXED_1024, 1),
    "mib": (_FIXED_1024, 2),
    "gib": (_FIXED_1024, 3),
    "tib": (_FIXED_1024, 4),
    "pib": (_FIXED_1024, 5),
    "k": (_AMBIGUOUS, 1),
    "m": (_AMBIGUOUS, 2),
    "g": (_AMBIGUOUS, 3),
    "t": (_AMBIGUOUS, 4),
    "p": (_AMBIGUOUS, 5),
    "kb": (_AMBIGUOUS, 1),
    "mb": (_AMBIGUOUS, 2),
    "gb": (_AMBIGUOUS, 3),
    "tb": (_AMBIGUOUS, 4),
    "pb": (_AMBIGUOUS, 5),
}
_LOWER = {c: c + 32 for c in range(ord("A"), ord("Z") + 1)}
_DIGITS = frozenset("0123456789")
_BLANKS = " \t"


def _check_standard(standard: object, fn: str) -> str:
    if not isinstance(standard, str):
        raise TypeError(f"{fn}: standard must be a string")
    if standard not in ("si", "iec"):
        raise ValueError(f'{fn}: unknown standard "{standard}", expected "si" or "iec"')
    return standard


def format_size(
    num_bytes: int,
    *,
    standard: str = "si",
    digits: int = 1,
    separator: str = " ",
) -> str:
    """Format a byte count as a human readable string.

    Uses exact integer arithmetic with round-half-away-from-zero and carry,
    so ``999999`` gives ``"1.0 MB"``.

    Args:
        num_bytes: An ``int`` (not ``bool``) with absolute value at most 9007199254740991.
        standard: ``"si"`` (base 1000, ``kB``) or ``"iec"`` (base 1024, ``KiB``).
        digits: Decimal places, an integer from 0 to 6.
        separator: String placed between the number and the unit.

    Returns:
        For example ``"1.5 kB"`` or ``"1.0 MiB"``.

    Raises:
        TypeError: If ``num_bytes`` is not an ``int``, or an option has the wrong type.
        ValueError: If ``num_bytes`` is unsafe, ``digits`` is outside 0..6, or
            ``standard`` is unknown.
    """
    if isinstance(num_bytes, bool) or not isinstance(num_bytes, int):
        raise TypeError("format_size: num_bytes must be an int")
    if abs(num_bytes) > _MAX_SAFE:
        raise ValueError("format_size: num_bytes must be a safe integer")
    _check_standard(standard, "format_size")
    if isinstance(digits, bool) or not isinstance(digits, int):
        raise TypeError("format_size: digits must be an int")
    if digits < 0 or digits > 6:
        raise ValueError("format_size: digits must be an integer from 0 to 6")
    if not isinstance(separator, str):
        raise TypeError("format_size: separator must be a string")

    units = _IEC_UNITS if standard == "iec" else _SI_UNITS
    base = 1024 if standard == "iec" else 1000
    a = abs(num_bytes)
    sign = "-" if num_bytes < 0 else ""
    if a < base:
        return f"{sign}{a}{separator}B"

    k = 1
    power = base
    while k < 5 and a >= power * base:
        power *= base
        k += 1
    scale = 10**digits
    q = (2 * a * scale + power) // (2 * power)
    if q >= base * scale and k < 5:
        k += 1
        power *= base
        q = (2 * a * scale + power) // (2 * power)
    out = str(q // scale)
    if digits > 0:
        out += "." + str(q % scale).zfill(digits)
    return f"{sign}{out}{separator}{units[k]}"


def parse_size(text: str, *, standard: str = "si") -> int:
    """Parse a size string such as ``"1.5 MB"`` into an exact number of bytes.

    Units are case-insensitive (ASCII only). ``b``, ``kib``, ``mib``, ``gib``,
    ``tib`` and ``pib`` have a fixed meaning; ``k m g t p kb mb gb tb pb``
    follow ``standard``. Results are rounded half away from zero.

    Args:
        text: Optional sign, digits with an optional fraction, optional spaces
            or tabs, optional unit. At most 100 characters.
        standard: ``"si"`` or ``"iec"``, the base of ambiguous units.

    Returns:
        The size in bytes as an ``int`` within the safe integer range.

    Raises:
        TypeError: If ``text`` or ``standard`` is not a string.
        ValueError: If ``text`` is longer than 100 characters, empty, malformed,
            has an unknown unit, the result is not a safe integer, or
            ``standard`` is unknown.
    """
    if not isinstance(text, str):
        raise TypeError("parse_size: text must be a string")
    _check_standard(standard, "parse_size")
    if len(text) > _MAX_TEXT:
        raise ValueError(f"parse_size: text is longer than {_MAX_TEXT} characters")

    start = 0
    end = len(text)
    while start < end and text[start] in _BLANKS:
        start += 1
    while end > start and text[end - 1] in _BLANKS:
        end -= 1
    if start == end:
        raise ValueError("parse_size: empty text")

    i = start
    negative = text[i] == "-"
    if negative or text[i] == "+":
        i += 1
    int_start = i
    while i < end and text[i] in _DIGITS:
        i += 1
    if i == int_start:
        raise ValueError(f"parse_size: expected a digit at index {i}")
    int_part = text[int_start:i]
    frac_part = ""
    if i < end and text[i] == ".":
        i += 1
        frac_start = i
        while i < end and text[i] in _DIGITS:
            i += 1
        if i == frac_start:
            raise ValueError(f"parse_size: expected a digit at index {i}")
        frac_part = text[frac_start:i]
    while i < end and text[i] in _BLANKS:
        i += 1
    unit = text[i:end]
    entry = _UNITS.get(unit.translate(_LOWER))
    if entry is None:
        raise ValueError(f'parse_size: unknown unit "{unit}"')

    kind, exp = entry
    base = 1024 if kind == _FIXED_1024 or (kind == _AMBIGUOUS and standard == "iec") else 1000
    den = 10 ** len(frac_part)
    num: int = int(int_part + frac_part) * base**exp
    q: int = (2 * num + den) // (2 * den)
    if q > _MAX_SAFE:
        raise ValueError("parse_size: result is not a safe integer")
    return -q if negative else q
