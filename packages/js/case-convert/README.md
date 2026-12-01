# @hsworks/case-convert

[![npm](https://img.shields.io/npm/v/@hsworks/case-convert.svg)](https://www.npmjs.com/package/@hsworks/case-convert)
[![CI](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml/badge.svg)](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml)
[![license](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

Convert strings between camelCase, PascalCase, snake_case, kebab-case and more.

Zero dependencies. ESM and CommonJS. Fully typed.

## Install

```sh
npm install @hsworks/case-convert
```

## Usage

```ts
import { camelCase, pascalCase, snakeCase, kebabCase, constantCase, titleCase, words } from '@hsworks/case-convert';

camelCase('foo-bar baz');            // 'fooBarBaz'
pascalCase('XMLHttpRequest');        // 'XmlHttpRequest'
snakeCase('getHTTPResponse');        // 'get_http_response'
kebabCase('version2Beta');           // 'version2-beta'
constantCase('helloWorld');          // 'HELLO_WORLD'
titleCase('éclairCafé');             // 'Éclair Café'
words('v1.2');                       // ['v1', '2']
```

## API

All functions take a string and throw `TypeError` if the input is not a string. Empty or separator-only input returns `''` (or `[]` for `words`).

### `words(input: string): string[]`

Splits `input` into words and keeps their original casing.

- Any character that is not a Unicode letter, mark or number is a separator, including space, `-`, `_`, `.`, `/`, punctuation and emoji.
- A break is inserted at camel humps (`fooBar` -> `foo`, `Bar`), after acronyms (`XMLHttpRequest` -> `XML`, `Http`, `Request`; `getHTTPResponse` -> `get`, `HTTP`, `Response`) and before an uppercase letter that follows a digit (`version2Beta` -> `version2`, `Beta`).
- Digits stay attached to the preceding word and never split from lowercase letters. A separator before a digit starts a new word, so `v1.2` gives `v1`, `2`.
- Non-ASCII letters are kept (`éclairCafé` -> `éclair`, `Café`). Scripts without case, such as Japanese, form a single word until a separator.

### Converters

Each converter is `(input: string) => string` and is built on `words`.

| Function | Output for `getHTTPResponse` |
| --- | --- |
| `camelCase` | `getHttpResponse` |
| `pascalCase` | `GetHttpResponse` |
| `snakeCase` | `get_http_response` |
| `kebabCase` | `get-http-response` |
| `constantCase` | `GET_HTTP_RESPONSE` |
| `titleCase` | `Get Http Response` |

Acronyms are normalized, so `camelCase('XMLHttpRequest')` is `xmlHttpRequest`.

## Python

The same behaviour is available for Python: `pip install hsworks-case-convert` ([source](https://github.com/harshasuraweera/hsworks/tree/main/packages/py/case-convert)).

## License

MIT
