# hsworks-glob-match

[![PyPI](https://img.shields.io/pypi/v/hsworks-glob-match.svg)](https://pypi.org/project/hsworks-glob-match/)
[![Python](https://img.shields.io/pypi/pyversions/hsworks-glob-match.svg)](https://pypi.org/project/hsworks-glob-match/)
[![CI](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml/badge.svg)](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml)
[![license](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

Match paths against glob patterns with one small dialect, in linear time, without touching the filesystem.

Zero dependencies. Fully typed. Python 3.9+. No regular expressions, no backtracking.

## Install

```sh
pip install hsworks-glob-match
```

## Usage

```python
from hsworks.glob_match import compile_glob, glob_match

glob_match("**/*.{js,ts}", "src/lib/a.ts")                        # True
glob_match("*.js", ".hidden.js")                                   # False
glob_match("*.js", ".hidden.js", dot=True)                         # True
glob_match("src/*.txt", "src\\a.txt", windows_paths=True)          # True
glob_match("*.JS", "app.js", nocase=True)                          # True
glob_match("src/**", "src/a/b.txt")                                # True
glob_match("src/**", "src")                                        # False
glob_match("file-[0-9].txt", "file-7.txt")                         # True
glob_match("\\*.js", "*.js")                                       # True

is_test = compile_glob("**/*.test.[jt]s")
is_test("a/b.test.ts")   # True
is_test("a/b.test.css")  # False
is_test("b.test.js")     # True

glob_match("[z-a]", "m")  # raises ValueError
```

## API

### `glob_match(pattern: str, path: str, *, dot=False, nocase=False, windows_paths=False) -> bool`

Returns `true` when the whole `path` matches `pattern`. Compiles the pattern on every call; use `compile_glob` when matching many paths.

### `compile_glob(pattern: str, *, dot=False, nocase=False, windows_paths=False) -> Callable[[str], bool]`

Validates `pattern` once and returns a reusable matcher. The matcher keeps no state between calls.

### Keyword options

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `dot` | `bool` | `false` | Let `?`, `*`, sets and globstars match a `.` at the start of a path segment. Also lets `*` match the empty string before such a dot. A literal `.` in the pattern always matches. |
| `nocase` | `bool` | `false` | Case-insensitive for ASCII letters only. Pattern text is never rewritten, so `[Z-a]` stays the code point range 90..97. |
| `windows_paths` | `bool` | `false` | Replace every `\` in the path (never in the pattern) with `/` before matching. There is no drive letter or UNC handling. |

Options are keyword-only and must be real `bool` values.

### Errors

| Condition | Error |
| --- | --- |
| `pattern` or `path` is not a `str`, or an option is not a `bool` | `TypeError` |
| Pattern longer than 1024 code points, or braces nested deeper than 16 | `ValueError` |
| Trailing `\`, or a descending range such as `[z-a]` | `ValueError` |

Messages have the form `glob_match: <reason> at index <i> in "<pattern>"`, where `i` counts code points. `compile_glob` uses its own name. Paths have no length limit.

### Syntax

Matching is against the whole path string. `/` is the only separator. Characters are Unicode code points, and a lone surrogate counts as one.

| Syntax | Meaning |
| --- | --- |
| `?` | One code point other than `/`. |
| `*` | Zero or more code points other than `/`. |
| `**` | A globstar when it is a whole segment (see below). Anywhere else, `**` and longer runs of `*` behave like one `*`. |
| `[abc]`, `[a-z]` | One code point from the set, never `/`. `!` or `^` after `[` negates. A `]` first in the set is a member. `-` first or last is literal. Ranges compare code points; a descending range is an error. No POSIX classes. A `[` without a closing `]` is literal. |
| `{a,b}` | Alternation. Alternatives may be empty, contain `/`, and nest up to 16 deep. A group without a closing `}` or without a top-level `,` is literal text, as is `{1..3}`. |
| `\x` | Makes the next character literal. A trailing lone `\` is an error. |

A globstar is `**` at the start of the pattern or right after `/`, followed by the end of the pattern, `/` or the end of a brace alternative. `**/` matches zero or more complete segments. A trailing `**` matches zero or more segments, the last one possibly without a trailing `/`, so `a/**` matches `a/`, `a/x` and `a/x/y` but not `a`. Right after `{` or `,`, `**` is a plain `*`.

Matching never normalises the path: there is no trimming, no `./` removal, and `//` is not collapsed. `a/*` matches `a/` because `*` may be empty. The empty pattern matches only the empty path.

The matcher compiles the pattern to an NFA and advances a set of states one code point at a time, so the cost is O(pattern length x path length). It never builds a regular expression and cannot backtrack catastrophically.


## JavaScript

A JavaScript/TypeScript version with the same behaviour is available: `npm install @hsworks/glob-match` ([source](https://github.com/harshasuraweera/hsworks/tree/main/packages/js/glob-match)).

## License

MIT
