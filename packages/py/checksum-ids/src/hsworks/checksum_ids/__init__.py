"""Validate Luhn (card), IBAN and ISBN check digits, and compute Luhn check digits."""

from __future__ import annotations

__all__ = [
    "is_iban",
    "is_isbn",
    "is_isbn10",
    "is_isbn13",
    "is_luhn",
    "luhn_check_digit",
]

_MAX_INPUT_LENGTH = 256
_MAX_LUHN_DIGITS = 64
_MAX_IBAN_LENGTH = 33

# Registered IBAN lengths per ISO 3166-1 alpha-2 country code (SWIFT IBAN Registry).
_IBAN_LENGTHS: dict[str, int] = {
    "AD": 24, "AE": 23, "AL": 28, "AT": 20, "AZ": 28, "BA": 20, "BE": 16, "BG": 22,
    "BH": 22, "BI": 27, "BR": 29, "BY": 28, "CH": 21, "CR": 22, "CY": 28, "CZ": 24,
    "DE": 22, "DJ": 27, "DK": 18, "DO": 28, "EE": 20, "EG": 29, "ES": 24, "FI": 18,
    "FK": 18, "FO": 18, "FR": 27, "GB": 22, "GE": 22, "GI": 23, "GL": 18, "GR": 27,
    "GT": 28, "HN": 28, "HR": 21, "HU": 28, "IE": 22, "IL": 23, "IQ": 23, "IS": 26,
    "IT": 27, "JO": 30, "KW": 30, "KZ": 20, "LB": 28, "LC": 32, "LI": 21, "LT": 20,
    "LU": 20, "LV": 21, "LY": 25, "MC": 27, "MD": 24, "ME": 22, "MK": 19, "MN": 20,
    "MR": 27, "MT": 31, "MU": 30, "NL": 18, "NO": 15, "OM": 23, "PK": 24, "PL": 28,
    "PS": 29, "PT": 25, "QA": 29, "RO": 24, "RS": 22, "RU": 33, "SA": 24, "SC": 31,
    "SD": 18, "SE": 24, "SI": 19, "SK": 24, "SM": 27, "SO": 23, "ST": 25, "SV": 28,
    "TL": 23, "TN": 24, "TR": 26, "UA": 29, "VA": 22, "VG": 24, "XK": 20, "YE": 30,
}  # fmt: skip


def _assert_str(value: object, fn_name: str) -> None:
    if not isinstance(value, str):
        raise TypeError(f"{fn_name}: expected a string, got {type(value).__name__}")


def _scan_luhn(
    value: str,
    *,
    start_double: bool,
    max_digits: int,
) -> tuple[int, int] | None:
    total = 0
    count = 0
    double = start_double

    for ch in reversed(value):
        if ch in (" ", "-"):
            continue
        if not ("0" <= ch <= "9"):
            return None
        count += 1
        if count > max_digits:
            return None
        digit = ord(ch) - 48
        if double:
            digit *= 2
            if digit > 9:
                digit -= 9
        total += digit
        double = not double

    return count, total


def is_luhn(value: str) -> bool:
    """Validate a string using the Luhn (mod 10) checksum algorithm.

    Strips ASCII spaces and hyphens, then checks that 2 to 64 ASCII digits remain
    and satisfy the Luhn checksum. Returns ``False`` immediately for strings longer
    than 256 characters.

    Raises:
        TypeError: If ``value`` is not a string.
    """
    _assert_str(value, "is_luhn")
    if len(value) > _MAX_INPUT_LENGTH:
        return False
    result = _scan_luhn(value, start_double=False, max_digits=_MAX_LUHN_DIGITS)
    if result is None:
        return False
    count, total = result
    return count >= 2 and total % 10 == 0


def luhn_check_digit(payload: str) -> str:
    """Compute the Luhn check digit (``'0'``-``'9'``) for a digit payload.

    Strips ASCII spaces and hyphens, then checks that 1 to 63 ASCII digits remain
    and returns the single check digit such that ``payload + digit`` passes ``is_luhn``.

    Raises:
        TypeError: If ``payload`` is not a string.
        ValueError: If the stripped payload is empty, longer than 63 digits, or
            contains a non-digit.
    """
    _assert_str(payload, "luhn_check_digit")
    result = _scan_luhn(payload, start_double=True, max_digits=_MAX_LUHN_DIGITS - 1)
    if result is None or result[0] == 0:
        raise ValueError(
            "luhn_check_digit: payload must contain 1 to 63 ASCII digits "
            "(spaces and hyphens allowed)"
        )
    _, total = result
    return str((10 - (total % 10)) % 10)


