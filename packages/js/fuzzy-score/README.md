# @hsworks/fuzzy-score

[![npm](https://img.shields.io/npm/v/@hsworks/fuzzy-score.svg)](https://www.npmjs.com/package/@hsworks/fuzzy-score)
[![CI](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml/badge.svg)](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml)
[![license](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

Score and rank fuzzy (subsequence) matches in the style of fzf and VS Code quick-open.

Zero dependencies. ESM and CommonJS. Fully typed.

## Install

```sh
npm install @hsworks/fuzzy-score
```

## Usage

```ts
import { rank, score } from '@hsworks/fuzzy-score';

score('fb', 'foo-bar');   // { score: 53, positions: [0, 4] }
score('fb', 'xfoobar');   // { score: 23, positions: [1, 4] }
score('ab', 'ba');        // null (not a subsequence)
score('abc', 'ABC');      // matches: a lowercase query is case-insensitive
score('Abc', 'abc');      // null: an uppercase letter makes the query case-sensitive
score('', 'anything');    // { score: 0, positions: [] }

const files = ['src/index.ts', 'README.md', 'src/IndexParser.ts', 'docs/intro.md'];
rank('ind', files).map((r) => r.item);
// ['src/index.ts', 'src/IndexParser.ts', 'docs/intro.md']

const users = [{ name: 'Ada Lovelace' }, { name: 'Alan Turing' }];
rank('al', users, { key: 'name' }).map((r) => r.item.name);
// ['Alan Turing', 'Ada Lovelace']

rank('a', ['xa', 'a'], { limit: 1 }).map((r) => r.item); // ['a']
```

## API

### `score(query: string, candidate: string, options?: ScoreOptions): Match | null`

Returns `{ score, positions }` for the best alignment, or `null` if `query` is not a subsequence of `candidate`. An empty query returns `{ score: 0, positions: [] }`. `positions` are ascending code point indices into `candidate`.

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `caseSensitive` | `boolean` | smart case | `true` or `false` forces the mode. When omitted, matching is case-sensitive only if the query contains an uppercase letter. |

Errors:

- `TypeError` if `query` or `candidate` is not a string, `options` is not an object, or `caseSensitive` is not a boolean.
- `RangeError` if `query` is longer than 256 code points.

### `rank<T>(query: string, candidates: readonly T[], options?: RankOptions<T>): Ranked<T>[]`

Scores every candidate, drops non-matches and returns `{ item, score, positions, index }` entries sorted by score descending, then original `index` ascending.

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `caseSensitive` | `boolean` | smart case | As for `score`. |
| `limit` | `number` | none | Keep at most this many results (non-negative safe integer; `0` returns `[]`). |
| `key` | `(item: T) => string` or `string` | none | Text to match for non-string items: a function, or an own property name. |

Errors:

- `TypeError` if `query` is not a string, `candidates` is not an array, an item (or the value produced by `key`) is not a string, `key` is neither a function nor a string, or `caseSensitive` is not a boolean.
- `RangeError` if `limit` is not a non-negative safe integer, or `query` is longer than 256 code points.

## Scoring

Scores are integers, so both languages agree exactly. For each query character the alignment picks a candidate position, and the total is the sum of these terms.

- Match: +16 per matched character.
- Boundary bonus for the matched candidate character, first rule that applies: +16 at index 0; +12 when the previous character is a separator (space, `-`, `_`, `/`, `.`, `:`); +10 at a camelCase hump (the character is uppercase and the previous one is lowercase, judged on the original text).
- Consecutive: +8 when the match directly follows the previous matched character.
- Leading gap: -3 per skipped character before the first match, capped at -15.
- Inner gap: for a gap of `g >= 1` skipped characters between two matches, -(5 + (g - 1)). There is no trailing-gap penalty.

An optimal-alignment dynamic programming pass, O(query length x candidate length) in time and memory, selects the position set with the highest total. Ties are broken the same way in both languages: a consecutive step beats a gapped step, among gapped steps the latest previous match wins, and among final positions the earliest end wins. Scores can be negative for very sparse matches. A linear subsequence check runs first, so non-matches are rejected cheaply. To bound memory, the query is limited to 256 code points, so the alignment table never exceeds 256 times the candidate length.

Case folding uses the simple per-code-point lowercase (`toLowerCase()` in JS, `str.lower()` in Python) and compares the folded strings. Positions are code point indices, so astral characters such as emoji count as one.

## Python

The same behaviour is available for Python: `pip install hsworks-fuzzy-score` ([source](https://github.com/harshasuraweera/hsworks/tree/main/packages/py/fuzzy-score)). In Python, `positions` is a tuple and results are frozen dataclasses.

## License

MIT
