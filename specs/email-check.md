# email-check

Status: specified, not built. npm `@hsworks/email-check`, PyPI `hsworks-email-check`, import `hsworks.email_check`.

## Purpose

Validate and normalize email addresses against a documented, practical subset of RFC 5321/5322 (dot-atom local part, hostname domain), with IDN domains converted to Punycode. It replaces `validator` and `email-validator` (npm/PyPI) when you only need syntax checking with an exact, testable rule set. It never touches the network.

## Draft README

Practical email syntax validation and normalization. Zero dependencies, fully typed.

```sh
npm install @hsworks/email-check
pip install hsworks-email-check
```

```ts
import { isEmail, checkEmail, normalizeEmail } from '@hsworks/email-check';

isEmail('user@example.com');                       // true
isEmail('user@localhost');                         // false (no TLD)
checkEmail('a..b@example.com');                    // { valid: false, reason: 'local-invalid', local: null, domain: null, normalized: null }
checkEmail('Jo@Bücher.de').normalized;             // 'Jo@xn--bcher-kva.de'
normalizeEmail('User+news@Example.COM', { lowercaseLocal: true, stripPlusTag: true }); // 'user@example.com'
```

Python: `is_email`, `check_email`, `normalize_email` with the same options in snake_case; `check_email` returns a frozen dataclass `EmailCheck`.

## API

### JavaScript

```ts
export interface EmailOptions {
  allowUnicodeLocal?: boolean;   // default false
  allowIpLiteral?: boolean;      // default false
  requireTld?: boolean;          // default true
  lowercaseLocal?: boolean;      // default false (normalize only)
  stripPlusTag?: boolean;        // default false (normalize only)
}
export interface EmailCheck { valid: boolean; reason: EmailReason | null; local: string | null; domain: string | null; normalized: string | null; }
export type EmailReason = 'empty' | 'too-long' | 'no-at' | 'multiple-at' | 'local-empty' | 'local-invalid' | 'local-too-long' | 'domain-empty' | 'domain-invalid' | 'domain-too-long' | 'domain-no-tld' | 'ip-literal-not-allowed';
export function isEmail(input: string, options?: EmailOptions): boolean;
export function checkEmail(input: string, options?: EmailOptions): EmailCheck;
export function normalizeEmail(input: string, options?: EmailOptions): string;   // throws if invalid
```

### Python

```python
@dataclass(frozen=True)
class EmailCheck:
    valid: bool; reason: str | None; local: str | None; domain: str | None; normalized: str | None
def is_email(value: str, *, allow_unicode_local: bool = False, allow_ip_literal: bool = False, require_tld: bool = True) -> bool: ...
def check_email(value: str, *, allow_unicode_local=False, allow_ip_literal=False, require_tld=True) -> EmailCheck: ...
def normalize_email(value: str, *, allow_unicode_local=False, allow_ip_literal=False, require_tld=True, lowercase_local=False, strip_plus_tag=False) -> str: ...
```

`local` and `domain` in a result are the normalized parts (domain in ASCII form); all three are `null`/`None` when invalid. `lowercaseLocal` and `stripPlusTag` only affect `normalized`/`normalizeEmail`, never validity (except stripping that leaves an empty local part, which is `local-empty`).

## Behaviour

Checks run in this order; the first failure gives `reason`.
1. Empty string: `empty`. No trimming: any space, tab, newline or control character (U+0000-U+001F, U+007F) is `local-invalid` or `domain-invalid` by position.
2. Count `@`. None: `no-at`. More than one: `multiple-at`. Otherwise split at it.
3. Local empty: `local-empty`. Domain empty: `domain-empty`.
4. Local part is a dot-atom: one or more atoms joined by single `.`. An atom is one or more characters from ``A-Za-z0-9!#$%&'*+/=?^_`{|}~-``. Leading, trailing or consecutive dots: `local-invalid`. Quoted strings, comments and obsolete forms are not accepted. If `allowUnicodeLocal` is true, any code point at or above U+0080 is also an atom character except U+0080-U+009F, U+00A0, U+1680, U+2000-U+200F, U+2028-U+202F, U+205F-U+206F, U+3000, U+FEFF, surrogates and U+FFFE/U+FFFF. Any other character: `local-invalid`.
5. Local length above 64 UTF-8 bytes: `local-too-long` (checked after rule 4).
6. Domain starting with `[`: if `allowIpLiteral` is false, `ip-literal-not-allowed`. Otherwise it must be `[a.b.c.d]` with four decimal octets, each `0` or `[1-9][0-9]{0,2}` and at most 255; else `domain-invalid`. IPv6 literals are always `domain-invalid`. An IP literal skips rules 7-10.
7. Domain code point count above 253: `domain-too-long` (this early cap also bounds IDN work; any valid encoding is at least that long).
8. Split the domain on `.`. Every label must be non-empty (a trailing dot is invalid) else `domain-invalid`. Labels that contain only ASCII must match `[A-Za-z0-9-]+`, must not begin or end with `-`. ASCII uppercase is lowered with explicit A-Z mapping.
9. A label with any non-ASCII code point is NFC-normalized, lowercased with the language's standard lowercase, NFC-normalized again, and encoded with Punycode (RFC 3492) as `xn--` plus the encoding. Characters that remain ASCII-illegal, or an encoding failure, give `domain-invalid`. Full UTS #46 mapping is not applied. A label already starting with `xn--` is accepted as ASCII and is not decoded.
10. Every label in ASCII form must be at most 63 characters (`domain-invalid`); the full ASCII domain must be at most 253 characters (`domain-too-long`).
11. With `requireTld` (default) the domain needs at least two labels (`domain-no-tld`) and the last label must not be all digits (`domain-invalid`). Without it a single label is allowed.
12. Normalized form `local@domain`, total UTF-8 length above 254 bytes: `too-long`.
13. Normalization: domain ASCII-lowercase as above; local kept verbatim unless `lowercaseLocal` (ASCII A-Z only is lowercased) and/or `stripPlusTag` (remove the first `+` and everything after it in the local part).

