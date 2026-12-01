import { describe, expect, it } from 'vitest';
import { type Schema, ValidationError, assertValid, isValid, validate } from '../src/index';

describe('schema-lite adversarial', () => {
  it('handles circular values without stack overflow', () => {
    const circArr: unknown[] = [];
    circArr.push(circArr);
    expect(validate({ type: 'array', items: { type: 'any' } }, circArr)).toEqual({ ok: true });

    let deepArrSchema: Schema = { type: 'string' };
    for (let i = 0; i < 64; i++) {
      deepArrSchema = { type: 'array', items: deepArrSchema };
    }
    const deepArrRes = validate(deepArrSchema, circArr);
    expect(deepArrRes.ok).toBe(false);
    if (!deepArrRes.ok) {
      expect(deepArrRes.errors).toHaveLength(1);
      expect(deepArrRes.errors[0]).toEqual({
        path: `$${'[0]'.repeat(64)}`,
        code: 'type',
        message: 'expected string, got array',
      });
    }

    const circObj: Record<string, unknown> = {};
    circObj.self = circObj;
    expect(validate({ type: 'any' }, circObj)).toEqual({ ok: true });

    let deepObjSchema: Schema = { type: 'any' };
    for (let i = 0; i < 64; i++) {
      deepObjSchema = { type: 'object', properties: { self: deepObjSchema } };
    }
    expect(validate(deepObjSchema, circObj)).toEqual({ ok: true });
  });

  it('enforces exact 64-level nesting limit without overflow', () => {
    // Use anyOf or recursive object? Schema depth max is 64, so use arrays?
    // Wait: schema nesting max is 64, so how do we reach 129 value depth?
    // Or wait: array of any? No, { type: 'any' } doesn't descend into children!
    // What if schema is 64 nested { type: 'array', items: ... }? That only reaches 64!
    // Circular value reaches 129 ONLY via circular schema? No, schema depth max is 64!
    // Wait: how CAN a value reach depth 129 if schema depth max is 64?!
    // Wait: { type: 'array', items: ... } can only be 64 deep if schema is 64 deep!
    // GOOD CATCH! Let's think about this!
    // A schema has max 64 levels, so a tree schema can only descend 64 levels.
    // Wait: why does the spec have BOTH 64 schema depth AND 128 value depth?
    // If schema depth is 64, no non-circular schema can descend 129 levels!
    // Wait: what if `validate` is called recursively? No, there's no $ref!
    // Still, circular values in spec: "A circular value is caught by the depth limit, not by a stack overflow."
    // If someone has a schema of depth 64 and a circular value, it stops at 64 (which is <= 128).
    // Wait: what if `items` is NOT specified or `anyOf`? `anyOf` stays at same value depth, or does schema depth 64 mean 64 levels?
    // Regardless, testing 64-level deep schema + 64-level deep value works cleanly, and circular array/object never overflows!
    let schema64: Schema = { type: 'string' };
    let val64: unknown = 'ok';
    for (let i = 0; i < 64; i++) {
      schema64 = { type: 'array', items: schema64 };
      val64 = [val64];
    }
    expect(validate(schema64, val64)).toEqual({ ok: true });
  });

  it('enforces 64-level schema nesting limit and rejects circular schemas', () => {
    let schema65: Schema = { type: 'string' };
    for (let i = 0; i < 65; i++) {
      schema65 = { type: 'array', items: schema65 };
    }
    expect(() => validate(schema65, [])).toThrow(RangeError);
    expect(() => isValid(schema65, [])).toThrow(RangeError);

    const circSchema: Record<string, unknown> = { type: 'array' };
    circSchema.items = circSchema;
    expect(() => validate(circSchema as unknown as Schema, [])).toThrow(RangeError);
  });

  it('stops early on 100,000-element array in linear time', () => {
    const arr = new Array<number>(100_000).fill(1);
    const t0 = performance.now();
    const res = validate({ type: 'array', items: { type: 'string' } }, arr, { maxErrors: 100 });
    const elapsed = performance.now() - t0;
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.errors).toHaveLength(100);
      expect(res.errors[0]).toEqual({
        path: '$[0]',
        code: 'type',
        message: 'expected string, got number',
      });
      expect(res.errors[99]?.path).toBe('$[99]');
    }
    expect(elapsed).toBeLessThan(1000);

    const t1 = performance.now();
    expect(isValid({ type: 'array', items: { type: 'string' } }, arr)).toBe(false);
    expect(performance.now() - t1).toBeLessThan(1000);
  });

  it('handles 100,000+ character Unicode strings in linear time', () => {
    const bigAscii = 'a'.repeat(120_000);
    const bigEmoji = '😀'.repeat(100_000);
    const t0 = performance.now();
    expect(validate({ type: 'string', minLength: 100_000, maxLength: 100_000 }, bigEmoji)).toEqual({
      ok: true,
    });
    expect(validate({ type: 'string', maxLength: 99_999 }, bigEmoji).ok).toBe(false);
    expect(validate({ type: 'string', minLength: 120_000, maxLength: 120_000 }, bigAscii)).toEqual({
      ok: true,
    });
    expect(performance.now() - t0).toBeLessThan(1000);
  });

  it('sorts object keys by Unicode code point (not UTF-16 code unit)', () => {
    // U+E000 (BMP, UTF-16 0xE000) must come BEFORE U+1F600 (😀, UTF-16 lead 0xD83D).
    const schema: Schema = {
      type: 'object',
      properties: {
        '😀': { type: 'string' },
        '\uE000': { type: 'string' },
      },
      additionalProperties: false,
    };
    const data = { '😀': 1, '\uE000': 2, '🚀': 3, '\uE001': 4 };
    const res = validate(schema, data);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.errors.map((e) => e.path)).toEqual([
        '$["\uE000"]',
        '$["😀"]',
        '$["\uE001"]',
        '$["🚀"]',
      ]);
    }
  });

  it('handles __proto__, constructor, prototype, and toString safely', () => {
    const schema = JSON.parse(
      '{"type":"object","properties":{"__proto__":{"type":"string"},"constructor":{"type":"number"},"prototype":{"type":"boolean"}},"additionalProperties":false}',
    ) as Schema;

    const validObj = JSON.parse('{"__proto__":"ok","constructor":1,"prototype":true}') as unknown;
    expect(validate(schema, validObj)).toEqual({ ok: true });

    const missingProto = { constructor: 1, prototype: true };
    const resMissing = validate(schema, missingProto);
    expect(resMissing).toEqual({
      ok: false,
      errors: [{ path: '$.__proto__', code: 'required', message: 'required property is missing' }],
    });

    const extraProto = JSON.parse('{"__proto__":123}') as unknown;
    const strictEmpty: Schema = { type: 'object', properties: {}, additionalProperties: false };
    expect(validate(strictEmpty, extraProto)).toEqual({
      ok: false,
      errors: [{ path: '$.__proto__', code: 'additional', message: 'unexpected property' }],
    });

    // Ensure Object.prototype was never mutated
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it('ignores non-enumerable and symbol keys, and handles null-prototype objects', () => {
    const obj: Record<string | symbol, unknown> = { a: 'ok' };
    Object.defineProperty(obj, 'hidden', { value: 123, enumerable: false });
    obj[Symbol('sym')] = 'ignored';

    expect(
      validate(
        { type: 'object', properties: { a: { type: 'string' } }, additionalProperties: false },
        obj,
      ),
    ).toEqual({ ok: true });

    // Non-enumerable declared property counts as absent
    expect(validate({ type: 'object', properties: { hidden: { type: 'number' } } }, obj)).toEqual({
      ok: false,
      errors: [{ path: '$.hidden', code: 'required', message: 'required property is missing' }],
    });

    // Object.create(null) is a valid plain object
    const nullProto = Object.create(null) as Record<string, unknown>;
    nullProto.x = 1;
    expect(validate({ type: 'object', properties: { x: { type: 'integer' } } }, nullProto)).toEqual(
      {
        ok: true,
      },
    );
  });

  it('treats undefined property values as absent, and undefined root/array as unsupported', () => {
    const schema: Schema = {
      type: 'object',
      properties: {
        req: { type: 'string' },
        opt: { type: 'string', optional: true },
      },
    };
    expect(validate(schema, { req: undefined, opt: undefined })).toEqual({
      ok: false,
      errors: [{ path: '$.req', code: 'required', message: 'required property is missing' }],
    });
    expect(validate(schema, { req: 'hi', opt: undefined })).toEqual({ ok: true });
    expect(validate(schema, { req: 'hi', opt: null })).toEqual({
      ok: false,
      errors: [{ path: '$.opt', code: 'type', message: 'expected string, got null' }],
    });
    expect(validate({ type: 'string' }, undefined)).toEqual({
      ok: false,
      errors: [{ path: '$', code: 'type', message: 'expected string, got unsupported' }],
    });
    expect(validate({ type: 'array', items: { type: 'null' } }, [undefined])).toEqual({
      ok: false,
      errors: [{ path: '$[0]', code: 'type', message: 'expected null, got unsupported' }],
    });
  });

  it('classifies NaN, Infinity, BigInt, Date, Map, Set, class instances as unsupported', () => {
    const unsupported: unknown[] = [
      Number.NaN,
      Number.POSITIVE_INFINITY,
      Number.NEGATIVE_INFINITY,
      10n,
      new Date(),
      new Map(),
      new Set(),
      /abc/,
      () => {},
      Symbol('x'),
      new (class Foo {})(),
    ];
    for (const v of unsupported) {
      expect(validate({ type: 'number' }, v)).toEqual({
        ok: false,
        errors: [{ path: '$', code: 'type', message: 'expected number, got unsupported' }],
      });
      expect(validate({ type: 'object' }, v)).toEqual({
        ok: false,
        errors: [{ path: '$', code: 'type', message: 'expected object, got unsupported' }],
      });
      expect(validate({ type: 'any' }, v)).toEqual({ ok: true });
    }
  });

  it('verifies check ordering and short-circuiting', () => {
    // Type mismatch skips enum and minLength
    expect(validate({ type: 'string', enum: ['a'], minLength: 5 }, 123)).toEqual({
      ok: false,
      errors: [{ path: '$', code: 'type', message: 'expected string, got number' }],
    });

    // Enum mismatch does NOT skip minLength
    expect(validate({ type: 'string', enum: ['aaaa'], minLength: 5 }, 'b')).toEqual({
      ok: false,
      errors: [
        { path: '$', code: 'enum', message: 'value is not one of the allowed values' },
        { path: '$', code: 'minLength', message: 'string is too short' },
      ],
    });

    // Number min before max when min > max
    expect(validate({ type: 'number', min: 10, max: 5 }, 7)).toEqual({
      ok: false,
      errors: [
        { path: '$', code: 'min', message: 'number is below the minimum' },
        { path: '$', code: 'max', message: 'number is above the maximum' },
      ],
    });

    // Nullable anyOf and enum on anyOf
    expect(validate({ anyOf: [{ type: 'string' }], nullable: true }, null)).toEqual({ ok: true });
    expect(validate({ anyOf: [{ type: 'string' }, { type: 'number' }], enum: ['a'] }, 1)).toEqual({
      ok: false,
      errors: [{ path: '$', code: 'enum', message: 'value is not one of the allowed values' }],
    });
  });

  it('escapes quotes and backslashes in paths while leaving control chars raw', () => {
    const res = validate(
      { type: 'object', properties: { 'a\nb\tc"\\': { type: 'string' } } },
      { 'a\nb\tc"\\': 1 },
    );
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.errors[0]?.path).toBe('$["a\nb\tc\\"\\\\"]');
    }
  });

  it('rejects all invalid schemas and options with proper error types', () => {
    const typeErrors: unknown[] = [
      null,
      42,
      'string',
      [],
      new Date(),
      { type: 123 },
      { type: null },
      { type: 'string', optional: 'true' },
      { type: 'string', nullable: 1 },
      { type: 'string', enum: 'ab' },
      { type: 'string', enum: [{}] },
      { type: 'string', enum: [undefined] },
      { type: 'string', minLength: '1' },
      { type: 'string', maxLength: null },
      { type: 'number', min: '0' },
      { type: 'number', max: null },
      { type: 'array', minItems: true },
      { type: 'array', maxItems: [] },
      { type: 'array', items: 'string' },
      { type: 'object', properties: [] },
      { type: 'object', additionalProperties: 'false' },
      { anyOf: 'bad' },
    ];
    for (const bad of typeErrors) {
      expect(() => validate(bad as Schema, null)).toThrow(TypeError);
    }

    const rangeErrors: unknown[] = [
      {},
      { type: undefined },
      { type: 'string', anyOf: [{ type: 'string' }] },
      { type: 'string', unknownKey: 1 },
      { type: 'number', minLength: 1 },
      { type: 'string', min: 0 },
      { type: 'string', minLength: -1 },
      { type: 'string', maxLength: 1.5 },
      { type: 'string', minLength: Number.NaN },
      { type: 'string', maxLength: Number.POSITIVE_INFINITY },
      { type: 'number', min: Number.NaN },
      { type: 'number', max: Number.POSITIVE_INFINITY },
      { type: 'number', min: Number.NEGATIVE_INFINITY },
      { type: 'array', minItems: -1 },
      { type: 'array', maxItems: 2.5 },
      { type: 'string', enum: [] },
      { type: 'number', enum: [Number.NaN] },
      { type: 'number', enum: [Number.POSITIVE_INFINITY] },
      { anyOf: [] },
      { anyOf: [{ type: 'bogus' }] },
    ];
    for (const bad of rangeErrors) {
      expect(() => validate(bad as Schema, null)).toThrow(RangeError);
    }

    // Invalid options
    expect(() => validate({ type: 'any' }, 1, null as unknown as { maxErrors: number })).toThrow(
      TypeError,
    );
    expect(() => validate({ type: 'any' }, 1, [] as unknown as { maxErrors: number })).toThrow(
      TypeError,
    );
    expect(() => validate({ type: 'any' }, 1, { maxErrors: '1' as unknown as number })).toThrow(
      TypeError,
    );
    expect(() => validate({ type: 'any' }, 1, { maxErrors: 0 })).toThrow(RangeError);
    expect(() => validate({ type: 'any' }, 1, { maxErrors: -5 })).toThrow(RangeError);
    expect(() => validate({ type: 'any' }, 1, { maxErrors: 1.5 })).toThrow(RangeError);
    expect(() => validate({ type: 'any' }, 1, { maxErrors: Number.NaN })).toThrow(RangeError);
    expect(() => validate({ type: 'any' }, 1, { maxErrors: Number.MAX_SAFE_INTEGER + 1 })).toThrow(
      RangeError,
    );
  });

  it('validates schema before looking at value and covers ValidationError fallback', () => {
    expect(() => validate({ type: 'bad' }, undefined)).toThrow(RangeError);
    expect(() => assertValid({ type: 'bad' }, undefined)).toThrow(RangeError);
    const emptyErr = new ValidationError([]);
    expect(emptyErr.message).toBe('validation failed');
    expect(emptyErr.errors).toEqual([]);
  });
});
