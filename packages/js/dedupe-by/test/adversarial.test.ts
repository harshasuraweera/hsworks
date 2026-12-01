import { describe, expect, it, vi } from 'vitest';
import { dedupeBy, duplicatesBy } from '../src/index';

describe('dedupe-by adversarial', () => {
  describe('input validation', () => {
    it('rejects non-array items in dedupeBy and duplicatesBy', () => {
      const badItems: unknown[] = [
        null,
        undefined,
        'abc',
        123,
        true,
        {},
        new Set([1, 2]),
        { length: 1, 0: 'a' },
      ];
      for (const bad of badItems) {
        expect(() => dedupeBy(bad as unknown[])).toThrow(TypeError);
        expect(() => duplicatesBy(bad as unknown[])).toThrow(TypeError);
      }
    });

    it('rejects invalid key parameter', () => {
      const badKeys: unknown[] = [null, 123, true, {}, [], Symbol('k'), 1n];
      for (const bad of badKeys) {
        expect(() => dedupeBy([1], bad as string)).toThrow(TypeError);
        expect(() => duplicatesBy([1], bad as string)).toThrow(TypeError);
        expect(() => dedupeBy([], bad as string)).toThrow(TypeError);
        expect(() => duplicatesBy([], bad as string)).toThrow(TypeError);
      }
    });

    it('rejects non-object options', () => {
      const badOptions: unknown[] = [null, [], 'first', 123, true, () => {}];
      for (const bad of badOptions) {
        expect(() => dedupeBy([1], undefined, bad as { keep: 'first' })).toThrow(TypeError);
        expect(() => dedupeBy([], undefined, bad as { keep: 'first' })).toThrow(TypeError);
      }
    });

    it('rejects invalid keep values with RangeError even on empty input', () => {
      const badKeeps: unknown[] = ['middle', '', 'FIRST', null, 123, true, {}];
      for (const bad of badKeeps) {
        expect(() => dedupeBy([1], undefined, { keep: bad as 'first' })).toThrow(RangeError);
        expect(() => dedupeBy([], undefined, { keep: bad as 'first' })).toThrow(RangeError);
      }
    });

    it('accepts undefined options and { keep: undefined } as default first', () => {
      expect(dedupeBy([1, 2, 1], undefined, undefined)).toEqual([1, 2]);
      expect(dedupeBy([1, 2, 1], undefined, { keep: undefined })).toEqual([1, 2]);
      expect(dedupeBy([1, 2, 1], undefined, {})).toEqual([1, 2]);
    });

    it('never invokes key function on empty array', () => {
      const fn = vi.fn(() => 'k');
      expect(dedupeBy([], fn)).toEqual([]);
      expect(dedupeBy([], fn, { keep: 'last' })).toEqual([]);
      expect(duplicatesBy([], fn)).toEqual([]);
      expect(fn).not.toHaveBeenCalled();
    });

    it('rejects string key on non-object items', () => {
      const nonObjects: unknown[] = [1, 'str', true, null, undefined, () => {}, Symbol('s'), 1n];
      for (const item of nonObjects) {
        expect(() => dedupeBy([item], 'id')).toThrow(TypeError);
        expect(() => dedupeBy([item], 'id', { keep: 'last' })).toThrow(TypeError);
        expect(() => duplicatesBy([item], 'id')).toThrow(TypeError);
      }
    });

    it('rejects non-primitive key values across identity, property, and function keys', () => {
      const badValues: unknown[] = [
        {},
        [],
        () => {},
        Symbol('x'),
        1n,
        new Date(),
        new Number(1),
        new String('a'),
        new Boolean(true),
      ];
      for (const val of badValues) {
        expect(() => dedupeBy([val])).toThrow(TypeError);
        expect(() => dedupeBy([{ k: val }], 'k')).toThrow(TypeError);
        expect(() => dedupeBy([1], () => val as unknown as string)).toThrow(TypeError);
        expect(() => duplicatesBy([val])).toThrow(TypeError);
      }
    });

    it('validates all keys regardless of keep mode', () => {
      const items = [{ id: 1 }, { id: 2 }, { id: { nested: 3 } }];
      expect(() => dedupeBy(items, 'id', { keep: 'first' })).toThrow(TypeError);
      expect(() => dedupeBy(items, 'id', { keep: 'last' })).toThrow(TypeError);
      expect(() => duplicatesBy(items, 'id')).toThrow(TypeError);
    });
  });

  describe('type-aware equality and number semantics', () => {
    it('distinguishes string, number, boolean, and null', () => {
      const items = [1, '1', true, false, 0, '0', '', null, undefined];
      expect(dedupeBy(items)).toEqual([1, '1', true, false, 0, '0', '', null]);
      expect(duplicatesBy(items)).toEqual([undefined]);
    });

    it('treats 0 and -0 as equal and keeps first or last item', () => {
      const firstZero = dedupeBy([0, -0]);
      expect(firstZero).toHaveLength(1);
      expect(Object.is(firstZero[0], 0)).toBe(true);

      const firstNegZero = dedupeBy([-0, 0]);
      expect(firstNegZero).toHaveLength(1);
      expect(Object.is(firstNegZero[0], -0)).toBe(true);

      const lastNegZero = dedupeBy([0, -0], undefined, { keep: 'last' });
      expect(lastNegZero).toHaveLength(1);
      expect(Object.is(lastNegZero[0], -0)).toBe(true);

      const dupZero = duplicatesBy([0, -0]);
      expect(dupZero).toHaveLength(1);
      expect(Object.is(dupZero[0], -0)).toBe(true);
    });

    it('treats NaN and -NaN as equal and preserves Infinity vs -Infinity', () => {
      const nans = dedupeBy([Number.NaN, -Number.NaN, Number.parseFloat('NaN')]);
      expect(nans).toHaveLength(1);
      expect(Number.isNaN(nans[0])).toBe(true);
      expect(duplicatesBy([Number.NaN, Number.NaN])).toHaveLength(1);

      expect(
        dedupeBy([Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, Number.POSITIVE_INFINITY]),
      ).toEqual([Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]);
    });

    it('groups undefined, null, and missing properties together, distinct from empty string', () => {
      const a = { k: undefined };
      const b = { k: null };
      const c = {};
      const d = { k: '' };
      const e = { k: 0 };
      const f = { k: false };

      expect(dedupeBy([a, b, c, d, e, f], 'k')).toEqual([a, d, e, f]);
      expect(dedupeBy([a, b, c, d, e, f], 'k', { keep: 'last' })).toEqual([c, d, e, f]);
      expect(duplicatesBy([a, b, c, d, e, f], 'k')).toEqual([b, c]);
    });
  });

  describe('prototype safety and property semantics', () => {
    it('ignores inherited properties including Object.prototype keys', () => {
      const proto = { id: 'inherited' };
      const withInherited = Object.create(proto) as Record<string, unknown>;
      const withOwnNull = { id: null };
      const withOwn = { id: 'inherited' };

      expect(dedupeBy([withInherited, withOwnNull, withOwn], 'id')).toEqual([
        withInherited,
        withOwn,
      ]);

      const plainA = {};
      const plainB = {};
      for (const dangerous of [
        '__proto__',
        'constructor',
        'toString',
        'valueOf',
        'hasOwnProperty',
      ]) {
        expect(dedupeBy([plainA, plainB], dangerous)).toEqual([plainA]);
      }
    });

    it('reads own __proto__ when present and supports null-prototype objects', () => {
      const a = JSON.parse('{"__proto__": 1}') as Record<string, unknown>;
      const b = JSON.parse('{"__proto__": 2}') as Record<string, unknown>;
      const c = JSON.parse('{"__proto__": 1}') as Record<string, unknown>;
      expect(dedupeBy([a, b, c], '__proto__')).toEqual([a, b]);

      const nullProto1 = Object.assign(Object.create(null), { id: 1 }) as Record<string, unknown>;
      const nullProto2 = Object.assign(Object.create(null), { id: 1 }) as Record<string, unknown>;
      expect(dedupeBy([nullProto1, nullProto2], 'id')).toEqual([nullProto1]);
    });

    it('treats dots in string key as literal property names', () => {
      const items = [
        { 'a.b': 1, a: { b: 10 } },
        { 'a.b': 2, a: { b: 10 } },
        { 'a.b': 1, a: { b: 20 } },
      ];
      expect(dedupeBy(items, 'a.b')).toEqual([items[0], items[1]]);
    });
  });

  describe('unicode, references, and call order', () => {
    it('compares strings by exact code units without normalization or case folding', () => {
      const nfc = '\u00e9'; // é
      const nfd = 'e\u0301'; // e + combining acute
      expect(dedupeBy([nfc, nfd, nfc])).toEqual([nfc, nfd]);
      expect(dedupeBy(['ſ', 's', 'K', '\u212A', '🎉', '🎉', '👨‍👩‍👧', '👨‍👩‍👧'])).toEqual([
        'ſ',
        's',
        'K',
        '\u212A',
        '🎉',
        '👨‍👩‍👧',
      ]);
    });

    it('does not mutate input and preserves exact object references', () => {
      const o1 = { id: 1 };
      const o2 = { id: 2 };
      const o3 = { id: 1 };
      const input = Object.freeze([o1, o2, o3]);
      const first = dedupeBy(input, 'id');
      expect(first[0]).toBe(o1);
      expect(first[1]).toBe(o2);

      const last = dedupeBy(input, 'id', { keep: 'last' });
      expect(last[0]).toBe(o2);
      expect(last[1]).toBe(o3);

      const dups = duplicatesBy(input, 'id');
      expect(dups[0]).toBe(o3);
    });

    it('calls key function once per item in forward order even for keep: last', () => {
      const calls: number[] = [];
      const res = dedupeBy(
        [10, 20, 10, 30],
        (n) => {
          calls.push(n);
          return n;
        },
        { keep: 'last' },
      );
      expect(calls).toEqual([10, 20, 10, 30]);
      expect(res).toEqual([20, 10, 30]);
    });
  });

  describe('linear time scale', () => {
    it('handles 1,000,000 items with 500,000 distinct keys in linear time', () => {
      const n = 1_000_000;
      const items = new Array<number>(n);
      for (let i = 0; i < n; i++) {
        items[i] = i % 500_000;
      }
      const start = performance.now();
      const first = dedupeBy(items);
      const last = dedupeBy(items, undefined, { keep: 'last' });
      const dups = duplicatesBy(items);
      const elapsedMs = performance.now() - start;

      expect(first).toHaveLength(500_000);
      expect(last).toHaveLength(500_000);
      expect(dups).toHaveLength(500_000);
      expect(elapsedMs).toBeLessThan(10_000);
    });
  });
});
