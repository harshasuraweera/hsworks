# args-lite

Status: specified, not built. npm `@hsworks/args-lite`, PyPI `hsworks-args-lite`, import `hsworks.args_lite`.

## Purpose

Parse an already-split argument list into flags, positionals and a pass-through tail, with identical rules in both languages. It is the small, pure core of `minimist`/`mri` (JS) and `argparse` (Python): no help text, no subcommands, no type coercion, no process access. Callers pass `process.argv.slice(2)` or `sys.argv[1:]` themselves.

## Draft README

```sh
npm install @hsworks/args-lite
pip install hsworks-args-lite
```

```ts
import { parseArgs } from '@hsworks/args-lite';
parseArgs(['-v', '--out=a.txt', 'in.txt', '--inc', 'x', '--inc', 'y', '--', '--raw'], {
  boolean: ['verbose'], string: ['out'], array: ['inc'], alias: { v: 'verbose' },
});
// { flags: { verbose: true, out: 'a.txt', inc: ['x', 'y'] }, positionals: ['in.txt'], rest: ['--raw'] }
```

```python
from hsworks.args_lite import parse_args
parse_args(["-v", "--out=a.txt", "in.txt"], boolean=["verbose"], string=["out"], alias={"v": "verbose"})
# ParsedArgs(flags={'verbose': True, 'out': 'a.txt'}, positionals=['in.txt'], rest=[])
```

## API

### JavaScript

```ts
export interface ArgsOptions {
  boolean?: readonly string[];  string?: readonly string[];  array?: readonly string[];
  alias?: Readonly<Record<string, string>>;      // alias name -> canonical name
  default?: Readonly<Record<string, string | boolean | readonly string[]>>;
  strict?: boolean;                // false: unknown flags throw when true
  stopAtFirstPositional?: boolean; // false
}
export interface ParsedArgs { flags: Record<string, string | boolean | string[]>; positionals: string[]; rest: string[]; }
export class ArgsError extends Error {}
export function parseArgs(argv: readonly string[], options?: ArgsOptions): ParsedArgs;
```

`flags` is a null-prototype object.

### Python

```python
def parse_args(argv: Sequence[str], *, boolean: Sequence[str] = (), string: Sequence[str] = (), array: Sequence[str] = (), alias: Mapping[str, str] | None = None, default: Mapping[str, str | bool | Sequence[str]] | None = None, strict: bool = False, stop_at_first_positional: bool = False) -> ParsedArgs: ...
@dataclass(frozen=True)
class ParsedArgs: flags: dict[str, str | bool | list[str]]; positionals: list[str]; rest: list[str]
class ArgsError(ValueError): ...
```

## Behaviour

1. Names are never case-folded or converted (`--dry-run` stays `dry-run`). `canonical(n)` is `alias[n]` if present, else `n`. Declared lists contain canonical names. A name is boolean, string or array according to the list that contains its canonical form; undeclared names are "loose".
2. Walk `argv` left to right. `--` alone ends option parsing; all later arguments go to `rest` untouched. `-` alone is a positional. An argument starting with `-` followed by an ASCII digit (`-5`, `-1.5`) is a positional.
3. Long option `--name`: `name` must match `[A-Za-z0-9][A-Za-z0-9_-]*` (explicit ASCII classes), otherwise `ArgsError` `invalid option "<arg>"`. Optional `=value` splits at the first `=`; the value may be empty.
4. Boolean or loose option without `=`: value `true`, and the next argument is not consumed. With `=value`: for a boolean-declared name the value must be exactly `true` or `false`, else error `invalid value "<v>" for boolean option "--name"`; for a loose name the value is stored as a string.
5. String or array option without `=`: consumes the next argument unconditionally, even if it starts with `-`. If there is none: error `option "--name" requires a value`.
6. Negation: `--no-name` where `name` is not string/array-declared and the whole `no-name` is not itself declared stores `name: false`. The prefix must be exactly lowercase `no-` and followed by a valid name.
7. Short options: argument `-` followed by ASCII letters only (`[A-Za-z]+`), otherwise `invalid option`. Process characters left to right inside the cluster; each character is a name (resolved through `alias`). Boolean or loose: `true`. String or array: the rest of the cluster is its value (a single leading `=` of that remainder is removed); if the remainder is empty, consume the next argument as in rule 5. `-abc` with all boolean sets a, b, c. `-ofile` and `-o=file` both give `o: "file"`; `-o file` too.
8. Repeats: boolean, loose and string options keep the last value. Array options append in order; `--inc=a,b` is the single item `a,b`. Array options are always present in `flags` (`[]` when absent and no default).
9. Defaults apply after parsing to canonical names not seen on the command line; a default overrides nothing that was seen. Default types must match the declaration (boolean, string, array of strings); array defaults are copied.
10. `strict`: an option whose canonical name is not declared in `boolean`, `string` or `array` throws `unknown option "<arg>"`, where `<arg>` is `--name` or `-x` as typed.
11. `stopAtFirstPositional`: the first positional and all later arguments (including ones starting with `-`) are appended to `positionals` unparsed. `--` still ends parsing when it comes first and fills `rest`.
12. Positionals keep their order. Error messages are prefixed `parseArgs: ` (Python `parse_args: `).

