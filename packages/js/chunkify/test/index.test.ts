// Shared test vectors matching specs/chunkify.md and packages/py/chunkify/tests/test_chunkify.py.
import { describe, expect, it } from 'vitest';
import { type WindowsOptions, chunk, chunkInto, partition, windows } from '../src/index';

const isEven = (n: number): boolean => n % 2 === 0;

describe('chunk', () => {
  const vectors: Array<[readonly number[], number, number[][]]> = [
    [[1, 2, 3, 4, 5], 2, [[1, 2], [3, 4], [5]]],
    [[], 3, []],
    [[1, 2], 5, [[1, 2]]],
    [[1, 2, 3], 1, [[1], [2], [3]]],
    [[1, 2, 3], 3, [[1, 2, 3]]],
  ];

  it.each(vectors)('chunk(%j, %i) -> %j', (items, size, expected) => {
    expect(chunk(items, size)).toEqual(expected);
  });

  it('rejects invalid inputs', () => {
    expect(() => chunk('abc' as unknown as unknown[], 2)).toThrow(TypeError);
    expect(() => chunk(null as unknown as unknown[], 2)).toThrow(TypeError);
    expect(() => chunk([1, 2], '2' as unknown as number)).toThrow(TypeError);
    expect(() => chunk([1, 2], true as unknown as number)).toThrow(TypeError);
    expect(() => chunk([1, 2], null as unknown as number)).toThrow(TypeError);
    expect(() => chunk([1, 2], 0)).toThrow(RangeError);
    expect(() => chunk([1, 2], -1)).toThrow(RangeError);
    expect(() => chunk([1, 2], 1.5)).toThrow(RangeError);
    expect(() => chunk([1, 2], Number.NaN)).toThrow(RangeError);
    expect(() => chunk([1, 2], Number.POSITIVE_INFINITY)).toThrow(RangeError);
  });
});

describe('chunkInto', () => {
  const vectors: Array<[readonly number[], number, number[][]]> = [
    [
      [1, 2, 3, 4, 5, 6, 7],
      3,
      [
        [1, 2, 3],
        [4, 5],
        [6, 7],
      ],
    ],
    [[1, 2], 4, [[1], [2], [], []]],
    [[], 2, [[], []]],
    [[], 3, [[], [], []]],
    [[1, 2, 3, 4], 1, [[1, 2, 3, 4]]],
    [[1, 2, 3, 4], 4, [[1], [2], [3], [4]]],
  ];

  it.each(vectors)('chunkInto(%j, %i) -> %j', (items, count, expected) => {
    expect(chunkInto(items, count)).toEqual(expected);
  });

  it('rejects invalid inputs', () => {
    expect(() => chunkInto('abc' as unknown as unknown[], 2)).toThrow(TypeError);
    expect(() => chunkInto([1, 2], '2' as unknown as number)).toThrow(TypeError);
    expect(() => chunkInto([1, 2], 0)).toThrow(RangeError);
    expect(() => chunkInto([1, 2], -3)).toThrow(RangeError);
    expect(() => chunkInto([1, 2], 2.5)).toThrow(RangeError);
    expect(() => chunkInto([1, 2], 1_000_001)).toThrow(RangeError);
  });
});

