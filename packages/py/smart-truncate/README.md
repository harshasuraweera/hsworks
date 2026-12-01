# hsworks-smart-truncate

[![PyPI](https://img.shields.io/pypi/v/hsworks-smart-truncate.svg)](https://pypi.org/project/hsworks-smart-truncate/)
[![Python](https://img.shields.io/pypi/pyversions/hsworks-smart-truncate.svg)](https://pypi.org/project/hsworks-smart-truncate/)
[![CI](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml/badge.svg)](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml)
[![license](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

Truncate text at word boundaries with a configurable ellipsis.

Zero dependencies. Fully typed. Python 3.9+.

## Install

```sh
pip install hsworks-smart-truncate
```

## Usage

```python
from hsworks.smart_truncate import truncate

truncate("The quick brown fox jumps", 15)                              # "The quick…"
truncate("The quick brown fox", 12, ellipsis="...")                    # "The quick..."
truncate("The quick brown fox", 9, position="start")                   # "…fox"
truncate("The quick brown fox jumps over", 20, position="middle")      # "The quick…over"
truncate("The quick brown", 12, word_boundary=False)                   # "The quick b…"
```

## API

### `truncate(text: str, max_length: int, *, ellipsis: str = "…", position: str = "end", word_boundary: bool = True) -> str`

Shortens `text` to at most `max_length` code points, ellipsis included.

Length is counted in Unicode code points, and the ellipsis counts towards the limit, so the result never exceeds the maximum. Text that already fits is returned unchanged.

With word boundaries enabled, the cut falls on the last whitespace that fits. Trailing whitespace and punctuation (`, . ; : ! ? - – — … / ( ) [ ] { } " ' « » “ ” ‘ ’` and CJK equivalents) are dropped before the ellipsis. If no boundary fits, the text is hard-cut. For `middle`, the head gets the extra code point when the budget is odd, and each side is cut at its own word boundary. If the ellipsis is longer than the maximum, the ellipsis truncated to the maximum is returned.

| Parameter | Type | Default | Description |
| --- | --- | --- | --- |
| `ellipsis` | `str` | `"…"` | Marker inserted where text was removed. May be empty. |
| `position` | `str` | `"end"` | `"end"`, `"start"` or `"middle"`: which part of the text is removed. |
| `word_boundary` | `bool` | `True` | Cut at whitespace instead of mid-word when possible. |

Raises:

- `TypeError` if `text` or `ellipsis` is not a string.
- `ValueError` if `max_length` is not a non-negative integer (booleans are rejected) or `position` is not one of the allowed values.

## JavaScript

A JavaScript/TypeScript version with the same behaviour is available: `npm install @hsworks/smart-truncate` ([source](https://github.com/harshasuraweera/hsworks/tree/main/packages/js/smart-truncate)).

## License

MIT
