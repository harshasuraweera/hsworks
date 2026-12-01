# hsworks-progress-bar

[![PyPI](https://img.shields.io/pypi/v/hsworks-progress-bar.svg)](https://pypi.org/project/hsworks-progress-bar/)
[![Python](https://img.shields.io/pypi/pyversions/hsworks-progress-bar.svg)](https://pypi.org/project/hsworks-progress-bar/)
[![CI](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml/badge.svg)](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml)
[![license](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

Dependency-free terminal progress bar with ETA: a pure renderer plus a small stateful wrapper with an injectable clock and writer.

Zero dependencies. Fully typed. Python 3.9+.

## Install

```sh
pip install hsworks-progress-bar
```

## Usage

```python
from hsworks.progress_bar import create_progress_bar, format_eta, render_bar

render_bar(current=50, total=100, started_at=0, now=10000, width=10)
# '█████░░░░░  50% 50/100 ETA 00:10'

format_eta(3661)  # '1:01:01'

out = []
bar = create_progress_bar(4, width=4, clock=lambda: 0, write=out.append)
bar.tick(2)  # out[0] == '██░░  50% 2/4 ETA --:--'
```

Each frame passed to `write` is a carriage return followed by the line; the frame that reaches `total` also ends with a newline. Rules shared by both languages:

- Integers only. `current` above `total` is clamped. Percent and bar cells use exact integer arithmetic; the ETA is `ceil(elapsed * (total - current) / (current * 1000))` computed exactly, and is `--:--` while `current` or the elapsed time is 0.
- Format template: tokens `:bar`, `:percent`, `:current`, `:total`, `:eta`, `:elapsed` are matched in that order at each `:`; substituted text is never rescanned and an unknown `:` is kept (`:percentage` gives the percent followed by `age`).
- `complete` and `incomplete` must each be exactly one code point.
- Time limits: `total` is at most `10**12`; times and counts must be at most `2**53 - 1` in magnitude in both languages.

## API

### `render_bar(*, current, total, started_at, now, width=20, complete="█", incomplete="░", format=":bar :percent :current/:total ETA :eta") -> str`

Pure renderer. All arguments are keyword-only; times are integer milliseconds. Raises `TypeError` for wrong types (`bool` and `float` count as wrong types) and `ValueError` for negative `current`, `total` outside 0..10**12, any integer beyond `2**53 - 1` in magnitude, `width` outside 1..1000, or `complete`/`incomplete` that is not one code point.

### `format_eta(seconds: int | None) -> str`

Returns `--:--` for `None`, `MM:SS` below 3600 seconds, otherwise `H:MM:SS` (hours unpadded and uncapped). Raises `TypeError` for non-ints and `ValueError` for negative or unsafe values.

### `create_progress_bar(total, *, width=20, complete="█", incomplete="░", format=..., clock=..., write=...) -> ProgressBar`

`clock` returns whole milliseconds (default `int(time.time() * 1000)`). `write` receives each frame; `None` disables output; the default writes to `sys.stderr` only when it is a TTY. The returned `ProgressBar` has:

- `tick(delta=1)`: same as `update(current + delta)`.
- `update(current)`: clamps to `total`, writes one frame, and marks the bar done when it reaches `total`. Does nothing once done (arguments are still validated).
- `render()`: returns the current line without writing.
- `current` and `done`: read-only properties.

A bar with `total` 0 is done immediately and writes nothing. Raises `TypeError` or `ValueError` on the same terms as `render_bar`, plus `TypeError` for a `clock` or `write` that is not callable.

## JavaScript

A JavaScript/TypeScript version with the same behaviour is available: `npm install @hsworks/progress-bar` ([source](https://github.com/harshasuraweera/hsworks/tree/main/packages/js/progress-bar)).

## License

MIT
