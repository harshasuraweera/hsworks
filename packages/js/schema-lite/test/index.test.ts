// Shared test vectors matching packages/py/schema-lite/tests/test_schema_lite.py and specs/schema-lite.md.
import { describe, expect, it } from 'vitest';
import {
  type Issue,
  type Schema,
  ValidationError,
  assertValid,
  isValid,
  validate,
} from '../src/index';

const U: Schema = {
  type: 'object',
  properties: {
    name: { type: 'string', minLength: 1 },
    age: { type: 'integer', min: 0, optional: true },
  },
};

const vectors: Array<[string, Schema, unknown, Issue[]]> = [
  ['string ok', { type: 'string' }, 'hi', []],
  [
    'string type mismatch',
    { type: 'string' },
    5,
    [{ path: '$', code: 'type', message: 'expected string, got number' }],
  ],
  ['object U valid', U, { name: 'Ada' }, []],
  [
    'object U missing required',
    U,
    {},
    [{ path: '$.name', code: 'required', message: 'required property is missing' }],
  ],
  [
    'object U sorted fields & multiple errors',
    U,
    { name: '', age: -1.5 },
    [
      { path: '$.age', code: 'type', message: 'expected integer, got number' },
      { path: '$.name', code: 'minLength', message: 'string is too short' },
    ],
  ],
  [
    'object U integer min',
    U,
    { name: 'a', age: -1 },
    [{ path: '$.age', code: 'min', message: 'number is below the minimum' }],
  ],
  [
    'object additionalProperties sorted',
    { type: 'object', properties: { a: { type: 'any' } }, additionalProperties: false },
    { a: 1, z: 2, b: 3 },
    [
      { path: '$.b', code: 'additional', message: 'unexpected property' },
      { path: '$.z', code: 'additional', message: 'unexpected property' },
    ],
  ],
  [
    'array maxItems and element error',
    { type: 'array', items: { type: 'number' }, maxItems: 2 },
    [1, 'x', 3],
    [
      { path: '$', code: 'maxItems', message: 'array has too many items' },
      { path: '$[1]', code: 'type', message: 'expected number, got string' },
    ],
  ],
  ['nullable string accepts null', { type: 'string', nullable: true }, null, []],
  [
    'non-nullable string rejects null',
    { type: 'string' },
    null,
    [{ path: '$', code: 'type', message: 'expected string, got null' }],
  ],
  [
    'enum mismatch',
    { type: 'string', enum: ['a', 'b'] },
    'c',
    [{ path: '$', code: 'enum', message: 'value is not one of the allowed values' }],
  ],
  [
    'anyOf mismatch',
    { anyOf: [{ type: 'string' }, { type: 'number' }] },
    true,
    [{ path: '$', code: 'anyOf', message: 'value matches none of the alternatives' }],
  ],
  [
    'quoted path with space',
    { type: 'object', properties: { 'a b': { type: 'string' } } },
    { 'a b': 1 },
    [{ path: '$["a b"]', code: 'type', message: 'expected string, got number' }],
  ],
  ['emoji code point length 1', { type: 'string', maxLength: 1 }, '😀', []],
  [
    'integer rejects boolean',
    { type: 'integer' },
    true,
    [{ path: '$', code: 'type', message: 'expected integer, got boolean' }],
  ],
  ['integer accepts 3.0', { type: 'integer' }, 3.0, []],
  [
    'nested array of objects path',
    { type: 'array', items: { type: 'object', properties: { id: { type: 'integer' } } } },
    [{ id: 1 }, { id: 'x' }],
    [{ path: '$[1].id', code: 'type', message: 'expected integer, got string' }],
  ],
];

