# @hsworks/glob-match

[![npm](https://img.shields.io/npm/v/@hsworks/glob-match.svg)](https://www.npmjs.com/package/@hsworks/glob-match)
[![CI](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml/badge.svg)](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml)
[![license](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

Match paths against glob patterns with one small dialect, in linear time, without touching the filesystem.

Zero dependencies. ESM and CommonJS. Fully typed. No regular expressions, no backtracking.

## Install

```sh
npm install @hsworks/glob-match
```

## Usage

```ts
import { globMatch, compileGlob } from '@hsworks/glob-match';

globMatch('**/*.{js,ts}', 'src/lib/a.ts');                        // true
globMatch('*.js', '.hidden.js');                                   // false
globMatch('*.js', '.hidden.js', { dot: true });                    // true
globMatch('src/*.txt', 'src\\a.txt', { windowsPaths: true });      // true
globMatch('*.JS', 'app.js', { nocase: true });                     // true
globMatch('src/**', 'src/a/b.txt');                                // true
globMatch('src/**', 'src');                                        // false
globMatch('file-[0-9].txt', 'file-7.txt');                         // true
globMatch('\\*.js', '*.js');                                       // true

const isTest = compileGlob('**/*.test.[jt]s');
isTest('a/b.test.ts');  // true
isTest('a/b.test.css'); // false
isTest('b.test.js');    // true

globMatch('[z-a]', 'm'); // throws SyntaxError
```

## API

### `globMatch(pattern: string, path: string, options?: GlobOptions): boolean`

Returns `true` when the whole `path` matches `pattern`. Compiles the pattern on every call; use `compileGlob` when matching many paths.

### `compileGlob(pattern: string, options?: GlobOptions): (path: string) => boolean`

Validates `pattern` once and returns a reusable matcher. The matcher keeps no state between calls.

### `GlobOptions`

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `dot` | `boolean` | `false` | Let `?`, `*`, sets and globstars match a `.` at the start of a path segment. Also lets `*` match the empty string before such a dot. A literal `.` in the pattern always matches. |
| `nocase` | `boolean` | `false` | Case-insensitive for ASCII letters only. Pattern text is never rewritten, so `[Z-a]` stays the code point range 90..97. |
| `windowsPaths` | `boolean` | `false` | Replace every `\` in the path (never in the pattern) with `/` before matching. There is no drive letter or UNC handling. |

Options are read from own properties only. `undefined` means "not provided".

### Errors

| Condition | Error |
| --- | --- |
| `pattern` or `path` is not a string, `options` is not an object, or an option is not a boolean | `TypeError` |
| Pattern longer than 1024 code points, or braces nested deeper than 16 | `RangeError` |
| Trailing `\`, or a descending range such as `[z-a]` | `SyntaxError` |

Messages have the form `globMatch: <reason> at index <i> in "<pattern>"`, where `i` counts code points. `compileGlob` uses its own name. Paths have no length limit.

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


## Python

A Python version with the same behaviour is available: `pip install hsworks-glob-match` ([source](https://github.com/harshasuraweera/hsworks/tree/main/packages/py/glob-match)).

## License

MIT
