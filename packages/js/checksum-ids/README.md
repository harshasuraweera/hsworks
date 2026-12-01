# @hsworks/checksum-ids

[![npm](https://img.shields.io/npm/v/@hsworks/checksum-ids.svg)](https://www.npmjs.com/package/@hsworks/checksum-ids)
[![CI](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml/badge.svg)](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml)
[![license](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

Validate Luhn (card), IBAN and ISBN check digits.

Zero dependencies. ESM and CommonJS. Fully typed.

## Install

```sh
npm install @hsworks/checksum-ids
```

## Usage

```ts
import { isLuhn, luhnCheckDigit, isIban, isIsbn10, isIsbn13, isIsbn } from '@hsworks/checksum-ids';

isLuhn('4539 5787 6362 1486');          // true
luhnCheckDigit('7992739871');           // '3'
isIban('GB82 WEST 1234 5698 7654 32');  // true
isIsbn10('0-306-40615-2');              // true
isIsbn13('978-0-306-40615-7');          // true
isIsbn('080442957X');                   // true
```

## API

All validators return `false` immediately for strings longer than 256 characters, treat only ASCII `'0'`-`'9'` as digits, and throw `TypeError` if given a non-string argument.

### `isLuhn(input: string): boolean`

Validates a Luhn (mod 10) checksum. Strips ASCII spaces and hyphens, then checks that 2 to 64 ASCII digits remain and pass the Luhn check. Performs no issuer, brand, or BIN checks.

- Throws `TypeError` if `input` is not a string.

### `luhnCheckDigit(payload: string): string`

Computes the single ASCII Luhn check digit (`'0'`-`'9'`) for `payload` so that `payload + digit` passes `isLuhn`. Strips ASCII spaces and hyphens before checking.

- Throws `TypeError` if `payload` is not a string.
- Throws `RangeError` if the stripped payload is empty, longer than 63 digits, or contains a non-digit.

### `isIban(input: string): boolean`

Validates an IBAN per ISO 13616 (mod 97). Strips ASCII spaces only, ASCII-uppercases `'a'`-`'z'`, checks `[A-Z]{2}[0-9]{2}[A-Z0-9]+`, verifies the length against the registered SWIFT country table, and checks that the rotated decimal expansion mod 97 equals `1`. Performs no per-country BBAN format checks.

- Throws `TypeError` if `input` is not a string.

### `isIsbn10(input: string): boolean`

Validates an ISBN-10. Strips ASCII hyphens and spaces, then checks for 10 characters (9 ASCII digits followed by an ASCII digit or `'X'`/`'x'`) whose weighted mod-11 sum is `0`.

- Throws `TypeError` if `input` is not a string.

### `isIsbn13(input: string): boolean`

Validates an ISBN-13. Strips ASCII hyphens and spaces, then checks for 13 ASCII digits starting with `'978'` or `'979'` whose alternating 1/3 weighted mod-10 sum is `0`.

- Throws `TypeError` if `input` is not a string.

### `isIsbn(input: string): boolean`

Returns `true` if `isIsbn10(input)` or `isIsbn13(input)` is `true`.

- Throws `TypeError` if `input` is not a string.

## Python

A Python version with the same behaviour is available: `pip install hsworks-checksum-ids` ([source](https://github.com/harshasuraweera/hsworks/tree/main/packages/py/checksum-ids)).

## License

MIT