describe('schema-lite', () => {
  it.each(vectors)('%s', (_label, schema, value, expected) => {
    const res = validate(schema, value);
    if (expected.length === 0) {
      expect(res).toEqual({ ok: true });
      expect(isValid(schema, value)).toBe(true);
      expect(() => assertValid(schema, value)).not.toThrow();
    } else {
      expect(res).toEqual({ ok: false, errors: expected });
      expect(isValid(schema, value)).toBe(false);
    }
  });

  it('throws RangeError on unknown schema type vector', () => {
    expect(() => validate({ type: 'strng' }, 'anything')).toThrow(RangeError);
  });

  it('throws ValidationError on assertValid vector', () => {
    expect(() => assertValid({ type: 'string', minLength: 1 }, '')).toThrow(ValidationError);
    try {
      assertValid({ type: 'string', minLength: 1 }, '');
    } catch (err) {
      expect(err).toBeInstanceOf(ValidationError);
      const ve = err as ValidationError;
      expect(ve.message).toBe('$: string is too short');
      expect(ve.errors).toEqual([{ path: '$', code: 'minLength', message: 'string is too short' }]);
    }
  });

  it('README example', () => {
    const schema = {
      type: 'object' as const,
      properties: {
        name: { type: 'string' as const, minLength: 1 },
        age: { type: 'integer' as const, min: 0, optional: true },
        tags: { type: 'array' as const, items: { type: 'string' as const }, maxItems: 3 },
      },
      additionalProperties: false,
    };

    expect(validate(schema, { name: 'Ada', tags: ['x'] })).toEqual({ ok: true });
    expect(validate(schema, { name: '', age: 1.5, tags: ['x', 2], extra: 1 })).toEqual({
      ok: false,
      errors: [
        { path: '$.age', code: 'type', message: 'expected integer, got number' },
        { path: '$.name', code: 'minLength', message: 'string is too short' },
        { path: '$.tags[1]', code: 'type', message: 'expected string, got number' },
        { path: '$.extra', code: 'additional', message: 'unexpected property' },
      ],
    });
    expect(isValid(schema, {})).toBe(false);
    expect(() => assertValid(schema, { name: '' })).toThrowError(
      '$.name: string is too short (and 1 more)',
    );
  });

  it('supports all node types and bounds', () => {
    expect(validate({ type: 'any' }, { x: 1 })).toEqual({ ok: true });
    expect(validate({ type: 'any' }, Number.NaN)).toEqual({ ok: true });
    expect(validate({ type: 'boolean' }, false)).toEqual({ ok: true });
    expect(validate({ type: 'null' }, null)).toEqual({ ok: true });
    expect(validate({ type: 'number', min: 1.5, max: 2.5 }, 2.0)).toEqual({ ok: true });
    expect(validate({ type: 'number', min: 1.5, max: 2.5 }, 1.0)).toEqual({
      ok: false,
      errors: [{ path: '$', code: 'min', message: 'number is below the minimum' }],
    });
    expect(validate({ type: 'number', min: 1.5, max: 2.5 }, 3.0)).toEqual({
      ok: false,
      errors: [{ path: '$', code: 'max', message: 'number is above the maximum' }],
    });
    expect(validate({ type: 'string', maxLength: 1 }, 'e\u0301')).toEqual({
      ok: false,
      errors: [{ path: '$', code: 'maxLength', message: 'string is too long' }],
    });
    expect(validate({ type: 'array', minItems: 2 }, [1])).toEqual({
      ok: false,
      errors: [{ path: '$', code: 'minItems', message: 'array has too few items' }],
    });
    expect(validate({ type: 'array' }, [1, 'two', null])).toEqual({ ok: true });
    expect(validate({ type: 'object' }, {})).toEqual({ ok: true });
    expect(validate({ anyOf: [{ type: 'string' }, { type: 'number' }] }, 42)).toEqual({ ok: true });
  });

  it('formats paths accurately', () => {
    const schema: Schema = {
      type: 'object',
      properties: {
        user: {
          type: 'object',
          properties: {
            tags: { type: 'array', items: { type: 'string' } },
          },
        },
        'x.y': { type: 'array', items: { type: 'number' } },
        '': { type: 'boolean' },
        'a"b\\c': { type: 'string' },
        '0abc': { type: 'string' },
        café: { type: 'string' },
      },
    };
    const res = validate(schema, {
      user: { tags: ['a', 'b', 3] },
      'x.y': ['bad'],
      '': 'no',
      'a"b\\c': 1,
      '0abc': 2,
      café: 3,
    });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.errors.map((e) => e.path)).toEqual([
        '$[""]',
        '$["0abc"]',
        '$["a\\"b\\\\c"]',
        '$["café"]',
        '$.user.tags[2]',
        '$["x.y"][0]',
      ]);
    }
  });

  it('handles enum type-awareness', () => {
    expect(isValid({ type: 'number', enum: [1] }, 1.0)).toBe(true);
    expect(isValid({ type: 'any', enum: [1] }, true)).toBe(false);
    expect(isValid({ type: 'any', enum: [true, null] }, null)).toBe(true);
    expect(isValid({ type: 'any', enum: [true] }, null)).toBe(false);
  });

  it('does not mutate schema or value', () => {
    const schema: Schema = {
      type: 'object',
      properties: { a: { type: 'string', optional: true } },
    };
    const value = { b: 1 };
    Object.freeze(schema);
    Object.freeze(schema.properties);
    Object.freeze(value);
    expect(validate(schema, value)).toEqual({ ok: true });
  });
});
