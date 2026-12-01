"""Format, parse and split money held as integer minor units, with exact integer arithmetic."""

from __future__ import annotations

import re
from collections.abc import Sequence
from typing import Any

__all__ = ["allocate", "format_money", "minor_unit_digits", "parse_money"]

_CURRENCIES: dict[str, int] = {}
for _codes, _digits in (
    ("CLP ISK JPY KRW PYG UGX VND", 0),
    (
        "AED AUD BRL CAD CHF CNY CZK DKK EUR GBP HKD HUF IDR ILS INR LKR MXN MYR NOK NZD PHP "
        "PLN RUB SAR SEK SGD THB TRY USD ZAR",
        2,
    ),
    ("BHD JOD KWD OMR TND", 3),
    ("CLF", 4),
):
    for _code in _codes.split():
        _CURRENCIES[_code] = _digits

_MAX_TEXT = 1000
_MAX_RATIOS = 1000
_PARSE_RE = re.compile(r"[+-]?[0-9]+(?:\.[0-9]+)?")
_ASCII_DIGIT_RE = re.compile(r"[0-9]")
# Python 3.11+ refuses str(int) above 4300 digits, so large values are converted in chunks.
_CHUNK_DIGITS = 1000
_CHUNK = 10**_CHUNK_DIGITS


def _preview(value: str) -> str:
    shown = value[:40] + "..." if len(value) > 40 else value
    escaped = shown.replace("\\", "\\\\").replace('"', '\\"')
    return f'"{escaped}"'


def _to_int(fn: str, name: str, value: object) -> int:
    if isinstance(value, bool) or not isinstance(value, int):
        raise TypeError(f"{fn}: {name} must be an int")
    return value


def _digits_of(fn: str, currency: Any) -> int:
    if not isinstance(currency, str):
        raise TypeError(f"{fn}: currency must be a string")
    digits = _CURRENCIES.get(currency)
    if digits is None:
        raise ValueError(f"{fn}: unknown currency {_preview(currency)}")
    return digits


def _decimal_str(n: int) -> str:
    """Decimal digits of a non-negative int, without the interpreter's int-to-str limit."""
    if n < _CHUNK:
        return str(n)
    # Split by powers of _CHUNK (divide and conquer), padding inner pieces with zeros.
    powers = [_CHUNK]
    while powers[-1] * powers[-1] <= n:
        powers.append(powers[-1] * powers[-1])

    def convert(value: int, level: int, pad: int) -> str:
        if level < 0:
            text = str(value)
            return text.rjust(pad, "0") if pad else text
        high, low = divmod(value, powers[level])
        half = _CHUNK_DIGITS << level
        if high == 0 and not pad:
            return convert(low, level - 1, 0)
        return convert(high, level - 1, max(pad - half, 0)) + convert(low, level - 1, half)

    return convert(n, len(powers) - 1, 0)


def minor_unit_digits(currency: str) -> int:
    """Return the number of minor-unit digits for a currency code in the built-in table.

    Raises:
        TypeError: If ``currency`` is not a string.
        ValueError: If the code is not in the table.
    """
    return _digits_of("minorUnitDigits", currency)


def _opt_str(fn: str, name: str, value: object) -> str:
    if not isinstance(value, str):
        raise TypeError(f"{fn}: {name} must be a string")
    return value


