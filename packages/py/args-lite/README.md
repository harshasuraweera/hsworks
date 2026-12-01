# hsworks-args-lite

[![PyPI](https://img.shields.io/pypi/v/hsworks-args-lite.svg)](https://pypi.org/project/hsworks-args-lite/)
[![Python](https://img.shields.io/pypi/pyversions/hsworks-args-lite.svg)](https://pypi.org/project/hsworks-args-lite/)
[![CI](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml/badge.svg)](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml)
[![license](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

Parse an already-split argument list into flags, positionals and a pass-through tail, with identical rules in JavaScript and Python.

Zero dependencies. Fully typed. Python 3.9+.

## Install

```sh
pip install hsworks-args-lite
```

## Usage

```python
from hsworks.args_lite import ArgsError, parse_args

result = parse_args(
    ["-v", "--out=a.txt", "in.txt", "--inc", "x", "--inc", "y", "--", "--raw"],
    boolean=["verbose"], string=["out"], array=["inc"], alias={"v": "verbose"},
)
# result.flags       -> {'verbose': True, 'out': 'a.txt', 'inc': ['x', 'y']}
# result.positionals -> ['in.txt']
# result.rest        -> ['--raw']

parse_args(["-v", "--out=a.txt", "in.txt"], boolean=["verbose"], string=["out"], alias={"v": "verbose"})
# ParsedArgs(flags={'verbose': True, 'out': 'a.txt'}, positionals=['in.txt'], rest=[])

parse_args(["--no-color"]).flags                       # {'color': False}
parse_args(["--watch", "build", "--minify"], stop_at_first_positional=True).positionals
# ['build', '--minify']
parse_args([], string=["level"], default={"level": "info"}).flags   # {'level': 'info'}
parse_args(["--zzz"], strict=True)                     # raises ArgsError: unknown option "--zzz"
```

Pass `sys.argv[1:]` yourself; the library never reads process state.

## API

### `parse_args(argv, *, boolean=(), string=(), array=(), alias=None, default=None, strict=False, stop_at_first_positional=False) -> ParsedArgs`

Parses an already-split argument list.

| Parameter | Type | Default | Description |
| --- | --- | --- | --- |
| `boolean` | `Sequence[str]` | `()` | Canonical names parsed as booleans. |
| `string` | `Sequence[str]` | `()` | Canonical names that take a string value. |
| `array` | `Sequence[str]` | `()` | Canonical names that take a value and may repeat. |
| `alias` | `Mapping[str, str]` | `None` | Alias name to canonical name. |
| `default` | `Mapping[str, str \| bool \| Sequence[str]]` | `None` | Values for names not seen. The type must match the declaration. |
| `strict` | `bool` | `False` | Raise on undeclared options. |
| `stop_at_first_positional` | `bool` | `False` | Stop option parsing at the first positional. |

Returns a frozen `ParsedArgs` dataclass with `flags` (`dict`), `positionals` and `rest` (lists).

Exceptions:

- `TypeError` if `argv` is not a sequence of strings (a bare `str` is rejected), an option list is not a sequence of strings, `alias` or `default` is not a mapping, `strict` or `stop_at_first_positional` is not a `bool`, or a default has the wrong type.
- `ValueError` if a declared name, alias or default key is invalid, an alias target is itself an alias, a declared name is also an alias, or a name is declared in two lists.
- `ArgsError` (a `ValueError` subclass) for an invalid option, an unknown option in strict mode, a missing value or an invalid boolean value.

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

Differences from JavaScript: `flags` is a regular `dict`, the lists inside the frozen `ParsedArgs` stay mutable, and error messages use the `parse_args: ` prefix.

## JavaScript

A JavaScript/TypeScript version with the same behaviour is available: `npm install @hsworks/args-lite` ([source](https://github.com/harshasuraweera/hsworks/tree/main/packages/js/args-lite)).

## License

MIT
