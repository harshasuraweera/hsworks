// Shared test vectors matching specs/safe-json.md and packages/py/safe-json/tests/test_safe_json.py.
import { describe, expect, it } from 'vitest';
import { parseOr, safeParse, safeStringify } from '../src/index';

describe('safeParse shared vectors', () => {
  it('parses valid JSON values', () => {
    expect(safeParse('{"a":[1,2,{"b":null}]}')).toEqual({
      ok: true,
      value: { a: [1, 2, { b: null }] },
    });
    expect(safeParse(' [1] ')).toEqual({ ok: true, value: [1] });
    expect(safeParse('"a\\u00e9"')).toEqual({ ok: true, value: 'aé' });
    expect(safeParse('{"a":1,"a":2}')).toEqual({ ok: true, value: { a: 2 } });
    const negZero = safeParse('-0');
    expect(negZero.ok).toBe(true);
    if (negZero.ok) {
      expect(Object.is(negZero.value, 0)).toBe(true);
    }
  });

  it('returns structured errors on invalid JSON', () => {
    const cases: Array<[string, string, number]> = [
      ['', 'syntax', 0],
      ['   ', 'syntax', 3],
      ['\ufeff1', 'syntax', 0],
      ['{"a":1,}', 'syntax', 7],
      ['[1,2', 'syntax', 4],
      ['NaN', 'syntax', 0],
      ['01', 'syntax', 1],
      ['12345678901234567890', 'unsafe_integer', 0],
      ['1e400', 'number_range', 0],
    ];
    for (const [input, code, index] of cases) {
      const res = safeParse(input);
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.error.code).toBe(code);
        expect(res.error.index).toBe(index);
        expect(typeof res.error.message).toBe('string');
      }
    }
  });

  it('handles unsafeIntegers modes', () => {
    const raw = '12345678901234567890';
    expect(safeParse(raw, { unsafeIntegers: 'string' })).toEqual({
      ok: true,
      value: '12345678901234567890',
    });
    expect(safeParse(raw, { unsafeIntegers: 'bigint' })).toEqual({
      ok: true,
      value: 12345678901234567890n,
    });
    expect(safeParse(raw, { unsafeIntegers: 'number' })).toEqual({
      ok: true,
      value: Number(raw),
    });
  });

  it('parses literals, escapes, and underflow', () => {
    expect(safeParse('true')).toEqual({ ok: true, value: true });
    expect(safeParse('false')).toEqual({ ok: true, value: false });
    expect(safeParse('null')).toEqual({ ok: true, value: null });
    expect(safeParse('1e-400')).toEqual({ ok: true, value: 0 });
    expect(safeParse('"\\"\\\\\\/\\b\\f\\n\\r\\t\\u0041"')).toEqual({
      ok: true,
      value: '"\\/\b\f\n\r\tA',
    });
  });

  it('preserves first key position on duplicate keys', () => {
    const res = safeParse('{"a":1,"b":2,"a":3}');
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(Object.keys(res.value as Record<string, unknown>)).toEqual(['a', 'b']);
      expect(res.value).toEqual({ a: 3, b: 2 });
    }
  });
});

describe('parseOr', () => {
  it('returns parsed value on success and fallback on failure', () => {
    expect(parseOr('{"x":1}', null)).toEqual({ x: 1 });
    expect(parseOr('nope', null)).toBeNull();
    expect(parseOr('12345678901234567890', 'fallback')).toBe('fallback');
    expect(parseOr('12345678901234567890', null, { unsafeIntegers: 'bigint' })).toBe(
      12345678901234567890n,
    );
  });
});

