# @hsworks/email-check

[![npm](https://img.shields.io/npm/v/@hsworks/email-check.svg)](https://www.npmjs.com/package/@hsworks/email-check)
[![CI](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml/badge.svg)](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml)
[![license](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

Practical email address syntax validation and normalization, with IDN domains converted to Punycode.

Zero dependencies. ESM and CommonJS. Fully typed.

## Install

```sh
npm install @hsworks/email-check
```

## Usage

```ts
import { isEmail, checkEmail, normalizeEmail } from '@hsworks/email-check';

isEmail('user@example.com');                  // true
isEmail('user@localhost');                    // false (no TLD)
isEmail('user@localhost', { requireTld: false }); // true
isEmail('user@[192.168.0.1]', { allowIpLiteral: true }); // true
checkEmail('a..b@example.com');
// { valid: false, reason: 'local-invalid', local: null, domain: null, normalized: null }
checkEmail('Jo@Bücher.de').normalized;        // 'Jo@xn--bcher-kva.de'
normalizeEmail('User+news@Example.COM', { lowercaseLocal: true, stripPlusTag: true });
// 'user@example.com'
```

## API

### `isEmail(input: string, options?: EmailOptions): boolean`

Returns `true` when `input` is a valid address under the options. Never throws for string input of any content or length.

### `checkEmail(input: string, options?: EmailOptions): EmailCheck`

Returns `{ valid, reason, local, domain, normalized }`. `reason` is one of `empty`, `too-long`, `no-at`, `multiple-at`, `local-empty`, `local-invalid`, `local-too-long`, `domain-empty`, `domain-invalid`, `domain-too-long`, `domain-no-tld`, `ip-literal-not-allowed`, or `null` when valid. `local` and `domain` are the normalized parts (the domain in ASCII form) and `normalized` is `local@domain`. All of these are `null` when the address is invalid.

### `normalizeEmail(input: string, options?: EmailOptions): string`

Returns the normalized address. The domain is lowercased (ASCII `A-Z`) and Punycode-encoded. The local part is kept verbatim unless `lowercaseLocal` or `stripPlusTag` is set.

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `allowUnicodeLocal` | `boolean` | `false` | Accept non-ASCII characters in the local part, except spaces, controls, invisible characters, surrogates and U+FFFE/U+FFFF. |
| `allowIpLiteral` | `boolean` | `false` | Accept IPv4 literals such as `[192.168.0.1]` as the domain. IPv6 literals are always invalid. |
| `requireTld` | `boolean` | `true` | Require at least two labels and a last label that is not all digits. |
| `lowercaseLocal` | `boolean` | `false` | Lowercase ASCII `A-Z` in the local part of the normalized form. |
| `stripPlusTag` | `boolean` | `false` | Remove the first `+` and everything after it from the local part of the normalized form. A tag that leaves the local part empty gives `local-empty`. |

`lowercaseLocal` and `stripPlusTag` never change validity, apart from the empty-local case above.

Errors:

- `TypeError` if `input` is not a string (including `null`), or `options` is not an object, or an option is not a boolean.
- `RangeError` from `normalizeEmail` if the address is invalid. The message names the reason.

The checks run in a fixed order and the first failure sets `reason`. The input is never trimmed, so any space or control character is invalid. The local part must be a dot-atom (atoms of ``A-Za-z0-9!#$%&'*+/=?^_`{|}~-`` joined by single dots, at most 64 UTF-8 bytes). Quoted strings, comments and obsolete forms are rejected. The domain must be a hostname: each label is 1 to 63 characters, made of letters, digits and hyphens, and does not begin or end with a hyphen. Labels with non-ASCII characters are NFC-normalized, lowercased, NFC-normalized again and Punycode-encoded (`xn--`). Full UTS #46 mapping is not applied, and a label that already starts with `xn--` is accepted as written. The whole address is at most 254 UTF-8 bytes. The library never touches the network.

## Python

A Python version with the same behaviour is available: `pip install hsworks-email-check` ([source](https://github.com/harshasuraweera/hsworks/tree/main/packages/py/email-check)).

## License

MIT
