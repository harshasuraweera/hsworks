# hsworks-email-check

[![PyPI](https://img.shields.io/pypi/v/hsworks-email-check.svg)](https://pypi.org/project/hsworks-email-check/)
[![Python](https://img.shields.io/pypi/pyversions/hsworks-email-check.svg)](https://pypi.org/project/hsworks-email-check/)
[![CI](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml/badge.svg)](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml)
[![license](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

Practical email address syntax validation and normalization, with IDN domains converted to Punycode.

Zero dependencies. Fully typed. Python 3.9+.

## Install

```sh
pip install hsworks-email-check
```

## Usage

```python
from hsworks.email_check import check_email, is_email, normalize_email

is_email("user@example.com")                     # True
is_email("user@localhost")                       # False (no TLD)
is_email("user@localhost", require_tld=False)    # True
is_email("user@[192.168.0.1]", allow_ip_literal=True)  # True
check_email("a..b@example.com")
# EmailCheck(valid=False, reason='local-invalid', local=None, domain=None, normalized=None)
check_email("Jo@Bücher.de").normalized           # 'Jo@xn--bcher-kva.de'
normalize_email("User+news@Example.COM", lowercase_local=True, strip_plus_tag=True)
# 'user@example.com'
```

## API

### `is_email(value: str, *, allow_unicode_local=False, allow_ip_literal=False, require_tld=True, lowercase_local=False, strip_plus_tag=False) -> bool`

Returns `True` when `value` is a valid address under the options. Never raises for `str` input of any content or length.

### `check_email(value: str, *, ...) -> EmailCheck`

Takes the same keyword options and returns a frozen dataclass `EmailCheck(valid, reason, local, domain, normalized)`. `reason` is one of `empty`, `too-long`, `no-at`, `multiple-at`, `local-empty`, `local-invalid`, `local-too-long`, `domain-empty`, `domain-invalid`, `domain-too-long`, `domain-no-tld`, `ip-literal-not-allowed`, or `None` when valid. `local` and `domain` are the normalized parts (the domain in ASCII form) and `normalized` is `local@domain`. All of these are `None` when the address is invalid.

### `normalize_email(value: str, *, ...) -> str`

Returns the normalized address. The domain is lowercased (ASCII `A-Z`) and Punycode-encoded. The local part is kept verbatim unless `lowercase_local` or `strip_plus_tag` is set.

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `allow_unicode_local` | `bool` | `False` | Accept non-ASCII characters in the local part, except spaces, controls, invisible characters, surrogates and U+FFFE/U+FFFF. |
| `allow_ip_literal` | `bool` | `False` | Accept IPv4 literals such as `[192.168.0.1]` as the domain. IPv6 literals are always invalid. |
| `require_tld` | `bool` | `True` | Require at least two labels and a last label that is not all digits. |
| `lowercase_local` | `bool` | `False` | Lowercase ASCII `A-Z` in the local part of the normalized form. |
| `strip_plus_tag` | `bool` | `False` | Remove the first `+` and everything after it from the local part of the normalized form. A tag that leaves the local part empty gives `local-empty`. |

`lowercase_local` and `strip_plus_tag` never change validity, apart from the empty-local case above.

Errors:

- `TypeError` if `value` is not a `str` (including `None` and `bytes`), or an option is not a `bool`.
- `ValueError` from `normalize_email` if the address is invalid. The message names the reason.

The checks run in a fixed order and the first failure sets `reason`. The input is never trimmed, so any space or control character is invalid. The local part must be a dot-atom (atoms of ``A-Za-z0-9!#$%&'*+/=?^_`{|}~-`` joined by single dots, at most 64 UTF-8 bytes). Quoted strings, comments and obsolete forms are rejected. The domain must be a hostname: each label is 1 to 63 characters, made of letters, digits and hyphens, and does not begin or end with a hyphen. Labels with non-ASCII characters are NFC-normalized, lowercased, NFC-normalized again and Punycode-encoded (`xn--`). Full UTS #46 mapping is not applied, and a label that already starts with `xn--` is accepted as written. The whole address is at most 254 UTF-8 bytes. The library never touches the network.

## JavaScript

A JavaScript/TypeScript version with the same behaviour is available: `npm install @hsworks/email-check` ([source](https://github.com/harshasuraweera/hsworks/tree/main/packages/js/email-check)).

## License

MIT
