import { describe, expect, it } from 'vitest';
import { type SortKey, isSortedBy, sortBy } from '../src/index';

describe('adversarial: stability & multi-key tie breaking', () => {
  it('preserves input order across multiple keys when all keys tie in desc', () => {
    const items = Array.from({ length: 20 }, (_, i) => ({
      a: i % 3 === 0 ? 10 : 5,
      b: 'same',
      c: i < 10,
      i,
    }));
    const sorted = sortBy(items, [
      { key: 'a', order: 'desc' },
      { key: 'b', order: 'desc' },
      { key: 'c', order: 'desc' },
    ]);
    // Group a=10,c=true: indices 0,3,6,9
    // Group a=10,c=false: indices 12,15,18
    // Group a=5,c=true: indices 1,2,4,5,7,8
    // Group a=5,c=false: indices 10,11,13,14,16,17,19
    expect(sorted.map((x) => x.i)).toEqual([
      0, 3, 6, 9, 12, 15, 18, 1, 2, 4, 5, 7, 8, 10, 11, 13, 14, 16, 17, 19,
    ]);
    expect(
      isSortedBy(sorted, [
        { key: 'a', order: 'desc' },
        { key: 'b', order: 'desc' },
        { key: 'c', order: 'desc' },
      ]),
    ).toBe(true);
  });

  it('handles all-equal items without reordering', () => {
    const items = Array.from({ length: 50 }, (_, i) => ({ k: 1, i }));
    const asc = sortBy(items, ['k']);
    const desc = sortBy(items, [{ key: 'k', order: 'desc' }]);
    expect(asc.map((x) => x.i)).toEqual(items.map((x) => x.i));
    expect(desc.map((x) => x.i)).toEqual(items.map((x) => x.i));
    expect(isSortedBy(items, ['k'])).toBe(true);
    expect(isSortedBy(items, [{ key: 'k', order: 'desc' }])).toBe(true);
  });

  it('handles all-null column as tie and defers to subsequent keys', () => {
    const items = [{ a: null, b: 2 }, { b: 1 }, { a: undefined, b: 3 }];
    const keys: SortKey<{ a?: null; b: number }>[] = [
      { key: 'a', order: 'desc', nulls: 'first' },
      'b',
    ];
    expect(sortBy(items, keys).map((x) => x.b)).toEqual([1, 2, 3]);
    expect(isSortedBy(items, keys)).toBe(false);
    expect(isSortedBy(sortBy(items, keys), keys)).toBe(true);
  });
});

describe('adversarial: null placement across all order x nulls combinations', () => {
  it('places nulls first/last independently of asc/desc for numbers, strings, booleans', () => {
    const nums = [{ v: 1 }, { v: null }, { v: 2 }, {}, { v: undefined }];
    expect(sortBy(nums, [{ key: 'v', order: 'asc', nulls: 'first' }])).toEqual([
      { v: null },
      {},
      { v: undefined },
      { v: 1 },
      { v: 2 },
    ]);
    expect(sortBy(nums, [{ key: 'v', order: 'desc', nulls: 'first' }])).toEqual([
      { v: null },
      {},
      { v: undefined },
      { v: 2 },
      { v: 1 },
    ]);
    expect(sortBy(nums, [{ key: 'v', order: 'asc', nulls: 'last' }])).toEqual([
      { v: 1 },
      { v: 2 },
      { v: null },
      {},
      { v: undefined },
    ]);
    expect(sortBy(nums, [{ key: 'v', order: 'desc', nulls: 'last' }])).toEqual([
      { v: 2 },
      { v: 1 },
      { v: null },
      {},
      { v: undefined },
    ]);

    for (const order of ['asc', 'desc'] as const) {
      for (const nulls of ['first', 'last'] as const) {
        const keySpec: SortKey<{ v?: number | null }> = { key: 'v', order, nulls };
        const sorted = sortBy(nums, [keySpec]);
        expect(isSortedBy(sorted, [keySpec])).toBe(true);
        expect(isSortedBy(nums, [keySpec])).toBe(false);
      }
    }
  });

  it('checks isSortedBy when null precedes non-null with nulls=last and vice versa', () => {
    expect(isSortedBy([null, 1], [(x) => x])).toBe(false);
    expect(isSortedBy([1, null], [(x) => x])).toBe(true);
    expect(isSortedBy([null, 1], [{ key: (x) => x, nulls: 'first' }])).toBe(true);
    expect(isSortedBy([1, null], [{ key: (x) => x, nulls: 'first' }])).toBe(false);
    expect(isSortedBy([null, null], [(x) => x])).toBe(true);
    expect(isSortedBy([null, undefined], [(x) => x])).toBe(true);
  });
});

