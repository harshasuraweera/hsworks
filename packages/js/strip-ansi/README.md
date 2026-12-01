# @hsworks/strip-ansi

[![npm](https://img.shields.io/npm/v/@hsworks/strip-ansi.svg)](https://www.npmjs.com/package/@hsworks/strip-ansi)
[![CI](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml/badge.svg)](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml)
[![license](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

Remove ANSI escape codes from terminal output.

Zero dependencies. ESM and CommonJS. Fully typed.

## Install

```sh
npm install @hsworks/strip-ansi
```

## Usage

```ts
import { stripAnsi, hasAnsi } from '@hsworks/strip-ansi';

stripAnsi('\u001b[31mError\u001b[0m: failed');                          // 'Error: failed'
stripAnsi('\u001b]8;;https://example.com\u0007docs\u001b]8;;\u0007');    // 'docs'
hasAnsi('\u001b[1mbold\u001b[22m');                                     // true
hasAnsi('plain');                                                       // false
```

## API

### `stripAnsi(text: string): string`

Returns `text` with all ANSI/VT escape sequences removed.

- CSI sequences, including colors, cursor movement, erase and private modes such as `ESC[?25l`, and the 8-bit form starting with ``.
- OSC sequences ended by BEL or `ESC \`. OSC 8 hyperlinks are removed and the visible link text is kept.
- Simple escapes such as `ESC c` and `ESC 7`, and escapes with intermediate bytes such as `ESC ( B`.

Ordinary text, newlines, tabs and Unicode are left untouched. Incomplete or malformed sequences (for example a trailing `ESC[31` or an OSC with no terminator) are left as they are. The scanner is hand-written and runs in linear time, so hostile input cannot cause catastrophic backtracking.

### `hasAnsi(text: string): boolean`

Returns `true` if `stripAnsi(text)` would change `text`.

Errors:

- `TypeError` if `text` is not a string (both functions).

## Python

A Python version with the same behaviour is available: `pip install hsworks-strip-ansi` ([source](https://github.com/harshasuraweera/hsworks/tree/main/packages/py/strip-ansi)).

## License

MIT
