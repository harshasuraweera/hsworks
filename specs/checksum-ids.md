# checksum-ids

Status: specified, not built. npm `@hsworks/checksum-ids`, PyPI `hsworks-checksum-ids`, import `hsworks.checksum_ids`.

## Purpose

Validate the check digits of payment card numbers (Luhn), IBANs (ISO 13616, mod 97) and ISBNs (ISBN-10 and ISBN-13), and compute Luhn check digits. It is a tiny, dependency-free alternative to `luhn`, `iban` and `isbn3`/`isbnjs` (npm) and `python-stdnum`/`schwifty` (PyPI), covering only checksum and structure, never issuer or bank lookups.

## Draft README

Validate Luhn, IBAN and ISBN check digits. Zero dependencies, fully typed.

```sh
npm install @hsworks/checksum-ids
pip install hsworks-checksum-ids
```

```ts
import { isLuhn, luhnCheckDigit, isIban, isIsbn10, isIsbn13, isIsbn } from '@hsworks/checksum-ids';

isLuhn('4539 5787 6362 1486');          // true
luhnCheckDigit('7992739871');           // '3'
isIban('GB82 WEST 1234 5698 7654 32');  // true
isIsbn10('0-306-40615-2');              // true
isIsbn13('978-0-306-40615-7');          // true
isIsbn('080442957X');                   // true
```

```python
from hsworks.checksum_ids import is_luhn, luhn_check_digit, is_iban, is_isbn10, is_isbn13, is_isbn

is_luhn("4539 5787 6362 1486")           # True
luhn_check_digit("7992739871")           # "3"
is_iban("GB82 WEST 1234 5698 7654 32")   # True
is_isbn10("0-306-40615-2")               # True
```

## API

### JavaScript

```ts
export function isLuhn(input: string): boolean;
export function luhnCheckDigit(payload: string): string;   // single digit '0'-'9'
export function isIban(input: string): boolean;
export function isIsbn10(input: string): boolean;
export function isIsbn13(input: string): boolean;
export function isIsbn(input: string): boolean;            // isIsbn10 || isIsbn13
```

### Python

```python
def is_luhn(value: str) -> bool: ...
def luhn_check_digit(payload: str) -> str: ...
def is_iban(value: str) -> bool: ...
def is_isbn10(value: str) -> bool: ...
def is_isbn13(value: str) -> bool: ...
def is_isbn(value: str) -> bool: ...
```

All functions are pure. Validators return `False`/`false` for malformed content and never raise on content; they raise only on wrong argument types.

## Behaviour

1. Separators. `isLuhn` removes every ASCII space and hyphen. `isIban` removes every ASCII space only. `isIsbn10` and `isIsbn13` remove every ASCII hyphen and space. No other character is removed; the Unicode whitespace and full-width digits are therefore invalid.
2. Digits mean ASCII `0`-`9` only. Do not use `\d` or `isdigit()`, which accept other scripts.
3. Luhn. After rule 1 the string must be 2 to 64 digits. From the rightmost digit moving left, double every second digit (the second from the right, the fourth, and so on); a doubled value above 9 has 9 subtracted. The sum must be divisible by 10. The input `00` is valid. No issuer, length or prefix checks.
4. `luhnCheckDigit(payload)`: payload is 1 to 63 ASCII digits (separators removed as in rule 1). Return the digit d such that payload followed by d passes rule 3. Compute with the payload's rightmost digit treated as doubled.
5. IBAN. After removing spaces, ASCII-uppercase letters (manually, not locale-aware; `a`-`z` only). The result must match `[A-Z]{2}[0-9]{2}[A-Z0-9]+`. Its length must equal the length registered for the country code in the table below; unknown country codes are invalid. Move the first four characters to the end, replace each letter with its value (`A`=10 ... `Z`=35, concatenated as decimal), and compute the number mod 97 incrementally digit by digit (no BigInt, no arbitrary precision). The remainder must be 1. Check digits `00`, `01`, `99` are not special-cased beyond the mod 97 result. No per-country BBAN format checks.
6. IBAN lengths (verified against the SWIFT IBAN Registry): AD24 AE23 AL28 AT20 AZ28 BA20 BE16 BG22 BH22 BI27 BR29 BY28 CH21 CR22 CY28 CZ24 DE22 DJ27 DK18 DO28 EE20 EG29 ES24 FI18 FK18 FO18 FR27 GB22 GE22 GI23 GL18 GR27 GT28 HN28 HR21 HU28 IE22 IL23 IQ23 IS26 IT27 JO30 KW30 KZ20 LB28 LC32 LI21 LT20 LU20 LV21 LY25 MC27 MD24 ME22 MK19 MN20 MR27 MT31 MU30 NL18 NO15 OM23 PK24 PL28 PS29 PT25 QA29 RO24 RS22 RU33 SA24 SC31 SD18 SE24 SI19 SK24 SM27 SO23 ST25 SV28 TL23 TN24 TR26 UA29 VA22 VG24 XK20 YE30.
7. ISBN-10. After rule 1: exactly 10 characters, the first 9 digits, the last a digit or `X`/`x` (value 10). Sum of digit_i * (10 - i) for i = 0..9 must be divisible by 11. `X` is valid only in the last position.
8. ISBN-13. After rule 1: exactly 13 digits starting with `978` or `979`. Weights alternate 1, 3, 1, 3 ... from the left; the sum must be divisible by 10.
9. `isIsbn` is true when `isIsbn10` or `isIsbn13` is true.
10. Hostile input: strings longer than 256 characters return `false` immediately (before any scanning beyond the length check). All checks are single-pass.

