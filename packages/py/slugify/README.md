# hsworks-slugify

[![PyPI](https://img.shields.io/pypi/v/hsworks-slugify.svg)](https://pypi.org/project/hsworks-slugify/)
[![Python](https://img.shields.io/pypi/pyversions/hsworks-slugify.svg)](https://pypi.org/project/hsworks-slugify/)
[![CI](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml/badge.svg)](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml)
[![license](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

Convert any string into a URL-safe slug with Unicode transliteration.

Zero dependencies. Fully typed. Python 3.9+.

## Install

```sh
pip install hsworks-slugify
```

## Usage

```python
from hsworks.slugify import slugify

slugify("Crème Brûlée & Café!")                       # 'creme-brulee-and-cafe'
slugify("Hello World", separator="_")                 # 'hello_world'
slugify("Hello World", lowercase=False)               # 'Hello-World'
slugify("The quick brown fox", max_length=12)         # 'the-quick'
slugify("I ♥ Python", replacements=[("♥", "love")])   # 'i-love-python'
```

## API

### `slugify(text, *, separator="-", lowercase=True, max_length=None, replacements=()) -> str`

Returns a slug made of ASCII letters and digits joined by the separator.

1. `replacements` are applied first, in order.
2. The text is NFKD-normalized and combining marks are removed, so `é` becomes `e`. Letters that don't decompose (`ß`, `æ`, `ø`, `ł`, `đ`, `þ` and others) are transliterated, `&` becomes `and` and `@` becomes `at`.
3. Each run of characters that are not ASCII letters or digits becomes a single separator. Leading and trailing separators are dropped. Characters from non-Latin scripts are removed unless you map them with `replacements`.

| Parameter | Type | Default | Description |
| --- | --- | --- | --- |
| `separator` | `str` | `"-"` | Placed between words. May be `""`. |
| `lowercase` | `bool` | `True` | Lowercase the result. |
| `max_length` | `int \| None` | `None` | Maximum length. The slug keeps whole words that fit, and a single overlong first word is cut. |
| `replacements` | `Iterable[tuple[str, str]]` | `()` | Custom substitutions applied before anything else. |

Raises:

- `TypeError` if `text` or `separator` is not a string.
- `ValueError` if `max_length` is not a positive integer.

## JavaScript

The same behaviour is available for JavaScript/TypeScript: `npm install @hsworks/slugify` ([source](https://github.com/harshasuraweera/hsworks/tree/main/packages/js/slugify)).

## License

MIT
