import { describe, expect, it } from 'vitest';
import { memoize } from '../src/index';

describe('adversarial input', () => {
  it('handles a 1,000,000 character string argument in linear time', () => {
    const f = memoize((s: string) => s.length);
    const big = 'a'.repeat(1_000_000);
    const start = Date.now();
    expect(f(big)).toBe(1_000_000);
    expect(f(big)).toBe(1_000_000);
    expect(f.has(big)).toBe(true);
    expect(Date.now() - start).toBeLessThan(20_000);
  });

  it('handles 30,000 arguments', () => {
    const f = memoize((...a: number[]) => a.length);
    const args = Array.from({ length: 30_000 }, (_, i) => i);
    const start = Date.now();
    expect(f(...args)).toBe(30_000);
    expect(f(...args)).toBe(30_000);
    expect(Date.now() - start).toBeLessThan(20_000);
  });

  it('keeps 100,000 distinct keys bounded by maxSize', () => {
    let calls = 0;
    const f = memoize(
      (n: number) => {
        calls++;
        return n;
      },
      { maxSize: 100 },
    );
    const start = Date.now();
    for (let i = 0; i < 100_000; i++) f(i);
    expect(calls).toBe(100_000);
    expect(f.size).toBe(100);
    expect(f.has(99_999)).toBe(true);
    expect(f.has(0)).toBe(false);
    expect(Date.now() - start).toBeLessThan(20_000);
  });

  it('distinguishes strings that could collide under naive joining', () => {
    let calls = 0;
    const f = memoize((..._a: string[]) => ++calls);
    f('a,b');
    f('a', 'b');
    f('a:b');
    f('s1:a', 's1:b');
    f('', 'ab');
    f('a', 'b');
    expect(calls).toBe(5);
  });

  it('is prototype safe', () => {
    let calls = 0;
    const f = memoize((_k: string) => ++calls);
    for (const k of ['__proto__', 'constructor', 'prototype', 'toString', 'hasOwnProperty']) {
      f(k);
      f(k);
      expect(f.has(k)).toBe(true);
    }
    expect(calls).toBe(5);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(Object.getPrototypeOf({})).toBe(Object.prototype);
    const g = memoize((k: string) => k, { key: (k) => k });
    expect(g('__proto__')).toBe('__proto__');
    expect(g.delete('__proto__')).toBe(true);
  });

  it('accepts safe integer extremes and distinguishes neighbours', () => {
    let calls = 0;
    const f = memoize((_n: number) => ++calls);
    f(Number.MAX_SAFE_INTEGER);
    f(Number.MAX_SAFE_INTEGER - 1);
    f(-Number.MAX_SAFE_INTEGER);
    f(Number.MAX_SAFE_INTEGER);
    f(9007199254740991.0);
    expect(calls).toBe(3);
  });

  it('matches the shared parity script', () => {
    let t = 0;
    const f = memoize(
      (() => {
        let n = 0;
        return (_a: unknown, _b?: unknown) => ++n;
      })(),
      { ttl: 100, maxSize: 3, now: () => t },
    );
    const out: number[] = [];
    out.push(f(1), f('1'), f(true), f(1.0), f(Number.NaN), f(Number.NaN));
    t = 50;
    out.push(f(1, undefined), f(null), f(undefined));
    t = 150;
    out.push(f(1), f.size);
    expect(out).toEqual([1, 2, 3, 1, 4, 4, 5, 6, 6, 7, 1]);
  });
});
