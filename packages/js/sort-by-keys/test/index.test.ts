// Spec: sortBy / isSortedBy
// Same shared vectors as packages/py/sort-by-keys/tests/test_sort_by_keys.py.
import { describe, expect, it } from 'vitest';
import { type SortKey, isSortedBy, sortBy } from '../src/index';

describe('sort-by-keys shared vectors', () => {
  it('vector 1: ascending numbers via key fn', () => {
    expect(sortBy([3, 1, 2], [(x) => x])).toEqual([1, 2, 3]);
  });

  it('vector 2: descending numbers via options object', () => {
    expect(sortBy([3, 1, 2], [{ key: (x) => x, order: 'desc' }])).toEqual([3, 2, 1]);
  });

  it('vector 3: stable ascending by property name', () => {
    const items = [
      { a: 1, i: 0 },
      { a: 0, i: 1 },
      { a: 1, i: 2 },
      { a: 0, i: 3 },
    ];
    expect(sortBy(items, ['a']).map((x) => x.i)).toEqual([1, 3, 0, 2]);
  });

  it('vector 4: stable descending keeps input order for ties', () => {
    const items = [
      { a: 1, i: 0 },
      { a: 0, i: 1 },
      { a: 1, i: 2 },
      { a: 0, i: 3 },
    ];
    expect(sortBy(items, [{ key: 'a', order: 'desc' }]).map((x) => x.i)).toEqual([0, 2, 1, 3]);
  });

  it('vector 5: multi-key mixed desc and asc', () => {
    const items = [
      { n: 'b', a: 2 },
      { n: 'a', a: 2 },
      { n: 'c', a: 1 },
    ];
    expect(sortBy(items, [{ key: 'a', order: 'desc' }, 'n']).map((x) => x.n)).toEqual([
      'a',
      'b',
      'c',
    ]);
  });

  it('vector 6: nulls last by default (missing and null tie stably)', () => {
    const items = [{ v: 2 }, {}, { v: null }, { v: 1 }];
    expect(sortBy(items, ['v'])).toEqual([{ v: 1 }, { v: 2 }, {}, { v: null }]);
  });

  it('vector 7: nulls first', () => {
    const items = [{ v: 2 }, {}, { v: null }, { v: 1 }];
    expect(sortBy(items, [{ key: 'v', nulls: 'first' }])).toEqual([
      {},
      { v: null },
      { v: 1 },
      { v: 2 },
    ]);
  });

  it('vector 8: desc keeps nulls last by default', () => {
    const items = [{ v: 2 }, {}, { v: 1 }];
    expect(sortBy(items, [{ key: 'v', order: 'desc' }])).toEqual([{ v: 2 }, { v: 1 }, {}]);
  });

  it('vector 9: strings compare by code point (ASCII uppercase before lowercase, z before é)', () => {
    expect(sortBy(['b', 'B', 'a', 'é', 'z'], [(x) => x])).toEqual(['B', 'a', 'b', 'z', 'é']);
  });

  it('vector 10: astral strings compare by code point, not UTF-16', () => {
    expect(sortBy(['\u{1F600}', '～'], [(x) => x])).toEqual(['～', '\u{1F600}']);
  });

  it('vector 11: booleans sort false before true', () => {
    expect(sortBy([false, true, false], [(x) => x])).toEqual([false, false, true]);
  });

  it('vector 12: mixed number and string throws TypeError', () => {
    expect(() => sortBy([1, '1'] as unknown[], [(x) => x])).toThrow(TypeError);
  });

  it('vector 13: NaN throws TypeError', () => {
    expect(() => sortBy([Number.NaN, 1], [(x) => x])).toThrow(TypeError);
  });

  it('vector 14: isSortedBy true with ties', () => {
    expect(isSortedBy([1, 1, 2], [(x) => x])).toBe(true);
  });

  it('vector 15: isSortedBy false when out of order', () => {
    expect(isSortedBy([2, 1], [(x) => x])).toBe(false);
  });

  it('vector 16: isSortedBy empty input is true', () => {
    expect(isSortedBy([], ['a'])).toBe(true);
  });
});

describe('README examples', () => {
  it('matches all examples in README.md', () => {
    const people = [
      { name: 'Bo', age: 30 },
      { name: 'Al', age: 25 },
      { name: 'Cy', age: 30 },
    ];
    expect(sortBy(people, [{ key: 'age', order: 'desc' }, 'name'])).toEqual([
      { name: 'Bo', age: 30 },
      { name: 'Cy', age: 30 },
      { name: 'Al', age: 25 },
    ]);
    expect(sortBy(people, [(p) => p.name.length, { key: (p) => p.name, order: 'desc' }])).toEqual([
      { name: 'Cy', age: 30 },
      { name: 'Bo', age: 30 },
      { name: 'Al', age: 25 },
    ]);
    expect(isSortedBy(people, ['name'])).toBe(false);
  });
});

describe('core behaviour', () => {
  it('does not mutate input and returns same element references', () => {
    const a = { id: 1, k: 2 };
    const b = { id: 2, k: 1 };
    const input = [a, b];
    const snapshot = [...input];
    const out = sortBy(input, ['k']);
    expect(input).toEqual(snapshot);
    expect(out).not.toBe(input);
    expect(out[0]).toBe(b);
    expect(out[1]).toBe(a);
  });

  it('handles empty keys, empty input, and single-item input without calling key functions', () => {
    let calls = 0;
    const spy = (x: number) => {
      calls++;
      return x;
    };
    expect(sortBy([], [spy])).toEqual([]);
    expect(sortBy([42], [spy])).toEqual([42]);
    expect(isSortedBy([], [spy])).toBe(true);
    expect(isSortedBy([42], [spy])).toBe(true);
    expect(calls).toBe(0);

    const two = [2, 1];
    const copy = sortBy(two, []);
    expect(copy).toEqual([2, 1]);
    expect(copy).not.toBe(two);
    expect(isSortedBy(two, [])).toBe(true);
  });

  it('treats dots in property names literally', () => {
    const items = [
      { 'a.b': 2, a: { b: 1 } },
      { 'a.b': 1, a: { b: 2 } },
    ];
    expect(sortBy(items, ['a.b']).map((x) => x['a.b'])).toEqual([1, 2]);
  });

  it('supports duplicated key specs and all-null columns', () => {
    const items = [
      { a: 2, b: 1 },
      { a: 1, b: 2 },
    ];
    const keys: SortKey<{ a: number; b?: number }>[] = ['missing', 'a', 'a'];
    expect(sortBy(items, keys)).toEqual([
      { a: 1, b: 2 },
      { a: 2, b: 1 },
    ]);
    expect(isSortedBy([{ a: 1 }, { a: 2 }], keys)).toBe(true);
  });

  it('handles undefined values identically to null', () => {
    const items = [{ v: 2 }, { v: undefined }, { v: null }, { v: 1 }];
    expect(sortBy(items, ['v'])).toEqual([{ v: 1 }, { v: 2 }, { v: undefined }, { v: null }]);
    expect(sortBy(items, [{ key: 'v', nulls: 'first' }])).toEqual([
      { v: undefined },
      { v: null },
      { v: 1 },
      { v: 2 },
    ]);
  });
});
