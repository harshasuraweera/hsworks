# @hsworks/tiny-logger

[![npm](https://img.shields.io/npm/v/@hsworks/tiny-logger.svg)](https://www.npmjs.com/package/@hsworks/tiny-logger)
[![CI](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml/badge.svg)](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml)
[![license](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

Leveled, structured logger with JSON and pretty output.

Zero dependencies. ESM and CommonJS. Fully typed.

## Install

```sh
npm install @hsworks/tiny-logger
```

## Usage

```ts
import { createLogger } from '@hsworks/tiny-logger';

const lines: string[] = [];
const log = createLogger({
  name: 'app',
  fields: { v: 1 },
  clock: () => 1700000000000,
  write: (l) => lines.push(l),
});
log.info('hi', { user: 'ann' });
// lines[0] === '{"time":"2023-11-14T22:13:20.000Z","level":"info","name":"app","msg":"hi","v":1,"user":"ann"}'

log.child({ req: 7 }).warn('slow');
// lines[1] === '{"time":"2023-11-14T22:13:20.000Z","level":"warn","name":"app","msg":"slow","v":1,"req":7}'

const prettyLines: string[] = [];
createLogger({
  format: 'pretty',
  clock: () => 1700000000000,
  write: (l) => prettyLines.push(l),
}).error('boom', { code: 5 });
// prettyLines[0] === '22:13:20.000 ERROR boom code=5'
```

## API

### `createLogger(options?: LoggerOptions): Logger`

Creates an immutable leveled, structured logger.

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `level` | `Level \| 'silent'` | `'info'` | Minimum level to emit (`'trace'`, `'debug'`, `'info'`, `'warn'`, `'error'`, `'fatal'`, or `'silent'`). |
| `format` | `'json' \| 'pretty'` | `'json'` | Output line format. |
| `name` | `string` | omitted | Optional logger name included in every emitted line. |
| `fields` | `Readonly<Record<string, unknown>>` | `{}` | Base fields attached to every log entry. |
| `redact` | `readonly string[]` | `[]` | Top-level field keys (case-sensitive) masked as `"[REDACTED]"`. |
| `clock` | `() => number` | `Date.now` | Returns epoch milliseconds in `[0, 253402300799999]`. |
| `write` | `(line: string) => void` | stdout | Receives one formatted line without a trailing newline. Defaults to `process.stdout.write(line + '\n')` or `console.log(line)`. |

### `Logger`

- `trace(msg: string, fields?: Readonly<Record<string, unknown>>): void` (and `debug`, `info`, `warn`, `error`, `fatal` likewise) — emits a log entry if the level meets the configured threshold. Disabled calls do not read `clock`, invoke `write`, or inspect field values.
- `child(fields: Readonly<Record<string, unknown>>): Logger` — returns a new immutable logger inheriting all options with `fields` merged onto the parent's base fields.
- `isLevelEnabled(level: Level): boolean` — returns `true` iff `level` meets the configured threshold.

### Behaviour notes

- Levels and numbers: `trace` (10), `debug` (20), `info` (30), `warn` (40), `error` (50), `fatal` (60), `silent` (70).
- Reserved keys (`time`, `level`, `name`, `msg`) in `fields` are dropped. Later values override earlier ones while keeping the earlier key position.
- `Error` values encode as `{"name":...,"message":...}` without stack traces. Nesting deeper than 8 levels becomes `"[MaxDepth]"`.
- Non-finite numbers (`NaN`, `Infinity`, `-Infinity`) encode as `null`. `undefined`, functions, and symbols are omitted from object fields and encoded as `null` in arrays.
- Note on key ordering: JavaScript engines iterate canonical array-index keys (such as `"1"`, `"20"`) first in ascending numeric order, whereas Python preserves insertion order for all keys.

### Errors

- `TypeError` if `options`, `fields`, `name`, `redact` (or any entry), `clock`, `write`, or `msg` has an invalid type, or if `clock()` returns a non-finite number.
- `RangeError` if `level` or `format` is unknown (including `'silent'` passed to `isLevelEnabled`), or if `Math.floor(clock())` is outside `[0, 253402300799999]`.
- Errors thrown by `clock` or `write` propagate unchanged.

## Python

A Python version with the same behaviour is available: `pip install hsworks-tiny-logger` ([source](https://github.com/harshasuraweera/hsworks/tree/main/packages/py/tiny-logger)).

## License

MIT
