# hsworks-mask-sensitive

[![PyPI](https://img.shields.io/pypi/v/hsworks-mask-sensitive.svg)](https://pypi.org/project/hsworks-mask-sensitive/)
[![CI](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml/badge.svg)](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml)
[![license](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

Mask emails, card numbers, phone numbers and tokens in text.

Zero dependencies. Python 3.9+. Fully typed.

## Install

```sh
pip install hsworks-mask-sensitive
```

## Usage

```python
from hsworks.mask_sensitive import mask_card, mask_email, mask_string, mask_text

mask_text("Mail jane@example.com, card 4242 4242 4242 4242, from 10.1.2.3")
# 'Mail j***@example.com, card **** **** **** 4242, from 10.1.*.*'

mask_text("jane@example.com 10.1.2.3", types=["email"], mask_char="#")
# 'j###@example.com 10.1.2.3'

mask_text("Call +14155552671", keep_last=2)  # 'Call +*********71'

mask_email("jane@example.com")                                 # 'j***@example.com'
mask_card("4242 4242 4242 4242")                               # '**** **** **** 4242'
mask_string("secret-value", keep_start=2, keep_end=2)          # 'se********ue'
```

## API

### `mask_text(text, *, types=<all>, mask_char="*", keep_last=4) -> str`

Finds sensitive values in free text and masks them. All other text is returned unchanged.

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `types` | list, tuple or set of `str` | all | Which types to detect. An empty collection masks nothing. |
| `mask_char` | `str` | `"*"` | Exactly one character (code point). |
| `keep_last` | `int` | `4` | Digits kept visible at the end of cards and phone numbers. |

Types, with what is detected and how it is masked. The mask has the same length as the original, so it reveals nothing beyond length.

| Type | Detected | Masked as |
| --- | --- | --- |
| `email` | `local@domain.tld`. The local part uses ASCII letters, digits and ``!#$%&'*+/=?^_`{\|}~-`` with inner dots. Domain labels use ASCII letters, digits, `-`, `_` and non-ASCII letters, numbers and combining marks (internationalised domains). | `j***@example.com` and `o******@example.com`: only the first local character and the whole domain stay. A one-character local part is fully masked. |
| `card` | 13-19 digits that pass the Luhn check, in groups joined by a dash, one or two spaces, or a dot between groups of at least 3 digits | `**** **** **** 4242`: all digits but the last `keep_last`; separators stay. |
| `phone` | `+` followed by 7-15 digits (E.164); `+` forms with spaces, dashes or a parenthesised area code; `(415) 555-2671`; `415-555-2671`, `415 555 2671`, `415.555.2671` and `1-415-555-2671`. Must contain 7-15 digits. | `+*******2671`: all digits but the last `keep_last`; `+`, brackets and separators stay. |
| `ipv4` | Dotted quad with octets 0-255 and no leading zeros | `192.168.*.**`: the last two octets are masked. |
| `jwt` | `eyJ` followed by two non-empty base64url segments and a third that may be empty (unsigned tokens), separated by dots | `eyJ*****.*****.*****`: the `eyJ` prefix and the dots stay, so an unsigned token has its payload masked. |
| `token` | `sk_live_`, `sk_test_`, `ghp_`, `gho_`, `ghs_`, `ghu_`, `ghr_`, `github_pat_`, `xoxb-`, `xoxp-` followed by 8 or more of `A-Za-z0-9_-`; `AKIA` plus 16 of `A-Z0-9`; `Bearer ` (any ASCII case, one space) plus 8 or more token characters | The known prefix stays (`sk_live_`, `AKIA`, `Bearer `) and the rest is masked. Trailing dots after a Bearer token stay. |

Matching rules:

- Patterns use explicit ASCII classes (plus a non-ASCII range for internationalised domains), have no case-insensitive flag and run in linear time, so 1 MB hostile inputs are safe.
- Every detector scans the whole text on its own, and a character is masked if any detector would mask it. Overlapping values can therefore only increase masking: a card next to a phone number, an IP address or an email address is still masked.
- Cards are searched in runs of digit groups. Every window of whole groups holding 13-19 digits that passes Luhn is masked, keeping the last keep_last digits of that window. So `order 12345 4242 4242 4242 4242` becomes `order 12345 **** **** **** 4242`, two cards in one run are both masked, and an order number that happens to pass Luhn with some groups (`order 10009 4242 4242 4242 4242`) is masked too. Over-masking such neighbouring numbers is intended. A single unseparated run of more than 19 digits is not searched for inner windows, because that would create false positives inside long numbers.
- A phone match with more than 15 digits (two adjacent numbers) is cut at spaces: the longest prefix that is a phone on its own is masked, and scanning continues from the next token so the following number is found too.
- Bare digit groups are treated as a phone only in the 3-3-4 form (with `-`, `.` or spaces), optionally after `1-`, which avoids masking dates such as `2024-01-15`. Other national formats need a leading `+` or a parenthesised area code.
- Non-ASCII domain characters are accepted when the runtime classifies them as letters, numbers or combining marks, so results can differ between Unicode versions for newly added characters.
- Bearer matching is purely lexical, so prose such as `Bearer authentication` is masked. This over-masking is intentional: for logs, hiding too much is safer than leaking a token.

Raises:

- `TypeError` if `text` is not a string, `types` is not a list, tuple or set of strings, or `mask_char` or `keep_last` has the wrong type (`bool` is rejected for `keep_last`).
- `ValueError` if a type name is unknown, `mask_char` is not exactly one character, or `keep_last` is not an integer from 0 to `2**53 - 1`. Whole-number floats such as `4.0` are accepted.

### `mask_email(email, *, mask_char="*") -> str`

Keeps the first character of the local part and the whole domain, splitting at the last `@`. A string with no `@`, or an empty local part, is masked entirely. Raises `TypeError` for non-string arguments and `ValueError` if `mask_char` is not one character.

### `mask_card(number, keep_last=4, *, mask_char="*") -> str`

Masks every ASCII digit except the last `keep_last` and keeps all other characters. The Luhn check is not applied. If `keep_last` is not smaller than the number of digits, every digit is masked. Raises `TypeError` for wrong types and `ValueError` for a bad `keep_last` or `mask_char`.

### `mask_string(value, *, keep_start=0, keep_end=0, mask_char="*") -> str`

Keeps the first `keep_start` and last `keep_end` characters and masks the rest. Characters are Unicode code points, and combining marks count as part of the preceding character. If `keep_start + keep_end` is not smaller than the length, everything is masked. Raises `TypeError` for wrong types and `ValueError` for a count that is not an integer from 0 to `2**53 - 1` or a `mask_char` that is not one character.

## JavaScript

The same behaviour is available for JavaScript/TypeScript: `npm install @hsworks/mask-sensitive` ([source](https://github.com/harshasuraweera/hsworks/tree/main/packages/js/mask-sensitive)). Names are camelCase (`maskText`, `maskChar`, `keepLast`), errors are `TypeError` and `RangeError` instead of `ValueError`, and `types` is an array.

## License

MIT
