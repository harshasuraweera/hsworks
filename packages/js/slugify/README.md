# @hsuraweera/slugify

[![npm](https://img.shields.io/npm/v/@hsuraweera/slugify.svg)](https://www.npmjs.com/package/@hsuraweera/slugify)
[![CI](https://github.com/harshasuraweera/libs/actions/workflows/ci.yml/badge.svg)](https://github.com/harshasuraweera/libs/actions/workflows/ci.yml)
[![license](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

Convert any string into a URL-safe slug with Unicode transliteration.

Zero dependencies. ESM and CommonJS. Fully typed.

## Install

```sh
npm install @hsuraweera/slugify
```

## Usage

```ts
import { slugify } from '@hsuraweera/slugify';

slugify('Crème Brûlée & Café!');                         // 'creme-brulee-and-cafe'
slugify('Hello World', { separator: '_' });               // 'hello_world'
slugify('Hello World', { lowercase: false });             // 'Hello-World'
slugify('The quick brown fox', { maxLength: 12 });        // 'the-quick'
slugify('I ♥ JS', { replacements: [['♥', 'love']] });     // 'i-love-js'
```

## API

### `slugify(input: string, options?: SlugifyOptions): string`

Returns a slug made of ASCII letters and digits joined by the separator.

1. `replacements` are applied first, in order.
2. The text is NFKD-normalized and combining marks are removed, so `é` becomes `e`. Letters that don't decompose (`ß`, `æ`, `ø`, `ł`, `đ`, `þ` and others) are transliterated, `&` becomes `and` and `@` becomes `at`.
3. Each run of characters that are not ASCII letters or digits becomes a single separator. Leading and trailing separators are dropped. Characters from non-Latin scripts are removed unless you map them with `replacements`.

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `separator` | `string` | `'-'` | Placed between words. May be `''`. |
| `lowercase` | `boolean` | `true` | Lowercase the result. |
| `maxLength` | `number` | none | Maximum length. The slug keeps whole words that fit, and a single overlong first word is cut. |
| `replacements` | `[string, string][]` | `[]` | Custom substitutions applied before anything else. |

Errors:

- `TypeError` if `input` or `separator` is not a string.
- `RangeError` if `maxLength` is not a positive integer.

## Python

The same behaviour is available for Python: `pip install hsuraweera-slugify` ([source](https://github.com/harshasuraweera/libs/tree/main/packages/py/slugify)).

## License

MIT
