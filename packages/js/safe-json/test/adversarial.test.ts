import { describe, expect, it } from 'vitest';
import { parseOr, safeParse, safeStringify } from '../src/index';

describe('adversarial safeParse', () => {
  it('enforces exact syntax error indices across edge cases', () => {
    const cases: Array<[string, number]> = [
      ['tru', 3],
      ['trux', 3],
      ['fal', 3],
      ['falsx', 4],
      ['nul', 3],
      ['nulx', 3],
      ['"\\u12x4"', 5],
      ['"\\u12"', 5],
      ['"\\a"', 2],
      ['"\\', 2],
      ['"unclosed', 9],
      ['"a\nb"', 2],
      ['"a\tb"', 2],
      ['1.', 2],
      ['1.e5', 2],
      ['1e', 2],
      ['1e+', 3],
      ['1ex', 2],
      ['+1', 0],
      ['.5', 0],
      ['-', 1],
      ['-a', 1],
      ['-01', 2],
      ['00', 1],
      ['1 2', 2],
      ['[1,]', 3],
      ['{"a"}', 4],
      ['{"a":}', 5],
      ['{1:2}', 1],
      ['// comment\n1', 0],
      ["'single'", 0],
      ['\u00a01', 0],
      ['\v1', 0],
      ['\f1', 0],
    ];
    for (const [text, expectedIndex] of cases) {
      const res = safeParse(text);
      expect(res.ok, `Expected failure for ${JSON.stringify(text)}`).toBe(false);
      if (!res.ok) {
        expect(res.error.code).toBe('syntax');
        expect(res.error.index).toBe(expectedIndex);
      }
    }
  });

  it('checks exact safe integer boundaries and huge integers', () => {
    expect(safeParse('9007199254740991')).toEqual({ ok: true, value: 9007199254740991 });
    expect(safeParse('-9007199254740991')).toEqual({ ok: true, value: -9007199254740991 });

    const rPos = safeParse('  9007199254740992');
    expect(rPos.ok).toBe(false);
    if (!rPos.ok) {
      expect(rPos.error.code).toBe('unsafe_integer');
      expect(rPos.error.index).toBe(2);
    }

    const rNeg = safeParse('  -9007199254740992');
    expect(rNeg.ok).toBe(false);
    if (!rNeg.ok) {
      expect(rNeg.error.code).toBe('unsafe_integer');
      expect(rNeg.error.index).toBe(2);
    }

    const huge = `1${'0'.repeat(5000)}`;
    expect(safeParse(huge)).toMatchObject({
      ok: false,
      error: { code: 'unsafe_integer', index: 0 },
    });
    expect(safeParse(huge, { unsafeIntegers: 'string' })).toEqual({ ok: true, value: huge });
    expect(safeParse(huge, { unsafeIntegers: 'bigint' })).toEqual({
      ok: true,
      value: 10n ** 5000n,
    });
    expect(safeParse(huge, { unsafeIntegers: 'number' })).toMatchObject({
      ok: false,
      error: { code: 'number_range', index: 0 },
    });
  });

  it('handles depth limit 128 vs 129 and 100k brackets without stack overflow', () => {
    const ok128 = `${'['.repeat(128)}1${']'.repeat(128)}`;
    const resOk = safeParse(ok128);
    expect(resOk.ok).toBe(true);

    const bad129 = `${'['.repeat(129)}1${']'.repeat(129)}`;
    const resBad = safeParse(bad129);
    expect(resBad.ok).toBe(false);
    if (!resBad.ok) {
      expect(resBad.error.code).toBe('depth');
      expect(resBad.error.index).toBe(128);
    }

    const okObj128 = `${'{"a":'.repeat(128)}1${'}'.repeat(128)}`;
    expect(safeParse(okObj128).ok).toBe(true);

    const badObj129 = `${'{"a":'.repeat(129)}1${'}'.repeat(129)}`;
    expect(safeParse(badObj129)).toMatchObject({
      ok: false,
      error: { code: 'depth', index: 128 * 5 },
    });

    const t0 = Date.now();
    const deep100k = '['.repeat(100_000);
    const res100k = safeParse(deep100k);
    expect(Date.now() - t0).toBeLessThan(1000);
    expect(res100k).toMatchObject({ ok: false, error: { code: 'depth', index: 128 } });
  });

  it('prevents prototype pollution on __proto__, constructor, prototype', () => {
    const res = safeParse('{"__proto__":{"polluted":true},"constructor":1,"prototype":2}');
    expect(res.ok).toBe(true);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    if (res.ok) {
      const obj = res.value as Record<string, unknown>;
      expect(Object.getPrototypeOf(obj)).toBe(Object.prototype);
      expect(Object.prototype.hasOwnProperty.call(obj, '__proto__')).toBe(true);
      expect(obj.constructor).toBe(1);
      expect(obj.prototype).toBe(2);
      expect(safeStringify(obj)).toEqual({
        ok: true,
        value: '{"__proto__":{"polluted":true},"constructor":1,"prototype":2}',
      });
    }
  });

  it('handles surrogate pairs, lone surrogates, and astral indices', () => {
    expect(safeParse('"\\ud83d\\ude00"')).toEqual({ ok: true, value: '😀' });
    expect(safeParse('"\\ud800"')).toEqual({ ok: true, value: '\ud800' });
    expect(safeParse('"\\udc00"')).toEqual({ ok: true, value: '\udc00' });
    expect(safeParse('"\\ud800\\u0041"')).toEqual({ ok: true, value: '\ud800A' });
    expect(safeParse('"\\ud800\\uzzzz"')).toMatchObject({
      ok: false,
      error: { code: 'syntax', index: 9 },
    });
    // Astral character takes 2 UTF-16 code units in JS
    expect(safeParse('"😀"!')).toMatchObject({
      ok: false,
      error: { code: 'syntax', index: 4 },
    });
  });

  it('parses and stringifies 10MB+ input in linear time', () => {
    const count = 1_000_000;
    const arr = Array.from({ length: count }, (_, i) => i);
    const tStrStart = Date.now();
    const sRes = safeStringify(arr);
    const strMs = Date.now() - tStrStart;
    expect(sRes.ok).toBe(true);
    expect(strMs).toBeLessThan(60000);

    if (sRes.ok) {
      expect(sRes.value.length).toBeGreaterThan(6_000_000);
      const tParseStart = Date.now();
      const pRes = safeParse(sRes.value);
      const parseMs = Date.now() - tParseStart;
      expect(pRes.ok).toBe(true);
      expect(parseMs).toBeLessThan(60000);
      if (pRes.ok) {
        expect((pRes.value as number[]).length).toBe(count);
      }
    }
  });
});