def format_money(
    amount: int,
    currency: str,
    *,
    symbol: str = "",
    symbol_position: str = "prefix",
    group: str = ",",
    decimal: str = ".",
) -> str:
    """Format an integer amount of minor units as a decimal string.

    Args:
        amount: Integer minor units (not ``bool`` or ``float``).
        currency: Currency code from the built-in table.
        symbol: Currency symbol.
        symbol_position: ``"prefix"`` or ``"suffix"``.
        group: Thousands separator; ``""`` disables grouping.
        decimal: Decimal separator; must not be empty.

    Raises:
        TypeError: If an argument has the wrong type.
        ValueError: If the currency is unknown or an option is invalid.
    """
    fn = "formatMoney"
    value = _to_int(fn, "amount", amount)
    digits_count = _digits_of(fn, currency)
    _opt_str(fn, "symbol", symbol)
    _opt_str(fn, "group", group)
    _opt_str(fn, "decimal", decimal)
    _opt_str(fn, "symbolPosition", symbol_position)
    if symbol_position not in ("prefix", "suffix"):
        raise ValueError(f'{fn}: symbolPosition must be "prefix" or "suffix"')
    if decimal == "":
        raise ValueError(f"{fn}: decimal must not be empty")
    if _ASCII_DIGIT_RE.search(group) or _ASCII_DIGIT_RE.search(decimal):
        raise ValueError(f"{fn}: group and decimal must not contain digits")
    if group != "" and group == decimal:
        raise ValueError(f"{fn}: group and decimal must differ")

    negative = value < 0
    digits = _decimal_str(-value if negative else value)
    minor = ""
    if digits_count > 0:
        digits = digits.rjust(digits_count + 1, "0")
        minor = digits[len(digits) - digits_count :]
        digits = digits[: len(digits) - digits_count]
    if group != "" and len(digits) > 3:
        parts: list[str] = []
        end = len(digits)
        while end > 3:
            parts.append(digits[end - 3 : end])
            end -= 3
        parts.append(digits[:end])
        digits = group.join(reversed(parts))
    number = digits + decimal + minor if digits_count > 0 else digits
    sign = "-" if negative else ""
    if symbol_position == "suffix":
        return sign + number + ("" if symbol == "" else " " + symbol)
    return sign + symbol + number


def parse_money(text: str, currency: str) -> int:
    """Parse plain decimal text into integer minor units. Never rounds.

    Args:
        text: Text matching ``[+-]?[0-9]+(\\.[0-9]+)?``, at most 1000 characters.
        currency: Currency code from the built-in table.

    Raises:
        TypeError: If ``text`` or ``currency`` is not a string.
        ValueError: If the currency is unknown, the text is too long or malformed,
            or it has too many fraction digits.
    """
    fn = "parseMoney"
    if not isinstance(text, str):
        raise TypeError(f"{fn}: text must be a string")
    digits_count = _digits_of(fn, currency)
    if len(text) > _MAX_TEXT:
        raise ValueError(f"{fn}: text is longer than {_MAX_TEXT} characters")
    if _PARSE_RE.fullmatch(text) is None:
        raise ValueError(f"{fn}: malformed amount {_preview(text)}")
    negative = text[0] == "-"
    body = text[1:] if text[0] in "+-" else text
    whole, _, frac = body.partition(".")
    if len(frac) > digits_count:
        raise ValueError(f"{fn}: {currency} allows at most {digits_count} fraction digits")
    value = int(whole + frac.ljust(digits_count, "0"))
    return -value if negative else value


def allocate(amount: int, ratios: Sequence[int]) -> list[int]:
    """Split an amount among parties by ratio so the parts always add up to the whole.

    Uses the largest-remainder rule; ties go to the lowest index.

    Args:
        amount: Integer minor units.
        ratios: 1 to 1000 non-negative integers whose sum is greater than zero.

    Returns:
        One part per ratio, summing exactly to ``amount``.

    Raises:
        TypeError: If ``amount``, ``ratios`` or a ratio has the wrong type.
        ValueError: If ratios are empty, too many, negative or all zero.
    """
    fn = "allocate"
    value = _to_int(fn, "amount", amount)
    if not isinstance(ratios, (list, tuple)):
        raise TypeError(f"{fn}: ratios must be a list or tuple")
    n = len(ratios)
    if n == 0 or n > _MAX_RATIOS:
        raise ValueError(f"{fn}: ratios must have between 1 and {_MAX_RATIOS} entries")
    rs: list[int] = []
    total = 0
    for i, item in enumerate(ratios):
        r = _to_int(fn, f"ratios[{i}]", item)
        if r < 0:
            raise ValueError(f"{fn}: ratios[{i}] must not be negative")
        rs.append(r)
        total += r
    if total == 0:
        raise ValueError(f"{fn}: ratios must not all be zero")

    negative = value < 0
    a = -value if negative else value
    parts: list[int] = []
    rems: list[int] = []
    given = 0
    for r in rs:
        q, rem = divmod(a * r, total)
        parts.append(q)
        rems.append(rem)
        given += q
    left = a - given
    if left > 0:
        order = sorted(range(n), key=lambda i: (-rems[i], i))
        for k in range(left):
            parts[order[k]] += 1
    return [-p for p in parts] if negative else parts
