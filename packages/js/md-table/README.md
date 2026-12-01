# @hsworks/md-table

[![npm](https://img.shields.io/npm/v/@hsworks/md-table.svg)](https://www.npmjs.com/package/@hsworks/md-table)
[![CI](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml/badge.svg)](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml)
[![license](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

Render rows of data as an aligned GitHub-flavoured Markdown table, with correct widths for CJK, emoji and combining marks.

Zero dependencies. ESM and CommonJS. Fully typed.

## Install

```sh
npm install @hsworks/md-table
```

## Usage

```ts
import { mdTable, displayWidth } from '@hsworks/md-table';

mdTable(['Name', 'Qty'], [['apple', 3], ['kiwi', 12]], { align: ['left', 'right'] });
// | Name  | Qty |
// | :---- | --: |
// | apple |   3 |
// | kiwi  |  12 |

mdTable(['名前', 'n'], [['日本語', '1']]);
// | 名前   | n   |
// | ------ | --- |
// | 日本語 | 1   |

mdTable(['h'], [['a|b\nc']]);
// | h         |
// | --------- |
// | a\|b<br>c |

displayWidth('日本a'); // 5
```

## API

### `mdTable(header: readonly string[], rows: readonly (readonly Cell[])[], options?: MdTableOptions): string`

Renders a GitHub-flavoured Markdown table. Lines are joined with `\n`, with no trailing newline.

- `Cell` is `string | number | bigint | boolean | null | undefined`. Strings are used as is, safe integers and bigints in decimal, booleans as `true` or `false`, `null` and `undefined` as empty. Floats and objects are rejected: convert them to strings first.
- Each cell is cleaned in this order: line breaks (`\r\n`, `\n`, `\r`) become `<br>`, tabs become a space, other control characters (U+0000 to U+001F, U+007F) are removed, leading and trailing ASCII spaces are trimmed, then every `|` becomes `\|` and every backslash directly before a `|` is doubled.
- `options.align` holds one of `'none' | 'left' | 'right' | 'center'` per column. Missing entries mean `'none'`. With `'center'`, the extra space goes on the right.
- Column width is the widest cell by `displayWidth`, at least 3. Rows shorter than the header are padded with empty cells.

Errors:

- `TypeError` if `header` is not an array of strings, `rows` is not an array of arrays, a cell is a non-integer number or an unsupported value, `options` is not an object, or `align` is not an array of strings.
- `RangeError` if `header` is empty, a row or `align` has more entries than the header, an alignment name is unknown, or a number cell is an integer outside the safe range. Row numbers in messages start at 0.

### `displayWidth(text: string): number`

Returns the display width of raw text (no cleanup, no escaping). Combining marks, joiners, variation selectors and zero-width characters count 0. East Asian wide and fullwidth characters, Hangul and common emoji count 2. Everything else counts 1. The width is the sum over code points, so emoji sequences and flags are the sum of their parts, and a lone surrogate counts 1. Widths come from range tables built into the library, not from a Unicode database or `Intl`, so the result is identical in every runtime and in the Python version.

Throws `TypeError` if `text` is not a string.

Differences from Python: a `bigint` cell may have any size, while Python integers above 2^53 - 1 in absolute value are rejected.

## Python

A Python version with the same behaviour is available: `pip install hsworks-md-table` ([source](https://github.com/harshasuraweera/hsworks/tree/main/packages/py/md-table)).

## License

MIT