## Errors

| Condition | JS | Python |
| --- | --- | --- |
| argument not a string (including `null`/`None`) | `TypeError` | `TypeError` |
| `luhnCheckDigit` payload empty, longer than 63 digits, or containing a non-digit | `RangeError` | `ValueError` |

## Edge cases

Empty string (false), only separators (false), lowercase IBAN (valid), IBAN with lowercase and spaces, `X` in the middle of an ISBN-10, ISBN-13 with prefix 977 (false even if the checksum passes), full-width digits, a combining mark after a digit, 100k-character input (false, fast), Python `bool`/`bytes` input (`TypeError`).

## Test vectors

| Call | Result |
| --- | --- |
| `isLuhn('79927398713')` | true |
| `isLuhn('79927398710')` | false |
| `isLuhn('4539 5787 6362 1486')` | true |
| `isLuhn('4111-1111-1111-1111')` | true |
| `isLuhn('1234567812345670')` | true |
| `isLuhn('1234567812345671')` | false |
| `isLuhn('00')` | true |
| `isLuhn('7')` | false |
| `luhnCheckDigit('7992739871')` | `'3'` |
| `luhnCheckDigit('411111111111111')` | `'1'` |
| `isIban('GB82WEST12345698765432')` | true |
| `isIban('gb82 west 1234 5698 7654 32')` | true |
| `isIban('GB82WEST12345698765433')` | false |
| `isIban('DE89370400440532013000')` | true |
| `isIban('FR1420041010050500013M02606')` | true |
| `isIban('NL91ABNA0417164300')` | true |
| `isIban('NO9386011117947')` | true |
| `isIban('DE8937040044053201300')` (21 chars) | false |
| `isIban('XX82WEST12345698765432')` | false |
| `isIsbn10('0306406152')` | true |
| `isIsbn10('080442957X')` | true |
| `isIsbn10('080442957x')` | true |
| `isIsbn10('0306406153')` | false |
| `isIsbn10('0-19-852663-6')` | true |
| `isIsbn13('9780306406157')` | true |
| `isIsbn13('978-0-306-40615-7')` | true |
| `isIsbn13('9780306406158')` | false |
| `isIsbn13('9791090636071')` | true |
| `isIsbn('9783161484100')` | true |
| `isIsbn('030640615')` | false |

All "true" examples were verified digit by digit with an independent script; the builder must re-run that check.

## Language differences

None in results. Python must use explicit `'0' <= c <= '9'` comparisons and ASCII-only upper-casing so `str.isdigit`/`str.upper` Unicode behaviour cannot leak in (for example `ß`.upper()).

## Out of scope

Card brand and BIN detection, per-country BBAN structure and bank-code checks, IBAN formatting or generation, ISBN conversion or hyphenation, ISSN, VAT numbers, other Verhoeff/Damm algorithms. Open question: the IBAN length table is normative for this library; the builder should compare it against the current SWIFT registry before release.