describe('adversarial: numbers (-0, infinities, safe integer extremes)', () => {
  it('treats -0 and 0 as equal and preserves their original order', () => {
    const items = [
      { v: -0, id: 'neg' },
      { v: 0, id: 'pos' },
      { v: -1, id: 'm1' },
    ];
    const sorted = sortBy(items, ['v']);
    expect(sorted.map((x) => x.id)).toEqual(['m1', 'neg', 'pos']);
    expect(Object.is(sorted[1]?.v, -0)).toBe(true);
    expect(Object.is(sorted[2]?.v, 0)).toBe(true);
    expect(isSortedBy([0, -0], [(x) => x])).toBe(true);
    expect(isSortedBy([-0, 0], [(x) => x])).toBe(true);
  });

  it('orders -Infinity < finite < Infinity in asc and reverse in desc', () => {
    const vals = [
      Number.POSITIVE_INFINITY,
      0,
      Number.NEGATIVE_INFINITY,
      Number.MAX_SAFE_INTEGER,
      Number.MIN_SAFE_INTEGER,
      -0.5,
      0.5,
    ];
    expect(sortBy(vals, [(x) => x])).toEqual([
      Number.NEGATIVE_INFINITY,
      Number.MIN_SAFE_INTEGER,
      -0.5,
      0,
      0.5,
      Number.MAX_SAFE_INTEGER,
      Number.POSITIVE_INFINITY,
    ]);
    expect(sortBy(vals, [{ key: (x) => x, order: 'desc' }])).toEqual([
      Number.POSITIVE_INFINITY,
      Number.MAX_SAFE_INTEGER,
      0.5,
      0,
      -0.5,
      Number.MIN_SAFE_INTEGER,
      Number.NEGATIVE_INFINITY,
    ]);
    expect(isSortedBy([Number.NEGATIVE_INFINITY, 0, Number.POSITIVE_INFINITY], [(x) => x])).toBe(
      true,
    );
  });
});

describe('adversarial: Unicode code point string ordering', () => {
  it('compares astral characters, combining marks, null bytes, and BMP edges by code point', () => {
    const vals = [
      '\u{10FFFF}',
      '\u{1F600}',
      '～', // U+FF5E
      '\u{E000}',
      'é', // U+00E9
      'e\u0301', // 'e' (U+0065) + U+0301
      'z',
      'a',
      'ab',
      'B',
      '\x00\x00',
      '\x00',
      '',
    ];
    const expected = [
      '',
      '\x00',
      '\x00\x00',
      'B',
      'a',
      'ab',
      'e\u0301',
      'z',
      'é',
      '\u{E000}',
      '～',
      '\u{1F600}',
      '\u{10FFFF}',
    ];
    expect(sortBy(vals, [(x) => x])).toEqual(expected);
    expect(isSortedBy(expected, [(x) => x])).toBe(true);
    expect(isSortedBy(['\u{1F600}', '～'], [(x) => x])).toBe(false);
  });

  it('handles lone surrogates by code unit value vs astral code points', () => {
    // Lone high surrogate U+D800 (55296) < U+E000 (57344) < U+FF5E (65374) < U+1F600 (128512)
    const vals = ['\u{1F600}', '\uE000', '\uD800', '～'];
    expect(sortBy(vals, [(x) => x])).toEqual(['\uD800', '\uE000', '～', '\u{1F600}']);
  });

  it('compares long strings with huge common prefixes in linear time', () => {
    const prefix = 'a'.repeat(100_000);
    const items = [`${prefix}～`, `${prefix}\u{1F600}`, `${prefix}b`, `${prefix}a`];
    const start = performance.now();
    const sorted = sortBy(items, [(x) => x]);
    const elapsed = performance.now() - start;
    expect(sorted).toEqual([`${prefix}a`, `${prefix}b`, `${prefix}～`, `${prefix}\u{1F600}`]);
    expect(elapsed).toBeLessThan(1000);
  });
});

