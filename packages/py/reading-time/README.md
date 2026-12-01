# hsworks-reading-time

[![PyPI](https://img.shields.io/pypi/v/hsworks-reading-time.svg)](https://pypi.org/project/hsworks-reading-time/)
[![Python](https://img.shields.io/pypi/pyversions/hsworks-reading-time.svg)](https://pypi.org/project/hsworks-reading-time/)
[![CI](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml/badge.svg)](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml)
[![license](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

Estimate word count and reading time for text, with CJK support.

Zero dependencies. Fully typed. Python 3.9+.

## Install

```sh
pip install hsworks-reading-time
```

## Usage

```python
from hsworks.reading_time import reading_time, word_count

reading_time("word " * 500)
# ReadingTime(words=500, minutes=2.5, ms=150000, text='3 min read')

reading_time("word " * 150, words_per_minute=100).text  # '2 min read'
reading_time("日本語" * 250)  # ReadingTime(words=750, minutes=1.5, ms=90000, text='2 min read')
reading_time("")              # ReadingTime(words=0, minutes=0.0, ms=0, text='0 min read')
word_count("Don't panic: well-known fact")  # 4
```

## API

### `reading_time(text: str, *, words_per_minute: float = 200, cjk_chars_per_minute: float = 500) -> ReadingTime`

Returns a frozen dataclass `ReadingTime(words, minutes, ms, text)`. `minutes` is an unrounded float, `ms` is `minutes * 60000` rounded half up, and `text` is `"N min read"` with N rounded up, at least 1 when the text has any word. Text without words (empty, whitespace or punctuation only) gives `"0 min read"`.

Non-CJK words are timed at `words_per_minute` and CJK characters at `cjk_chars_per_minute`; the two times are added.

### `word_count(text: str) -> int`

Returns the number of words using the same rules as `reading_time`.

### What counts as a word

- A word is a run of Unicode letters and numbers (categories `L` and `N`, with combining marks `M` allowed after the first character). Inner apostrophes (`'`, `’`) and hyphens (`-`, `‐`) keep a word together: `don't` and `well-known` count once. Underscores and other symbols separate words.
- Each CJK ideograph, kana or hangul syllable counts as its own word. The ranges are explicit: Hiragana, Katakana (including extensions and halfwidth forms), CJK unified ideographs, extension A, compatibility ideographs and extensions B to H, and Hangul syllables (`U+AC00` to `U+D7A3`). The ranges are the same in the JavaScript package. Halfwidth voiced sound marks (`U+FF9E`, `U+FF9F`) attach to the previous kana and add no word.
- HTML comments and tags (`<p>`, `</b>`, `<a href="...">`) are replaced by a space. A `<` not followed by a letter, such as `a < b`, is kept.
- A URL starting with `http://`, `https://` or `www.` counts as one word and runs to the next whitespace, `<` or `>`.
- Markdown syntax characters (`#`, `*`, backticks and so on) are not letters, so they add nothing. Fenced code block contents are counted as ordinary words. The library does not parse Markdown or HTML structure, so the text of `<script>` and `<style>` elements is also counted.
- Letter, number and mark classification follows each runtime's Unicode database version, so characters assigned in recent Unicode versions may be classified differently between runtimes.

Errors:

- `TypeError` if `text` is not a `str`, or a speed is not a number (`bool` is rejected).
- `ValueError` if a speed is zero, negative, `nan` or infinite, too large to convert to a float, or so small that the estimate overflows.

## JavaScript

A JavaScript/TypeScript version with the same behaviour is available: `npm install @hsworks/reading-time` ([source](https://github.com/harshasuraweera/hsworks/tree/main/packages/js/reading-time)). The JavaScript function is `readingTime(text, { wordsPerMinute, cjkCharsPerMinute })` and invalid speed values raise `RangeError` instead of `ValueError`.

## License

MIT
