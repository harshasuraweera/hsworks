# safe-json

Status: specified, not built. npm `@hsworks/safe-json`, PyPI `hsworks-safe-json`, import `hsworks.safe_json`.

## Purpose

Parse and stringify JSON without throwing on bad data, with defined handling of circular references, BigInt-sized integers, NaN/Infinity and deep nesting. Native `JSON.parse`/`json.loads` differ from each other (NaN literals, big numbers, error messages), so this library uses its own strict RFC 8259 parser and serializer to give byte-identical results in both languages. Alternatives: `safe-json-stringify`, `json-bigint`, `fast-safe-stringify`.

## Draft README

Parse and stringify JSON safely: no throws on bad data, circular refs, BigInt. Zero dependencies, fully typed.

```sh
npm install @hsworks/safe-json
pip install hsworks-safe-json
```

```ts
import { safeParse, safeStringify, parseOr } from '@hsworks/safe-json';

safeParse('{"a":[1,2]}');          // { ok: true, value: { a: [1, 2] } }
safeParse('{"a":1,}');             // { ok: false, error: { code: 'syntax', index: 7, message: '...' } }
safeParse('12345678901234567890', { unsafeIntegers: 'bigint' }); // { ok: true, value: 12345678901234567890n }
parseOr('nope', null);             // null

const o: any = { name: 'x' }; o.self = o;
safeStringify(o);                  // { ok: true, value: '{"name":"x","self":"[Circular]"}' }
safeStringify({ n: 2n ** 64n });   // { ok: true, value: '{"n":"18446744073709551616"}' }
safeStringify({ a: [1] }, { space: 2 });
```

```python
from hsworks.safe_json import safe_parse, safe_stringify, parse_or

r = safe_parse('{"a":[1,2]}')      # Result(ok=True, value={'a': [1, 2]}, error=None)
safe_stringify({"n": 2**64})       # Result(ok=True, value='{"n":"18446744073709551616"}', error=None)
```

## API

### JavaScript

```ts
export interface JsonError { code: string; message: string; index?: number }  // index for parse errors
export type Result<T> = { ok: true; value: T } | { ok: false; error: JsonError };
export interface ParseOptions { unsafeIntegers?: 'error' | 'number' | 'bigint' | 'string' }  // default 'error'
export interface StringifyOptions {
  space?: number;                                     // 0..10 integer, default 0
  circular?: 'placeholder' | 'omit' | 'error';        // default 'placeholder'
  bigint?: 'string' | 'number' | 'error';             // default 'string'
  nonFinite?: 'null' | 'error';                       // default 'null'
  sortKeys?: boolean;                                 // default false
}
export function safeParse(text: string, options?: ParseOptions): Result<unknown>;
export function safeStringify(value: unknown, options?: StringifyOptions): Result<string>;
export function parseOr<F>(text: string, fallback: F, options?: ParseOptions): unknown | F;
```

### Python

```python
@dataclass(frozen=True)
class JsonError: code: str; message: str; index: int | None = None
@dataclass(frozen=True)
class Result: ok: bool; value: Any = None; error: JsonError | None = None
def safe_parse(text: str, *, unsafe_integers: str = "error") -> Result: ...
def safe_stringify(value: object, *, space: int = 0, circular: str = "placeholder",
                   bigint: str = "string", non_finite: str = "null", sort_keys: bool = False) -> Result: ...
def parse_or(text: str, fallback: T, *, unsafe_integers: str = "error") -> Any | T: ...
```

## Behaviour

Programmer errors (wrong argument types, bad option values) throw. Bad data returns `ok: false`. Error `code` values and `index` are the contract; `message` is human text and may differ.

Parsing (a hand-written, linear-time, iterative-or-depth-limited parser; native parsers must not be used):

