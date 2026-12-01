# @hsworks/mask-sensitive

[![npm](https://img.shields.io/npm/v/@hsworks/mask-sensitive.svg)](https://www.npmjs.com/package/@hsworks/mask-sensitive)
[![CI](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml/badge.svg)](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml)
[![license](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

Mask emails, card numbers, phone numbers and tokens in text.

Zero dependencies. ESM and CommonJS. Fully typed.

## Install

```sh
npm install @hsworks/mask-sensitive
```

## Usage

```ts
import { maskCard, maskEmail, maskString, maskText } from '@hsworks/mask-sensitive';

maskText('Mail jane@example.com, card 4242 4242 4242 4242, from 10.1.2.3');
// 'Mail j***@example.com, card **** **** **** 4242, from 10.1.*.*'

maskText('jane@example.com 10.1.2.3', { types: ['email'], maskChar: '#' });
// 'j###@example.com 10.1.2.3'

maskText('Call +14155552671', { keepLast: 2 });  // 'Call +*********71'

maskEmail('jane@example.com');                                    // 'j***@example.com'
maskCard('4242 4242 4242 4242');                                  // '**** **** **** 4242'
maskString('secret-value', { keepStart: 2, keepEnd: 2 });         // 'se********ue'
```

## API

### `maskText(text: string, options?: MaskTextOptions): string`

Finds sensitive values in free text and masks them. All other text is returned unchanged.

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `types` | `MaskType[]` | all | Which types to detect. An empty array masks nothing. |
| `maskChar` | `string` | `'*'` | Exactly one character (code point). |
| `keepLast` | `number` | `4` | Digits kept visible at the end of cards and phone numbers. |

Types, with what is detected and how it is masked. The mask has the same length as the original, so it reveals nothing beyond length.

| Type | Detected | Masked as |
| --- | --- | --- |
| `email` | `local@domain.tld`. The local part uses ASCII letters, digits and ``!#$%&'*+/=?^_`{\|}~-`` with inner dots. Domain labels use ASCII letters, digits, `-`, `_` and non-ASCII letters, numbers and combining marks (internationalised domains). | `j***@example.com` and `o******@example.com`: only the first local character and the whole domain stay. A one-character local part is fully masked. |
| `card` | 13-19 digits that pass the Luhn check, in groups joined by a dash, one or two spaces, or a dot between groups of at least 3 digits | `**** **** **** 4242`: all digits but the last `keepLast`; separators stay. |
| `phone` | `+` followed by 7-15 digits (E.164); `+` forms with spaces, dashes or a parenthesised area code; `(415) 555-2671`; `415-555-2671`, `415 555 2671`, `415.555.2671` and `1-415-555-2671`. Must contain 7-15 digits. | `+*******2671`: all digits but the last `keepLast`; `+`, brackets and separators stay. |
| `ipv4` | Dotted quad with octets 0-255 and no leading zeros | `192.168.*.**`: the last two octets are masked. |
| `jwt` | `eyJ` followed by two non-empty base64url segments and a third that may be empty (unsigned tokens), separated by dots | `eyJ*****.*****.*****`: the `eyJ` prefix and the dots stay, so an unsigned token has its payload masked. |
| `token` | `sk_live_`, `sk_test_`, `ghp_`, `gho_`, `ghs_`, `ghu_`, `ghr_`, `github_pat_`, `xoxb-`, `xoxp-` followed by 8 or more of `A-Za-z0-9_-`; `AKIA` plus 16 of `A-Z0-9`; `Bearer ` (any ASCII case, one space) plus 8 or more token characters | The known prefix stays (`sk_live_`, `AKIA`, `Bearer `) and the rest is masked. Trailing dots after a Bearer token stay. |

Matching rules:

- Patterns use explicit ASCII classes (plus a non-ASCII range for internationalised domains), have no case-insensitive flag and run in linear time, so 1 MB hostile inputs are safe.
- Every detector scans the whole text on its own, and a character is masked if any detector would mask it. Overlapping values can therefore only increase masking: a card next to a phone number, an IP address or an email address is still masked.
- Cards are searched in runs of digit groups. Every window of whole groups holding 13-19 digits that passes Luhn is masked, keeping the last keepLast digits of that window. So `order 12345 4242 4242 4242 4242` becomes `order 12345 **** **** **** 4242`, two cards in one run are both masked, and an order number that happens to pass Luhn with some groups (`order 10009 4242 4242 4242 4242`) is masked too. Over-masking such neighbouring numbers is intended. A single unseparated run of more than 19 digits is not searched for inner windows, because that would create false positives inside long numbers.
- A phone match with more than 15 digits (two adjacent numbers) is cut at spaces: the longest prefix that is a phone on its own is masked, and scanning continues from the next token so the following number is found too.
- Bare digit groups are treated as a phone only in the 3-3-4 form (with `-`, `.` or spaces), optionally after `1-`, which avoids masking dates such as `2024-01-15`. Other national formats need a leading `+` or a parenthesised area code.
- Non-ASCII domain characters are accepted when the runtime classifies them as letters, numbers or combining marks, so results can differ between Unicode versions for newly added characters.
- Bearer matching is purely lexical, so prose such as `Bearer authentication` is masked. This over-masking is intentional: for logs, hiding too much is safer than leaking a token.

Errors:

- `TypeError` if `text` is not a string, `options` is not an object, `types` is not an array of strings, or `maskChar` or `keepLast` has the wrong type.
- `RangeError` if a type name is unknown, `maskChar` is not exactly one character, or `keepLast` is not an integer from 0 to `Number.MAX_SAFE_INTEGER`.

### `maskEmail(email: string, maskChar?: string): string`

Keeps the first character of the local part and the whole domain, splitting at the last `@`. A string with no `@`, or an empty local part, is masked entirely. Errors: `TypeError` for non-string arguments, `RangeError` if `maskChar` is not one character.

### `maskCard(number: string, keepLast?: number, maskChar?: string): string`

Masks every ASCII digit except the last `keepLast` (default `4`) and keeps all other characters. The Luhn check is not applied. If `keepLast` is not smaller than the number of digits, every digit is masked. Errors: `TypeError` for wrong types, `RangeError` for a bad `keepLast` or `maskChar`.

### `maskString(value: string, options?: { keepStart?: number; keepEnd?: number; maskChar?: string }): string`

Keeps the first `keepStart` and last `keepEnd` characters (default `0`) and masks the rest. Characters are Unicode code points, and combining marks count as part of the preceding character. If `keepStart + keepEnd` is not smaller than the length, everything is masked. Errors: `TypeError` for wrong types, `RangeError` for a count that is not an integer from 0 to `Number.MAX_SAFE_INTEGER` or a `maskChar` that is not one character.

Unknown option keys are ignored. `undefined` means "use the default"; `null` is rejected.

## Python

A Python version with the same behaviour is available: `pip install hsworks-mask-sensitive` ([source](https://github.com/harshasuraweera/hsworks/tree/main/packages/py/mask-sensitive)). Options are snake_case keyword arguments (`mask_char`, `keep_last`, `keep_start`, `keep_end`), errors are `TypeError` and `ValueError` instead of `RangeError`, and `types` accepts a list, tuple or set.

## License

MIT
