# hsworks-md-table

[![PyPI](https://img.shields.io/pypi/v/hsworks-md-table.svg)](https://pypi.org/project/hsworks-md-table/)
[![Python](https://img.shields.io/pypi/pyversions/hsworks-md-table.svg)](https://pypi.org/project/hsworks-md-table/)
[![CI](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml/badge.svg)](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml)
[![license](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

Render rows of data as an aligned GitHub-flavoured Markdown table, with correct widths for CJK, emoji and combining marks.

Zero dependencies. Fully typed. Python 3.9+.

## Install

```sh
pip install hsworks-md-table
```

## Usage

```python
from hsworks.md_table import md_table, display_width

print(md_table(["Name", "Qty"], [["apple", 3], ["kiwi", 12]], align=["left", "right"]))
# | Name  | Qty |
# | :---- | --: |
# | apple |   3 |
# | kiwi  |  12 |

print(md_table(["名前", "n"], [["日本語", "1"]]))
# | 名前   | n   |
# | ------ | --- |
# | 日本語 | 1   |

print(md_table(["h"], [["a|b\nc"]]))
# | h         |
# | --------- |
# | a\|b<br>c |

display_width("日本a")  # 5
```

## API

### `md_table(header, rows, *, align=None) -> str`

Renders a GitHub-flavoured Markdown table. Lines are joined with a line feed, with no trailing newline.

- Cells are `str | int | bool | None`. Strings are used as is, integers in decimal, booleans as `true` or `false`, `None` as empty. Floats, bytes and other objects are rejected: convert them to strings first.
- Each cell is cleaned in this order: line breaks (`\r\n`, `\n`, `\r`) become `<br>`, tabs become a space, other control characters (U+0000 to U+001F, U+007F) are removed, leading and trailing ASCII spaces are trimmed, then every `|` becomes `\|` and every backslash directly before a `|` is doubled.
- `align` holds one of `"none"`, `"left"`, `"right"`, `"center"` per column. Missing entries mean `"none"`. With `"center"`, the extra space goes on the right.
- Column width is the widest cell by `display_width`, at least 3. Rows shorter than the header are padded with empty cells. `rows` may be any iterable of sequences.

Errors:

- `TypeError` if `header` is not a sequence of strings, `rows` is not an iterable of sequences, a cell is a float or an unsupported value, or `align` is not a sequence of strings.
- `ValueError` if `header` is empty, a row or `align` has more entries than the header, an alignment name is unknown, or an integer cell is larger than 2^53 - 1 in absolute value. Row numbers in messages start at 0.

### `display_width(text: str) -> int`

Returns the display width of raw text (no cleanup, no escaping). Combining marks, joiners, variation selectors and zero-width characters count 0. East Asian wide and fullwidth characters, Hangul and common emoji count 2. Everything else counts 1. The width is the sum over code points, so emoji sequences and flags are the sum of their parts. Widths come from range tables built into the library, not from `unicodedata` or `wcwidth`, so the result is identical on every Python version and in the JavaScript version.

Raises `TypeError` if `text` is not a string.

Differences from JavaScript: the JavaScript `bigint` type has no Python counterpart, and Python rejects integers above 2^53 - 1 in absolute value to match the JavaScript number rules.

## JavaScript

A JavaScript/TypeScript version with the same behaviour is available: `npm install @hsworks/md-table` ([source](https://github.com/harshasuraweera/hsworks/tree/main/packages/js/md-table)).

## License

MIT
