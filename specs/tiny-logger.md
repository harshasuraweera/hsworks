# tiny-logger

Status: specified, not built. npm `@hsworks/tiny-logger`, PyPI `hsworks-tiny-logger`, import `hsworks.tiny_logger`.

## Purpose

A leveled, structured logger that writes one JSON object per line (or a human-readable line) through an injectable output function and an injectable clock, so its output is fully deterministic and testable. It is a small alternative to `pino`/`winston` (JS) and `structlog`/`logging` (Python) with the same line format in both languages, which makes mixed-language services easy to ingest.

## Draft README

```sh
npm install @hsworks/tiny-logger
pip install hsworks-tiny-logger
```

```ts
import { createLogger } from '@hsworks/tiny-logger';
const lines: string[] = [];
const log = createLogger({ name: 'app', fields: { v: 1 }, clock: () => 1700000000000, write: (l) => lines.push(l) });
log.info('hi', { user: 'ann' });
// lines[0] === '{"time":"2023-11-14T22:13:20.000Z","level":"info","name":"app","msg":"hi","v":1,"user":"ann"}'
log.child({ req: 7 }).warn('slow');
createLogger({ format: 'pretty', clock: () => 1700000000000, write: console.log }).error('boom', { code: 5 });
// 22:13:20.000 ERROR boom code=5
```

```python
from hsworks.tiny_logger import create_logger
log = create_logger(name="app", fields={"v": 1}, clock=lambda: 1700000000000, write=print)
log.info("hi", {"user": "ann"})
```

## API

### JavaScript

```ts
export type Level = 'trace' | 'debug' | 'info' | 'warn' | 'error' | 'fatal';
export interface LoggerOptions {
  level?: Level | 'silent';            // 'info'
  format?: 'json' | 'pretty';          // 'json'
  name?: string;                       // omitted
  fields?: Readonly<Record<string, unknown>>; // base fields, {}
  redact?: readonly string[];          // top-level field keys to mask, []
  clock?: () => number;                // epoch milliseconds, default Date.now
  write?: (line: string) => void;      // line has no trailing newline; default writes line + '\n' to stdout
}
export interface Logger {
  trace(msg: string, fields?: Readonly<Record<string, unknown>>): void; /* debug, info, warn, error, fatal likewise */
  child(fields: Readonly<Record<string, unknown>>): Logger;
  isLevelEnabled(level: Level): boolean;
}
export function createLogger(options?: LoggerOptions): Logger;
```

### Python

```python
def create_logger(*, level: str = "info", format: str = "json", name: str | None = None, fields: Mapping[str, object] | None = None, redact: Sequence[str] = (), clock: Callable[[], float] | None = None, write: Callable[[str], None] | None = None) -> Logger: ...
class Logger:  # trace, debug, info, warn, error, fatal(msg: str, fields: Mapping[str, object] | None = None) -> None; child(fields) -> Logger; is_level_enabled(level) -> bool
```

Default clock is `int(time.time() * 1000)`; default `write` prints to `sys.stdout`. Loggers are immutable; `child` copies all options.

## Behaviour

