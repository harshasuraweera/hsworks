# dotenv-validate

Status: specified, not built. npm `@hsworks/dotenv-validate`, PyPI `hsworks-dotenv-validate`, import `hsworks.dotenv_validate`.

## Purpose

Parse `.env` text with one fixed, documented grammar and validate a string map (parsed file or live environment) against a small schema, collecting every problem instead of stopping at the first. This is the single definition of the `.env` grammar for the monorepo: `env-config` copies it verbatim. It sits next to `dotenv` (parsing and variable expansion, no validation) and `envalid` (validation, JS only) and adds exact cross-language parity with no dependencies.

## Draft README

Parse `.env` text and validate required keys, in JavaScript and Python.

```sh
npm install @hsworks/dotenv-validate
pip install hsworks-dotenv-validate
```

```ts
import { parseDotenv, validateEnv } from '@hsworks/dotenv-validate';
const env = parseDotenv('PORT=8080\nexport MODE="dev" # comment\n');
// { PORT: '8080', MODE: 'dev' }
const r = validateEnv(env, { PORT: { type: 'integer', min: 1, max: 65535 }, MODE: { oneOf: ['dev', 'prod'] }, DEBUG: { type: 'boolean', default: 'false' } });
// r.ok === true, r.values === { PORT: 8080, MODE: 'dev', DEBUG: false }
validateEnv({}, { PORT: { type: 'integer' } }).errors; // [{ key: 'PORT', code: 'missing', message: 'PORT is required' }]
```

```python
from hsworks.dotenv_validate import parse_dotenv, validate_env, EnvRule
env = parse_dotenv('PORT=8080\nexport MODE="dev" # comment\n')   # {'PORT': '8080', 'MODE': 'dev'}
r = validate_env(env, {"PORT": EnvRule(type="integer", min=1, max=65535), "MODE": EnvRule(one_of=("dev", "prod"))})
```

## API

### JavaScript

```ts
export type EnvType = 'string' | 'integer' | 'number' | 'boolean';
export interface EnvRule { type?: EnvType /* 'string' */; required?: boolean /* true */; default?: string; allowEmpty?: boolean /* false */; min?: number; max?: number; oneOf?: readonly string[]; }
export interface EnvIssue { key: string; code: 'missing' | 'invalid_type' | 'out_of_range' | 'not_allowed'; message: string; }
export interface EnvResult { ok: boolean; values: Record<string, string | number | boolean>; errors: EnvIssue[]; }
export function parseDotenv(text: string): Record<string, string>;
export function validateEnv(env: Readonly<Record<string, string | undefined>>, schema: Readonly<Record<string, EnvRule>>): EnvResult;
```

`parseDotenv` returns an object created with `Object.create(null)`. `values` is also null-prototype.

### Python

```python
@dataclass(frozen=True)
class EnvRule: type: str = "string"; required: bool = True; default: str | None = None; allow_empty: bool = False; min: float | None = None; max: float | None = None; one_of: tuple[str, ...] | None = None
@dataclass(frozen=True)
class EnvIssue: key: str; code: str; message: str
@dataclass(frozen=True)
class EnvResult: ok: bool; values: dict[str, str | int | float | bool]; errors: tuple[EnvIssue, ...]
def parse_dotenv(text: str) -> dict[str, str]: ...
def validate_env(env: Mapping[str, str | None], schema: Mapping[str, EnvRule]) -> EnvResult: ...
```

## Behaviour

The `.env` grammar (normative; `env-config` reuses it). Whitespace means space or tab only. A line terminator is `\r\n`, `\n` or `\r`.

1. Remove one leading U+FEFF. Input is processed left to right; each entry starts after skipping whitespace and blank lines.
2. A line whose first non-whitespace character is `#` is a comment and is skipped.
3. An optional `export` prefix is recognised only if `export` is followed by at least one whitespace character; it is skipped with the whitespace that follows. `export=1` defines the key `export`.
4. The key matches ASCII `[A-Za-z_][A-Za-z0-9_]*`. Anything else is an `invalid key` error.
5. Optional whitespace, then `=` (otherwise a `missing '='` error), then optional whitespace.
6. Double-quoted value (`"`): ends at the first unescaped `"`. Escapes: `\n` LF, `\r` CR, `\t` TAB, `\"`, `\\`. Any other backslash pair is kept as written (backslash plus character). The value may span lines; every line terminator inside the quotes becomes a single `\n`.
7. Single-quoted value (`'`): ends at the first `'`; no escapes; may span lines; terminators become `\n`.
8. After a closing quote only whitespace and then a terminator, end of input or a `#` comment may follow; otherwise `unexpected characters after quoted value`. A missing closing quote is `unterminated quote`.
9. Unquoted value: runs to the end of the line. A `#` that is the first character of the value or follows whitespace starts a comment; the value is cut there and trailing whitespace is removed. A `#` inside a word (`a#b`) is kept. Quote characters inside an unquoted value are literal. Backticks are not quotes.
10. No variable expansion and no command substitution: `$A`, `${A}` and `$(x)` stay literal text.
11. Duplicate keys: the last value wins; the key keeps the position of its first occurrence.
12. Error line numbers are 1-based, counting `\r\n` as one terminator. `invalid key` and `missing '='` report the line of the key; `unterminated quote` the line of the opening quote; `unexpected characters` the line of the closing quote. Message: `parseDotenv: <reason> at line <n>` (Python: `parse_dotenv: ...`).

