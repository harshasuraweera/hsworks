# md-table

Status: specified, not built. npm `@hsworks/md-table`, PyPI `hsworks-md-table`, import `hsworks.md_table`.

## Purpose

Render rows of data as a GitHub-flavoured Markdown table whose columns are padded so the source text lines up, even with East Asian wide characters, emoji and combining marks. Pipes, backslashes and line breaks in cells are escaped so a cell can never break the table. Widths come from a normative range table inside this spec, not from a runtime Unicode database, so both languages agree. It is a small alternative to `markdown-table` and `string-width` (JS) and `tabulate`/`wcwidth` (Python).

## Draft README

```sh
npm install @hsworks/md-table
pip install hsworks-md-table
```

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
displayWidth('日本a'); // 5
```

```python
from hsworks.md_table import md_table, display_width
md_table(["Name", "Qty"], [["apple", 3], ["kiwi", 12]], align=["left", "right"])
```

## API

### JavaScript

```ts
export type Align = 'none' | 'left' | 'right' | 'center';
export type Cell = string | number | bigint | boolean | null | undefined;
export interface MdTableOptions { align?: readonly Align[]; }  // per column, default all 'none'
export function mdTable(header: readonly string[], rows: readonly (readonly Cell[])[], options?: MdTableOptions): string;
export function displayWidth(text: string): number;
```

### Python

```python
def md_table(header: Sequence[str], rows: Iterable[Sequence[Cell]], *, align: Sequence[str] | None = None) -> str: ...
def display_width(text: str) -> int: ...      # Cell = str | int | bool | None
```

The result has lines joined with `\n` and no trailing newline.

## Behaviour

1. Cell text: `str` as is; integers (JS: safe-integer numbers and bigints) in decimal; booleans `true`/`false`; `null`/`undefined`/`None` empty. Any other value (floats and non-integer numbers, objects) is a `TypeError`: convert it to a string first. Header cells must be strings.
2. Cell cleanup, in this order: (a) each `\r\n`, `\n` or `\r` becomes the five characters `<br>`; (b) each tab becomes one space; (c) every remaining code point in U+0000..U+001F and U+007F is removed; (d) leading and trailing ASCII spaces are removed; (e) escaping: every `|` becomes `\|`, and every `\` that is immediately followed by `|` in the text from step (d) becomes `\\` (so the input `a\|b` becomes `a\\\|b`). Other backslashes and Markdown characters are left alone.
3. Display width of a code point `c`: 0 if `c` is in the ZERO table below; else 2 if in the WIDE table; else 1. The width of a string is the sum over its code points (JS iterates code points, not UTF-16 units; lone surrogates count 1). Emoji ZWJ sequences and flags are the plain sum of their parts. The tables are normative; implementations must not call `unicodedata`, `Intl`, `wcwidth` or any platform data.
4. ZERO ranges (hex, inclusive): 0300-036F, 0483-0489, 0591-05BD, 05BF, 05C1-05C2, 05C4-05C5, 05C7, 0610-061A, 064B-065F, 0670, 06D6-06DC, 06DF-06E4, 06E7-06E8, 06EA-06ED, 0E31, 0E34-0E3A, 0E47-0E4E, 1AB0-1AFF, 1DC0-1DFF, 200B-200F, 2028-202E, 2060-2064, 20D0-20FF, 302A-302D, 3099-309A, FE00-FE0F, FE20-FE2F, FEFF, E0100-E01EF.
5. WIDE ranges (hex, inclusive): 1100-115F, 231A-231B, 2329-232A, 23E9-23EC, 23F0, 23F3, 25FD-25FE, 2614-2615, 2648-2653, 267F, 2693, 26A1, 26AA-26AB, 26BD-26BE, 26C4-26C5, 26CE, 26D4, 26EA, 26F2-26F3, 26F5, 26FA, 26FD, 2705, 270A-270B, 2728, 274C, 274E, 2753-2755, 2757, 2795-2797, 27B0, 27BF, 2B1B-2B1C, 2B50, 2B55, 2E80-303E, 3041-33FF, 3400-4DBF, 4E00-A4CF, A960-A97F, AC00-D7A3, F900-FAFF, FE10-FE19, FE30-FE6F, FF01-FF60, FFE0-FFE6, 1F300-1F64F, 1F680-1F6FF, 1F900-1F9FF, 20000-2FFFD, 30000-3FFFD. Lookup by binary search over the sorted, disjoint ranges (or any equivalent); lookup must be O(log n) per code point.
6. Columns: `n = header.length` (at least 1). `align` entries are `none`, `left`, `right` or `center`; missing entries mean `none`; more entries than columns is an error. A row shorter than `n` is padded with empty cells; a longer row is an error.
7. Column width `w` is the maximum display width of the cleaned header cell and every cleaned body cell in that column, and at least 3.
8. Padding `p = w - width(cell)`. `none` and `left`: the cell then `p` spaces. `right`: `p` spaces then the cell. `center`: `floor(p / 2)` spaces, the cell, then the remaining spaces (the extra space goes on the right). The header cell uses its column's alignment.
9. Separator cell of width `w`: `none` is `w` hyphens; `left` is `:` and `w - 1` hyphens; `right` is `w - 1` hyphens and `:`; `center` is `:`, `w - 2` hyphens and `:`.
10. Line format: `| ` + cells joined by ` | ` + ` |`. Output order: header line, separator line, then one line per row. No rows gives header and separator only.
11. `displayWidth(text)` is rule 3 applied to the raw text, without cleanup or escaping.
12. Total work is linear in the total number of characters plus rows times columns. Errors name the position, for example `mdTable: row 2 has 4 cells but the header has 3`.

## Errors

| Condition | JS | Python |
| --- | --- | --- |
| header not an array of strings, rows not an array of arrays, unsupported cell value (float, object), `align` not an array | `TypeError` | `TypeError` |
| empty header, row longer than the header, `align` longer than the header, unknown alignment name, non-safe integer number | `RangeError` | `ValueError` |

## Edge cases

Empty header (error). No rows. Empty strings and `null` cells. Cells with `|`, `\`, `\|`, `\\|`, `<`, `*`, newlines (`\n`, `\r\n`, `\r`), tabs and control characters. Leading and trailing spaces in cells (trimmed). Cells wider than the header and the reverse. Wide CJK, fullwidth Latin (`Ａ` is width 2), Hangul, emoji (`😀` width 2), combining marks (`e` plus U+0301 is width 1), ZWJ and variation selectors. Right-to-left text (width only; no reordering). 10k rows by 20 columns. A 100k-character cell. Lone surrogates in JS strings.

## Test vectors

Header `['Name','Qty']`, rows `[['apple',3],['kiwi',12]]`, no align:

```
| Name  | Qty |
| ----- | --- |
| apple | 3   |
| kiwi  | 12  |
```

Same with align `['left','right']`:

```
| Name  | Qty |
| :---- | --: |
| apple |   3 |
| kiwi  |  12 |
```

Header `['A']`, rows `[['x'],['abcd']]`, align `['center']`:

```
|  A   |
| :--: |
|  x   |
| abcd |
```

Header `['名前','n']`, rows `[['日本語','1']]`:

```
| 名前   | n   |
| ------ | --- |
| 日本語 | 1   |
```

Header `['h']`, rows `[['a|b']]`:

```
| h    |
| ---- |
| a\|b |
```

| Input | Result |
| --- | --- |
| header `['a','b']`, rows `[[null,'x']]` | lines `\| a   \| b   \|`, `\| --- \| --- \|`, `\|     \| x   \|` (shown with pipes escaped for this table) |
| header `['a','b']`, rows `[['x']]` | third line `\| x   \|     \|` |
| header `['a','b']`, no rows | two lines: `\| a   \| b   \|` and `\| --- \| --- \|` |
| cell `a<LF>b` (real line feed) | cell text `a<br>b` (width 6) |
| cell `a\|b` as 4 raw characters (a, backslash, pipe, b) | cell text `a\\\|b` (6 characters) |
| cell `  pad  ` | `pad` |
| cell with TAB between `a` and `b` | `a b` |
| `displayWidth('a日')` | 3 |
| `displayWidth('Ａ')`, `displayWidth('😀')`, `displayWidth('한')` | 2, 2, 2 |
| `displayWidth('é')`, `displayWidth('‍')` | 1, 0 |
| `displayWidth('ｱ')` (U+FF71) | 1 |
| `displayWidth('')` | 0 |
| cell `1.5` as a number | `TypeError` |
| row with 3 cells under a 2-column header | `RangeError` / `ValueError` |
| header `[]` | `RangeError` / `ValueError` |

## Language differences

None in output when the normative tables are used. In JS, `displayWidth` must iterate with `for...of` to see astral code points; Python iterates `str`. JS `bigint` cells have no Python counterpart (Python `int` covers both).

## Out of scope

Float formatting, automatic number alignment, column width limits or truncation, multi-line cells (only `<br>`), HTML tables, reading Markdown tables, terminal colour codes (ANSI sequences count as ordinary text), RTL reordering, grapheme-cluster segmentation, locale-specific ambiguous-width handling, GFM table nesting.