## Errors

| Condition | JS | Python |
| --- | --- | --- |
| `input` not a string (including `null`/`None`) | `TypeError` | `TypeError` |
| `options` not an object or an option of the wrong type | `TypeError` | `TypeError` |
| `normalizeEmail` on an invalid address (message names the reason) | `RangeError` | `ValueError` |

`isEmail` and `checkEmail` never throw for string input of any content or length.

## Edge cases

Empty, `@`, `a@`, `@b.com`, only dots, 100k-character local part or domain (linear time, early cap), unpaired surrogates (`local-invalid`), emoji in local with and without `allowUnicodeLocal`, domain with trailing dot, label of exactly 63 and 64 characters, domain of exactly 253 characters, address of exactly 254 bytes, IP literal with leading zeros, mixed-case `XN--` labels (treated as ASCII, lowercased), Python `bytes` input.

## Test vectors

| Input | Options | Result |
| --- | --- | --- |
| `user@example.com` | | valid, normalized `user@example.com` |
| `User.Name+tag@Example.COM` | | valid, normalized `User.Name+tag@example.com` |
| `User.Name+tag@Example.COM` | `lowercaseLocal`, `stripPlusTag` (normalize) | `user.name@example.com` |
| `a..b@example.com` | | `local-invalid` |
| `.a@example.com`, `a.@example.com` | | `local-invalid` |
| `"quoted"@example.com` | | `local-invalid` |
| `a@b@c.com` | | `multiple-at` |
| `plainaddress` | | `no-at` |
| `user@localhost` | | `domain-no-tld` |
| `user@localhost` | `requireTld: false` | valid |
| `user@example.c0m` | | valid (last label not all digits) |
| `user@example.123` | | `domain-invalid` |
| `user@-example.com` | | `domain-invalid` |
| `user@example.com.` | | `domain-invalid` |
| `user@[192.168.0.1]` | | `ip-literal-not-allowed` |
| `user@[192.168.0.1]` | `allowIpLiteral` | valid, domain `[192.168.0.1]` |
| `user@[192.168.0.256]` | `allowIpLiteral` | `domain-invalid` |
| `Jo@Bücher.de` | | valid, normalized `Jo@xn--bcher-kva.de` |
| `x@münchen.de` | | valid, domain `xn--mnchen-3ya.de` |
| `ü@example.com` | | `local-invalid` |
| `ü@example.com` | `allowUnicodeLocal` | valid, normalized `ü@example.com` |
| 65 `a` then `@example.com` | | `local-too-long` |
| 64 `a` then `@example.com` | | valid |
| ` user@example.com` (leading space) | | `local-invalid` |

## Language differences

Python must implement the Unicode case rules with `str.lower()` and `unicodedata.normalize('NFC', ...)`; JS uses `String.prototype.toLowerCase()` and `normalize('NFC')`. Both implement the same Unicode tables; any divergence caused by a differing Unicode version in the runtime is accepted and must not be tested beyond the listed vectors. UTF-8 length in JS is computed by code point, never by `.length`.

## Out of scope

Quoted local parts, comments, obsolete syntax, IPv6 literals, DNS or MX lookups, disposable-domain lists, Gmail-style dot removal, display-name forms (`Name <a@b.c>`), multiple addresses, full UTS #46 mapping, a public-suffix list, SMTPUTF8 negotiation.
