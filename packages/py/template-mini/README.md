# hsworks-template-mini

[![PyPI](https://img.shields.io/pypi/v/hsworks-template-mini.svg)](https://pypi.org/project/hsworks-template-mini/)
[![Python](https://img.shields.io/pypi/pyversions/hsworks-template-mini.svg)](https://pypi.org/project/hsworks-template-mini/)
[![CI](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml/badge.svg)](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml)
[![license](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

Tiny safe `{{variable}}` string templating with nested paths and defaults. No code execution of any kind.

Zero dependencies. Fully typed. Python 3.9+.

## Install

```sh
pip install hsworks-template-mini
```

## Usage

```python
from hsworks.template_mini import MissingValueError, compile_template, render

render("Hello {{ user.name }}!", {"user": {"name": "Ada"}})   # 'Hello Ada!'
render('{{ name | "Guest" }}', {})                             # 'Guest'
render("First: {{ items[0] }}", {"items": ["a", "b"]})         # 'First: a'
render("Use \\{{ name }} for names", {"name": "x"})            # 'Use {{ name }} for names'
render("<p>{{ text }}</p>", {"text": "<b>&</b>"}, escape="html")
# '<p>&lt;b&gt;&amp;&lt;/b&gt;</p>'

greet = compile_template("Hi {{ name }}", strict=True)
greet({"name": "Ann"})                                         # 'Hi Ann'
greet({})                                                      # raises MissingValueError

render("{{ n }} {{ t }} {{ z }}", {"n": 1e21, "t": True, "z": None})  # '1e+21 true '
```

## Template syntax

- `{{ name }}` inserts a value. Whitespace (space, tab, CR, LF) around the path is optional.
- Paths are names made of ASCII letters, digits and `_` (not starting with a digit), joined by `.`, with list indices written as `[0]` (digits only). Examples: `{{ user.address.city }}`, `{{ items[0].name }}`.
- `{{ name | "Guest" }}` or `{{ name | 'Guest' }}` supplies a default for a missing value. Only a quoted string literal is allowed. It has no escape sequences, runs to the next matching quote, and may contain `}}`. Defaults are template text and are not HTML-escaped.
- `\{{` produces a literal `{{`. A backslash not followed by `{{` is literal, so `\\{{ x }}` renders a backslash followed by a literal `{{ x }}` (the second backslash escapes the braces). A lone `}}` outside a tag is literal.
- Unclosed or malformed tags raise a `ValueError` whose message ends with `at position N`. Positions are 0-based Unicode code points, identical in both languages.

## Lookup rules

Only dictionary keys and list/tuple indices are read. Attributes are never accessed, and no code is run. A path is missing when any step is absent, is `None`, or has the wrong shape. A name step reads only a `dict`; an index step reads only a `list` or `tuple`. So `{{ items.append }}`, `{{ n.real }}` and `{{ text[0] }}` are all missing.

Missing values render as an empty string, or as the default if one is given. In strict mode, a missing value without a default raises `MissingValueError`. A present `None` is not missing: it renders as an empty string and never uses the default.

## Value formatting

Identical in both languages:

| Value | Output |
| --- | --- |
| `str` | as is |
| `int`, `float` | the shortest round-trip form of JavaScript `String(number)`: `1.0` is `1`, `-0.0` is `0`, `1e21` is `1e+21`, `1e-7` is `1e-7`, `0.000001` stays decimal, plus `NaN`, `Infinity`, `-Infinity` |
| `bool` | `true` / `false` |
| `None` | empty string |
| dict, list, tuple, anything else | `TypeError` (nothing is serialized) |

The number format is implemented explicitly, not through `str()`. An `int` with absolute value above `2**53 - 1` raises `TypeError`, because JavaScript cannot represent it exactly.

With `escape="html"`, the characters `& < > " '` in substituted values become `&amp; &lt; &gt; &quot; &#39;`. Literal template text and defaults are untouched. Values are escaped once, after formatting.

Parsing and rendering run in linear time in the template length: a single left-to-right scan with no backtracking regular expressions.

## API

### `render(template: str, data: dict[str, Any], *, strict: bool = False, escape: str = "none") -> str`

Equivalent to `compile_template(template, strict=strict, escape=escape)(data)`.

### `compile_template(template: str, *, strict: bool = False, escape: str = "none") -> Callable[[dict[str, Any]], str]`

Parses the template once and returns a reusable callable.

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `strict` | `bool` | `False` | Raise `MissingValueError` for a missing value without a default. |
| `escape` | `"html"` or `"none"` | `"none"` | HTML-escape substituted values. |

### `class MissingValueError(KeyError)`

Has a `path: str` attribute holding the path as written (for example `a.b[0]`). `str(error)` is `Missing value for "a.b[0]"`.

Errors:

- `TypeError` if `template` is not a `str`, `data` is not a `dict`, `strict` is not a `bool`, `escape` is not a `str`, or a rendered value is a dict, list, tuple, other unsupported type, or an `int` beyond `2**53 - 1`.
- `ValueError` if `escape` is a string other than `"html"` or `"none"`, or for an unclosed or malformed tag (`at position N` in the message). Raised by `compile_template` and `render`.
- `MissingValueError` in strict mode.

Differences from JavaScript: options are keyword arguments here and an object there; `compile_template` is named `compile` in JavaScript; JavaScript raises `SyntaxError` for template errors and `RangeError` for a bad `escape` value; JavaScript numbers beyond the safe integer range are accepted as floats, while Python rejects such `int` values.

## JavaScript

A JavaScript/TypeScript version with the same behaviour is available: `npm install @hsworks/template-mini` ([source](https://github.com/harshasuraweera/hsworks/tree/main/packages/js/template-mini)).

## License

MIT