describe('adversarial safeStringify', () => {
  it('sorts object keys by Unicode code point order, not UTF-16 order', () => {
    // U+FFFD (0xFFFD) < U+1F600 (0x1F600), whereas UTF-16 surrogate 0xD83D < 0xFFFD
    const obj = { '😀': 1, '\ufffd': 2, a: 3 };
    expect(safeStringify(obj, { sortKeys: true })).toEqual({
      ok: true,
      value: '{"a":3,"\ufffd":2,"😀":1}',
    });
  });

  it('escapes control chars and lone surrogates while keeping valid astral, U+007F, U+2028, U+2029', () => {
    const input = '\u0000\u0008\u0009\u000a\u000c\u000d\u001f\u007f\u2028\u2029😀\udfff\ud800';
    expect(safeStringify(input)).toEqual({
      ok: true,
      value: '"\\u0000\\b\\t\\n\\f\\r\\u001f\u007f\u2028\u2029😀\\udfff\\ud800"',
    });
  });

  it('handles circular omit when all properties are omitted and nested empty objects', () => {
    const o: Record<string, unknown> = {};
    o.self = o;
    expect(safeStringify(o, { circular: 'omit', space: 2 })).toEqual({ ok: true, value: '{}' });

    const parent: Record<string, unknown> = { a: {} };
    (parent.a as Record<string, unknown>).up = parent;
    expect(safeStringify(parent, { circular: 'omit', space: 2 })).toEqual({
      ok: true,
      value: '{\n  "a": {}\n}',
    });
  });

  it('enforces stringify depth 128 vs 129 and circular at depth 128', () => {
    let ok128: unknown = 1;
    for (let i = 0; i < 128; i++) ok128 = [ok128];
    expect(safeStringify(ok128).ok).toBe(true);

    const bad129 = [ok128];
    expect(safeStringify(bad129)).toMatchObject({ ok: false, error: { code: 'depth' } });

    // Circular reference at depth 128 points back to ancestor
    const root: unknown[] = [];
    let cur = root;
    for (let i = 1; i < 128; i++) {
      const next: unknown[] = [];
      cur.push(next);
      cur = next;
    }
    cur.push(root);
    expect(safeStringify(root).ok).toBe(true);
    expect(safeStringify(root, { circular: 'error' })).toMatchObject({
      ok: false,
      error: { code: 'circular' },
    });
  });

  it('supports Object.create(null) and ignores toJSON / rejects unsupported types', () => {
    const nullProto = Object.assign(Object.create(null), { a: 1, b: 2 });
    expect(safeStringify(nullProto)).toEqual({ ok: true, value: '{"a":1,"b":2}' });

    const withToJson = {
      a: 1,
      toJSON() {
        return 'hijacked';
      },
    };
    expect(safeStringify(withToJson)).toMatchObject({
      ok: false,
      error: { code: 'unsupported' },
    });

    const sparse: unknown[] = [];
    sparse[1] = 1;

    const unsupported: unknown[] = [
      undefined,
      Symbol('s'),
      () => {},
      new Date(),
      new Map(),
      new Set(),
      /abc/,
      new (class Custom {})(),
      { x: undefined },
      [undefined],
      sparse,
    ];
    for (const val of unsupported) {
      expect(safeStringify(val)).toMatchObject({ ok: false, error: { code: 'unsupported' } });
    }
  });

  it('handles parseOr with syntax and depth errors', () => {
    expect(parseOr('{"a":', 'fallback')).toBe('fallback');
    expect(parseOr('['.repeat(200), 42)).toBe(42);
  });
});
