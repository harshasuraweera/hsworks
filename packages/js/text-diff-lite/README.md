# @hsworks/text-diff-lite

[![npm](https://img.shields.io/npm/v/@hsworks/text-diff-lite.svg)](https://www.npmjs.com/package/@hsworks/text-diff-lite)
[![CI](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml/badge.svg)](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml)
[![license](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

Line, word and character diffs and unified-diff output using the Myers algorithm.

Zero dependencies. ESM and CommonJS. Fully typed.

## Install

```sh
npm install @hsworks/text-diff-lite
```

## Usage

```ts
import { diffChars, diffLines, diffWords, formatUnified } from '@hsworks/text-diff-lite';

diffLines('a\nb\nc\n', 'a\nc\nd\n');
// [{ type: 'equal', value: 'a\n' }, { type: 'delete', value: 'b\n' },
//  { type: 'equal', value: 'c\n' }, { type: 'insert', value: 'd\n' }]

diffWords('the quick  fox', 'the slow fox');
// equal 'the ', delete 'quick  ', insert 'slow ', equal 'fox'

diffChars('a😀b', 'a😁b');
// equal 'a', delete '😀', insert '😁', equal 'b'

formatUnified('a\nb\nc\n', 'a\nB\nc', { fromFile: 'old.txt', toFile: 'new.txt' });
// '--- old.txt\n+++ new.txt\n@@ -1,3 +1,3 @@\n a\n-b\n-c\n+B\n+c\n\\ No newline at end of file\n'
```

## API

### `diffLines(a: string, b: string, options?: DiffOptions): DiffPart[]`

### `diffWords(a: string, b: string, options?: DiffOptions): DiffPart[]`

### `diffChars(a: string, b: string): DiffPart[]`

Each returns an array of `{ type: 'equal' | 'insert' | 'delete', value: string }`. `diffChars` takes no options.

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `ignoreCase` | `boolean` | `false` | Compare case-insensitively. |
| `ignoreWhitespace` | `boolean` | `false` | Compare with whitespace collapsed. |

### `formatUnified(a: string, b: string, options?: UnifiedOptions): string`

Returns a unified diff of the lines of `a` and `b`, or `''` when they are equal. Accepts `ignoreCase` and `ignoreWhitespace` plus:

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `context` | `number` | `3` | Unchanged lines around each change. |
| `fromFile` | `string` | none | Name in the `---` header. |
| `toFile` | `string` | none | Name in the `+++` header. |

Errors:

- `TypeError` if `a` or `b` is not a string, `options` is not an object, or an option has the wrong type (`null` is rejected; use `undefined` for "not provided").
- `RangeError` if `context` is not a non-negative safe integer.

## Behaviour

- Every function returns merged parts: adjacent parts of the same type are joined, and inside a change all deletions come before the insertions. The edit script is minimal (Myers), with ties resolved identically in the JavaScript and Python versions.
- Lines keep their line endings. Only `\n` ends a line, so `\r\n` stays attached to its line and a lone `\r` does not split. A missing final newline makes the last line differ from the same line with a newline.
- Words are runs of non-whitespace and runs of whitespace. Whitespace is the fixed set U+0009-U+000D, U+0020, U+0085, U+00A0, U+1680, U+2000-U+200A, U+2028, U+2029, U+202F, U+205F and U+3000.
- Characters are Unicode code points, so surrogate pairs are never split.
- Invariant: joining `equal` and `delete` values reproduces `a`, and joining `equal` and `insert` values reproduces `b`. With `ignoreCase` or `ignoreWhitespace`, equal parts carry the text of `b` (the new text), so the first half holds only up to the ignored differences.
- `ignoreWhitespace` on lines collapses each whitespace run to one space and trims the line, including its line ending, before comparing. On words, every whitespace token compares equal to every other. `ignoreCase` compares lowercased text.
- Unified output follows GNU diff: a one-line range is written `-l` instead of `-l,1`, an empty range uses the preceding line number (`-0,0`), equal input returns an empty string, and `--- name` and `+++ name` headers appear when either file name is given (the other defaults to `a` or `b`). Lines without a final newline are followed by `\ No newline at end of file`.
- Performance: trimming the common prefix and suffix keeps inputs with few differences fast, such as 10k lines. The worst case is O((N+M)D) time for edit distance D, and memory is O(N+M) because the linear-space variant of Myers (middle snake, divide and conquer) is used. Tokens that occur on only one side are removed before the search, so completely different inputs are handled in linear time.

## Python

A Python version with the same behaviour is available: `pip install hsworks-text-diff-lite` ([source](https://github.com/harshasuraweera/hsworks/tree/main/packages/py/text-diff-lite)). It uses snake_case names and returns `Change` dataclasses.

## License

MIT
