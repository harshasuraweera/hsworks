# hsworks-url-normalize

[![PyPI](https://img.shields.io/pypi/v/hsworks-url-normalize.svg)](https://pypi.org/project/hsworks-url-normalize/)
[![Python](https://img.shields.io/pypi/pyversions/hsworks-url-normalize.svg)](https://pypi.org/project/hsworks-url-normalize/)
[![CI](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml/badge.svg)](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml)
[![license](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

Normalize URLs for comparison: case, ports, slashes, query order.

Zero dependencies. Fully typed. Python 3.9+. Byte-identical output in Python and JS.

## Install

```sh
pip install hsworks-url-normalize
```

## Usage

```python
from hsworks.url_normalize import is_same_url, normalize_url

normalize_url("HTTP://Example.COM:80/a/./b/../c/?b=2&a=1#frag")                  # 'http://example.com/a/c?a=1&b=2'
normalize_url("example.com")                                                      # 'https://example.com'
normalize_url("http://www.a.com/x/", strip_www=True)                              # 'http://a.com/x'
normalize_url("http://a.com/?utm_source=x&b=2", remove_query_params=["utm_*"])    # 'http://a.com?b=2'
is_same_url("https://a.com/", "HTTPS://A.COM:443")                                # True
```

## API

### `normalize_url(url, *, default_scheme="https", force_https=False, strip_www=False, strip_auth=False, strip_hash=True, sort_query=True, remove_query_params=(), collapse_slashes=True, trailing_slash="remove") -> str`

Turns an `http` or `https` URL into a canonical string using a self-contained parser (not `urllib.parse`) so Python and JavaScript produce identical results:

1. Trims ASCII whitespace (` `, `\t`, `\n`, `\r`, `\f`) and replaces `\` before `?` or `#` with `/`.
2. Lowercases scheme and checks `http`/`https` (applying `default_scheme` for scheme-less or `//` URLs, and `force_https`).
3. Normalizes authority: parses userinfo, IPv6 `[...]` literals or host labels (NFC, lowercase, Punycode for non-ASCII), and drops default ports (`80` for `http`, `443` for `https`).
4. Normalizes percent-encoding (decodes unreserved `A-Za-z0-9-._~`, uppercases hex, encodes raw UTF-8 and `%` without two hex digits).
5. Resolves dot segments (RFC 3986), optionally collapses consecutive slashes, and applies `trailing_slash`.
6. Filters and optionally sorts query parameters; strips or normalizes `#fragment`.

| Parameter | Type | Default | Description |
| --- | --- | --- | --- |
| `default_scheme` | `str \| None` | `"https"` | Scheme for scheme-less or `//` URLs; `None` rejects scheme-less input. |
| `force_https` | `bool` | `False` | Upgrade `http` to `https` before dropping default ports. |
| `strip_www` | `bool` | `False` | Drop a leading `www.` label when the host has at least three labels. |
| `strip_auth` | `bool` | `False` | Drop `user:password@` userinfo. |
| `strip_hash` | `bool` | `True` | Drop the `#fragment`. |
| `sort_query` | `bool` | `True` | Stable-sort query parameters by normalized key in ASCII byte order. |
| `remove_query_params` | `Sequence[str]` | `()` | Parameter keys to drop (`"utm_*"` is a case-insensitive prefix pattern; others match whole keys). |
| `collapse_slashes` | `bool` | `True` | Replace consecutive `/` in the path with one `/`. |
| `trailing_slash` | `str` | `"remove"` | Drop a final `/` (root path becomes empty) or `"keep"` it (empty path becomes `/`). |

Raises:

- `TypeError` if `url` is not a `str` or any option has an invalid type.
- `ValueError` if `url` is empty, contains control/space/unpaired surrogate characters, has an unsupported scheme, invalid host/port, or invalid option value.

### `is_same_url(a: str, b: str, **options) -> bool`

Returns `normalize_url(a, **options) == normalize_url(b, **options)`. Raises the same `TypeError` / `ValueError` if either URL or any option is invalid.

## JavaScript

A JavaScript/TypeScript version with the same behaviour is available: `npm install @hsworks/url-normalize` ([source](https://github.com/harshasuraweera/hsworks/tree/main/packages/js/url-normalize)).

## License

MIT
