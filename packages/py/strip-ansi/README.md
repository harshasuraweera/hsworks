# hsworks-strip-ansi

[![PyPI](https://img.shields.io/pypi/v/hsworks-strip-ansi.svg)](https://pypi.org/project/hsworks-strip-ansi/)
[![Python](https://img.shields.io/pypi/pyversions/hsworks-strip-ansi.svg)](https://pypi.org/project/hsworks-strip-ansi/)
[![CI](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml/badge.svg)](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml)
[![license](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

Remove ANSI escape codes from terminal output.

Zero dependencies. Fully typed. Python 3.9+.

## Install

```sh
pip install hsworks-strip-ansi
```

## Usage

```python
from hsworks.strip_ansi import has_ansi, strip_ansi

strip_ansi("\x1b[31mError\x1b[0m: failed")                    # 'Error: failed'
strip_ansi("\x1b]8;;https://example.com\x07docs\x1b]8;;\x07")  # 'docs'
has_ansi("\x1b[1mbold\x1b[22m")                               # True
has_ansi("plain")                                             # False
```

## API

### `strip_ansi(text: str) -> str`

Returns `text` with all ANSI/VT escape sequences removed.

- CSI sequences, including colors, cursor movement, erase and private modes such as `ESC[?25l`, and the 8-bit form starting with `\u009b`.
- OSC sequences ended by BEL or `ESC \`. OSC 8 hyperlinks are removed and the visible link text is kept.
- Simple escapes such as `ESC c` and `ESC 7`, and escapes with intermediate bytes such as `ESC ( B`.

Ordinary text, newlines, tabs and Unicode are left untouched. Incomplete or malformed sequences (for example a trailing `ESC[31` or an OSC with no terminator) are left as they are. The scanner is hand-written and runs in linear time, so hostile input cannot cause catastrophic backtracking.

### `has_ansi(text: str) -> bool`

Returns `True` if `strip_ansi(text)` would change `text`.

Raises:

- `TypeError` if `text` is not a `str` (both functions).

## JavaScript

A JavaScript/TypeScript version with the same behaviour is available: `npm install @hsworks/strip-ansi` ([source](https://github.com/harshasuraweera/hsworks/tree/main/packages/js/strip-ansi)).

## License

MIT