## Errors

| Condition | JS | Python |
| --- | --- | --- |
| `argv` not an array of strings, option lists of the wrong type, `alias`/`default` not objects, default of the wrong type | `TypeError` | `TypeError` |
| alias target is itself an alias, name declared in two lists, name violating the long-option class | `RangeError` | `ValueError` |
| unknown option (strict), missing value, bad boolean value, invalid option | `ArgsError` | `ArgsError` |

## Edge cases

Empty `argv`. `--` first and last. `--=x` (invalid option). `---x`. Option named `constructor` or `__proto__` style names (`--constructor` must be an ordinary key, `--__proto__` is invalid because it starts with `_`). Value containing `=` (`--out=a=b`). Unicode values. 100k arguments and 100k-character values (linear time). Same alias used twice. `-5` as a value of a string option. `--no-color` with `color` undeclared.

## Test vectors

Options listed as `B` boolean, `S` string, `A` array; results show `flags | positionals | rest`.

| argv, options | Result |
| --- | --- |
| `[a, b]` | `{} \| [a,b] \| []` |
| `[--verbose]` | `{verbose:true} \| [] \| []` |
| `[--out, x.txt]`, S out | `{out:"x.txt"}` |
| `[--out=x=y]`, S out | `{out:"x=y"}` |
| `[-ab]`, B a b | `{a:true,b:true}` |
| `[-ofile]` and `[-o=file]` and `[-o, file]`, S o | each `{o:"file"}` |
| `[--no-color]` | `{color:false}` |
| `[--, --x, y]` | `{} \| [] \| [--x, y]` |
| `[-5, -, x]` | `{} \| [-5, -, x] \| []` |
| `[--inc, a, --inc, b]`, A inc | `{inc:[a,b]}` |
| `[]`, A inc | `{inc:[]}` |
| `[-v]`, B verbose, alias `v: verbose` | `{verbose:true}` |
| `[--out, -x]`, S out | `{out:"-x"}` |
| `[]`, S level, default `{level: info}` | `{level:"info"}` |
| `[--a, cmd, --b]`, stopAtFirstPositional | `{a:true} \| [cmd, --b] \| []` |
| `[--a=false]`, B a | `{a:false}` |
| `[--a=maybe]`, B a | `ArgsError: parseArgs: invalid value "maybe" for boolean option "--a"` |
| `[--out]`, S out | `ArgsError: parseArgs: option "--out" requires a value` |
| `[--zzz]`, strict | `ArgsError: parseArgs: unknown option "--zzz"` |
| `[-é]` | `ArgsError: parseArgs: invalid option "-é"` |
| `[--x=1, --x=2]` | `{x:"2"}` |

## Language differences

JS `flags` is a null-prototype object; Python uses a `dict`. JS reorders canonical-integer keys in objects; flag names must start with a letter or digit, so a name such as `1` would be reordered by JS only. Documented in the README; vectors avoid it. Python `ParsedArgs` is a frozen dataclass (its lists are mutable); JS returns a plain object.

## Out of scope

Help or usage text, subcommands, type coercion to numbers, `--flag value` for loose names, required-option checks, environment-variable fallback, camelCase conversion, option grouping or conflicts, response files (`@file`), abbreviations of long names, reading `process.argv`/`sys.argv`.