Validation, for each schema key in schema order:

13. A key is absent if it is not in `env`, is `undefined`/`None`, or is `""` while `allowEmpty` is false. If absent and `default` is set, the default string is used and goes through steps 15-17. If absent without default and `required` is true: issue `missing`, message `<KEY> is required`. If absent, not required, no default: the key is omitted from `values`.
14. Keys in `env` that are not in the schema are ignored. At most one issue per key (the first failing step). `values` holds only keys that passed. `ok` is true when `errors` is empty. Issues follow schema order.
15. Coercion, no trimming, ASCII digits only, full-string match (Python must use `fullmatch` with `[0-9]`, never `$` or `\d`):
    - `integer`: `[+-]?[0-9]+`, absolute value at most 9007199254740991, else `invalid_type` (`<KEY> must be an integer`). `-0` becomes `0`.
    - `number`: `[+-]?([0-9]+(\.[0-9]*)?|\.[0-9]+)([eE][+-]?[0-9]+)?`, result must be finite, else `invalid_type` (`<KEY> must be a number`).
    - `boolean`: ASCII-lowercased value in `true 1 yes on` gives true, in `false 0 no off` gives false, else `invalid_type` (`<KEY> must be a boolean`). Lowercase by mapping only `A-Z`.
    - `string`: unchanged.
16. `min`/`max` (inclusive, integer and number types only): violation is `out_of_range`, message `<KEY> is out of range`.
17. `oneOf` (string type only), exact case-sensitive comparison on the raw value: violation is `not_allowed`, message `<KEY> must be one of: a, b`.

## Errors

| Condition | JS | Python |
| --- | --- | --- |
| `text` not a string, `env` or `schema` not an object/mapping | `TypeError` | `TypeError` |
| malformed `.env` text | `SyntaxError` | `ValueError` |
| schema key not matching the key grammar, unknown `type`, `min`/`max` on a non-numeric type, `oneOf` on a non-string type, `min > max`, non-boolean `required`, `default` not a string | `RangeError` (`TypeError` for wrong value types) | `ValueError` (`TypeError`) |
| invalid values in `env` | not thrown; returned in `errors` | same |

## Edge cases

Empty text gives an empty object. Input with only comments. `A=` gives `""`. CRLF files. A final line without terminator. `A = 1` with spaces around `=`. 100k-character lines and 100k lines (linear time, no regex backtracking). `__proto__=x` matches the key grammar and must be stored as an own data property without touching prototypes. Non-ASCII values and keys (non-ASCII key is invalid). `-0`, `+5`, `1e999`, `0x10`, `" 5"`, `"5\n"` for integer (all except `+5` and `-0` are `invalid_type`).

## Test vectors

Parse (input uses `\n` for LF, `\\` for a literal backslash):

| Input | Output or error |
| --- | --- |
| `A=1\nB=two` | `{A:"1", B:"two"}` |
| `export A=1` | `{A:"1"}` |
| `A = 1` | `{A:"1"}` |
| `A="x y" # c` | `{A:"x y"}` |
| `A=x#y` and `A=x #y` | `"x#y"` and `"x"` |
| `A="l1\\nl2"` (backslash n) | `"l1<LF>l2"` |
| `A='l1\\nl2'` | `l1\nl2` literal (6 chars) |
| `A="a<LF>b"` with a real line break | `"a<LF>b"` |
| `A=$B` | `"$B"` |
| `A=1\nA=2\nB=3` | `{A:"2", B:"3"}` |
| `A=  spaced  ` | `"spaced"` |
| `A=` and `A=#c` | `""` |
| `# c\n\nB=1` | `{B:"1"}` |
| `A=1\r\nB=2\r\n` | `{A:"1", B:"2"}` |
| `A="x" y` | error `unexpected characters after quoted value at line 1` |
| `1A=x` | error `invalid key at line 1` |
| `A` | error `missing '=' at line 1` |
| `X=1\nA="x` | error `unterminated quote at line 2` |

Validate, schema `{PORT:{type:integer,min:1,max:65535}, DEBUG:{type:boolean,default:"false"}, MODE:{oneOf:[dev,prod]}, NAME:{required:false}}`:

| env | Result |
| --- | --- |
| `{PORT:"8080",MODE:"dev"}` | ok, values `{PORT:8080, DEBUG:false, MODE:"dev"}` |
| `{}` | errors `PORT missing`, `MODE missing` in that order |
| `{PORT:"0",MODE:"x"}` | `PORT out_of_range`, `MODE not_allowed` |
| `{PORT:"80a",MODE:"dev"}` | `PORT invalid_type` |
| `{PORT:"",MODE:"dev"}` | `PORT missing` |
| `{PORT:" 80",MODE:"dev"}` | `PORT invalid_type` |
| `{PORT:"+5",MODE:"dev",DEBUG:"YES"}` | ok, `PORT:5`, `DEBUG:true` |
| `{PORT:"9007199254740992",MODE:"dev"}` | `PORT invalid_type` |

## Language differences

Python `int`/`float` versus JS `number`: type `number` yields `float` in Python (`5` becomes `5.0`, equal to JS `5` in value). Integer results stay `int` in both. Error line numbers and text are identical in both languages.

## Out of scope

Variable expansion, multi-file loading, writing to `process.env`/`os.environ`, backtick quotes, `${VAR:-default}` syntax, custom validators and regex patterns, URL/email types, file reading.
