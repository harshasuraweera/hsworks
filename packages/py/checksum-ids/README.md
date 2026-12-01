# hsworks-checksum-ids

[![PyPI](https://img.shields.io/pypi/v/hsworks-checksum-ids.svg)](https://pypi.org/project/hsworks-checksum-ids/)
[![Python](https://img.shields.io/pypi/pyversions/hsworks-checksum-ids.svg)](https://pypi.org/project/hsworks-checksum-ids/)
[![CI](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml/badge.svg)](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml)
[![license](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

Validate Luhn (card), IBAN and ISBN check digits.

Zero dependencies. Fully typed. Python 3.9+.

## Install

```sh
pip install hsworks-checksum-ids
```

## Usage

```python
from hsworks.checksum_ids import is_luhn, luhn_check_digit, is_iban, is_isbn10, is_isbn13, is_isbn

is_luhn("4539 5787 6362 1486")           # True
luhn_check_digit("7992739871")           # "3"
is_iban("GB82 WEST 1234 5698 7654 32")   # True
is_isbn10("0-306-40615-2")               # True
is_isbn13("978-0-306-40615-7")           # True
is_isbn("080442957X")                    # True
```

## API

All validators return `False` immediately for strings longer than 256 characters, treat only ASCII `'0'`-`'9'` as digits (never `str.isdigit()`), and raise `TypeError` if given a non-`str` argument.

### `is_luhn(value: str) -> bool`

Validates a Luhn (mod 10) checksum. Strips ASCII spaces and hyphens, then checks that 2 to 64 ASCII digits remain and pass the Luhn check. Performs no issuer, brand, or BIN checks.

- Raises `TypeError` if `value` is not a `str`.

### `luhn_check_digit(payload: str) -> str`

Computes the single ASCII Luhn check digit (`'0'`-`'9'`) for `payload` so that `payload + digit` passes `is_luhn`. Strips ASCII spaces and hyphens before checking.

- Raises `TypeError` if `payload` is not a `str`.
- Raises `ValueError` if the stripped payload is empty, longer than 63 digits, or contains a non-digit.

### `is_iban(value: str) -> bool`

Validates an IBAN per ISO 13616 (mod 97). Strips ASCII spaces only, ASCII-uppercases `'a'`-`'z'`, checks `[A-Z]{2}[0-9]{2}[A-Z0-9]+`, verifies the length against the registered SWIFT country table, and checks that the rotated decimal expansion mod 97 equals `1`. Performs no per-country BBAN format checks.

- Raises `TypeError` if `value` is not a `str`.

### `is_isbn10(value: str) -> bool`

Validates an ISBN-10. Strips ASCII hyphens and spaces, then checks for 10 characters (9 ASCII digits followed by an ASCII digit or `'X'`/`'x'`) whose weighted mod-11 sum is `0`.

- Raises `TypeError` if `value` is not a `str`.

### `is_isbn13(value: str) -> bool`

Validates an ISBN-13. Strips ASCII hyphens and spaces, then checks for 13 ASCII digits starting with `'978'` or `'979'` whose alternating 1/3 weighted mod-10 sum is `0`.

- Raises `TypeError` if `value` is not a `str`.

### `is_isbn(value: str) -> bool`

Returns `True` if `is_isbn10(value)` or `is_isbn13(value)` is `True`.

- Raises `TypeError` if `value` is not a `str`.

## JavaScript

A JavaScript/TypeScript version with the same behaviour is available: `npm install @hsworks/checksum-ids` ([source](https://github.com/harshasuraweera/hsworks/tree/main/packages/js/checksum-ids)).

## License

MIT
