// Adversarial tests: hostile input, prototype safety, safe-integer parity, cross-language parity.
import { describe, expect, it } from 'vitest';
import { type RetryOptions, computeDelay, retry } from '../src/index';

const NO_SLEEP = async (): Promise<void> => {};
// Generous absolute bound for linear-time checks.
const LIMIT_MS = 20_000;

describe('hostile input', () => {
  it('handles 100k+ failures in linear time', async () => {
    const start = Date.now();
    let calls = 0;
    const sleeps: number[] = [];
    const err = await retry(
      () => {
        calls++;
        throw new Error('x');
      },
      { retries: 100_000, jitter: 'none', sleep: async (ms) => void sleeps.push(ms) },
    ).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(Error);
    expect(calls).toBe(100_001);
    expect(sleeps).toHaveLength(100_000);
    expect(sleeps.every((s) => s <= 30000)).toBe(true);
    expect(Date.now() - start).toBeLessThan(LIMIT_MS);
  });

  it('passes a 1M character thrown value through unchanged', async () => {
    const huge = 'x'.repeat(1_000_000);
    await expect(retry(() => Promise.reject(huge), { retries: 0 })).rejects.toBe(huge);
  });

  it('computeDelay at the largest attempt returns quickly', () => {
    const start = Date.now();
    expect(computeDelay(2 ** 53 - 1, { jitter: 'none', factor: 1.0000000001 })).toBe(30000);
    expect(computeDelay(2 ** 53 - 1, { jitter: 'none', factor: 1 })).toBe(100);
    expect(computeDelay(2 ** 53 - 1, { jitter: 'none', factor: Number.MAX_VALUE })).toBe(30000);
    expect(computeDelay(2 ** 53 - 1, { jitter: 'none', initialDelay: 0 })).toBe(0);
    expect(Date.now() - start).toBeLessThan(LIMIT_MS);
  });

  it('never yields NaN, Infinity or negatives for extreme options', () => {
    const extremes = [0, 1e-300, 0.5, 1, 1e300, Number.MAX_VALUE];
    for (const initialDelay of extremes) {
      for (const maxDelay of extremes) {
        for (const jitter of ['none', 'full', 'equal'] as const) {
          for (const n of [1, 2, 50, 5000]) {
            const d = computeDelay(n, {
              initialDelay,
              maxDelay,
              jitter,
              factor: 1e10,
              random: () => 0.999,
            });
            expect(Number.isFinite(d)).toBe(true);
            expect(d).toBeGreaterThanOrEqual(0);
            expect(d).toBeLessThanOrEqual(maxDelay);
          }
        }
      }
    }
  });

  it('handles an options object with 100k extra keys', async () => {
    const options: Record<string, unknown> = { sleep: NO_SLEEP };
    for (let i = 0; i < 100_000; i++) options[`k${i}`] = i;
    const start = Date.now();
    await expect(retry(() => 'ok', options as RetryOptions)).resolves.toBe('ok');
    expect(Date.now() - start).toBeLessThan(LIMIT_MS);
  });
});

describe('prototype safety', () => {
  it('ignores a JSON-parsed __proto__ key in options', async () => {
    const options = JSON.parse(
      '{"__proto__":{"retries":0},"constructor":{"retries":0},"prototype":1}',
    );
    let calls = 0;
    const err = await retry(
      () => {
        calls++;
        throw new Error('x');
      },
      { ...options, sleep: NO_SLEEP, jitter: 'none' },
    ).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(Error);
    expect(calls).toBe(4);
    expect(({} as Record<string, unknown>).retries).toBeUndefined();
  });

  it('does not touch Object.prototype and returns hostile errors untouched', async () => {
    const before = Object.getOwnPropertyNames(Object.prototype).sort();
    const hostile = JSON.parse('{"__proto__":{"polluted":true},"constructor":"c","prototype":"p"}');
    await expect(
      retry(() => Promise.reject(hostile), { retries: 1, sleep: NO_SLEEP }),
    ).rejects.toBe(hostile);
    expect(Object.getOwnPropertyNames(Object.prototype).sort()).toEqual(before);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it('works with a null-prototype options object', async () => {
    const options = Object.create(null) as Record<string, unknown>;
    options.sleep = NO_SLEEP;
    options.retries = 1;
    let calls = 0;
    await retry(() => {
      calls++;
      if (calls < 2) throw new Error('x');
    }, options as RetryOptions);
    expect(calls).toBe(2);
  });
});

describe('safe-integer and parity', () => {
  it('rejects retries above 2^53 - 1 and accepts the boundary', async () => {
    await expect(retry(() => 1, { retries: 2 ** 53 })).rejects.toBeInstanceOf(RangeError);
    await expect(retry(() => 1, { retries: Number.MAX_SAFE_INTEGER })).resolves.toBe(1);
  });

  it('rejects computeDelay attempts above 2^53 - 1', () => {
    expect(() => computeDelay(2 ** 53)).toThrow(RangeError);
    expect(() => computeDelay(Number.MAX_SAFE_INTEGER, { jitter: 'none' })).not.toThrow();
  });

  it('matches the shared output table used by the Python tests', () => {
    const table: Array<[number, number, number, string, number, number]> = [
      // attempt, initialDelay, factor, jitter, random, expected (maxDelay 30000)
      [1, 100, 2, 'none', 0, 100],
      [2, 100, 2, 'equal', 0.25, 125],
      [3, 100, 2, 'full', 0.75, 300],
      [4, 250, 1.5, 'equal', 0.5, 632],
      [20, 100, 2, 'full', 0.999999, 29999],
      [6, 3, 7.5, 'none', 0, 30000],
    ];
    for (const [n, initialDelay, factor, jitter, r, expected] of table) {
      expect(
        computeDelay(n, { initialDelay, factor, jitter: jitter as 'none', random: () => r }),
      ).toBe(expected);
    }
  });
});
