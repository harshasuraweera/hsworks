# hsworks-tiny-logger

[![PyPI](https://img.shields.io/pypi/v/hsworks-tiny-logger.svg)](https://pypi.org/project/hsworks-tiny-logger/)
[![Python](https://img.shields.io/pypi/pyversions/hsworks-tiny-logger.svg)](https://pypi.org/project/hsworks-tiny-logger/)
[![CI](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml/badge.svg)](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml)
[![license](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

Leveled, structured logger with JSON and pretty output.

Zero dependencies. Fully typed. Python 3.9+.

## Install

```sh
pip install hsworks-tiny-logger
```

## Usage

```python
from hsworks.tiny_logger import create_logger

lines: list[str] = []
log = create_logger(
    name="app",
    fields={"v": 1},
    clock=lambda: 1700000000000,
    write=lines.append,
)
log.info("hi", {"user": "ann"})
# lines[0] == '{"time":"2023-11-14T22:13:20.000Z","level":"info","name":"app","msg":"hi","v":1,"user":"ann"}'

log.child({"req": 7}).warn("slow")
# lines[1] == '{"time":"2023-11-14T22:13:20.000Z","level":"warn","name":"app","msg":"slow","v":1,"req":7}'

pretty_lines: list[str] = []
create_logger(
    format="pretty",
    clock=lambda: 1700000000000,
    write=pretty_lines.append,
).error("boom", {"code": 5})
# pretty_lines[0] == "22:13:20.000 ERROR boom code=5"
```

## API

### `create_logger(*, level="info", format="json", name=None, fields=None, redact=(), clock=None, write=None) -> Logger`

Creates an immutable leveled, structured `Logger`.

| Parameter | Type | Default | Description |
| --- | --- | --- | --- |
| `level` | `str` | `"info"` | Minimum level to emit (`"trace"`, `"debug"`, `"info"`, `"warn"`, `"error"`, `"fatal"`, or `"silent"`). |
| `format` | `str` | `"json"` | Output line format (`"json"` or `"pretty"`). |
| `name` | `str \| None` | `None` | Optional logger name included in every emitted line. |
| `fields` | `Mapping[str, object] \| None` | `None` | Base fields attached to every log entry. |
| `redact` | `Sequence[str]` | `()` | Top-level field keys (case-sensitive) masked as `"[REDACTED]"`. |
| `clock` | `Callable[[], float] \| None` | `None` | Returns epoch milliseconds in `[0, 253402300799999]`. Defaults to `int(time.time() * 1000)`. |
| `write` | `Callable[[str], None] \| None` | `None` | Receives one formatted line without a trailing newline. Defaults to writing `line + "\n"` to `sys.stdout`. |

### `Logger`

- `trace(msg, fields=None)` (and `debug`, `info`, `warn`, `error`, `fatal` likewise) — emits a log entry if the level meets the configured threshold. Disabled calls do not read `clock`, invoke `write`, or inspect field values.
- `child(fields)` — returns a new immutable `Logger` inheriting all options with `fields` merged onto the parent's base fields.
- `is_level_enabled(level) -> bool` — returns `True` iff `level` meets the configured threshold.

### Behaviour notes

- Levels and numbers: `trace` (10), `debug` (20), `info` (30), `warn` (40), `error` (50), `fatal` (60), `silent` (70).
- Reserved keys (`time`, `level`, `name`, `msg`) in `fields` are dropped. Later values override earlier ones while keeping the earlier key position.
- `BaseException` values encode as `{"name":...,"message":...}` using `type(e).__name__` and `str(e)`. Nesting deeper than 8 levels becomes `"[MaxDepth]"`.
- Non-finite floats (`nan`, `inf`, `-inf`) encode as `null`. Unsupported Python objects are encoded with `str(value)` as a JSON string.
- Note on key ordering: Python preserves insertion order for all dict keys, whereas JavaScript engines order canonical array-index keys (such as `"1"`, `"20"`) first in ascending numeric order.

### Raises

- `TypeError` if `level`, `format`, `name`, `fields` (or any dict key), `redact` (or any entry), `clock`, `write`, or `msg` has an invalid type, or if `clock()` returns a `bool` or non-finite number.
- `ValueError` if `level` or `format` is unknown (including `"silent"` passed to `is_level_enabled`), or if `math.floor(clock())` is outside `[0, 253402300799999]`.
- Exceptions raised by `clock` or `write` propagate unchanged.

## JavaScript

A JavaScript/TypeScript version with the same behaviour is available: `npm install @hsworks/tiny-logger` ([source](https://github.com/harshasuraweera/hsworks/tree/main/packages/js/tiny-logger)).

## License

MIT
