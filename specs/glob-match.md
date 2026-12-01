# glob-match

Status: specified, not built. npm `@hsworks/glob-match`, PyPI `hsworks-glob-match`, import `hsworks.glob_match`.

## Purpose

Match path strings against glob patterns with a small, fully specified dialect, never touching the filesystem and never backtracking: matching runs in O(pattern length x path length) time, so hostile patterns and paths cannot cause ReDoS. It is an alternative to `picomatch`/`minimatch` (JS regex-based) and `fnmatch`/`pathlib.match` (Python, dialect differs across versions) with one dialect in both languages.

## Draft README

```sh
npm install @hsworks/glob-match
pip install hsworks-glob-match
```

```ts
import { globMatch, compileGlob } from '@hsworks/glob-match';
globMatch('**/*.{js,ts}', 'src/lib/a.ts');        // true
globMatch('*.js', '.hidden.js');                   // false
globMatch('*.js', '.hidden.js', { dot: true });    // true
globMatch('src/*.txt', 'src\\a.txt', { windowsPaths: true }); // true
const isTest = compileGlob('**/*.test.[jt]s');
isTest('a/b.test.ts'); // true
```

```python
from hsworks.glob_match import glob_match, compile_glob
glob_match("**/*.{js,ts}", "src/lib/a.ts")   # True
glob_match("src/*.txt", "src\\a.txt", windows_paths=True)   # True
```

## API

### JavaScript

```ts
export interface GlobOptions { dot?: boolean /* false */; nocase?: boolean /* false, ASCII only */; windowsPaths?: boolean /* false */; }
export function globMatch(pattern: string, path: string, options?: GlobOptions): boolean;
export function compileGlob(pattern: string, options?: GlobOptions): (path: string) => boolean;
```

### Python

```python
def glob_match(pattern: str, path: str, *, dot: bool = False, nocase: bool = False, windows_paths: bool = False) -> bool: ...
def compile_glob(pattern: str, *, dot: bool = False, nocase: bool = False, windows_paths: bool = False) -> Callable[[str], bool]: ...
```

## Behaviour

Matching is against the whole path string. The separator is `/` only. Characters are Unicode code points (JS must iterate with `for...of`, not UTF-16 units; a lone surrogate counts as one code point).

