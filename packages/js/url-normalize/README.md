# @hsworks/url-normalize

[![npm](https://img.shields.io/npm/v/@hsworks/url-normalize.svg)](https://www.npmjs.com/package/@hsworks/url-normalize)
[![CI](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml/badge.svg)](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml)
[![license](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

Normalize URLs for comparison: case, ports, slashes, query order.

Zero dependencies. ESM and CommonJS. Fully typed. Byte-identical output in JS and Python.

## Install

```sh
npm install @hsworks/url-normalize
```

## Usage

```ts
import { normalizeUrl, isSameUrl } from '@hsworks/url-normalize';

normalizeUrl('HTTP://Example.COM:80/a/./b/../c/?b=2&a=1#frag');                  // 'http://example.com/a/c?a=1&b=2'
normalizeUrl('example.com');                                                      // 'https://example.com'
normalizeUrl('http://www.a.com/x/', { stripWww: true });                          // 'http://a.com/x'
normalizeUrl('http://a.com/?utm_source=x&b=2', { removeQueryParams: ['utm_*'] }); // 'http://a.com?b=2'
isSameUrl('https://a.com/', 'HTTPS://A.COM:443');                                 // true
```

## API

### `normalizeUrl(url: string, options?: NormalizeUrlOptions): string`

Turns an `http` or `https` URL into a canonical string using a self-contained parser (not the platform `URL` class) so JavaScript and Python produce identical results:

1. Trims ASCII whitespace (` `, `\t`, `\n`, `\r`, `\f`) and replaces `\` before `?` or `#` with `/`.
2. Lowercases scheme and checks `http`/`https` (applying `defaultScheme` for scheme-less or `//` URLs, and `forceHttps`).
3. Normalizes authority: parses userinfo, IPv6 `[...]` literals or host labels (NFC, lowercase, Punycode for non-ASCII), and drops default ports (`80` for `http`, `443` for `https`).
4. Normalizes percent-encoding (decodes unreserved `A-Za-z0-9-._~`, uppercases hex, encodes raw UTF-8 and `%` without two hex digits).
5. Resolves dot segments (RFC 3986), optionally collapses consecutive slashes, and applies `trailingSlash`.
6. Filters and optionally sorts query parameters; strips or normalizes `#fragment`.

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `defaultScheme` | `'http' \| 'https' \| null` | `'https'` | Scheme for scheme-less or `//` URLs; `null` rejects scheme-less input. |
| `forceHttps` | `boolean` | `false` | Upgrade `http` to `https` before dropping default ports. |
| `stripWww` | `boolean` | `false` | Drop a leading `www.` label when the host has at least three labels. |
| `stripAuth` | `boolean` | `false` | Drop `user:password@` userinfo. |
| `stripHash` | `boolean` | `true` | Drop the `#fragment`. |
| `sortQuery` | `boolean` | `true` | Stable-sort query parameters by normalized key in ASCII byte order. |
| `removeQueryParams` | `string[]` | `[]` | Parameter keys to drop (`'utm_*'` is a case-insensitive prefix pattern; others match whole keys). |
| `collapseSlashes` | `boolean` | `true` | Replace consecutive `/` in the path with one `/`. |
| `trailingSlash` | `'remove' \| 'keep'` | `'remove'` | Drop a final `/` (root path becomes empty) or keep it (empty path becomes `/`). |

Errors:

- `TypeError` if `url` is not a string, or `options` or any option has an invalid type.
- `RangeError` if `url` is empty, contains control/space/unpaired surrogate characters, has an unsupported scheme, invalid host/port, or invalid option value.

### `isSameUrl(a: string, b: string, options?: NormalizeUrlOptions): boolean`

Returns `normalizeUrl(a, options) === normalizeUrl(b, options)`. Throws the same `TypeError` / `RangeError` if either URL or `options` is invalid.

## Python

A Python version with the same behaviour is available: `pip install hsworks-url-normalize` ([source](https://github.com/harshasuraweera/hsworks/tree/main/packages/py/url-normalize)).

## License

MIT