describe('adversarial: prototype safety & property access', () => {
  it('treats __proto__, constructor, toString, and inherited properties as own-only', () => {
    const protoObj = Object.create({ a: 1 }) as Record<string, unknown>;
    const ownProto = JSON.parse('{"__proto__": 1}') as Record<string, unknown>;
    const plain = { a: 2 };
    expect(sortBy([plain, protoObj], ['a'])).toEqual([plain, protoObj]);

    const items: Record<string, unknown>[] = [{ constructor: 2 }, {}, { constructor: 1 }];
    const expectedCtor: Record<string, unknown>[] = [{ constructor: 1 }, { constructor: 2 }, {}];
    expect(sortBy(items, ['constructor'])).toEqual(expectedCtor);

    const protoItems = [JSON.parse('{"__proto__": 2}'), {}, ownProto];
    expect(sortBy(protoItems, ['__proto__'])).toEqual([
      ownProto,
      JSON.parse('{"__proto__": 2}'),
      {},
    ]);

    const nullProto1 = Object.assign(Object.create(null), { k: 2 });
    const nullProto2 = Object.assign(Object.create(null), { k: 1 });
    expect(sortBy([nullProto1, nullProto2], ['k'])).toEqual([nullProto2, nullProto1]);
  });

  it('supports empty string property name and class instances', () => {
    class Box {
      constructor(public readonly value: number) {}
    }
    const boxes = [new Box(3), new Box(1), new Box(2)];
    expect(sortBy(boxes, ['value']).map((b) => b.value)).toEqual([1, 2, 3]);

    const emptyProp = [{ '': 2 }, { '': 1 }, {}];
    expect(sortBy(emptyProp, [''])).toEqual([{ '': 1 }, { '': 2 }, {}]);
  });
});

describe('adversarial: decorate-first order and error propagation', () => {
  it('invokes key functions once per item per key in item order then key order', () => {
    const log: string[] = [];
    const items = ['x', 'y', 'z'];
    const k1 = (s: string) => {
      log.push(`k1:${s}`);
      return s;
    };
    const k2 = (s: string) => {
      log.push(`k2:${s}`);
      return s.length;
    };

    sortBy(items, [k1, k2]);
    expect(log).toEqual(['k1:x', 'k2:x', 'k1:y', 'k2:y', 'k1:z', 'k2:z']);

    log.length = 0;
    isSortedBy(items, [k1, k2]);
    expect(log).toEqual(['k1:x', 'k2:x', 'k1:y', 'k2:y', 'k1:z', 'k2:z']);
  });

  it('propagates exceptions thrown by key functions unchanged', () => {
    class CustomErr extends Error {}
    const boom = () => {
      throw new CustomErr('boom');
    };
    expect(() => sortBy([1, 2], [boom])).toThrow(CustomErr);
    expect(() => isSortedBy([1, 2], [boom])).toThrow(CustomErr);
  });
});