1. Levels and numbers: trace 10, debug 20, info 30, warn 40, error 50, fatal 60. A call is emitted when its number is at least the configured level's; `silent` emits nothing.
2. Each emitted call reads the clock once. The value is floored to an integer and must satisfy `0 <= ms <= 253402300799999`. Timestamp text is UTC ISO 8601 with milliseconds: `YYYY-MM-DDTHH:mm:ss.sssZ`.
3. Field merge: start with the base fields (parent chain first, then the child's, a later key replaces the value but keeps the earlier position), then the call fields the same way. Keys `time`, `level`, `name`, `msg` in any fields are dropped. Keys in `redact` (exact, case-sensitive, top level only) get the string value `"[REDACTED]"` whatever their original value.
4. JSON line: an object with keys in this order: `time`, `level` (lowercase name), `name` (only when set), `msg`, then the merged fields in order. No spaces anywhere.
5. JSON value encoding: strings escape `"` and `\` with a backslash, and `\n \r \t \b \f` as those letters; any other code point below U+0020 as `\u00xx` (lowercase hex); everything else, including non-ASCII and U+007F, is written raw (UTF-8, no `\u` escaping). `null`/`None` is `null`; booleans `true`/`false`; integers in decimal; non-finite numbers `null`. A finite float with an integral value below 1e15 in magnitude is written like an integer (`2.0` becomes `2`); other floats use the shortest round-trip digits, which for magnitudes between 1e-4 and 1e15 is the same in both languages. Arrays and tuples become arrays; plain objects/dicts become objects in insertion order.
6. An `Error` / `Exception` value is encoded as `{"name":<class name>,"message":<message>}` (no stack). Python: `type(e).__name__` and `str(e)`.
7. Nesting deeper than 8 levels (a top-level field value is depth 1) is replaced by the string `"[MaxDepth]"`; this also makes circular structures safe.
8. Pretty line: `HH:mm:ss.SSS` (characters 11 to 22 of the ISO timestamp), a space, the level uppercased and right-padded with spaces to 5, a space, then `[name] ` if a name is set, then `msg`, then for each merged field a space and `key=<JSON-encoded value>`. Trailing spaces are removed from the whole line. No colour. `msg` is written raw (not escaped).
9. `write` is called exactly once per emitted call, synchronously, with the finished line. The logger never writes a newline itself except in the default writer.
10. `isLevelEnabled(l)` is true iff a call at level `l` would be emitted. Disabled calls must not read the clock, call `write`, or evaluate field encoding.

## Errors

| Condition | JS | Python |
| --- | --- | --- |
| `msg` not a string, fields/options of the wrong type, `clock`/`write` not callable, `name` not a string | `TypeError` | `TypeError` |
| unknown level or format, `redact` entry not a string (`TypeError`), clock result outside the range of rule 2 | `RangeError` | `ValueError` |
| clock result not a finite number | `TypeError` | `TypeError` |

Exceptions thrown by `write` or `clock` propagate unchanged.

## Edge cases

Empty `msg`. Unicode and astral characters in `msg`/keys. Control characters (`\u0001`, `\u007f`). Fields that are nested arrays/objects, `null`, and `undefined` values (see differences). Level `silent`. `child` overriding a parent key (position kept, value replaced). Clock at 0 and at the maximum. Very large field objects and 100k-character messages. Reserved keys in fields. `redact` of a missing key does nothing and does not add the key.

## Test vectors

Clock is fixed at `1700000000000` (2023-11-14T22:13:20.000Z) unless noted; `write` collects lines.

| Setup and call | Line |
| --- | --- |
| default, `info("hello")` | `{"time":"2023-11-14T22:13:20.000Z","level":"info","msg":"hello"}` |
| name `app`, fields `{a:1}`; `info("hi",{b:"x"})` | `{"time":"2023-11-14T22:13:20.000Z","level":"info","name":"app","msg":"hi","a":1,"b":"x"}` |
| default level; `debug("x")` | no output |
| level `trace`, `trace("t")` | `{"time":"2023-11-14T22:13:20.000Z","level":"trace","msg":"t"}` |
| level `silent`, `fatal("x")` | no output |
| clock 1700000000123; `info("m")` | time is `2023-11-14T22:13:20.123Z` |
| `info('a"b\n')` (JS string `a"b` plus LF) | `..."msg":"a\"b\n"}` (backslash-n, two characters) |
| `info("é😀")` | `..."msg":"é😀"}` raw |
| `info("e",{err: new Error("boom")})` | `..."msg":"e","err":{"name":"Error","message":"boom"}}` |
| redact `["password"]`; `info("m",{password:"x",n:null})` | `..."msg":"m","password":"[REDACTED]","n":null}` |
| root fields `{a:1}`; `child({a:2,c:3}).info("m")` | `..."msg":"m","a":2,"c":3}` |
| `info("m",{msg:"x",time:1,k:true})` | `..."msg":"m","k":true}` |
| `info("m",{n:1.5,i:2.0,l:[1,"a"],o:{p:false}})` | `..."msg":"m","n":1.5,"i":2,"l":[1,"a"],"o":{"p":false}}` |
| field `d` = `{a:{a:{a:{a:{a:{a:{a:{a:{}}}}}}}}}` (9 nested objects) | `..."d":{"a":{"a":{"a":{"a":{"a":{"a":{"a":{"a":"[MaxDepth]"}}}}}}}}}` |
| pretty, name `app`, fields `{a:1}`; `warn("hi",{b:"x"})` | `22:13:20.000 WARN  [app] hi a=1 b="x"` |
| pretty; `error("boom",{code:5})` | `22:13:20.000 ERROR boom code=5` |
| pretty; `info("")` | `22:13:20.000 INFO` |
| clock returns `-1` | `RangeError` / `ValueError` |

## Language differences

JS object keys that are canonical array indexes (`"1"`, `"20"`) are ordered first and ascending by the engine; Python keeps insertion order. Do not use such keys in vectors; the README documents it. `undefined`, functions and symbols as field values are omitted in JS; Python has no equivalent, and unsupported Python objects are encoded with `str(value)` as a JSON string. Lone surrogates are escaped as `\udXXX` by `JSON.stringify` in JS but written raw in Python. Floats outside 1e-4 to 1e15 may print differently (`1e-7` versus `1e-07`); Python must strip leading zeros from exponents but the range boundaries differ and are not guaranteed. JS `write` default uses `process.stdout.write` when available, otherwise `console.log`.

## Out of scope

Log rotation, file or network transports, async writing, colour, nested redaction paths, stack traces, sampling, global default loggers, `%s` formatting, request-ID propagation, level changing after creation.
