# hsworks-fuzzy-score

[![PyPI](https://img.shields.io/pypi/v/hsworks-fuzzy-score.svg)](https://pypi.org/project/hsworks-fuzzy-score/)
[![Python](https://img.shields.io/pypi/pyversions/hsworks-fuzzy-score.svg)](https://pypi.org/project/hsworks-fuzzy-score/)
[![CI](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml/badge.svg)](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml)
[![license](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

Score and rank fuzzy (subsequence) matches in the style of fzf and VS Code quick-open.

Zero dependencies. Fully typed. Python 3.9+.

## Install

```sh
pip install hsworks-fuzzy-score
```

## Usage

```python
from hsworks.fuzzy_score import rank, score

score("fb", "foo-bar")    # Match(score=53, positions=(0, 4))
score("fb", "xfoobar")    # Match(score=23, positions=(1, 4))
score("ab", "ba")         # None (not a subsequence)
score("abc", "ABC")       # matches: a lowercase query is case-insensitive
score("Abc", "abc")       # None: an uppercase letter makes the query case-sensitive
score("", "anything")     # Match(score=0, positions=())

files = ["src/index.ts", "README.md", "src/IndexParser.ts", "docs/intro.md"]
[r.item for r in rank("ind", files)]
# ['src/index.ts', 'src/IndexParser.ts', 'docs/intro.md']

users = [{"name": "Ada Lovelace"}, {"name": "Alan Turing"}]
[r.item["name"] for r in rank("al", users, key="name")]
# ['Alan Turing', 'Ada Lovelace']

[r.item for r in rank("a", ["xa", "a"], limit=1)]  # ['a']
```

## API

### `score(query: str, candidate: str, *, case_sensitive: bool | None = None) -> Match | None`

Returns `Match(score, positions)` for the best alignment, or `None` if `query` is not a subsequence of `candidate`. An empty query returns `Match(0, ())`. `positions` is a tuple of ascending code point indices into `candidate`. `Match` is a frozen dataclass.

`case_sensitive=None` uses smart case: matching is case-sensitive only if the query contains an uppercase letter. `True` or `False` forces the mode.

Raises:

- `TypeError` if `query` or `candidate` is not a `str`, or `case_sensitive` is not a `bool` or `None`.
- `ValueError` if `query` is longer than 256 code points.

### `rank(query, candidates, *, case_sensitive=None, limit=None, key=None) -> list[Ranked]`

Scores every candidate, drops non-matches and returns `Ranked(item, score, positions, index)` frozen dataclasses sorted by score descending, then original `index` ascending. `candidates` may be any iterable except a `str`.

- `limit`: keep at most this many results (non-negative integer; `0` returns `[]`).
- `key`: for non-string items, a callable returning the text to match, or a name looked up as a mapping key (for `Mapping` items) or, for other objects, as an instance attribute only (from `__dict__`, or a set `__slots__` entry). Inherited attributes, class attributes and properties are not read, and a missing name raises `TypeError`.

Raises:

- `TypeError` if `query` is not a `str`, `candidates` is not an iterable (or is a `str`), an item (or the value produced by `key`) is not a `str`, `key` is neither callable nor a `str`, or `case_sensitive` is not a `bool` or `None`.
- `ValueError` if `query` is longer than 256 code points, or `limit` is not an integer between 0 and `2**53 - 1` (`bool` is rejected).

## Scoring

Scores are integers, so both languages agree exactly. For each query character the alignment picks a candidate position, and the total is the sum of these terms.

- Match: +16 per matched character.
- Boundary bonus for the matched candidate character, first rule that applies: +16 at index 0; +12 when the previous character is a separator (space, `-`, `_`, `/`, `.`, `:`); +10 at a camelCase hump (the character is uppercase and the previous one is lowercase, judged on the original text).
- Consecutive: +8 when the match directly follows the previous matched character.
- Leading gap: -3 per skipped character before the first match, capped at -15.
- Inner gap: for a gap of `g >= 1` skipped characters between two matches, -(5 + (g - 1)). There is no trailing-gap penalty.

An optimal-alignment dynamic programming pass, O(query length x candidate length) in time and memory, selects the position set with the highest total. Ties are broken the same way in both languages: a consecutive step beats a gapped step, among gapped steps the latest previous match wins, and among final positions the earliest end wins. Scores can be negative for very sparse matches. A linear subsequence check runs first, so non-matches are rejected cheaply. To bound memory, the query is limited to 256 code points, so the alignment table never exceeds 256 times the candidate length.

Case folding uses the simple per-code-point lowercase (`str.lower()` in Python, `toLowerCase()` in JS) and compares the folded strings. Positions are code point indices, so astral characters such as emoji count as one.

## JavaScript

A JavaScript/TypeScript version with the same behaviour is available: `npm install @hsworks/fuzzy-score` ([source](https://github.com/harshasuraweera/hsworks/tree/main/packages/js/fuzzy-score)). In JavaScript, `positions` is an array, and `rank` takes `caseSensitive`, `limit` and `key` in an options object.

## License

MIT
