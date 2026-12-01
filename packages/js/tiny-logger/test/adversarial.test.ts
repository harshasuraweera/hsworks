import { describe, expect, it, vi } from 'vitest';
import { type Level, createLogger } from '../src/index';

const CLOCK_MS = 1_700_000_000_000;
const MAX_CLOCK_MS = 253_402_300_799_999;

describe('tiny-logger adversarial tests', () => {
  it('handles clock boundaries: 0, -0, fractional flooring, and max timestamp', () => {
    const lines: string[] = [];
    let current = 0;
    const log = createLogger({ clock: () => current, write: (l) => lines.push(l) });

    current = 0;
    log.info('min');
    current = -0;
    log.info('neg-zero');
    current = 1700000000123.999;
    log.info('frac');
    current = MAX_CLOCK_MS;
    log.info('max');
    current = MAX_CLOCK_MS + 0.5;
    log.info('max-frac');

    expect(lines).toEqual([
      '{"time":"1970-01-01T00:00:00.000Z","level":"info","msg":"min"}',
      '{"time":"1970-01-01T00:00:00.000Z","level":"info","msg":"neg-zero"}',
      '{"time":"2023-11-14T22:13:20.123Z","level":"info","msg":"frac"}',
      '{"time":"9999-12-31T23:59:59.999Z","level":"info","msg":"max"}',
      '{"time":"9999-12-31T23:59:59.999Z","level":"info","msg":"max-frac"}',
    ]);
  });

  it('rejects out-of-range and non-finite clock values', () => {
    for (const bad of [-0.5, -1, MAX_CLOCK_MS + 1, 1e20]) {
      const log = createLogger({ clock: () => bad, write: () => {} });
      expect(() => log.info('x')).toThrow(RangeError);
    }
    for (const bad of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      const log = createLogger({ clock: () => bad, write: () => {} });
      expect(() => log.info('x')).toThrow(TypeError);
    }
    for (const bad of ['1700000000000', null, undefined, true, 123n]) {
      const log = createLogger({
        clock: (() => bad) as unknown as () => number,
        write: () => {},
      });
      expect(() => log.info('x')).toThrow(TypeError);
    }
  });

  it('propagates errors thrown by clock and write unchanged', () => {
    const clockErr = new Error('clock boom');
    const log1 = createLogger({
      clock: () => {
        throw clockErr;
      },
      write: () => {},
    });
    expect(() => log1.info('x')).toThrow(clockErr);

    const writeErr = new Error('write boom');
    const log2 = createLogger({
      clock: () => CLOCK_MS,
      write: () => {
        throw writeErr;
      },
    });
    expect(() => log2.info('x')).toThrow(writeErr);
  });

  it('disabled calls do not read clock, call write, or evaluate field getters', () => {
    const clock = vi.fn(() => CLOCK_MS);
    const write = vi.fn();
    const getter = vi.fn(() => 'secret');

    const log = createLogger({ level: 'error', clock, write });
    const fields = {};
    Object.defineProperty(fields, 'lazy', {
      enumerable: true,
      get: getter,
    });

    log.trace('a', fields);
    log.debug('b', fields);
    log.info('c', fields);
    log.warn('d', fields);

    expect(clock).not.toHaveBeenCalled();
    expect(write).not.toHaveBeenCalled();
    expect(getter).not.toHaveBeenCalled();

    const silentLog = createLogger({ level: 'silent', clock, write });
    silentLog.fatal('e', fields);
    expect(clock).not.toHaveBeenCalled();
    expect(write).not.toHaveBeenCalled();
    expect(getter).not.toHaveBeenCalled();
  });

  it('reads clock exactly once per emitted call and calls write once', () => {
    const clock = vi.fn(() => CLOCK_MS);
    const write = vi.fn();
    const log = createLogger({ clock, write });
    log.info('one', { a: 1 });
    expect(clock).toHaveBeenCalledTimes(1);
    expect(write).toHaveBeenCalledTimes(1);
  });

  it('protects against prototype pollution from __proto__, constructor, prototype keys', () => {
    const lines: string[] = [];
    const pollutedInput = JSON.parse(
      '{"__proto__":{"polluted":true},"constructor":{"x":1},"prototype":{"y":2}}',
    ) as Record<string, unknown>;
    const log = createLogger({
      fields: pollutedInput,
      clock: () => CLOCK_MS,
      write: (l) => lines.push(l),
    });

    expect(({} as Record<string, unknown>).polluted).toBeUndefined();

    const callInput = JSON.parse('{"__proto__":{"p":2},"ok":true}') as Record<string, unknown>;
    log.info('proto', callInput);
    expect(({} as Record<string, unknown>).p).toBeUndefined();
    expect(lines[0]).toBe(
      '{"time":"2023-11-14T22:13:20.000Z","level":"info","msg":"proto","__proto__":{"p":2},"constructor":{"x":1},"prototype":{"y":2},"ok":true}',
    );
  });

  it('handles circular structures safely via max depth', () => {
    const lines: string[] = [];
    const circular: Record<string, unknown> = { k: 1 };
    circular.self = circular;

    const arr: unknown[] = [];
    arr.push(arr);

    const log = createLogger({ clock: () => CLOCK_MS, write: (l) => lines.push(l) });
    log.info('circ', { circular, arr });

    const parsed = JSON.parse(lines[0] ?? '') as {
      circular: Record<string, unknown>;
      arr: unknown[];
    };
    let cur: Record<string, unknown> = parsed.circular;
    for (let i = 0; i < 7; i++) {
      expect(cur.k).toBe(1);
      cur = cur.self as Record<string, unknown>;
    }
    expect(cur.self).toBe('[MaxDepth]');

    let curArr: unknown[] = parsed.arr;
    for (let i = 0; i < 7; i++) {
      curArr = curArr[0] as unknown[];
    }
    expect(curArr[0]).toBe('[MaxDepth]');
  });

  it('distinguishes depth 8 (allowed) from depth 9 ([MaxDepth]) for objects, arrays, and Errors', () => {
    const lines: string[] = [];
    const log = createLogger({ clock: () => CLOCK_MS, write: (l) => lines.push(l) });

    // 8 nested objects with a primitive inside depth 8
    let depth8: Record<string, unknown> = { leaf: 42 };
    for (let i = 0; i < 7; i++) {
      depth8 = { a: depth8 };
    }
    log.info('d8', { d: depth8 });
    expect(lines[0]).toContain('"leaf":42');

    // Error at depth 8 vs depth 9
    let errAt8: Record<string, unknown> = new Error('e8') as unknown as Record<string, unknown>;
    for (let i = 0; i < 7; i++) {
      errAt8 = { a: errAt8 };
    }
    log.info('err8', { d: errAt8 });
    expect(lines[1]).toContain('{"name":"Error","message":"e8"}');

    let errAt9: Record<string, unknown> = new Error('e9') as unknown as Record<string, unknown>;
    for (let i = 0; i < 8; i++) {
      errAt9 = { a: errAt9 };
    }
    log.info('err9', { d: errAt9 });
    expect(lines[2]).toContain('"a":"[MaxDepth]"');
  });

  it('handles immutability of logger, fields, redact, and multi-level child chains', () => {
    const lines: string[] = [];
    const baseFields = { a: 1, nested: { x: 1 }, list: [1, 2] };
    const redact = ['secret'];
    const root = createLogger({
      fields: baseFields,
      redact,
      clock: () => CLOCK_MS,
      write: (l) => lines.push(l),
    });

    baseFields.a = 999;
    baseFields.nested.x = 999;
    baseFields.list.push(999);
    redact.push('a');

    expect(Object.isFrozen(root)).toBe(true);

    const c1 = root.child({ b: 2, a: 10 });
    const c2 = c1.child({ c: 3, secret: 'top-secret' });

    root.info('r');
    c1.info('c1');
    c2.info('c2', { b: 20, d: 4 });

    expect(lines).toEqual([
      '{"time":"2023-11-14T22:13:20.000Z","level":"info","msg":"r","a":1,"nested":{"x":1},"list":[1,2]}',
      '{"time":"2023-11-14T22:13:20.000Z","level":"info","msg":"c1","a":10,"nested":{"x":1},"list":[1,2],"b":2}',
      '{"time":"2023-11-14T22:13:20.000Z","level":"info","msg":"c2","a":10,"nested":{"x":1},"list":[1,2],"b":20,"c":3,"secret":"[REDACTED]","d":4}',
    ]);
  });

  it('redacts exact case-sensitive top-level keys only and ignores missing keys', () => {
    const lines: string[] = [];
    const log = createLogger({
      redact: ['Secret', 'missing'],
      clock: () => CLOCK_MS,
      write: (l) => lines.push(l),
    });
    log.info('m', {
      Secret: { nested: 1 },
      secret: 'visible',
      nested: { Secret: 'visible' },
    });
    expect(lines).toEqual([
      '{"time":"2023-11-14T22:13:20.000Z","level":"info","msg":"m","Secret":"[REDACTED]","secret":"visible","nested":{"Secret":"visible"}}',
    ]);
  });

  it('handles control chars, DEL, Unicode, empty name, and special values in JS', () => {
    const lines: string[] = [];
    const log = createLogger({
      name: '',
      clock: () => CLOCK_MS,
      write: (l) => lines.push(l),
    });

    class CustomError extends Error {}
    const mutatedErr = new Error('m');
    mutatedErr.name = 'CustomName';

    let controls = '';
    for (let i = 0; i < 32; i++) {
      controls += String.fromCharCode(i);
    }
    controls += '\x7f';

    const sym = Symbol('s');
    const objNullProto = Object.assign(Object.create(null) as Record<string, unknown>, { z: 9 });

    log.info(controls, {
      undef: undefined,
      fn: () => 1,
      sym,
      arr: [1, undefined, () => 2, sym, Number.NaN, Number.POSITIVE_INFINITY, -0],
      nan: Number.NaN,
      inf: Number.POSITIVE_INFINITY,
      ninf: Number.NEGATIVE_INFINITY,
      negZero: -0,
      bigInt: 12345678901234567890n,
      smallFloat: 1e-4,
      largeIntFloat: 1e14,
      customErr: new CustomError('oops'),
      mutatedErr,
      nullProto: objNullProto,
      date: new Date(0),
    });

    const parsed = JSON.parse(lines[0] ?? '') as Record<string, unknown>;
    expect(parsed.name).toBe('');
    expect(parsed.msg).toBe(controls);
    expect('undef' in parsed).toBe(false);
    expect('fn' in parsed).toBe(false);
    expect('sym' in parsed).toBe(false);
    expect(parsed.arr).toEqual([1, null, null, null, null, null, 0]);
    expect(parsed.nan).toBeNull();
    expect(parsed.inf).toBeNull();
    expect(parsed.ninf).toBeNull();
    expect(parsed.negZero).toBe(0);
    expect(parsed.bigInt).toBe('12345678901234567890');
    expect(parsed.smallFloat).toBe(0.0001);
    expect(parsed.largeIntFloat).toBe(100000000000000);
    expect(parsed.customErr).toEqual({ name: 'CustomError', message: 'oops' });
    expect(parsed.mutatedErr).toEqual({ name: 'CustomName', message: 'm' });
    expect(parsed.nullProto).toEqual({ z: 9 });
    expect(typeof parsed.date).toBe('string');
    // Check U+007F is raw and U+0001 is \u0001
    expect(lines[0]).toContain('\\u0001');
    expect(lines[0]).toContain('\x7f');
  });

  it('keeps msg raw and trims only trailing spaces in pretty format', () => {
    const lines: string[] = [];
    const log = createLogger({
      format: 'pretty',
      name: 'svc',
      clock: () => CLOCK_MS,
      write: (l) => lines.push(l),
    });
    log.info('a"b\t   ');
    log.info('line1\n   ');
    log.info('with\t\t');
    expect(lines).toEqual([
      '22:13:20.000 INFO  [svc] a"b\t',
      '22:13:20.000 INFO  [svc] line1\n',
      '22:13:20.000 INFO  [svc] with\t\t',
    ]);
  });

  it('handles 100k-character msg and 1000 fields quickly in linear time', () => {
    const lines: string[] = [];
    const log = createLogger({
      format: 'pretty',
      clock: () => CLOCK_MS,
      write: (l) => lines.push(l),
    });
    const bigMsg = 'a'.repeat(50_000) + ' '.repeat(50_000);
    const bigFields: Record<string, number> = {};
    for (let i = 0; i < 1000; i++) {
      bigFields[`k_${i}`] = i;
    }

    const start = performance.now();
    log.info(bigMsg, bigFields);
    const jsonLog = createLogger({ clock: () => CLOCK_MS, write: (l) => lines.push(l) });
    jsonLog.info('x'.repeat(100_000), bigFields);
    const elapsedMs = performance.now() - start;

    expect(lines).toHaveLength(2);
    expect(
      lines[0]?.startsWith(`22:13:20.000 INFO  ${'a'.repeat(50_000)}${' '.repeat(50_000)} k_0=0`),
    ).toBe(true);
    expect(elapsedMs).toBeLessThan(2000);
  });

  it('falls back to console.log when process.stdout is unavailable', () => {
    const originalStdout = process.stdout;
    const consoleSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    Object.defineProperty(process, 'stdout', { value: undefined, configurable: true });
    try {
      const log = createLogger({ clock: () => CLOCK_MS });
      log.info('browser-fallback');
      expect(consoleSpy).toHaveBeenCalledWith(
        '{"time":"2023-11-14T22:13:20.000Z","level":"info","msg":"browser-fallback"}',
      );
    } finally {
      Object.defineProperty(process, 'stdout', { value: originalStdout, configurable: true });
      consoleSpy.mockRestore();
    }
  });

  it('validates all options and arguments strictly (TypeError vs RangeError)', () => {
    expect(() => createLogger(null as unknown as Record<string, never>)).toThrow(TypeError);
    expect(() => createLogger([] as unknown as Record<string, never>)).toThrow(TypeError);
    expect(() => createLogger(42 as unknown as Record<string, never>)).toThrow(TypeError);

    expect(() => createLogger({ level: null as unknown as Level })).toThrow(TypeError);
    expect(() => createLogger({ level: 123 as unknown as Level })).toThrow(TypeError);
    expect(() => createLogger({ level: 'unknown' as Level })).toThrow(RangeError);
    expect(() => createLogger({ level: 'toString' as Level })).toThrow(RangeError);

    expect(() => createLogger({ format: null as unknown as 'json' })).toThrow(TypeError);
    expect(() => createLogger({ format: 1 as unknown as 'json' })).toThrow(TypeError);
    expect(() => createLogger({ format: 'xml' as 'json' })).toThrow(RangeError);

    expect(() => createLogger({ name: null as unknown as string })).toThrow(TypeError);
    expect(() => createLogger({ name: 123 as unknown as string })).toThrow(TypeError);

    expect(() => createLogger({ fields: null as unknown as Record<string, unknown> })).toThrow(
      TypeError,
    );
    expect(() => createLogger({ fields: [] as unknown as Record<string, unknown> })).toThrow(
      TypeError,
    );
    expect(() => createLogger({ fields: new Map() as unknown as Record<string, unknown> })).toThrow(
      TypeError,
    );

    expect(() => createLogger({ redact: null as unknown as string[] })).toThrow(TypeError);
    expect(() => createLogger({ redact: 'pw' as unknown as string[] })).toThrow(TypeError);
    expect(() => createLogger({ redact: [1 as unknown as string] })).toThrow(TypeError);

    expect(() => createLogger({ clock: null as unknown as () => number })).toThrow(TypeError);
    expect(() => createLogger({ clock: 123 as unknown as () => number })).toThrow(TypeError);
    expect(() => createLogger({ write: null as unknown as (l: string) => void })).toThrow(
      TypeError,
    );
    expect(() => createLogger({ write: 'print' as unknown as (l: string) => void })).toThrow(
      TypeError,
    );

    const log = createLogger({ clock: () => CLOCK_MS, write: () => {} });
    expect(() => log.info(123 as unknown as string)).toThrow(TypeError);
    expect(() => log.info(null as unknown as string)).toThrow(TypeError);
    expect(() => log.info('ok', null as unknown as Record<string, unknown>)).toThrow(TypeError);
    expect(() => log.info('ok', [] as unknown as Record<string, unknown>)).toThrow(TypeError);
    expect(() => log.child(undefined as unknown as Record<string, unknown>)).toThrow(TypeError);
    expect(() => log.child(null as unknown as Record<string, unknown>)).toThrow(TypeError);
    expect(() => log.child([] as unknown as Record<string, unknown>)).toThrow(TypeError);

    expect(() => log.isLevelEnabled(null as unknown as Level)).toThrow(TypeError);
    expect(() => log.isLevelEnabled(123 as unknown as Level)).toThrow(TypeError);
    expect(() => log.isLevelEnabled('silent' as Level)).toThrow(RangeError);
    expect(() => log.isLevelEnabled('bad' as Level)).toThrow(RangeError);
  });
});
