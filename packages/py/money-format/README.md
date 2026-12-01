# hsworks-money-format

[![PyPI](https://img.shields.io/pypi/v/hsworks-money-format.svg)](https://pypi.org/project/hsworks-money-format/)
[![Python](https://img.shields.io/pypi/pyversions/hsworks-money-format.svg)](https://pypi.org/project/hsworks-money-format/)
[![CI](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml/badge.svg)](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml)
[![license](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

Format, parse and split money held as integer minor units, with exact integer arithmetic and no locale database.

Zero dependencies. Fully typed. Python 3.9+.

## Install

```sh
pip install hsworks-money-format
```

## Usage

```python
from hsworks.money_format import allocate, format_money, minor_unit_digits, parse_money

format_money(123456, "USD", symbol="$")  # '$1,234.56'
format_money(1234567, "JPY")  # '1,234,567'
format_money(123456, "EUR", symbol="€", symbol_position="suffix", group=".", decimal=",")  # '1.234,56 €'
parse_money("-12.5", "USD")  # -1250
allocate(100, [1, 1, 1])  # [34, 33, 33]
minor_unit_digits("BHD")  # 3
```

## API

All amounts are integer minor units (cents, pence, yen) of type `int`; `bool` and `float` are rejected. Python integers are unbounded, so any size is accepted. Currency codes are three uppercase letters from a closed ISO 4217 table:

- 0 digits: `CLP ISK JPY KRW PYG UGX VND`
- 2 digits: `AED AUD BRL CAD CHF CNY CZK DKK EUR GBP HKD HUF IDR ILS INR LKR MXN MYR NOK NZD PHP PLN RUB SAR SEK SGD THB TRY USD ZAR`
- 3 digits: `BHD JOD KWD OMR TND`
- 4 digits: `CLF`

Error messages start with the JavaScript function name, for example `formatMoney: unknown currency "XYZ"`, so both packages report identically.

### `minor_unit_digits(currency: str) -> int`

Returns the number of minor-unit digits (0, 2, 3 or 4). Raises `TypeError` if `currency` is not a string and `ValueError` if the code is not in the table.

### `format_money(amount, currency, *, symbol="", symbol_position="prefix", group=",", decimal=".") -> str`

Formats minor units as decimal text. No rounding occurs because the input is already in minor units.

- `symbol`: currency symbol.
- `symbol_position`: `"prefix"` gives `-$1.00`; `"suffix"` gives `1.00 $` (one space, only when a symbol is set).
- `group`: thousands separator, inserted every three digits. `""` disables grouping.
- `decimal`: decimal separator. Not used for zero-digit currencies.

`group` and `decimal` may be multi-character and must not contain ASCII digits. `decimal` must not be empty, and a non-empty `group` must differ from `decimal`. Zero never has a sign.

Raises `TypeError` for a wrong argument or option type, and `ValueError` for an unknown currency, bad `symbol_position`, or invalid `group`/`decimal`.

### `parse_money(text: str, currency: str) -> int`

Parses plain decimal text matching `[+-]?[0-9]+(\.[0-9]+)?` into signed minor units. Fewer fraction digits than the currency allows are padded (`"12.3"` USD is `1230`); more are an error and are never rounded. `"-0.00"` gives `0`. Grouping, symbols, whitespace and non-ASCII digits are rejected.

Raises `TypeError` for non-string arguments and `ValueError` for an unknown currency, text over 1000 characters, malformed text, or too many fraction digits.

### `allocate(amount: int, ratios: Sequence[int]) -> list[int]`

Splits `amount` by `ratios` (a list or tuple of 1 to 1000 non-negative integers with a positive sum) using the largest-remainder rule: each part is `abs(amount) * ratio // sum`, and the leftover units go one each to the entries with the largest remainders, ties to the lowest index. Zero ratios never receive anything. A negative amount negates every part. The parts always sum exactly to `amount`. To split equally into `n` parts use `allocate(amount, [1] * n)`.

Raises `TypeError` if `ratios` is not a list or tuple or a value has the wrong type, and `ValueError` for empty or oversize ratios, a negative ratio, or an all-zero sum.

## Differences from the JavaScript version

JavaScript returns `bigint` where Python returns `int`, and accepts a `number` only if it is a safe integer. Python rejects every `float` and `bool` with `TypeError`. Output text is identical.

## Scope

No currency conversion, locale data, rounding, tax or percentage helpers, Money value class, or parsing of symbols and grouped input.

## JavaScript

A JavaScript/TypeScript version with the same behaviour is available: `npm install @hsworks/money-format` ([source](https://github.com/harshasuraweera/hsworks/tree/main/packages/js/money-format)).

## License

MIT
