# @hsworks/template-mini

[![npm](https://img.shields.io/npm/v/@hsworks/template-mini.svg)](https://www.npmjs.com/package/@hsworks/template-mini)
[![CI](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml/badge.svg)](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml)
[![license](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

Tiny safe `{{variable}}` string templating with nested paths and defaults. No code execution of any kind.

Zero dependencies. ESM and CommonJS. Fully typed.

## Install

```sh
npm install @hsworks/template-mini
```

## Usage

```ts
import { compile, render, MissingValueError } from '@hsworks/template-mini';

render('Hello {{ user.name }}!', { user: { name: 'Ada' } });   // 'Hello Ada!'
render('{{ name | "Guest" }}', {});                             // 'Guest'
render('First: {{ items[0] }}', { items: ['a', 'b'] });         // 'First: a'
render('Use \\{{ name }} for names', { name: 'x' });            // 'Use {{ name }} for names'
render('<p>{{ text }}</p>', { text: '<b>&</b>' }, { escape: 'html' });
// '<p>&lt;b&gt;&amp;&lt;/b&gt;</p>'

const greet = compile('Hi {{ name }}', { strict: true });
greet({ name: 'Ann' });                                         // 'Hi Ann'
greet({});                                                      // throws MissingValueError

render('{{ n }} {{ t }} {{ z }}', { n: 1e21, t: true, z: null }); // '1e+21 true '
```

## Template syntax

- `{{ name }}` inserts a value. Whitespace (space, tab, CR, LF) around the path is optional.
- Paths are names made of ASCII letters, digits and `_` (not starting with a digit), joined by `.`, with array indices written as `[0]` (digits only). Examples: `{{ user.address.city }}`, `{{ items[0].name }}`.
- `{{ name | "Guest" }}` or `{{ name | 'Guest' }}` supplies a default for a missing value. Only a quoted string literal is allowed. It has no escape sequences, runs to the next matching quote, and may contain `}}`. Defaults are template text and are not HTML-escaped.
- `\{{` produces a literal `{{`. A backslash not followed by `{{` is literal, so `\\{{ x }}` renders a backslash followed by a literal `{{ x }}` (the second backslash escapes the braces). A lone `}}` outside a tag is literal.
- Unclosed or malformed tags raise an error whose message ends with `at position N`. Positions are 0-based Unicode code points, identical in both languages.

## Lookup rules

Only own properties are read. Lookups never use the prototype chain, and no code is run. A path is missing when any step is absent, is `null`, or has the wrong shape. A name step reads only objects that are not arrays; an index step reads only arrays. So `{{ constructor }}`, `{{ items.length }}` and `{{ text[0] }}` are all missing. An own property whose value is `undefined` counts as missing.

Missing values render as an empty string, or as the default if one is given. In strict mode, a missing value without a default raises `MissingValueError`. A present `null` is not missing: it renders as an empty string and never uses the default.

## Value formatting

Identical in both languages:

| Value | Output |
| --- | --- |
| string | as is |
| number | `String(number)`, the shortest round-trip form: `1` stays `1`, `-0` is `0`, `1e21` is `1e+21`, `1e-7` is `1e-7`, `0.000001` stays decimal, plus `NaN`, `Infinity`, `-Infinity` |
| boolean | `true` / `false` |
| `null` | empty string |
| object, array, bigint, symbol, function | `TypeError` (nothing is serialized) |

With `escape: 'html'`, the characters `& < > " '` in substituted values become `&amp; &lt; &gt; &quot; &#39;`. Literal template text and defaults are untouched. Values are escaped once, after formatting.

Parsing and rendering run in linear time in the template length: a single left-to-right scan with no backtracking regular expressions.

## API

### `render(template: string, data: object, options?: TemplateOptions): string`

Equivalent to `compile(template, options)(data)`.

### `compile(template: string, options?: TemplateOptions): (data: object) => string`

Parses the template once and returns a reusable renderer.

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `strict` | `boolean` | `false` | Throw `MissingValueError` for a missing value without a default. |
| `escape` | `'html' \| 'none'` | `'none'` | HTML-escape substituted values. |

### `class MissingValueError extends Error`

Has `name === 'MissingValueError'` and a `path: string` property holding the path as written (for example `a.b[0]`).

Errors:

- `TypeError` if `template` is not a string, `data` is not an object, `options` is not an object, `strict` is not a boolean, `escape` is not a string, or a rendered value is an object, array, bigint, symbol or function.
- `RangeError` if `escape` is a string other than `'html'` or `'none'`.
- `SyntaxError` for an unclosed or malformed tag, with `at position N` in the message. Raised by `compile` and `render`.
- `MissingValueError` in strict mode.

Differences from Python: options are passed as an object here and as keyword arguments there; `compile` is named `compile_template` in Python; a bad `escape` value raises `RangeError` here and `ValueError` in Python; template syntax errors are `SyntaxError` here and `ValueError` in Python; `undefined` property values count as missing.

## Python

A Python version with the same behaviour is available: `pip install hsworks-template-mini` ([source](https://github.com/harshasuraweera/hsworks/tree/main/packages/py/template-mini)).

## License

MIT