1. Grammar is RFC 8259. Whitespace is only space, tab, LF, CR. A leading BOM, comments, trailing commas, single quotes, `NaN`, `Infinity`, leading zeros (`01`), `+1`, `.5` and `1.` are errors. Empty or whitespace-only text is an error.
2. Numbers use ASCII digits only. A literal with no `.` or exponent is an integer literal. `-0` yields `0`. An integer with absolute value above `2**53 - 1` is "unsafe": `unsafeIntegers` `'error'` gives code `unsafe_integer`; `'number'` gives the nearest double; `'bigint'` gives a BigInt (JS) or `int` (Python) exactly; `'string'` gives the digit text (with `-` if negative). Safe integers are numbers (Python `int`).
3. Literals with a fraction or exponent become doubles (Python `float`, even when integral: `1.0` stays `1.0`; JS cannot tell the difference). If the double is not finite (`1e400`) the code is `number_range`. Underflow (`1e-400`) is `0` and allowed.
4. Strings: control characters below U+0020 are errors; escapes `\" \\ \/ \b \f \n \r \t \uXXXX` (hex digits either case). Surrogate pair escapes combine; a lone surrogate escape is kept as a lone surrogate. Other escapes are errors.
5. Objects: duplicate keys keep the last value, at the position of the first occurrence. Key `__proto__` is an ordinary own key (JS must define it with `Object.defineProperty`, never assignment).
6. Nesting deeper than 128 arrays/objects gives code `depth`, `index` at the opening bracket that exceeds it.
7. Syntax errors give code `syntax`; `index` is the offset of the first character that violates the grammar, or the text length if input ends early (JS: UTF-16 units; Python: code points). Literals (`true`, `false`, `null`) are matched character by character, so `tru` fails at index 3 and `trux` at 3. Trailing content after a valid value is a syntax error at its first character. `unsafe_integer` and `number_range` use the literal's start index.
8. `parseOr` returns the parsed value on success, otherwise `fallback`.

Stringifying:

9. Supported: null, booleans, numbers, strings, arrays (Python list, tuple), plain objects (Python dict with `str` keys), and JS `bigint`. Anything else (undefined, function, symbol, Date, Map, Set, class instances, Python set/bytes/non-`str` keys) gives code `unsupported`, including `undefined` object properties (no silent omission).
10. Output has no whitespace when `space` is 0. With `space` n (1 to 10) use JSON.stringify layout: newline plus `n * depth` spaces per entry, `": "` after keys, and `[]` / `{}` for empty containers.
11. Object keys keep insertion order, or code point order with `sortKeys`.
12. Numbers: NaN and +-Infinity give `null` or, with `nonFinite: 'error'`, code `non_finite`. `-0` prints `0`. Otherwise print with the ECMAScript Number-to-string rule: take the shortest round-trip digits `d` (k digits) and exponent `n` where value = 0.d x 10^n. If `k <= n <= 21`: digits then `n - k` zeros. If `0 < n <= 21`: digits with the point after `n` digits. If `-6 < n <= 0`: `0.` + `-n` zeros + digits. Otherwise exponent form `d1[.rest]e` sign (`+`/`-`) and `n - 1`. Python floats use this rule too (`1.0` prints `1`).
13. Integers: a JS `bigint` or Python `int` with absolute value at most `2**53 - 1` prints as a plain number. Larger ones follow `bigint`: `'string'` prints a quoted decimal string, `'number'` prints exact digits unquoted, `'error'` gives code `bigint`. A Python `float` is always printed with rule 12. A JS number above the safe range is a double, not a bigint.
14. Strings: escape `"` `\\`, and `\b \f \n \r \t` by short form; other characters below U+0020 as `\u00xx` lowercase hex; lone surrogates as `\udxxx` lowercase; everything else, including U+007F, U+2028, U+2029 and non-ASCII, is written as is.
15. Circular references: a value that is its own ancestor (tracked with an ancestor stack by identity). `'placeholder'` writes the string `"[Circular]"`; `'omit'` drops an object property or writes `null` for an array element; `'error'` gives code `circular`. A value referenced twice without a cycle is serialised twice.
16. Nesting deeper than 128 gives code `depth`. JS `toJSON` methods are not called.

## Errors

| Condition | JS | Python |
| --- | --- | --- |
| `text` not a string, option value invalid, `space` not an integer 0..10 | `TypeError` / `RangeError` | `TypeError` / `ValueError` |
| Bad JSON text | `ok: false`, codes `syntax`, `unsafe_integer`, `number_range`, `depth` | same |
| Unserialisable value | `ok: false`, codes `unsupported`, `circular`, `bigint`, `non_finite`, `depth` | same |

