import { describe, expect, it } from 'vitest';
import { diff, isEqual } from '../src/index';

function wrapDepth(levels: number, leaf: unknown): unknown {
  let current = leaf;
  for (let i = 0; i < levels; i++) {
    current = { a: current };
  }
  return current;
}

describe('object-diff adversarial', () => {
  it('sorts keys by Unicode code point, not UTF-16 or numeric index order', () => {
    const a = {};
    const b = { '\u{1F600}': 1, '\uFF5E': 2, '2': 3, '10': 4, a: 5 };
    const changes = diff(a, b);
    expect(changes.map((c) => c.path[0])).toEqual(['10', '2', 'a', '\uFF5E', '\u{1F600}']);
  });

  it('compares strings by code point sequence without Unicode normalization', () => {
    expect(diff('\u00e9', 'e\u0301')).toEqual([
      { op: 'change', path: [], oldValue: '\u00e9', newValue: 'e\u0301' },
    ]);
    expect(isEqual('\u00e9', 'e\u0301')).toBe(false);
  });

  it('treats __proto__, constructor, prototype, empty string, and dotted keys as ordinary own keys', () => {
    const a = JSON.parse('{"__proto__": 1, "constructor": 2, "prototype": 3, "": 4, "a.b": 5}');
    const b = JSON.parse('{"__proto__": 9, "constructor": 2, "prototype": 3, "": 4, "a.b": 6}');
    expect(diff(a, b)).toEqual([
      { op: 'change', path: ['__proto__'], oldValue: 1, newValue: 9 },
      { op: 'change', path: ['a.b'], oldValue: 5, newValue: 6 },
    ]);

    const nullProto = Object.create(null) as Record<string, unknown>;
    nullProto.__proto__ = 1;
    nullProto.x = 2;
    expect(diff(nullProto, { x: 2 })).toEqual([{ op: 'remove', path: ['__proto__'], oldValue: 1 }]);
  });

  it('ignores non-enumerable properties, symbol keys, and inherited properties', () => {
    const a: Record<string | symbol, unknown> = { visible: 1 };
    Object.defineProperty(a, 'hidden', { value: 99, enumerable: false });
    a[Symbol('sym')] = 42;
    expect(diff(a, { visible: 1 })).toEqual([]);
    expect(diff({ toString: 1 }, {})).toEqual([{ op: 'remove', path: ['toString'], oldValue: 1 }]);

    const withProto = Object.create({ inherited: 1 });
    expect(() => diff(withProto, {})).toThrow(TypeError);
  });

  it('treats undefined object property values as absent, but rejects undefined at root or in arrays', () => {
    expect(diff({ a: undefined }, {})).toEqual([]);
    expect(diff({}, { a: undefined })).toEqual([]);
    expect(diff({ a: undefined }, { a: undefined })).toEqual([]);
    expect(diff({ a: undefined }, { a: 1 })).toEqual([{ op: 'add', path: ['a'], newValue: 1 }]);
    expect(diff({ a: 1 }, { a: undefined })).toEqual([{ op: 'remove', path: ['a'], oldValue: 1 }]);
    expect(diff({ a: undefined }, { a: null })).toEqual([
      { op: 'add', path: ['a'], newValue: null },
    ]);

    expect(() => diff(undefined, 1)).toThrow(TypeError);
    expect(() => diff(1, undefined)).toThrow(TypeError);
    expect(() => diff([undefined], [1])).toThrow(TypeError);
    expect(() => diff([1], [undefined])).toThrow(TypeError);
    // Sparse array hole yields undefined
    // biome-ignore lint/suspicious/noSparseArray: intentional adversarial test
    const sparse = [1, , 3];
    expect(() => diff(sparse, [1, 2, 3])).toThrow(TypeError);
  });

  it('applies ignoreKeys at any depth, supports empty string key, and never ignores array indices', () => {
    const a = { '': 1, nested: { id: 1, '': 2, arr: [10, 20] } };
    const b = { '': 9, nested: { id: 2, '': 8, arr: [10, 99] } };
    expect(diff(a, b, { ignoreKeys: ['', 'id', '0', '1'] })).toEqual([
      { op: 'change', path: ['nested', 'arr', 1], oldValue: 20, newValue: 99 },
    ]);
    // Ignored keys skip unsupported values under them
    expect(diff({ id: new Date(), x: 1 }, { id: new Set(), x: 2 }, { ignoreKeys: ['id'] })).toEqual(
      [{ op: 'change', path: ['x'], oldValue: 1, newValue: 2 }],
    );
  });

  it('maintains depth-first ordering across mixed keys and indices', () => {
    const a = { a: [1, { z: 10 }], b: 2 };
    const b = { a: [2, { z: 20 }], b: 3 };
    expect(diff(a, b)).toEqual([
      { op: 'change', path: ['a', 0], oldValue: 1, newValue: 2 },
      { op: 'change', path: ['a', 1, 'z'], oldValue: 10, newValue: 20 },
      { op: 'change', path: ['b'], oldValue: 2, newValue: 3 },
    ]);
  });

  it('enforces maximum nesting depth of 100 without stack overflow', () => {
    const okA = wrapDepth(100, 1);
    const okB = wrapDepth(100, 2);
    const changes = diff(okA, okB);
    expect(changes).toHaveLength(1);
    expect(changes[0]?.path).toHaveLength(100);

    const tooDeepA = wrapDepth(101, 1);
    const tooDeepB = wrapDepth(101, 2);
    expect(() => diff(tooDeepA, tooDeepB)).toThrow(RangeError);
    expect(() => diff(tooDeepA, {})).toThrow(RangeError);
    expect(() => diff(tooDeepA, tooDeepA)).toThrow(RangeError);
    expect(() => isEqual(tooDeepA, tooDeepB)).toThrow(RangeError);

    // Hostile 100k-deep chain must fail fast without overflowing stack
    const hostile = wrapDepth(100_000, 1);
    const start = performance.now();
    expect(() => diff(hostile, {})).toThrow(RangeError);
    expect(performance.now() - start).toBeLessThan(1000);
  });

  it('detects circular references and allows shared non-circular DAGs', () => {
    const circObj: Record<string, unknown> = {};
    circObj.self = circObj;
    expect(() => diff(circObj, {})).toThrow(TypeError);
    expect(() => diff(circObj, circObj)).toThrow(TypeError);
    expect(() => isEqual(circObj, circObj)).toThrow(TypeError);

    const circArr: unknown[] = [];
    circArr.push(circArr);
    expect(() => diff(circArr, [])).toThrow(TypeError);

    const mutualA: Record<string, unknown> = {};
    const mutualB: Record<string, unknown> = { a: mutualA };
    mutualA.b = mutualB;
    expect(() => diff(mutualA, {})).toThrow(TypeError);

    // Shared non-circular reference
    const shared = { k: 1 };
    expect(diff({ x: shared, y: shared }, { x: shared, y: { k: 2 } })).toEqual([
      { op: 'change', path: ['y', 'k'], oldValue: 1, newValue: 2 },
    ]);

    // Diamond DAG of depth 50 must run in linear time (not 2^50)
    let dagA: unknown = 1;
    let dagB: unknown = 1;
    for (let i = 0; i < 50; i++) {
      dagA = [dagA, dagA];
      dagB = [dagB, dagB];
    }
    const start = performance.now();
    expect(diff(dagA, dagB)).toEqual([]);
    expect(isEqual(dagA, dagB)).toBe(true);
    expect(performance.now() - start).toBeLessThan(1000);

    // Shared subtree pushed past depth 100 on second occurrence
    const leaf50 = wrapDepth(50, 1);
    const top60 = wrapDepth(60, leaf50);
    const combo = { shallow: leaf50, deep: top60 };
    expect(() => diff(combo, combo)).toThrow(RangeError);
  });

  it('handles 100,000-element arrays and 50,000-key objects in linear time', () => {
    const n = 100_000;
    const arrA = Array.from({ length: n }, (_, i) => i);
    const arrB = Array.from({ length: n }, (_, i) => i);
    arrB[n - 1] = -1;

    const startArr = performance.now();
    expect(diff(arrA, arrB)).toEqual([
      { op: 'change', path: [n - 1], oldValue: n - 1, newValue: -1 },
    ]);
    expect(isEqual(arrA, arrB)).toBe(false);
    expect(performance.now() - startArr).toBeLessThan(2000);

    const objA: Record<string, number> = {};
    const objB: Record<string, number> = {};
    for (let i = 0; i < 50_000; i++) {
      const k = `k${i}`;
      objA[k] = i;
      objB[k] = i;
    }
    objB.k49999 = -1;
    const startObj = performance.now();
    expect(diff(objA, objB)).toEqual([
      { op: 'change', path: ['k49999'], oldValue: 49999, newValue: -1 },
    ]);
    expect(performance.now() - startObj).toBeLessThan(2000);
  });

  it('rejects unsupported types and invalid options even on mismatch', () => {
    class Custom {
      x = 1;
    }
    const invalidValues: unknown[] = [
      () => 1,
      Symbol('s'),
      10n,
      new Date(),
      new Map(),
      new Set(),
      /abc/,
      new Uint8Array([1]),
      new Number(1),
      new String('a'),
      new Boolean(true),
      new Custom(),
    ];
    for (const bad of invalidValues) {
      expect(() => diff(bad, 1)).toThrow(TypeError);
      expect(() => diff(1, bad)).toThrow(TypeError);
      expect(() => diff({ a: 1, b: bad }, { a: 2, b: 3 })).toThrow(TypeError);
      expect(() => isEqual({ a: 1, b: bad }, { a: 2, b: 3 })).toThrow(TypeError);
    }

    const badOptions: unknown[] = [null, 1, 'x', [], new Date()];
    for (const opt of badOptions) {
      expect(() => diff({}, {}, opt as never)).toThrow(TypeError);
      expect(() => isEqual({}, {}, opt as never)).toThrow(TypeError);
    }

    const badIgnoreKeys: unknown[] = [null, 'id', 123, [1], [null], [undefined], new Array(2)];
    for (const ik of badIgnoreKeys) {
      expect(() => diff({}, {}, { ignoreKeys: ik as never })).toThrow(TypeError);
      expect(() => isEqual({}, {}, { ignoreKeys: ik as never })).toThrow(TypeError);
    }
  });
});
