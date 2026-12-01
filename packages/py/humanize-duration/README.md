# hsworks-humanize-duration

[![PyPI](https://img.shields.io/pypi/v/hsworks-humanize-duration.svg)](https://pypi.org/project/hsworks-humanize-duration/)
[![CI](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml/badge.svg)](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml)
[![license](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

Format milliseconds as human-readable durations like "2h 5m".

Zero dependencies. Fully typed. Python 3.9+.

## Install

```sh
pip install hsworks-humanize-duration
```

## Usage

```python
from datetime import timedelta

from hsworks.humanize_duration import humanize_duration

humanize_duration(7500000)                        # '2h 5m'
humanize_duration(7500000, long=True)             # '2 hours, 5 minutes'
humanize_duration(36979200000, largest=2)         # '1y 2mo'
humanize_duration(59600, round=True)              # '1m'
humanize_duration(timedelta(hours=2, minutes=5))  # '2h 5m'
```

## API

### `humanize_duration(ms, *, largest=None, units=None, long=False, delimiter=None, round=False) -> str`

Formats a duration given in milliseconds (`int`, `float`) or as a `datetime.timedelta`. Units are `y` (365 days), `mo` (30 days), `w`, `d`, `h`, `m`, `s` and `ms`. Zero-valued units are skipped, `0` gives `'0s'` (`'0 seconds'` in long form), and negative durations get a leading `-`. Fractional milliseconds are allowed and truncated (or rounded with `round`).

By default the units `y` to `s` are used, and `ms` is added only when the duration is under one second (`500` gives `'500ms'`). Pass `units` to choose them explicitly, in any order. If the result would be empty, `0` is shown in the smallest allowed unit.

The absolute value of `ms` must not exceed 2**53 - 1 (about 285,000 years), so results are identical in the JS and Python versions.

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `largest` | `int` | `None` | Maximum number of non-zero units shown. Positive integer. |
| `units` | iterable of `str` | `y`..`s` | Units allowed in the output. |
| `long` | `bool` | `False` | Full names with singular/plural (`1 hour`, `2 hours`). |
| `delimiter` | `str` | `" "` short, `", "` long | Separator between units. |
| `round` | `bool` | `False` | Round the smallest shown unit (halves round up, carrying over) instead of truncating. |

Errors:

- `TypeError` if `ms` is not a number or `timedelta` (booleans are rejected), `units` is not an iterable of strings, `largest` is not an integer or `delimiter` is not a string.
- `ValueError` if `ms` is `nan`, infinite or larger than `2**53 - 1` in absolute value, a unit name is unknown, `units` is empty, or `largest` is less than 1.

## JavaScript

The same behaviour is available for JavaScript and TypeScript: `npm install @hsworks/humanize-duration` ([source](https://github.com/harshasuraweera/hsworks/tree/main/packages/js/humanize-duration)).

## License

MIT
