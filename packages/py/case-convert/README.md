# hsworks-case-convert

[![PyPI](https://img.shields.io/pypi/v/hsworks-case-convert.svg)](https://pypi.org/project/hsworks-case-convert/)
[![CI](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml/badge.svg)](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml)
[![license](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

Convert strings between camelCase, PascalCase, snake_case, kebab-case and more.

Zero dependencies. Fully typed. Python 3.9+.

## Install

```sh
pip install hsworks-case-convert
```

## Usage

```python
from hsworks.case_convert import (
    camel_case, constant_case, kebab_case, pascal_case, snake_case, title_case, words,
)

camel_case("foo-bar baz")        # 'fooBarBaz'
pascal_case("XMLHttpRequest")    # 'XmlHttpRequest'
snake_case("getHTTPResponse")    # 'get_http_response'
kebab_case("version2Beta")       # 'version2-beta'
constant_case("helloWorld")      # 'HELLO_WORLD'
title_case("éclairCafé")         # 'Éclair Café'
words("v1.2")                    # ['v1', '2']
```

## API

All functions take a string and raise `TypeError` if the input is not a string. Empty or separator-only input returns `''` (or `[]` for `words`).

### `words(text: str) -> list[str]`

Splits `text` into words and keeps their original casing.

- Any character that is not a Unicode letter, mark or number is a separator, including space, `-`, `_`, `.`, `/`, punctuation and emoji.
- A break is inserted at camel humps (`fooBar` -> `foo`, `Bar`), after acronyms (`XMLHttpRequest` -> `XML`, `Http`, `Request`; `getHTTPResponse` -> `get`, `HTTP`, `Response`) and before an uppercase letter that follows a digit (`version2Beta` -> `version2`, `Beta`).
- Digits stay attached to the preceding word and never split from lowercase letters. A separator before a digit starts a new word, so `v1.2` gives `v1`, `2`.
- Non-ASCII letters are kept (`éclairCafé` -> `éclair`, `Café`). Scripts without case, such as Japanese, form a single word until a separator.

### Converters

Each converter is `(text: str) -> str` and is built on `words`.

| Function | Output for `getHTTPResponse` |
| --- | --- |
| `camel_case` | `getHttpResponse` |
| `pascal_case` | `GetHttpResponse` |
| `snake_case` | `get_http_response` |
| `kebab_case` | `get-http-response` |
| `constant_case` | `GET_HTTP_RESPONSE` |
| `title_case` | `Get Http Response` |

Acronyms are normalized, so `camel_case("XMLHttpRequest")` is `xmlHttpRequest`.

## JavaScript

The same behaviour is available for JavaScript: `npm install @hsworks/case-convert` ([source](https://github.com/harshasuraweera/hsworks/tree/main/packages/js/case-convert)).

## License

MIT
