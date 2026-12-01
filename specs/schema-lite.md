# schema-lite

Status: specified, not built. npm `@hsworks/schema-lite`, PyPI `hsworks-schema-lite`, import `hsworks.schema_lite`.

## Purpose

Validate JSON-like data against a small schema written as plain data, and report every problem with a readable path such as `$.user.tags[2]`. Because schemas are plain JSON-compatible objects, the same schema works unchanged in both languages. It is a small alternative to `zod`, `ajv` and `jsonschema`, and deliberately omits regex patterns, `$ref` and transforms, whose semantics differ between runtimes.

## Draft README

Minimal runtime schema validation with readable error paths. Zero dependencies, fully typed.

```sh
npm install @hsworks/schema-lite
pip install hsworks-schema-lite
```

```ts
import { validate, isValid, assertValid, ValidationError } from '@hsworks/schema-lite';

const schema = {
  type: 'object',
  properties: {
    name: { type: 'string', minLength: 1 },
    age: { type: 'integer', min: 0, optional: true },
    tags: { type: 'array', items: { type: 'string' }, maxItems: 3 },
  },
  additionalProperties: false,
};
validate(schema, { name: 'Ada', tags: ['x'] });   // { ok: true }
validate(schema, { name: '', age: 1.5, tags: ['x', 2], extra: 1 });
// { ok: false, errors: [
//   { path: '$.age', code: 'type', message: 'expected integer, got number' },
//   { path: '$.name', code: 'minLength', message: 'string is too short' },
//   { path: '$.tags[1]', code: 'type', message: 'expected string, got number' },
//   { path: '$.extra', code: 'additional', message: 'unexpected property' } ] }
isValid(schema, {});                                // false
assertValid(schema, { name: '' });                  // throws ValidationError: "$.name: string is too short"
```

```python
from hsworks.schema_lite import validate, is_valid, assert_valid, ValidationError

validate(schema, {"name": "Ada", "tags": ["x"]})    # Result(ok=True, errors=())
```

## API

### JavaScript

```ts
export interface Issue { path: string; code: string; message: string }
export type Result = { ok: true } | { ok: false; errors: Issue[] };
export interface ValidateOptions { maxErrors?: number }          // default 100
export function validate(schema: Schema, value: unknown, options?: ValidateOptions): Result;
export function isValid(schema: Schema, value: unknown): boolean;
export function assertValid(schema: Schema, value: unknown, options?: ValidateOptions): void;
export class ValidationError extends Error { readonly errors: Issue[] }
```

### Python

```python
@dataclass(frozen=True)
class Issue: path: str; code: str; message: str
@dataclass(frozen=True)
class Result: ok: bool; errors: tuple[Issue, ...] = ()
def validate(schema: Mapping[str, Any], value: object, *, max_errors: int = 100) -> Result: ...
def is_valid(schema: Mapping[str, Any], value: object) -> bool: ...
def assert_valid(schema: Mapping[str, Any], value: object, *, max_errors: int = 100) -> None: ...
class ValidationError(ValueError): errors: tuple[Issue, ...]
```

## Behaviour

Schema format (a JSON-compatible object; unknown keywords are rejected):

| Node | Keywords |
| --- | --- |
| all | `optional` (bool), `nullable` (bool), `enum` (non-empty array of strings, numbers, booleans, null) |
| `{type:'any'}` | none more |
| `{type:'string'}` | `minLength`, `maxLength` (non-negative integers, counted in code points) |
| `{type:'number'}`, `{type:'integer'}` | `min`, `max` (finite numbers, inclusive) |
| `{type:'boolean'}`, `{type:'null'}` | none more |
| `{type:'array'}` | `items` (schema, default any), `minItems`, `maxItems` |
| `{type:'object'}` | `properties` (map name to schema), `additionalProperties` (bool, default true) |
| `{anyOf:[...]}` | no `type`; a non-empty array of schemas |

1. Schemas are validated up front, fully, before the value is looked at. Wrong shapes throw (`TypeError`); unknown `type`, unknown or misplaced keyword (`minLength` on a number), negative or non-integer lengths, empty `enum`/`anyOf`, or schema nesting over 64 levels throw (`RangeError`/`ValueError`).
2. Value types: null, boolean, number (finite; Python `int`/`float` but not `bool`; Python ints above `2**53 - 1` are unsupported), string, array (JS array; Python `list`/`tuple`), object (JS plain object; Python `dict` with `str` keys). Anything else, NaN and infinities included, has type name `unsupported`. Type names in messages are `null boolean number string array object unsupported`.
3. `integer` accepts a number with no fractional part (`3.0` is valid; `true` is not). `number` accepts any number.
4. Node check order: if the value is null and `nullable` is true, the node passes. Next the type check; a mismatch yields exactly one `type` error (`expected <type>, got <name>`) and nothing else for that node. Then `enum`, then the type-specific checks in table order.
5. Per-type order: string `minLength`, `maxLength`; number `min`, `max`; array `minItems`, `maxItems`, then each element by index ascending; object each declared property sorted by code point, then undeclared (extra) properties sorted by code point.
6. Object properties: a declared property that is absent (JS: not an own key or value `undefined`; Python: key missing) is a `required` error at the child path unless its schema has `optional: true`. A present `null` is validated normally.
7. `additionalProperties: false` yields an `additional` error per extra key. JS only inspects own enumerable string keys.
8. `enum` compares type-aware: `1` equals `1.0`; `true` never equals `1`; strings by code points.
9. `anyOf` passes if any alternative validates with no errors; otherwise one error with code `anyOf`. It reports no nested errors.
10. Error codes and fixed messages:

| code | message |
| --- | --- |
| `type` | `expected <type>, got <name>` |
| `required` | `required property is missing` |
| `enum` | `value is not one of the allowed values` |
| `minLength` / `maxLength` | `string is too short` / `string is too long` |
| `min` / `max` | `number is below the minimum` / `number is above the maximum` |
| `minItems` / `maxItems` | `array has too few items` / `array has too many items` |
| `additional` | `unexpected property` |
| `anyOf` | `value matches none of the alternatives` |
| `depth` | `value is nested too deeply` |

11. Path syntax: root is `$`. Array index appends `[n]` (decimal, no padding). A property name matching `^[A-Za-z_][A-Za-z0-9_]*$` (ASCII only) appends `.name`. Any other name appends `["name"]` with `\` written as `\\` and `"` as `\"`, other characters raw. Examples: `$.user.tags[2]`, `$["a b"]`, `$["x.y"][0]`, `$[""]`.
12. Values nested deeper than 128 levels give a `depth` error at that path and are not descended into. Collection stops once `maxErrors` issues exist.
13. `assertValid` throws `ValidationError` whose message is `<first path>: <first message>`, followed by ` (and N more)` when there are more issues. Both languages use the same text.
14. `isValid` is `validate(...).ok`. The value and schema are never mutated; no coercion or default filling.

## Errors

| Condition | JS | Python |
| --- | --- | --- |
| schema not a plain object/dict, keyword of wrong type | `TypeError` | `TypeError` |
| unknown type, unknown keyword, bad bound, empty `enum`/`anyOf`, schema too deep | `RangeError` | `ValueError` |
| `maxErrors` not a positive integer | `TypeError` / `RangeError` | `TypeError` / `ValueError` |
| value fails validation in `assertValid` | `ValidationError` | `ValidationError` |

`validate` never throws for bad data.

## Edge cases

- `{type:'any'}` accepts everything including unsupported values. `{}` is a schema error (no `type` or `anyOf`).
- Empty string, empty array and empty object are valid values for their types.
- `"😀"` has length 1; `"é"` has length 2 (no normalisation).
- A circular value is caught by the depth limit, not by a stack overflow.
- 100,000 element array with `maxErrors` 100: stops early; time linear.
- `__proto__` as a property name is an ordinary name and is never written to.

## Test vectors

Schema `U = {type:'object',properties:{name:{type:'string',minLength:1},age:{type:'integer',min:0,optional:true}}}`.

| schema | value | issues (`path :: code :: message`) |
| --- | --- | --- |
| `{type:'string'}` | `"hi"` | none |
| `{type:'string'}` | `5` | `$ :: type :: expected string, got number` |
| `U` | `{name:'Ada'}` | none |
| `U` | `{}` | `$.name :: required :: required property is missing` |
| `U` | `{name:'',age:-1.5}` | `$.age :: type :: expected integer, got number`; `$.name :: minLength :: string is too short` |
| `U` | `{name:'a',age:-1}` | `$.age :: min :: number is below the minimum` |
| `{type:'object',properties:{a:{type:'any'}},additionalProperties:false}` | `{a:1,z:2,b:3}` | `$.b :: additional :: unexpected property`; `$.z :: additional :: unexpected property` |
| `{type:'array',items:{type:'number'},maxItems:2}` | `[1,'x',3]` | `$ :: maxItems :: array has too many items`; `$[1] :: type :: expected number, got string` |
| `{type:'string',nullable:true}` | `null` | none |
| `{type:'string'}` | `null` | `$ :: type :: expected string, got null` |
| `{type:'string',enum:['a','b']}` | `"c"` | `$ :: enum :: value is not one of the allowed values` |
| `{anyOf:[{type:'string'},{type:'number'}]}` | `true` | `$ :: anyOf :: value matches none of the alternatives` |
| `{type:'object',properties:{'a b':{type:'string'}}}` | `{'a b':1}` | `$["a b"] :: type :: expected string, got number` |
| `{type:'string',maxLength:1}` | `"😀"` | none |
| `{type:'integer'}` | `true` | `$ :: type :: expected integer, got boolean` |
| `{type:'integer'}` | `3.0` | none |
| `{type:'array',items:{type:'object',properties:{id:{type:'integer'}}}}` | `[{id:1},{id:'x'}]` | `$[1].id :: type :: expected integer, got string` |
| `{type:'strng'}` | any | schema error (`RangeError` / `ValueError`) |
| `{type:'string',minLength:1}` with `assertValid` | `""` | throws `ValidationError`, message `$: string is too short` |

## Language differences

- Python `tuple` counts as array; JS has no tuples.
- A JS `undefined` property value counts as absent; Python has no such value.
- Python ints above `2**53 - 1` are `unsupported` to match JS numbers. Python `3.0` and `3` are both valid integers.
- `Result.errors` is a tuple in Python and an array in JS.

## Out of scope

Regex `pattern`, string `format`, `$ref`, `allOf`/`oneOf`/`not`, defaults and coercion, transforms, custom validators, async validation, type inference, JSON Schema compatibility, localisation of messages, and schema serialisation.
