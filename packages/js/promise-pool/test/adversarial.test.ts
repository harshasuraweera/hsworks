// Adversarial inputs. Same scenarios as packages/py/promise-pool/tests/test_adversarial.py.
import { describe, expect, it } from 'vitest';
import { promisePool, promisePoolSettled } from '../src/index';

const BIG = 200_000;
const GENEROUS_MS = 20_000;

describe('hostile input', () => {
  it('runs 200000 items with mixed sync and async workers in linear time', async () => {
    const start = Date.now();
    const out = await promisePool(
      Array.from({ length: BIG }, (_, i) => i),
      (x) => (x % 2 === 0 ? x : Promise.resolve(x)),
      { concurrency: 7 },
    );
    expect(out.length).toBe(BIG);
    expect(out[BIG - 1]).toBe(BIG - 1);
    expect(Date.now() - start).toBeLessThan(GENEROUS_MS);
  });

  it('settles 200000 failing items without recursion', async () => {
    const start = Date.now();
    const out = await promisePoolSettled(
      Array.from({ length: BIG }, (_, i) => i),
      (x) => {
        throw x;
      },
      { concurrency: 3 },
    );
    expect(out.length).toBe(BIG);
    expect(out[BIG - 1]).toEqual({ status: 'rejected', reason: BIG - 1 });
    expect(Date.now() - start).toBeLessThan(GENEROUS_MS);
  });

  it('Infinity concurrency with 100000 items', async () => {
    const out = await promisePool(
      Array.from({ length: 100_000 }, (_, i) => i),
      async (x) => x,
      { concurrency: Number.POSITIVE_INFINITY },
    );
    expect(out[99_999]).toBe(99_999);
  });
});

describe('prototype safety', () => {
  it('hostile keys in items and results do not touch prototypes', async () => {
    const payload = JSON.parse(
      '{"__proto__": {"polluted": true}, "constructor": 1, "prototype": 2}',
    );
    const items = ['__proto__', 'constructor', 'prototype', payload];
    const out = await promisePool(items, (x) => x);
    expect(out).toEqual(items);
    const settled = await promisePoolSettled(items, (x) => {
      throw x;
    });
    expect(settled.length).toBe(4);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(Object.getPrototypeOf(out)).toBe(Array.prototype);
    expect(Object.prototype.hasOwnProperty.call(Object.prototype, 'polluted')).toBe(false);
  });

  it('options with hostile keys are ignored', async () => {
    const options = JSON.parse('{"__proto__": {"concurrency": 0}}');
    expect(await promisePool([1, 2], (x) => x, options)).toEqual([1, 2]);
  });
});

describe('safe-integer parity', () => {
  it('accepts 2**53 - 1 and rejects 2**53', async () => {
    expect(await promisePool([1], (x) => x, { concurrency: Number.MAX_SAFE_INTEGER })).toEqual([1]);
    await expect(promisePool([1], (x) => x, { concurrency: 2 ** 53 })).rejects.toBeInstanceOf(
      RangeError,
    );
    await expect(
      promisePool([1], (x) => x, { concurrency: Number.MAX_VALUE }),
    ).rejects.toBeInstanceOf(RangeError);
  });
});

describe('JS/Python output parity', () => {
  it('deterministic results match the shared constants', async () => {
    const items = Array.from({ length: 50 }, (_, i) => i);
    const out = await promisePool(
      items,
      async (i) => {
        for (let k = 0; k < i % 5; k++) await Promise.resolve();
        return (i * 7919) % 1013;
      },
      { concurrency: 6 },
    );
    expect(out.slice(0, 8)).toEqual([0, 828, 643, 458, 273, 88, 916, 731]);
    expect(out.reduce((a, b) => a + b, 0)).toBe(25612);

    const settled = await promisePoolSettled(
      [1, 2, 3, 4, 5, 6],
      (i) => {
        if (i % 3 === 0) throw new RangeError(`bad ${i}`);
        return i * i;
      },
      { concurrency: 2 },
    );
    expect(
      settled.map((s) => (s.status === 'fulfilled' ? s.value : (s.reason as Error).message)),
    ).toEqual([1, 4, 'bad 3', 16, 25, 'bad 6']);
  });
});