describe('safeStringify shared vectors', () => {
  it('serializes basic values', () => {
    expect(safeStringify({ a: 1, b: [true, null, 'x'] })).toEqual({
      ok: true,
      value: '{"a":1,"b":[true,null,"x"]}',
    });
  });

  it('handles circular references in all modes', () => {
    const o: { name: string; self?: unknown } = { name: 'x' };
    o.self = o;
    expect(safeStringify(o)).toEqual({ ok: true, value: '{"name":"x","self":"[Circular]"}' });
    expect(safeStringify(o, { circular: 'omit' })).toEqual({ ok: true, value: '{"name":"x"}' });
    const errRes = safeStringify(o, { circular: 'error' });
    expect(errRes.ok).toBe(false);
    if (!errRes.ok) {
      expect(errRes.error.code).toBe('circular');
    }

    const arr: unknown[] = [1];
    arr.push(arr);
    expect(safeStringify(arr, { circular: 'omit' })).toEqual({ ok: true, value: '[1,null]' });
  });

  it('allows shared non-ancestor references', () => {
    const s = {};
    expect(safeStringify({ a: s, b: s })).toEqual({ ok: true, value: '{"a":{},"b":{}}' });
  });

  it('handles bigint values', () => {
    expect(safeStringify({ n: 123n })).toEqual({ ok: true, value: '{"n":123}' });
    const big = 2n ** 64n;
    expect(safeStringify({ n: big })).toEqual({
      ok: true,
      value: '{"n":"18446744073709551616"}',
    });
    expect(safeStringify({ n: big }, { bigint: 'number' })).toEqual({
      ok: true,
      value: '{"n":18446744073709551616}',
    });
    const errRes = safeStringify({ n: big }, { bigint: 'error' });
    expect(errRes.ok).toBe(false);
    if (!errRes.ok) {
      expect(errRes.error.code).toBe('bigint');
    }
  });

  it('handles non-finite numbers and ECMAScript number formatting', () => {
    expect(safeStringify([Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY])).toEqual(
      {
        ok: true,
        value: '[null,null,null]',
      },
    );
    const errRes = safeStringify([Number.NaN], { nonFinite: 'error' });
    expect(errRes.ok).toBe(false);
    if (!errRes.ok) {
      expect(errRes.error.code).toBe('non_finite');
    }

    expect(safeStringify([1e21, 1e-7, 0.000001, 0.1 + 0.2, -0, 123456789012345680000])).toEqual({
      ok: true,
      value: '[1e+21,1e-7,0.000001,0.30000000000000004,0,123456789012345680000]',
    });
  });

  it('formats with space, string escaping, and sortKeys', () => {
    expect(safeStringify({ a: [1, 2], b: {} }, { space: 2 })).toEqual({
      ok: true,
      value: '{\n  "a": [\n    1,\n    2\n  ],\n  "b": {}\n}',
    });
    expect(safeStringify('a"b\\c\n\u0001é')).toEqual({
      ok: true,
      value: '"a\\"b\\\\c\\n\\u0001é"',
    });
    expect(safeStringify({ b: 1, a: 2 }, { sortKeys: true })).toEqual({
      ok: true,
      value: '{"a":2,"b":1}',
    });
  });

  it('rejects unsupported values', () => {
    const r1 = safeStringify(undefined);
    expect(r1.ok).toBe(false);
    if (!r1.ok) expect(r1.error.code).toBe('unsupported');

    const r2 = safeStringify({ f() {} });
    expect(r2.ok).toBe(false);
    if (!r2.ok) expect(r2.error.code).toBe('unsupported');
  });
});

describe('README examples', () => {
  it('runs every README example accurately', () => {
    expect(safeParse('{"a":[1,2]}')).toEqual({ ok: true, value: { a: [1, 2] } });
    const bad = safeParse('{"a":1,}');
    expect(bad.ok).toBe(false);
    if (!bad.ok) {
      expect(bad.error.code).toBe('syntax');
      expect(bad.error.index).toBe(7);
    }
    expect(safeParse('12345678901234567890', { unsafeIntegers: 'bigint' })).toEqual({
      ok: true,
      value: 12345678901234567890n,
    });
    expect(parseOr('nope', null)).toBeNull();

    const o: { name: string; self?: unknown } = { name: 'x' };
    o.self = o;
    expect(safeStringify(o)).toEqual({ ok: true, value: '{"name":"x","self":"[Circular]"}' });
    expect(safeStringify({ n: 2n ** 64n })).toEqual({
      ok: true,
      value: '{"n":"18446744073709551616"}',
    });
    expect(safeStringify({ a: [1] }, { space: 2 })).toEqual({
      ok: true,
      value: '{\n  "a": [\n    1\n  ]\n}',
    });
  });
});

describe('programmer errors', () => {
  it('throws TypeError or RangeError on invalid arguments and options', () => {
    expect(() => safeParse(123 as unknown as string)).toThrow(TypeError);
    expect(() => safeParse(null as unknown as string)).toThrow(TypeError);
    expect(() => safeParse('{}', null as unknown as object)).toThrow(TypeError);
    expect(() => safeParse('{}', [] as unknown as object)).toThrow(TypeError);
    expect(() => safeParse('{}', { unsafeIntegers: null as unknown as 'error' })).toThrow(
      TypeError,
    );
    expect(() => safeParse('{}', { unsafeIntegers: 'bad' as unknown as 'error' })).toThrow(
      RangeError,
    );
    expect(() => parseOr(123 as unknown as string, null)).toThrow(TypeError);

    expect(() => safeStringify({}, null as unknown as object)).toThrow(TypeError);
    expect(() => safeStringify({}, [] as unknown as object)).toThrow(TypeError);
    expect(() => safeStringify({}, { space: '2' as unknown as number })).toThrow(TypeError);
    expect(() => safeStringify({}, { space: -1 })).toThrow(RangeError);
    expect(() => safeStringify({}, { space: 11 })).toThrow(RangeError);
    expect(() => safeStringify({}, { space: 1.5 })).toThrow(RangeError);
    expect(() => safeStringify({}, { space: Number.NaN })).toThrow(RangeError);
    expect(() => safeStringify({}, { circular: null as unknown as 'error' })).toThrow(TypeError);
    expect(() => safeStringify({}, { circular: 'bad' as unknown as 'error' })).toThrow(RangeError);
    expect(() => safeStringify({}, { bigint: 1 as unknown as 'string' })).toThrow(TypeError);
    expect(() => safeStringify({}, { bigint: 'bad' as unknown as 'string' })).toThrow(RangeError);
    expect(() => safeStringify({}, { nonFinite: null as unknown as 'null' })).toThrow(TypeError);
    expect(() => safeStringify({}, { nonFinite: 'bad' as unknown as 'null' })).toThrow(RangeError);
    expect(() => safeStringify({}, { sortKeys: 'true' as unknown as boolean })).toThrow(TypeError);
  });
});
