# @hsworks/reading-time

[![npm](https://img.shields.io/npm/v/@hsworks/reading-time.svg)](https://www.npmjs.com/package/@hsworks/reading-time)
[![CI](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml/badge.svg)](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml)
[![license](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

Estimate word count and reading time for text, with CJK support.

Zero dependencies. ESM and CommonJS. Fully typed.

## Install

```sh
npm install @hsworks/reading-time
```

## Usage

```ts
import { readingTime, wordCount } from '@hsworks/reading-time';

readingTime('word '.repeat(500));
// { words: 500, minutes: 2.5, ms: 150000, text: '3 min read' }

readingTime('word '.repeat(150), { wordsPerMinute: 100 }).text; // '2 min read'
readingTime('日本語'.repeat(250));  // { words: 750, minutes: 1.5, ms: 90000, text: '2 min read' }
readingTime('');                    // { words: 0, minutes: 0, ms: 0, text: '0 min read' }
wordCount("Don't panic: well-known fact"); // 4
```

## API

### `readingTime(text: string, options?: ReadingTimeOptions): ReadingTimeResult`

Returns `{ words, minutes, ms, text }`. `minutes` is an unrounded float, `ms` is `minutes * 60000` rounded half up, and `text` is `"N min read"` with N rounded up, at least 1 when the text has any word. Text without words (empty, whitespace or punctuation only) gives `"0 min read"`.

Non-CJK words are timed at `wordsPerMinute` and CJK characters at `cjkCharsPerMinute`; the two times are added.

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `wordsPerMinute` | `number` | `200` | Speed for non-CJK words. |
| `cjkCharsPerMinute` | `number` | `500` | Speed for CJK characters. |

### `wordCount(text: string): number`

Returns the number of words using the same rules as `readingTime`.

### What counts as a word

- A word is a run of Unicode letters and numbers (categories `L` and `N`, with combining marks `M` allowed after the first character). Inner apostrophes (`'`, `’`) and hyphens (`-`, `‐`) keep a word together: `don't` and `well-known` count once. Underscores and other symbols separate words.
- Each CJK ideograph, kana or hangul syllable counts as its own word. The ranges are explicit: Hiragana, Katakana (including extensions and halfwidth forms), CJK unified ideographs, extension A, compatibility ideographs and extensions B to H, and Hangul syllables (`U+AC00` to `U+D7A3`). The ranges are the same in the Python package. Halfwidth voiced sound marks (`U+FF9E`, `U+FF9F`) attach to the previous kana and add no word.
- HTML comments and tags (`<p>`, `</b>`, `<a href="...">`) are replaced by a space. A `<` not followed by a letter, such as `a < b`, is kept.
- A URL starting with `http://`, `https://` or `www.` counts as one word and runs to the next whitespace, `<` or `>`.
- Markdown syntax characters (`#`, `*`, backticks and so on) are not letters, so they add nothing. Fenced code block contents are counted as ordinary words. The library does not parse Markdown or HTML structure, so the text of `<script>` and `<style>` elements is also counted.
- Letter, number and mark classification follows each runtime's Unicode database version, so characters assigned in recent Unicode versions may be classified differently between runtimes.

Errors:

- `TypeError` if `text` is not a string, or a speed is not a number.
- `RangeError` if a speed is zero, negative, `NaN` or infinite, or so small that the estimate overflows.

## Python

The same behaviour is available for Python: `pip install hsworks-reading-time` ([source](https://github.com/harshasuraweera/hsworks/tree/main/packages/py/reading-time)). The Python function is `reading_time(text, *, words_per_minute=200, cjk_chars_per_minute=500)` and returns a frozen dataclass `ReadingTime`; invalid speed values raise `ValueError` instead of `RangeError`.

## License

MIT