def is_iban(value: str) -> bool:
    """Validate an International Bank Account Number (IBAN) per ISO 13616 (mod 97).

    Strips ASCII spaces, uppercases ASCII ``a``-``z``, checks the country code against
    the registered length table, and verifies the incremental mod-97 checksum is 1.
    Returns ``False`` immediately for strings longer than 256 characters.

    Raises:
        TypeError: If ``value`` is not a string.
    """
    _assert_str(value, "is_iban")
    if len(value) > _MAX_INPUT_LENGTH:
        return False

    codes: list[int] = []
    for ch in value:
        code = ord(ch)
        if code == 32:
            continue
        if 97 <= code <= 122:
            code -= 32
        if not (48 <= code <= 57 or 65 <= code <= 90):
            return False
        codes.append(code)
        if len(codes) > _MAX_IBAN_LENGTH:
            return False

    n = len(codes)
    if n < 5:
        return False
    if codes[0] < 65 or codes[1] < 65 or not (48 <= codes[2] <= 57) or not (48 <= codes[3] <= 57):
        return False

    country = chr(codes[0]) + chr(codes[1])
    expected_length = _IBAN_LENGTHS.get(country)
    if expected_length is None or n != expected_length:
        return False

    rem = 0
    for offset in range(n):
        code = codes[(offset + 4) % n]
        rem = (rem * 10 + (code - 48)) % 97 if 48 <= code <= 57 else (rem * 100 + (code - 55)) % 97

    return rem == 1


def is_isbn10(value: str) -> bool:
    """Validate an ISBN-10 string.

    Strips ASCII hyphens and spaces, then checks for 10 characters (9 ASCII digits
    followed by an ASCII digit or ``'X'``/``'x'``) whose weighted mod-11 sum is 0.
    Returns ``False`` immediately for strings longer than 256 characters.

    Raises:
        TypeError: If ``value`` is not a string.
    """
    _assert_str(value, "is_isbn10")
    if len(value) > _MAX_INPUT_LENGTH:
        return False

    count = 0
    total = 0
    for ch in value:
        if ch in (" ", "-"):
            continue
        if count == 10:
            return False
        code = ord(ch)
        if 48 <= code <= 57:
            digit = code - 48
        elif count == 9 and ch in ("X", "x"):
            digit = 10
        else:
            return False
        total += digit * (10 - count)
        count += 1

    return count == 10 and total % 11 == 0


def is_isbn13(value: str) -> bool:
    """Validate an ISBN-13 string.

    Strips ASCII hyphens and spaces, then checks for 13 ASCII digits starting with
    ``'978'`` or ``'979'`` whose alternating 1/3 weighted mod-10 sum is 0. Returns
    ``False`` immediately for strings longer than 256 characters.

    Raises:
        TypeError: If ``value`` is not a string.
    """
    _assert_str(value, "is_isbn13")
    if len(value) > _MAX_INPUT_LENGTH:
        return False

    count = 0
    total = 0
    for ch in value:
        if ch in (" ", "-"):
            continue
        code = ord(ch)
        if not (48 <= code <= 57) or count == 13:
            return False
        digit = code - 48
        if count == 0 and digit != 9:
            return False
        if count == 1 and digit != 7:
            return False
        if count == 2 and digit not in (8, 9):
            return False
        total += digit if count % 2 == 0 else digit * 3
        count += 1

    return count == 13 and total % 10 == 0


def is_isbn(value: str) -> bool:
    """Validate either an ISBN-10 or an ISBN-13 string.

    Returns ``False`` immediately for strings longer than 256 characters.

    Raises:
        TypeError: If ``value`` is not a string.
    """
    _assert_str(value, "is_isbn")
    return is_isbn10(value) or is_isbn13(value)