## Edge cases

- `safeParse('')`, `'   '`, `'﻿1'`: `syntax` at index 0, 3 and 0.
- 100,000 nested `[` give `depth` without a stack overflow; a 10 MB array of numbers parses in linear time.
- `{"__proto__":{"x":1}}` yields an own key and leaves `Object.prototype` untouched.
- Strings with astral characters round-trip; `index` counts differ (see differences).
- Shared references are fine; only ancestors count as circular.
- Python `True` prints `true`, not `1`; `bool` is checked before `int`.

## Test vectors

| call | result |
| --- | --- |
| `safeParse('{"a":[1,2,{"b":null}]}')` | ok `{a:[1,2,{b:null}]}` |
| `safeParse(' [1] ')` | ok `[1]` |
| `safeParse('"a\\u00e9"')` | ok `"aé"` |
| `safeParse('{"a":1,"a":2}')` | ok `{a:2}` |
| `safeParse('-0')` | ok `0` |
| `safeParse('')` | err `syntax` index 0 |
| `safeParse('{"a":1,}')` | err `syntax` index 7 |
| `safeParse('[1,2')` | err `syntax` index 4 |
| `safeParse('NaN')` | err `syntax` index 0 |
| `safeParse('01')` | err `syntax` index 1 |
| `safeParse('12345678901234567890')` | err `unsafe_integer` index 0 |
| same with `unsafeIntegers:'string'` / `'bigint'` / `'number'` | `"12345678901234567890"` / `12345678901234567890n` / the double nearest to 12345678901234567890 (compare with `Number("12345678901234567890")` / `float(...)`) |
| `safeParse('1e400')` | err `number_range` index 0 |
| `safeStringify({a:1,b:[true,null,"x"]})` | ok `{"a":1,"b":[true,null,"x"]}` |
| `o={name:'x'}; o.self=o` default / `omit` / `error` | `{"name":"x","self":"[Circular]"}` / `{"name":"x"}` / err `circular` |
| `s={}; safeStringify({a:s,b:s})` | ok `{"a":{},"b":{}}` |
| `safeStringify({n:123n})` (Python `{n:123}`) | ok `{"n":123}` |
| `safeStringify({n:2n**64n})` default / `bigint:'number'` / `'error'` | `{"n":"18446744073709551616"}` / `{"n":18446744073709551616}` / err `bigint` |
| `safeStringify([NaN,Infinity])` default / `nonFinite:'error'` | `[null,null]` / err `non_finite` |
| `safeStringify([1e21, 1e-7, 0.000001, 0.1+0.2, -0, 123456789012345680000])` | `[1e+21,1e-7,0.000001,0.30000000000000004,0,123456789012345680000]` |
| `safeStringify({a:[1,2],b:{}}, {space:2})` | `{\n  "a": [\n    1,\n    2\n  ],\n  "b": {}\n}` |
| `safeStringify("a\"b\\c\n\u0001é")` | `"a\"b\\c\n\u0001é"` (escapes written literally) |
| `safeStringify({b:1,a:2}, {sortKeys:true})` | `{"a":2,"b":1}` |
| `safeStringify(undefined)` / `safeStringify({f(){}})` | err `unsupported` |

## Language differences

- Integer-like keys in a JS object always enumerate first in ascending numeric order, so `{"b":1,"1":2}` parses with a different key order than in Python; use `sortKeys` for stable output.
- Python distinguishes `int` and `float`: `1.0` parses to `1.0` (prints `1`), `1` to `1`. JS has only `number`.
- `bigint` mode: JS `bigint` type versus Python `int`; Python ints at or below `2**53 - 1` are plain numbers, matching JS.
- `index` counts UTF-16 units in JS and code points in Python.
- `safeStringify` rejects `undefined` values and `symbol`; these have no Python counterpart.

## Out of scope

Reviver/replacer functions, `toJSON`, streaming parse, JSON5/JSONC, comments, Date handling, pretty-print by string indent, and schema validation (see `schema-lite`).
