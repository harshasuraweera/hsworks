# url-normalize

Status: specified, not built. npm `@hsworks/url-normalize`, PyPI `hsworks-url-normalize`, import `hsworks.url_normalize`.

## Purpose

Turn http and https URLs into one canonical string so two spellings of the same resource compare equal: scheme and host case, default ports, dot segments, duplicate slashes, trailing slashes, percent-encoding, query order, fragments and tracking parameters. It uses its own parser rather than `URL`/`urllib` so JS and Python give byte-identical output. Alternatives: `normalize-url` (npm), `url-normalize` and `furl` (PyPI).

## Draft README

Normalize URLs for comparison. Zero dependencies, identical output in JS and Python.

```sh
npm install @hsworks/url-normalize
pip install hsworks-url-normalize
```

```ts
import { normalizeUrl, isSameUrl } from '@hsworks/url-normalize';

normalizeUrl('HTTP://Example.COM:80/a/./b/../c/?b=2&a=1#frag');   // 'http://example.com/a/c?a=1&b=2'
normalizeUrl('example.com');                                       // 'https://example.com'
normalizeUrl('http://www.a.com/x/', { stripWww: true });           // 'http://a.com/x'
normalizeUrl('http://a.com/?utm_source=x&b=2', { removeQueryParams: ['utm_*'] }); // 'http://a.com?b=2'
isSameUrl('https://a.com/', 'HTTPS://A.COM:443');                  // true
```

Python: `normalize_url(url, *, strip_www=False, ...)` and `is_same_url(a, b, **options)`.

## API

### JavaScript

```ts
export interface NormalizeUrlOptions {
  defaultScheme?: 'http' | 'https' | null;  // default 'https'; null rejects scheme-less input
  forceHttps?: boolean;                     // default false
  stripWww?: boolean;                       // default false
  stripAuth?: boolean;                      // default false
  stripHash?: boolean;                      // default true
  sortQuery?: boolean;                      // default true
  removeQueryParams?: string[];             // default []; 'utm_*' is a case-insensitive prefix pattern, other entries match whole keys
  collapseSlashes?: boolean;                // default true
  trailingSlash?: 'remove' | 'keep';        // default 'remove'
}
export function normalizeUrl(url: string, options?: NormalizeUrlOptions): string;
export function isSameUrl(a: string, b: string, options?: NormalizeUrlOptions): boolean;
```

### Python

```python
def normalize_url(url: str, *, default_scheme: str | None = "https", force_https: bool = False, strip_www: bool = False,
                  strip_auth: bool = False, strip_hash: bool = True, sort_query: bool = True,
                  remove_query_params: Sequence[str] = (), collapse_slashes: bool = True,
                  trailing_slash: str = "remove") -> str: ...
def is_same_url(a: str, b: str, **options) -> bool: ...
```

`isSameUrl` is `normalizeUrl(a) === normalizeUrl(b)`; invalid input throws.

## Behaviour

Steps run in this order. Do not use the platform URL parser.
1. Trim ASCII whitespace (space, tab, LF, CR, FF) from both ends. Any remaining code point in U+0000-U+0020 or U+007F is an error. Replace each `\` before the first `?` or `#` with `/`.
2. Scheme: input matching `^[A-Za-z][A-Za-z0-9+.-]*://` has that scheme. Input starting with `//` or with no scheme gets `defaultScheme` (error when null). The scheme is lowercased; anything but `http`/`https` is an error (`unsupported scheme`). With `forceHttps` the scheme becomes `https` after this step.
3. Split at the first `#` (fragment), then at the first `?` of the rest (query). The authority runs from after `//` to the first `/` (or end). The rest is the path.
4. Authority: userinfo is everything before the last `@`. Host and port follow. A host beginning `[` runs to the matching `]` (IPv6 literal: only `[0-9A-Fa-f:.]`, lowercased, otherwise untouched); a port is what follows `]:`. Otherwise a port follows the last `:`. Port must be digits only (empty port is dropped); more than 5 digits after stripping leading zeros, or a value above 65535, is an error. A port equal to the scheme default (80 http, 443 https), after `forceHttps` is applied, is dropped.
5. Host (non-bracketed): empty is an error. Percent signs are an error. Remove one trailing `.`. Each label: NFC, then standard lowercase, then NFC; ASCII-only labels allow `[a-z0-9_-]` and must not begin or end with `-`; labels with non-ASCII code points are Punycode-encoded (RFC 3492) with the `xn--` prefix. A label of 1-63 characters is required; total host at most 253 characters. A host with more than 253 code points before encoding is an error. No UTS #46 mapping, and IPv4 forms are kept as written after lowercasing.
6. `stripWww`: when the host has at least three labels and the first is `www`, drop it.
7. `stripAuth` drops userinfo; otherwise it is kept as written with the percent rule of step 8 applied.
8. Percent normalization (used for path, query keys and values, userinfo and fragment): scan the UTF-8 form. `%XX` with valid hex that decodes to an unreserved character (`A-Za-z0-9-._~`) is replaced by that character; any other valid `%XX` has its hex uppercased; a `%` not followed by two hex digits becomes `%25`. Non-ASCII code points are UTF-8 encoded and each byte written as `%XX` uppercase. ASCII characters outside `A-Za-z0-9-._~!$&'()*+,;=:@/%` (plus `?` in query and fragment) are written as `%XX`. Case of unreserved letters is preserved.
9. Path: apply step 8; resolve dot segments per RFC 3986 section 5.2.4 (a `..` above the root is ignored; a trailing `.` or `..` segment leaves a trailing slash); with `collapseSlashes` replace runs of `/` with one; with `trailingSlash: 'remove'` drop a final `/`, so the root path becomes empty; with `'keep'` an empty path becomes `/` and other paths keep their own ending as found. Empty path stays empty under `'remove'`.
10. Query: drop it if empty. Split on `&`, discard empty pairs, split each at the first `=` (a pair without `=` keeps no `=`; `a=` keeps it). Apply step 8 to key and value separately; `+` is kept as is. Remove pairs whose key matches `removeQueryParams`: comparison is on the normalized key lowercased by ASCII A-Z mapping; an entry ending with `*` is a prefix match on the entry minus `*`, other entries must equal the key. With `sortQuery`, stable-sort pairs by key compared as sequences of ASCII byte values (equal keys keep input order, values are not compared). Join with `&`; drop the `?` when no pairs remain.
11. Fragment: dropped when `stripHash`; otherwise step 8 applies and an empty fragment is dropped.
12. Output `scheme://[userinfo@]host[:port]path[?query][#fragment]`. IPv6 hosts keep their brackets.