1. Literal: any character other than the specials below matches itself. `\` escapes the next character, making it literal (`\*`, `\?`, `\[`, `\{`, `\\`, `\,`). A trailing lone `\` is a `SyntaxError`.
2. `?` matches exactly one code point other than `/`.
3. `*` matches zero or more code points other than `/`.
4. `**` is a globstar only when the character before it in the pattern is the start of the pattern or `/`, and the character after it is the end of the pattern, `/`, or an alternative delimiter (`,` or `}` of a brace group). Otherwise `**` (and any longer run of `*`) behaves exactly like a single `*`. A globstar followed by `/` (the pair `**/`) matches zero or more complete segments, each segment being its text and its `/`. A globstar at the end matches zero or more segments, the last one possibly without a `/` (so `a/**` matches `a/`, `a/x`, `a/x/y`, but not `a`). A `**` directly after `{` or `,` is a plain `*`.
5. `[...]` matches one code point other than `/`. After `[` an optional `!` or `^` negates. A `]` first in the set (after the optional negation) is a literal member. Members are single characters, escapes (`\]`, `\-`), and ranges `x-y` compared by code point value; `-` first or last is literal. A range with `x > y` is a `SyntaxError`. There are no POSIX classes. A negated set still never matches `/`. A `[` with no closing `]` is a literal `[`.
6. `{a,b,...}`: alternation of one or more comma-separated alternatives, which may be empty and may contain any glob syntax including `/` and nested groups. A group is an alternation only if it has a matching `}` (counting nested unescaped braces, skipping escapes and well-formed `[...]` sets) and at least one top-level `,`. Otherwise the `{` is a literal and its content is parsed normally; if a matching `}` exists it is a literal `}`. An unmatched `{` is literal. A `,` outside an alternation is literal. `{1..3}` ranges are not supported (literal). Nesting deeper than 16 groups is a `RangeError`/`ValueError`.
7. Dotfiles (`dot: false`): a wildcard (`?`, `*`, a `[...]` set, a globstar) never consumes a `.` that is the first character of a path segment (position 0 or just after a `/`), and a plain `*` never matches the empty string at a segment start when the next path character is `.`. A literal `.` in the pattern matches such a dot normally. With `dot: true` both restrictions are lifted. `.` and `..` segments are not special.
8. `nocase`: ASCII letters only. A path character `c` matches a literal or set member `m` if `c == m` or the ASCII case-swap of `c` equals `m`. Pattern text is never rewritten (so `[Z-a]` stays an error-free range of code points 90..97).
9. `windowsPaths`: before matching, every `\` in the path (never in the pattern) becomes `/`. Patterns must use `/` as separator, because `\` in a pattern is always an escape. There is no drive-letter or UNC handling and no platform detection.
10. No path normalisation: no trimming, no `./` removal, no collapsing of `//`, and a trailing `/` matters. `a/*` matches `a/` because `*` can be empty. The empty pattern matches only the empty path.
11. Complexity: compile the pattern to an NFA (or equivalent) and simulate it with a set of states advanced one path code point at a time. Do not translate to a regular expression and do not expand braces into separate patterns. Pattern length above 1024 code points is a `RangeError`/`ValueError`. Paths have no limit.
12. `compileGlob` validates the pattern once and returns a reusable function that does not retain mutable state between calls.

## Errors

| Condition | JS | Python |
| --- | --- | --- |
| `pattern` or `path` not a string, options not an object, option of the wrong type | `TypeError` | `TypeError` |
| pattern over 1024 code points, brace nesting over 16 | `RangeError` | `ValueError` |
| trailing `\`, descending range | `SyntaxError` | `ValueError` |

Messages: `globMatch: <reason> at index <i> in "<pattern>"` where `i` counts code points (Python and JS identical). `compileGlob` and the Python names use the same text with their own function name.

## Edge cases

Empty pattern and empty path. Pattern of only `**`. `[` and `{` unterminated. `[]]`, `[!]]`, `[a-]`, `[-a]`. Nested braces `{a,{b,c}}`. Empty alternatives `{,a}`. Pattern `\\` against a path `\`. Astral characters against `?`. 100k-character path against `*a*a*a*a*a*b` and against 30 chained `{a,b}` groups (both must finish quickly, absolute bound of one second). Paths containing `\` without `windowsPaths`. NUL characters.

## Test vectors

| Pattern | Path | Options | Result |
| --- | --- | --- | --- |
| `*.js` | `a.js` | | true |
| `*.js` | `a/b.js` | | false |
| `**/*.js` | `a/b/c.js` | | true |
| `**/*.js` | `c.js` | | true |
| `a/**/b` | `a/b` | | true |
| `a/**/b` | `a/x/y/b` | | true |
| `a/**/b` | `a/xb` | | false |
| `a/**` | `a/x/y` | | true |
| `a/**` | `a` | | false |
| `a**` | `abc` | | true |
| `a**` | `a/c` | | false |
| `**` | `a/b` | | true |
| `?.txt` | `a.txt` | | true |
| `?.txt` | `ab.txt` | | false |
| `?` | `😀` | | true |
| `[abc].md` | `b.md` | | true |
| `[!abc].md` | `b.md` | | false |
| `[a-c]` | `d` | | false |
| `[]a]` | `]` | | true |
| `[a-` | `[a-` | | true |
| `{a,b}.js` | `b.js` | | true |
| `{a,b}.js` | `c.js` | | false |
| `x{,y}` | `x` | | true |
| `{a,{b,c}}d` | `cd` | | true |
| `{a}` | `{a}` | | true |
| `{a}` | `a` | | false |
| `{a,b` | `{a,b` | | true |
| `*.js` | `.a.js` | | false |
| `*.js` | `.a.js` | `dot` | true |
| `.*` | `.a` | | true |
| `**/x` | `.a/x` | | false |
| `**/x` | `.a/x` | `dot` | true |
| `.a/*` | `.a/x` | | true |
| `\*.js` | `*.js` | | true |
| `\*.js` | `a.js` | | false |
| `a/*.txt` | `a\b.txt` | `windowsPaths` | true |
| `a/*.txt` | `a\b.txt` | | false |
| `*.JS` | `a.js` | `nocase` | true |
| `a/*` | `a/` | | true |
| `` (empty) | `` | | true |
| `` (empty) | `a` | | false |
| `a\` | `a` | | `SyntaxError` / `ValueError` |
| `[z-a]` | `m` | | `SyntaxError` / `ValueError` |

## Language differences

None in results. JS must iterate code points, not `.length`; Python iterates `str` directly. Error index values count code points in both.

## Out of scope

Extglobs (`+(a|b)`, `!(x)`), leading `!` negation, brace numeric ranges, POSIX character classes, Unicode case folding, filesystem walking, multiple patterns in one call, path normalisation, Windows drive letters and UNC paths, `matchBase`-style options, returning capture groups.