describe('adversarial: validation & error conditions', () => {
  it('rejects invalid items and keys arguments', () => {
    expect(() => sortBy(null as unknown as unknown[], ['a'])).toThrow(TypeError);
    expect(() => sortBy(undefined as unknown as unknown[], ['a'])).toThrow(TypeError);
    expect(() => sortBy('abc' as unknown as unknown[], [(x) => x])).toThrow(TypeError);
    expect(() => sortBy({} as unknown as unknown[], ['a'])).toThrow(TypeError);
    expect(() => isSortedBy(null as unknown as unknown[], ['a'])).toThrow(TypeError);
    expect(() => isSortedBy(123 as unknown as unknown[], ['a'])).toThrow(TypeError);

    expect(() => sortBy([], null as unknown as SortKey<unknown>[])).toThrow(TypeError);
    expect(() => sortBy([], 'a' as unknown as SortKey<unknown>[])).toThrow(TypeError);
    expect(() => isSortedBy([], {} as unknown as SortKey<unknown>[])).toThrow(TypeError);
  });

  it('rejects malformed key specs even when items is empty or single-item', () => {
    const badSpecs = [
      null,
      undefined,
      123,
      true,
      [],
      {},
      { key: 123 },
      { key: null },
      Object.create({ key: 'a' }),
    ];
    for (const bad of badSpecs) {
      expect(() => sortBy([], [bad as SortKey<unknown>])).toThrow(TypeError);
      expect(() => sortBy([1], [bad as SortKey<unknown>])).toThrow(TypeError);
      expect(() => isSortedBy([], [bad as SortKey<unknown>])).toThrow(TypeError);
    }

    const badOrders = ['ASC', 'ascending', '', null, 123, true];
    for (const order of badOrders) {
      expect(() => sortBy([], [{ key: 'a', order: order as 'asc' }])).toThrow(RangeError);
      expect(() => isSortedBy([1], [{ key: 'a', order: order as 'asc' }])).toThrow(RangeError);
    }

    const badNulls = ['FIRST', 'none', '', null, 0, false];
    for (const nulls of badNulls) {
      expect(() => sortBy([], [{ key: 'a', nulls: nulls as 'first' }])).toThrow(RangeError);
      expect(() => isSortedBy([1], [{ key: 'a', nulls: nulls as 'first' }])).toThrow(RangeError);
    }
  });

  it('rejects non-object items for string key specs', () => {
    for (const badItem of [null, undefined, 42, 'str', true, Symbol('s'), 1n, () => {}]) {
      expect(() => sortBy([badItem, { a: 1 }], ['a'])).toThrow(TypeError);
      expect(() => isSortedBy([{ a: 1 }, badItem], ['a'])).toThrow(TypeError);
    }
  });

  it('rejects unsupported key values and mixed column types in both sortBy and isSortedBy', () => {
    const unsupported = [Number.NaN, -Number.NaN, 1n, Symbol('s'), {}, [], new Date(), () => {}];
    for (const val of unsupported) {
      expect(() => sortBy([1, val], [(x) => x])).toThrow(TypeError);
      expect(() => isSortedBy([1, val], [(x) => x])).toThrow(TypeError);
    }

    // Even when first pair appears unsorted, isSortedBy must validate whole column!
    expect(() => isSortedBy([3, 1, 'bad'], [(x) => x])).toThrow(TypeError);
    expect(() => isSortedBy([null, 1, true], [(x) => x])).toThrow(TypeError);
    expect(() => isSortedBy(['true', true], [(x) => x])).toThrow(TypeError);
    expect(() => sortBy([null, 1, '1'], [(x) => x])).toThrow(TypeError);
  });
});

describe('adversarial: large-scale performance (100,000 items)', () => {
  it('sorts 100,000 items with 3 keys well under generous time bound', () => {
    const n = 100_000;
    const items = new Array<{ a: number; b: string; c: boolean | null }>(n);
    for (let i = 0; i < n; i++) {
      items[i] = {
        a: (i * 2654435761) % 1000,
        b: `k${(i * 17) % 500}`,
        c: i % 5 === 0 ? null : i % 2 === 0,
      };
    }
    const keys: SortKey<{ a: number; b: string; c: boolean | null }>[] = [
      { key: 'a', order: 'desc' },
      'b',
      { key: 'c', nulls: 'first' },
    ];
    const start = performance.now();
    const sorted = sortBy(items, keys);
    const elapsed = performance.now() - start;
    expect(sorted.length).toBe(n);
    expect(isSortedBy(sorted, keys)).toBe(true);
    expect(elapsed).toBeLessThan(5000);
  });

  it('handles 100,000 all-equal and already-sorted items quickly', () => {
    const n = 100_000;
    const equalItems = Array.from({ length: n }, () => ({ a: 1, b: 'x', c: false }));
    const orderedItems = Array.from({ length: n }, (_, i) => ({ a: i, b: 'x', c: true }));

    const start = performance.now();
    expect(sortBy(equalItems, ['a', 'b', 'c']).length).toBe(n);
    expect(isSortedBy(equalItems, ['a', 'b', 'c'])).toBe(true);
    expect(sortBy(orderedItems, ['a', 'b', 'c']).length).toBe(n);
    expect(isSortedBy(orderedItems, ['a', 'b', 'c'])).toBe(true);
    expect(performance.now() - start).toBeLessThan(5000);
  });
});