## Errors

| Condition | JS | Python |
| --- | --- | --- |
| `url` or an option has the wrong type (including `null`/`None` for `url`) | `TypeError` | `TypeError` |
| empty input, scheme-less input with `defaultScheme` null, unsupported scheme, bad host, bad port, forbidden character | `RangeError` | `ValueError` |
| invalid `trailingSlash` or `defaultScheme` value | `RangeError` | `ValueError` |

Messages start with `normalizeUrl:` and name the problem.

## Edge cases

Empty string, whitespace only, `http://`, `http:///path`, userinfo containing `@`, empty userinfo (`http://@a.com`), port `:` alone, port `0080`, `%2e%2e` segments, `%252e` (stays), 100k-character path/query (linear time, no regex backtracking), 10k query pairs, emoji path, NFC versus NFD host, uppercase `%c3%bc`, key `__proto__` in the query (plain strings only; never build objects keyed by it), `forceHttps` with port 80 (`https://a.com:80`), IPv6 with port.

## Test vectors

| Input | Options | Output |
| --- | --- | --- |
| `HTTP://Example.COM:80/a/./b/../c/?b=2&a=1#frag` | | `http://example.com/a/c?a=1&b=2` |
| `example.com` | | `https://example.com` |
| `//Example.com/x` | `defaultScheme: 'http'` | `http://example.com/x` |
| `https://example.com:443/` | | `https://example.com` |
| `https://example.com:8443/a//b///c` | | `https://example.com:8443/a/b/c` |
| `https://example.com/a/` | `trailingSlash: 'keep'` | `https://example.com/a/` |
| `https://example.com` | `trailingSlash: 'keep'` | `https://example.com/` |
| `http://münchen.de/Über?q=ä` | | `http://xn--mnchen-3ya.de/%C3%9Cber?q=%C3%A4` |
| `http://a.com/%7euser/%e2%82%ac?x=%7e&y=a%20b` | | `http://a.com/~user/%E2%82%AC?x=~&y=a%20b` |
| `http://a.com/?utm_source=x&b=2&a=1&fbclid=z` | `removeQueryParams: ['utm_*','fbclid']` | `http://a.com?a=1&b=2` |
| `http://www.a.com/x/#top` | `stripWww` | `http://a.com/x` |
| `http://www.com` | `stripWww` | `http://www.com` |
| `http://user:pw@A.com` | | `http://user:pw@a.com` |
| `http://user:pw@A.com` | `stripAuth` | `http://a.com` |
| `http://[::1]:8080/p` | | `http://[::1]:8080/p` |
| `http://a.com/a%zz` | | `http://a.com/a%25zz` |
| `http://a.com?b=2&a=&a=1&c` | | `http://a.com?a=&a=1&b=2&c` |
| `http://a.com?b=2&a=1` | `sortQuery: false` | `http://a.com?b=2&a=1` |
| `http://a.com/x#frag` | `stripHash: false` | `http://a.com/x#frag` |
| `http://a.com:80` | `forceHttps` | `https://a.com:80` |
| `http://a.com/a/../../b` | | `http://a.com/b` |
| `ftp://a.com` | | error (unsupported scheme) |
| `http://a.com:99999` | | error (port) |
| `http://a.com/a b` | | error (forbidden character) |

## Language differences

Lowercasing and NFC for non-ASCII host labels use each runtime's Unicode tables, so results can differ only for code points assigned in one runtime's Unicode version and not the other; the tests use only stable characters. JS must iterate by code point (not UTF-16 unit) when encoding to UTF-8 and when counting host length. Unpaired surrogates are an error in both languages.

## Out of scope

Schemes other than http/https, `file:`, `data:`, `mailto:`, relative URL resolution against a base, UTS #46 mapping, IPv4 number-form canonicalization (`0x7f.1`), IPv6 compression or zero-fill, `www` handling other than stripping, query value decoding, AMP and canonical-link detection, default tracking-parameter lists (callers pass their own).
