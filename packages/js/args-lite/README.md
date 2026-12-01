# @hsworks/args-lite

[![npm](https://img.shields.io/npm/v/@hsworks/args-lite.svg)](https://www.npmjs.com/package/@hsworks/args-lite)
[![CI](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml/badge.svg)](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml)
[![license](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

Parse an already-split argument list into flags, positionals and a pass-through tail, with identical rules in JavaScript and Python.

Zero dependencies. ESM and CommonJS. Fully typed.

## Install

```sh
npm install @hsworks/args-lite
```

## Usage

```ts
import { parseArgs } from '@hsworks/args-lite';

const result = parseArgs(
  ['-v', '--out=a.txt', 'in.txt', '--inc', 'x', '--inc', 'y', '--', '--raw'],
  { boolean: ['verbose'], string: ['out'], array: ['inc'], alias: { v: 'verbose' } },
);
// result.flags       -> { verbose: true, out: 'a.txt', inc: ['x', 'y'] }
// result.positionals -> ['in.txt']
// result.rest        -> ['--raw']

parseArgs(['--no-color']).flags;                       // { color: false }
parseArgs(['--watch', 'build', '--minify'], { stopAtFirstPositional: true }).positionals;
// ['build', '--minify']
parseArgs([], { string: ['level'], default: { level: 'info' } }).flags;  // { level: 'info' }
parseArgs(['--zzz'], { strict: true });                // throws ArgsError: unknown option "--zzz"
```

Pass `process.argv.slice(2)` yourself; the library never reads process state.

## API

### `parseArgs(argv: readonly string[], options?: ArgsOptions): ParsedArgs`

Parses an already-split argument list.

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `boolean` | `readonly string[]` | `[]` | Canonical names parsed as booleans. |
| `string` | `readonly string[]` | `[]` | Canonical names that take a string value. |
| `array` | `readonly string[]` | `[]` | Canonical names that take a value and may repeat. |
| `alias` | `Record<string, string>` | `{}` | Alias name to canonical name. |
| `default` | `Record<string, string \| boolean \| readonly string[]>` | `{}` | Values for names not seen. The type must match the declaration. |
| `strict` | `boolean` | `false` | Throw on undeclared options. |
| `stopAtFirstPositional` | `boolean` | `false` | Stop option parsing at the first positional. |

Returns `{ flags, positionals, rest }`. `flags` is a null-prototype object, so keys such as `constructor` are ordinary entries and nothing writes through to `Object.prototype`.

Errors:

- `TypeError` if `argv` is not an array of strings, an option list is not an array of strings, `alias` or `default` is not an object, a flag option is not a boolean, or a default has the wrong type.
- `RangeError` if a declared name, alias or default key is invalid, an alias target is itself an alias, a declared name is also an alias, or a name is declared in two lists.
- `ArgsError` for an invalid option, an unknown option in strict mode, a missing value or an invalid boolean value.

### `ArgsError`

Subclass of `Error` thrown for invalid command-line input.

### Parsing rules

- Names are never case-folded or converted: `--dry-run` stays `dry-run`. A long name must match `[A-Za-z0-9][A-Za-z0-9_-]*`, so `--__proto__`, `---x` and `--=x` are invalid.
- `--` ends option parsing; everything after it goes to `rest` untouched. A lone `-` and arguments such as `-5` or `-1.5` (a dash followed by an ASCII digit) are positionals.
- Boolean and undeclared ("loose") options take no value: `--verbose` is `true`. `--name=value` sets a loose option to the string, and a boolean option accepts only `true` or `false`.
- String and array options take the next argument unconditionally, even when it starts with `-`, or the text after `=`. `--out=a=b` splits at the first `=`.
- `--no-name` stores `name: false` when `name` is not a string or array option and `no-name` is not itself declared. It does not apply with `=value`.
- Short options are ASCII letters. `-abc` sets `a`, `b` and `c`. A string or array option in a cluster takes the rest of the cluster as its value, with one leading `=` removed (`-ofile`, `-o=file`, `-o file`). Anything else after a short flag, such as a digit, `=` or a non-ASCII letter, is an invalid option.
- Boolean, loose and string options keep the last value. Array options append in order, and are always present in `flags` (an empty list when absent). `--inc=a,b` is one item.
- Defaults apply after parsing to canonical names that were not seen. Aliases map an alias name to its canonical name; declared names and default keys must be canonical.
- With `strict`, an option whose canonical name is not declared throws `unknown option`.
- With the stop-at-first-positional mode, the first positional and all later arguments, including ones that start with `-`, are positionals, unparsed. A leading `--` still fills `rest`.
- Error messages are prefixed with the function name (`parseArgs: ` or `parse_args: `).
- Out of scope: help text, subcommands, numeric coercion, required options, environment fallback, camelCase conversion, `@file` expansion and abbreviations.

Differences from Python: `flags` is a null-prototype object, and JS orders integer-like keys first (a flag named `1` is reordered, only in JS). The returned object is a plain object, not a frozen dataclass.

## Python

A Python version with the same behaviour is available: `pip install hsworks-args-lite` ([source](https://github.com/harshasuraweera/hsworks/tree/main/packages/py/args-lite)).

## License

MIT
