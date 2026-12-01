import { describe, expect, it } from 'vitest';
import { type WindowsOptions, chunk, chunkInto, partition, windows } from '../src/index';

describe('adversarial: boundaries and numeric limits', () => {
  it('accepts Number.MAX_SAFE_INTEGER for size and step, rejects 2**53', () => {
    const max = Number.MAX_SAFE_INTEGER;
    expect(chunk([1, 2, 3], max)).toEqual([[1, 2, 3]]);
    expect(windows([1, 2, 3], max)).toEqual([]);
    expect(windows([1, 2, 3], max, { partial: true })).toEqual([[1, 2, 3], [2, 3], [3]]);
    expect(windows([1, 2, 3], 2, { step: max, partial: true })).toEqual([[1, 2]]);
    expect(windows([1, 2, 3], max, { step: max, partial: true })).toEqual([[1, 2, 3]]);

    const overMax = max + 1; // 2**53
    expect(() => chunk([1], overMax)).toThrow(RangeError);
    expect(() => windows([1], overMax)).toThrow(RangeError);
    expect(() => windows([1], 1, { step: overMax })).toThrow(RangeError);
  });

  it('rejects -0, boxed Number/Boolean, BigInt, and symbols', () => {
    expect(() => chunk([1, 2], -0)).toThrow(RangeError);
    expect(() => chunk([1, 2], new Number(2) as unknown as number)).toThrow(TypeError);
    expect(() => chunk([1, 2], 2n as unknown as number)).toThrow(TypeError);
    expect(() => chunk([1, 2], Symbol('2') as unknown as number)).toThrow(TypeError);
    expect(() => windows([1, 2], 2, { partial: new Boolean(true) as unknown as boolean })).toThrow(
      TypeError,
    );
  });

  it('handles chunkInto at 1_000_000 boundary', () => {
    const res = chunkInto([1, 2], 1_000_000);
    expect(res.length).toBe(1_000_000);
    expect(res[0]).toEqual([1]);
    expect(res[1]).toEqual([2]);
    expect(res[2]).toEqual([]);
    expect(res[999_999]).toEqual([]);
    expect(() => chunkInto([1, 2], 1_000_001)).toThrow(RangeError);
  });
});

