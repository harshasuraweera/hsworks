// Same vectors as packages/py/dedupe-by/tests/test_dedupe_by.py.
import { describe, expect, it } from 'vitest';
import { dedupeBy, duplicatesBy } from '../src/index';

describe('dedupe-by', () => {
  it('shared spec vectors', () => {
    expect(dedupeBy([1, 2, 1, 3, 2])).toEqual([1, 2, 3]);
    expect(dedupeBy([1, 2, 1, 3, 2], undefined, { keep: 'last' })).toEqual([1, 3, 2]);
    expect(dedupeBy([1, '1', true, null])).toEqual([1, '1', true, null]);

    const nanResult = dedupeBy([Number.NaN, Number.NaN]);
    expect(nanResult).toHaveLength(1);
    expect(Number.isNaN(nanResult[0])).toBe(true);

    expect(dedupeBy([1, 1.0])).toEqual([1]);

    const rows = [
      { id: 1, v: 'a' },
      { id: 2, v: 'b' },
      { id: 1, v: 'c' },
    ];
    expect(dedupeBy(rows, 'id')).toEqual([
      { id: 1, v: 'a' },
      { id: 2, v: 'b' },
    ]);
    expect(dedupeBy(rows, 'id', { keep: 'last' })).toEqual([
      { id: 2, v: 'b' },
      { id: 1, v: 'c' },
    ]);

    expect(dedupeBy(['A', 'a', 'B'], (s) => s.toLowerCase())).toEqual(['A', 'B']);
    expect(dedupeBy(['A', 'a', 'B'], (s) => s.toLowerCase(), { keep: 'last' })).toEqual(['a', 'B']);

    expect(dedupeBy([{ id: 1 }, {}, { id: null }, { id: '' }], 'id')).toEqual([
      { id: 1 },
      {},
      { id: '' },
    ]);

    expect(duplicatesBy([1, 2, 1, 3, 2, 1])).toEqual([1, 2, 1]);
    expect(dedupeBy([], 'id')).toEqual([]);

    expect(() => dedupeBy([{ a: 1 }])).toThrow(TypeError);
    expect(() => dedupeBy([{ id: [1] }], 'id')).toThrow(TypeError);
    expect(() => dedupeBy([1], undefined, { keep: 'middle' as unknown as 'first' })).toThrow(
      RangeError,
    );
  });

  it('README examples', () => {
    expect(dedupeBy([1, 2, 1, 3, 2])).toEqual([1, 2, 3]);
    expect(dedupeBy([1, 2, 1, 3, 2], undefined, { keep: 'last' })).toEqual([1, 3, 2]);
    const rows = [
      { id: 1, v: 'a' },
      { id: 2, v: 'b' },
      { id: 1, v: 'c' },
    ];
    expect(dedupeBy(rows, 'id')).toEqual([
      { id: 1, v: 'a' },
      { id: 2, v: 'b' },
    ]);
    expect(dedupeBy(rows, 'id', { keep: 'last' })).toEqual([
      { id: 2, v: 'b' },
      { id: 1, v: 'c' },
    ]);
    expect(dedupeBy(['A', 'a', 'B'], (s) => s.toLowerCase())).toEqual(['A', 'B']);
    expect(duplicatesBy([1, 2, 1, 3, 2, 1])).toEqual([1, 2, 1]);
  });
});