describe('windows', () => {
  const vectors: Array<[readonly number[], number, WindowsOptions | undefined, number[][]]> = [
    [
      [1, 2, 3, 4],
      2,
      undefined,
      [
        [1, 2],
        [2, 3],
        [3, 4],
      ],
    ],
    [
      [1, 2, 3, 4, 5],
      3,
      { step: 2 },
      [
        [1, 2, 3],
        [3, 4, 5],
      ],
    ],
    [[1, 2, 3], 2, { step: 2, partial: true }, [[1, 2], [3]]],
    [[1, 2, 3], 2, { partial: true }, [[1, 2], [2, 3], [3]]],
    [[1, 2, 3, 4, 5], 1, { step: 2 }, [[1], [3], [5]]],
    [[1], 3, undefined, []],
    [[], 2, undefined, []],
    [[], 2, { partial: true }, []],
    [[1, 2, 3], 5, { partial: true }, [[1, 2, 3], [2, 3], [3]]],
    [
      [1, 2, 3, 4, 5],
      2,
      { step: 3 },
      [
        [1, 2],
        [4, 5],
      ],
    ],
  ];

  it.each(vectors)('windows(%j, %i, %j) -> %j', (items, size, options, expected) => {
    expect(windows(items, size, options)).toEqual(expected);
  });

  it('rejects invalid inputs', () => {
    expect(() => windows('abc' as unknown as unknown[], 2)).toThrow(TypeError);
    expect(() => windows([1, 2], '2' as unknown as number)).toThrow(TypeError);
    expect(() => windows([1, 2], 0)).toThrow(RangeError);
    expect(() => windows([1, 2], 2, null as unknown as WindowsOptions)).toThrow(TypeError);
    expect(() => windows([1, 2], 2, [] as unknown as WindowsOptions)).toThrow(TypeError);
    expect(() => windows([1, 2], 2, { step: '1' as unknown as number })).toThrow(TypeError);
    expect(() => windows([1, 2], 2, { step: 0 })).toThrow(RangeError);
    expect(() => windows([1, 2], 2, { step: 1.5 })).toThrow(RangeError);
    expect(() => windows([1, 2], 2, { partial: 1 as unknown as boolean })).toThrow(TypeError);
    expect(() => windows([1, 2], 2, { partial: null as unknown as boolean })).toThrow(TypeError);
  });
});

describe('partition', () => {
  it('matches shared test vectors', () => {
    expect(partition([1, 2, 3, 4, 5], isEven)).toEqual([
      [2, 4],
      [1, 3, 5],
    ]);
    expect(partition([], isEven)).toEqual([[], []]);
  });

  it('rejects invalid inputs', () => {
    expect(() => partition('abc' as unknown as unknown[], () => true)).toThrow(TypeError);
    expect(() => partition([1, 2], 'not a fn' as unknown as (n: number) => boolean)).toThrow(
      TypeError,
    );
    expect(() => partition([1, 2], (() => 1) as unknown as (n: number) => boolean)).toThrow(
      TypeError,
    );
    expect(() => partition([1, 2], (() => 'yes') as unknown as (n: number) => boolean)).toThrow(
      TypeError,
    );
    expect(() => partition([1, 2], (() => null) as unknown as (n: number) => boolean)).toThrow(
      TypeError,
    );
  });
});

describe('README examples', () => {
  it('matches all examples in README.md', () => {
    expect(chunk([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
    expect(chunkInto([1, 2, 3, 4, 5, 6, 7], 3)).toEqual([
      [1, 2, 3],
      [4, 5],
      [6, 7],
    ]);
    expect(windows([1, 2, 3, 4], 2)).toEqual([
      [1, 2],
      [2, 3],
      [3, 4],
    ]);
    expect(windows([1, 2, 3], 2, { step: 2, partial: true })).toEqual([[1, 2], [3]]);
    expect(partition([1, 2, 3, 4, 5], (n) => n % 2 === 0)).toEqual([
      [2, 4],
      [1, 3, 5],
    ]);
  });
});

describe('edge cases', () => {
  it('handles Unicode elements and nested arrays without flattening', () => {
    expect(chunk(['😀', 'é', 'a\u0301'], 2)).toEqual([['😀', 'é'], ['a\u0301']]);
    const nested = [
      [1, 2],
      [3, 4],
      [5, 6],
    ];
    const chunked = chunk(nested, 2);
    expect(chunked).toEqual([
      [
        [1, 2],
        [3, 4],
      ],
      [[5, 6]],
    ]);
    expect(chunked[0]?.[0]).toBe(nested[0]);
  });
});