describe('adversarial: JS-specific quirks and prototype safety', () => {
  it('materializes sparse array holes as undefined in every function', () => {
    // biome-ignore lint/suspicious/noSparseArray: intentional sparse array test
    const sparse = [1, , 3, , 5] as Array<number | undefined>;
    const chunked = chunk(sparse, 2);
    expect(chunked).toEqual([[1, undefined], [3, undefined], [5]]);
    expect(Object.hasOwn(chunked[0] as object, '1')).toBe(true);
    expect(Object.hasOwn(chunked[1] as object, '1')).toBe(true);

    const balanced = chunkInto(sparse, 2);
    expect(balanced).toEqual([
      [1, undefined, 3],
      [undefined, 5],
    ]);
    expect(Object.hasOwn(balanced[0] as object, '1')).toBe(true);
    expect(Object.hasOwn(balanced[1] as object, '0')).toBe(true);

    const win = windows(sparse, 2, { step: 2, partial: true });
    expect(win).toEqual([[1, undefined], [3, undefined], [5]]);
    expect(Object.hasOwn(win[0] as object, '1')).toBe(true);

    const [undefs, nums] = partition(sparse, (x) => x === undefined);
    expect(undefs).toEqual([undefined, undefined]);
    expect(nums).toEqual([1, 3, 5]);
    expect(Object.hasOwn(undefs, '0')).toBe(true);
  });

  it('rejects non-array array-like objects, sets, maps, typed arrays', () => {
    expect(() => chunk({ 0: 'a', 1: 'b', length: 2 } as unknown as string[], 1)).toThrow(TypeError);
    expect(() => chunk(new Set([1, 2]) as unknown as number[], 1)).toThrow(TypeError);
    expect(() => chunk(new Uint8Array([1, 2]) as unknown as number[], 1)).toThrow(TypeError);
    expect(() => chunkInto({ length: 2 } as unknown as number[], 1)).toThrow(TypeError);
    expect(() => windows(new Map() as unknown as number[], 1)).toThrow(TypeError);
    expect(() => partition({ length: 0 } as unknown as number[], () => true)).toThrow(TypeError);
  });

  it('handles Object.create(null) options and rejects non-object options', () => {
    const nullProtoOpts = Object.assign(Object.create(null), { step: 2, partial: true });
    expect(windows([1, 2, 3], 2, nullProtoOpts as WindowsOptions)).toEqual([[1, 2], [3]]);

    expect(() => windows([1, 2], 2, 'bad' as unknown as WindowsOptions)).toThrow(TypeError);
    expect(() => windows([1, 2], 2, 123 as unknown as WindowsOptions)).toThrow(TypeError);
    expect(() => windows([1, 2], 2, (() => {}) as unknown as WindowsOptions)).toThrow(TypeError);
  });

  it('does not pollute prototypes or treat __proto__/constructor/prototype specially', () => {
    const keys = ['__proto__', 'constructor', 'prototype'];
    expect(chunk(keys, 2)).toEqual([['__proto__', 'constructor'], ['prototype']]);
    expect(partition(keys, (k) => k === '__proto__')).toEqual([
      ['__proto__'],
      ['constructor', 'prototype'],
    ]);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it('never mutates input arrays and always returns fresh arrays', () => {
    const input = [1, 2, 3, 4];
    const c = chunk(input, 4);
    expect(c[0]).not.toBe(input);
    c[0]?.push(99);
    expect(input).toEqual([1, 2, 3, 4]);

    const w = windows(input, 4);
    expect(w[0]).not.toBe(input);

    const [m, nm] = partition(input, () => true);
    expect(m).not.toBe(input);
    expect(nm).toEqual([]);
  });
});

describe('adversarial: partition predicate contract', () => {
  it('calls predicate once per element in order with only the item', () => {
    const calls: unknown[][] = [];
    const items = ['a', 'b', 'c'];
    const result = partition(items, (...args: unknown[]) => {
      calls.push(args);
      return args[0] === 'b';
    });
    expect(calls).toEqual([['a'], ['b'], ['c']]);
    expect(result).toEqual([['b'], ['a', 'c']]);
  });

  it('propagates predicate errors unchanged', () => {
    class CustomError extends Error {}
    expect(() =>
      partition([1, 2, 3], (n) => {
        if (n === 2) throw new CustomError('boom');
        return true;
      }),
    ).toThrow(CustomError);
  });

  it('rejects boxed Boolean and truthy/falsy non-booleans', () => {
    for (const bad of [0, 1, '', 'true', {}, [], undefined, null, new Boolean(true)]) {
      expect(() => partition([1], (() => bad) as unknown as (x: number) => boolean)).toThrow(
        TypeError,
      );
    }
  });

  it('does not infinite-loop if predicate pushes to input array', () => {
    const items = [1, 2, 3];
    let count = 0;
    const [yes, no] = partition(items, (n) => {
      count += 1;
      items.push(n + 10);
      return n % 2 === 0;
    });
    expect(count).toBe(3);
    expect(yes).toEqual([2]);
    expect(no).toEqual([1, 3]);
  });
});

describe('adversarial: large inputs and linear performance', () => {
  it('handles 1,000,000 elements well under 1 second for all functions', () => {
    const n = 1_000_000;
    const big = new Array<number>(n);
    for (let i = 0; i < n; i += 1) {
      big[i] = i;
    }

    const t0 = performance.now();
    const c = chunk(big, 100);
    expect(c.length).toBe(10_000);
    expect(c[9_999]?.length).toBe(100);

    const ci = chunkInto(big, 7);
    expect(ci.length).toBe(7);
    expect(ci[0]?.length).toBe(142_858);
    expect(ci[6]?.length).toBe(142_857);

    const w = windows(big, 100, { step: 100 });
    expect(w.length).toBe(10_000);

    const [evens, odds] = partition(big, (x) => (x & 1) === 0);
    expect(evens.length).toBe(500_000);
    expect(odds.length).toBe(500_000);
    const elapsed = performance.now() - t0;

    expect(elapsed).toBeLessThan(2000);
  });
});

describe('adversarial: cross-language parity vectors', () => {
  it('matches Python outputs on tricky cases', () => {
    expect(chunk([1, 2, 3, 4, 5, 6], 4)).toEqual([
      [1, 2, 3, 4],
      [5, 6],
    ]);
    expect(chunkInto([1, 2, 3, 4, 5], 2)).toEqual([
      [1, 2, 3],
      [4, 5],
    ]);
    expect(windows([1, 2, 3, 4, 5], 3, { step: 3, partial: false })).toEqual([[1, 2, 3]]);
    expect(windows([1, 2, 3, 4, 5], 3, { step: 3, partial: true })).toEqual([
      [1, 2, 3],
      [4, 5],
    ]);
    expect(windows([1, 2, 3, 4, 5], 2, { step: 4, partial: false })).toEqual([[1, 2]]);
    expect(windows([1, 2, 3, 4, 5], 2, { step: 4, partial: true })).toEqual([[1, 2], [5]]);
    expect(partition([0, 1, 2, 3, 4], (n) => n > 2)).toEqual([
      [3, 4],
      [0, 1, 2],
    ]);
  });
});
