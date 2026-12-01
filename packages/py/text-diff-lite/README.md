# hsworks-text-diff-lite

[![PyPI](https://img.shields.io/pypi/v/hsworks-text-diff-lite.svg)](https://pypi.org/project/hsworks-text-diff-lite/)
[![Python](https://img.shields.io/pypi/pyversions/hsworks-text-diff-lite.svg)](https://pypi.org/project/hsworks-text-diff-lite/)
[![CI](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml/badge.svg)](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml)
[![license](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

Line, word and character diffs and unified-diff output using the Myers algorithm.

Zero dependencies. Fully typed. Python 3.9+.

## Install

```sh
pip install hsworks-text-diff-lite
```

## Usage

```python
from hsworks.text_diff_lite import diff_chars, diff_lines, diff_words, format_unified

diff_lines("a\nb\nc\n", "a\nc\nd\n")
# [Change('equal', 'a\n'), Change('delete', 'b\n'), Change('equal', 'c\n'), Change('insert', 'd\n')]

diff_words("the quick  fox", "the slow fox")
# equal 'the ', delete 'quick  ', insert 'slow ', equal 'fox'

diff_chars("a😀b", "a😁b")
# equal 'a', delete '😀', insert '😁', equal 'b'

format_unified("a\nb\nc\n", "a\nB\nc", from_file="old.txt", to_file="new.txt")
# '--- old.txt\n+++ new.txt\n@@ -1,3 +1,3 @@\n a\n-b\n-c\n+B\n+c\n\\ No newline at end of file\n'
```

## API

### `Change(type: str, value: str)`

Frozen dataclass. `type` is `'equal'`, `'insert'` or `'delete'`.

### `diff_lines(a, b, *, ignore_case=False, ignore_whitespace=False) -> list[Change]`

### `diff_words(a, b, *, ignore_case=False, ignore_whitespace=False) -> list[Change]`

### `diff_chars(a, b) -> list[Change]`

`diff_chars` takes no options.

### `format_unified(a, b, *, context=3, from_file=None, to_file=None, ignore_case=False, ignore_whitespace=False) -> str`

Returns a unified diff of the lines of `a` and `b`, or `''` when they are equal.

Errors:

- `TypeError` if `a` or `b` is not a `str`, an option is not a `bool`, `context` is not an `int` (booleans are rejected), or a file name is not a `str`.
- `ValueError` if `context` is negative or larger than `2**53 - 1`.

## Behaviour

- Every function returns merged parts: adjacent parts of the same type are joined, and inside a change all deletions come before the insertions. The edit script is minimal (Myers), with ties resolved identically in the JavaScript and Python versions.
- Lines keep their line endings. Only `\n` ends a line, so `\r\n` stays attached to its line and a lone `\r` does not split. A missing final newline makes the last line differ from the same line with a newline.
- Words are runs of non-whitespace and runs of whitespace. Whitespace is the fixed set U+0009-U+000D, U+0020, U+0085, U+00A0, U+1680, U+2000-U+200A, U+2028, U+2029, U+202F, U+205F and U+3000.
- Characters are Unicode code points, so surrogate pairs are never split.
- Invariant: joining `equal` and `delete` values reproduces `a`, and joining `equal` and `insert` values reproduces `b`. With `ignore_case` or `ignore_whitespace`, equal parts carry the text of `b` (the new text), so the first half holds only up to the ignored differences.
- `ignore_whitespace` on lines collapses each whitespace run to one space and trims the line, including its line ending, before comparing. On words, every whitespace token compares equal to every other. `ignore_case` compares lowercased text.
- Unified output follows GNU diff: a one-line range is written `-l` instead of `-l,1`, an empty range uses the preceding line number (`-0,0`), equal input returns an empty string, and `--- name` and `+++ name` headers appear when either file name is given (the other defaults to `a` or `b`). Lines without a final newline are followed by `\ No newline at end of file`.
- Performance: trimming the common prefix and suffix keeps inputs with few differences fast, such as 10k lines. The worst case is O((N+M)D) time for edit distance D, and memory is O(N+M) because the linear-space variant of Myers (middle snake, divide and conquer) is used. Tokens that occur on only one side are removed before the search, so completely different inputs are handled in linear time.

## JavaScript

A JavaScript version with the same behaviour is available: `npm install @hsworks/text-diff-lite` ([source](https://github.com/harshasuraweera/hsworks/tree/main/packages/js/text-diff-lite)). It uses camelCase names and returns plain objects.

## License

MIT
