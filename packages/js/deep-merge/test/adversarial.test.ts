// Adversarial tests for deep-merge. Parity vectors are mirrored in
// packages/py/deep-merge/tests/test_adversarial.py and must stay identical.
import { describe, expect, it } from 'vitest';
import { deepMerge, deepMergeAll } from '../src/index';

// biome-ignore lint/suspicious/noExplicitAny: loose view of merge results in tests
type Loose = any;
type Strategy = 'replace' | 'concat' | 'union';

function deepFreeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const v of Object.values(value)) deepFreeze(v);
  }
  return value;
}

describe('README examples', () => {
  it('produces the documented output', () => {
    expect(deepMerge({ a: { x: 1 }, tags: ['a'] }, { a: { y: 2 }, tags: ['b'] })).toEqual({
      a: { x: 1, y: 2 },
      tags: ['b'],
    });
    expect(deepMerge({ tags: ['a', 'b'] }, { tags: ['b', 'c'] }, { arrays: 'concat' })).toEqual({
      tags: ['a', 'b', 'b', 'c'],
    });
    expect(deepMerge({ tags: ['a', 'b'] }, { tags: ['b', 'c'] }, { arrays: 'union' })).toEqual({
      tags: ['a', 'b', 'c'],
    });
    expect(deepMergeAll([{ a: 1 }, { b: 2 }, { a: 3 }])).toEqual({ a: 3, b: 2 });
  });
});

describe('prototype pollution', () => {
  it('ignores __proto__, constructor and prototype at every depth', () => {
    const payload = JSON.parse(
      '{"__proto__":{"polluted":1},"a":{"__proto__":{"deep":1},"constructor":{"prototype":{"p":1}},"ok":1},"prototype":{"x":1},"constructor":{"y":1}}',
    );
    const out: Loose = deepMerge({}, payload);
    expect(({} as Loose).polluted).toBeUndefined();
    expect(({} as Loose).deep).toBeUndefined();
    expect(({} as Loose).p).toBeUndefined();
    expect(Object.keys(out)).toEqual(['a']);
    expect(Object.keys(out.a)).toEqual(['ok']);
    expect(Object.getPrototypeOf(out)).toBe(Object.prototype);
  });

  it('ignores forbidden keys in the target and in deepMergeAll', () => {
    const t = JSON.parse('{"__proto__":{"t":1},"keep":1}');
    expect(deepMerge(t, {})).toEqual({ keep: 1 });
    const all: Loose = deepMergeAll([JSON.parse('{"__proto__":{"z":1}}'), { a: 1 }]);
    expect(all).toEqual({ a: 1 });
    expect(({} as Loose).z).toBeUndefined();
  });

  it('keeps ordinary keys that shadow Object.prototype members', () => {
    expect(deepMerge({}, { toString: 1, hasOwnProperty: 2, valueOf: { a: 1 } })).toEqual({
      toString: 1,
      hasOwnProperty: 2,
      valueOf: { a: 1 },
    });
    const out: Loose = deepMerge({ a: {} }, JSON.parse('{"a":{"toString":{"x":1}}}'));
    expect(out.a.toString).toEqual({ x: 1 });
  });

  it('accepts null-prototype inputs', () => {
    const t = Object.create(null) as Record<string, unknown>;
    t.a = 1;
    expect(deepMerge(t, Object.create(null))).toEqual({ a: 1 });
  });
});

describe('value semantics', () => {
  it('skips undefined, replaces with null and NaN, and keeps falsy values', () => {
    expect(deepMerge({ a: 1, b: 2 }, { a: undefined, c: undefined })).toEqual({ a: 1, b: 2 });
    expect(deepMerge({ a: { b: 1 } }, { a: null })).toEqual({ a: null });
    expect(deepMerge({ a: 1 }, { a: Number.NaN }).a).toBeNaN();
    expect(deepMerge({ a: 1, b: 1, c: 1 }, { a: 0, b: '', c: false })).toEqual({
      a: 0,
      b: '',
      c: false,
    });
  });

  it('replaces mixed-type pairs', () => {
    expect(deepMerge({ a: [1] }, { a: 'x' })).toEqual({ a: 'x' });
    expect(deepMerge({ a: 'x' }, { a: [1] })).toEqual({ a: [1] });
    expect(deepMerge({ a: [1] }, { a: { k: 1 } })).toEqual({ a: { k: 1 } });
    expect(deepMerge({ a: { k: 1 } }, { a: [1] })).toEqual({ a: [1] });
  });

  it('treats Date, Map and class instances as atomic values', () => {
    class Box {
      constructor(public v: number) {}
    }
    const date = new Date(0);
    const map = new Map([[1, 2]]);
    const box = new Box(1);
    const out: Loose = deepMerge({ d: { x: 1 }, b: { v: 0 } }, { d: date, m: map, b: box });
    expect(out.d).toBe(date);
    expect(out.m).toBe(map);
    expect(out.b).toBe(box);
    expect(() => deepMerge(box as Loose, {})).toThrow(TypeError);
  });

  it('does not recurse into arrays of objects', () => {
    expect(deepMerge({ a: [{ x: 1 }] }, { a: [{ y: 2 }] })).toEqual({ a: [{ y: 2 }] });
    expect(deepMerge({ a: [{ x: 1 }] }, { a: [{ y: 2 }] }, { arrays: 'concat' })).toEqual({
      a: [{ x: 1 }, { y: 2 }],
    });
  });

  it('keeps holes of sparse arrays as undefined slots', () => {
    // biome-ignore lint/suspicious/noSparseArray: sparse array is the point
    const out: Loose = deepMerge({ a: [1, , 3] }, { a: [4] }, { arrays: 'concat' });
    expect(out.a).toHaveLength(4);
  });
});

describe('array strategies', () => {
  it('union uses SameValueZero for primitives and keeps equal-looking objects', () => {
    const out: Loose = deepMerge(
      { a: [Number.NaN, 0, { k: 1 }] },
      { a: [Number.NaN, -0, { k: 1 }, '1', 1, '1'] },
      { arrays: 'union' },
    );
    expect(out.a).toHaveLength(6);
    expect(out.a.filter((v: unknown) => Number.isNaN(v))).toHaveLength(1);
    expect(out.a[1]).toBe(0);
    expect(out.a.filter((v: unknown) => v === 0)).toHaveLength(1);
  });

  it('union dedupes the same object reference present in both arrays', () => {
    const o = { k: 1 };
    const out: Loose = deepMerge({ a: [o] }, { a: [o] }, { arrays: 'union' });
    expect(out.a).toHaveLength(1);
  });

  it('union also removes duplicates that were inside the target array', () => {
    expect(deepMerge({ a: [1, 1, 2] }, { a: [2, 3, 3] }, { arrays: 'union' })).toEqual({
      a: [1, 2, 3],
    });
  });

  it('empty arrays behave per strategy', () => {
    for (const s of ['replace', 'concat', 'union'] as Strategy[]) {
      expect(deepMerge({ a: [] }, { a: [] }, { arrays: s })).toEqual({ a: [] });
    }
    expect(deepMerge({ a: [1] }, { a: [] })).toEqual({ a: [] });
    expect(deepMerge({ a: [1] }, { a: [] }, { arrays: 'concat' })).toEqual({ a: [1] });
  });

  it('applies the strategy only when both sides hold arrays', () => {
    expect(deepMerge({}, { a: [1, 1] }, { arrays: 'union' })).toEqual({ a: [1, 1] });
  });
});

describe('immutability and isolation', () => {
  it('works on deeply frozen inputs and returns unfrozen, unshared results', () => {
    const t = deepFreeze({ a: { b: [1, { c: 1 }] }, x: { y: 1 } });
    const s = deepFreeze({ a: { b: [2, { d: 2 }] }, x: { z: 2 } });
    const out: Loose = deepMerge(t, s, { arrays: 'concat' });
    expect(Object.isFrozen(out)).toBe(false);
    expect(out.a.b[1]).not.toBe(t.a.b[1]);
    expect(out.a.b[3]).not.toBe(s.a.b[1]);
    out.a.b[1].c = 99;
    out.x.z = 99;
    expect(t.a.b[1]).toEqual({ c: 1 });
    expect(s.x.z).toBe(2);
  });

  it('deepMergeAll does not alias entries', () => {
    const first = { a: { n: 1 } };
    const out: Loose = deepMergeAll([first]);
    expect(out.a).not.toBe(first.a);
    expect(deepMergeAll([])).toEqual({});
  });
});

describe('large and deep input', () => {
  it('merges 100k keys and a 100k array', () => {
    const t: Record<string, number> = {};
    const s: Record<string, number> = {};
    for (let i = 0; i < 100_000; i++) {
      t[`k${i}`] = i;
      s[`j${i}`] = i;
    }
    expect(Object.keys(deepMerge(t, s))).toHaveLength(200_000);
    const big = Array.from({ length: 100_000 }, (_, i) => i);
    expect((deepMerge({ a: big }, { a: big }, { arrays: 'union' }) as Loose).a).toHaveLength(
      100_000,
    );
  });

  it('merges 200 levels of nesting', () => {
    let a: Loose = { leaf: 1 };
    let b: Loose = { other: 2 };
    for (let i = 0; i < 200; i++) {
      a = { n: a };
      b = { n: b };
    }
    let cur: Loose = deepMerge(a, b);
    for (let i = 0; i < 200; i++) cur = cur.n;
    expect(cur).toEqual({ leaf: 1, other: 2 });
  });
});

describe('wrong types', () => {
  it('throws TypeError for non-plain target, source and objects', () => {
    for (const v of [null, undefined, 1, 'x', [], new Date(), new Map(), () => 1]) {
      expect(() => deepMerge(v as Loose, {})).toThrow(TypeError);
      expect(() => deepMerge({}, v as Loose)).toThrow(TypeError);
      expect(() => deepMergeAll([v as Loose])).toThrow(TypeError);
    }
    for (const v of [null, undefined, {}, 'abc', 1, new Set()]) {
      expect(() => deepMergeAll(v as Loose)).toThrow(TypeError);
    }
  });

  it('validates options', () => {
    for (const o of [null, 'replace', 1, [], true]) {
      expect(() => deepMerge({}, {}, o as Loose)).toThrow(TypeError);
      expect(() => deepMergeAll([], o as Loose)).toThrow(TypeError);
    }
    for (const arrays of ['Replace', '', 'merge', null, 1, ['union']]) {
      expect(() => deepMerge({}, {}, { arrays } as Loose)).toThrow(RangeError);
      expect(() => deepMergeAll([], { arrays } as Loose)).toThrow(RangeError);
    }
    expect(deepMerge({}, {}, {})).toEqual({});
    expect(deepMerge({}, {}, { arrays: undefined })).toEqual({});
  });
});

describe('cross-language parity vectors', () => {
  const vectors: [unknown, unknown, Strategy, unknown][] = [
    [{ a: { b: 1 } }, { a: { c: 2 } }, 'replace', { a: { b: 1, c: 2 } }],
    [{ a: [1, 2] }, { a: [2, 3] }, 'union', { a: [1, 2, 3] }],
    [{ a: [1, 1] }, { a: [1] }, 'union', { a: [1] }],
    [{ a: ['x', 'x'] }, { a: ['y'] }, 'concat', { a: ['x', 'x', 'y'] }],
    [{ a: { b: 1 } }, { a: null }, 'replace', { a: null }],
    [{ a: null }, { a: { b: 1 } }, 'replace', { a: { b: 1 } }],
    [{ a: [[1], [2]] }, { a: [[2], [3]] }, 'concat', { a: [[1], [2], [2], [3]] }],
    [{ '': 1, ' ': 2 }, { '': 3 }, 'replace', { '': 3, ' ': 2 }],
    [{ é: { '😀': 1 } }, { é: { '😀': 2, א: 3 } }, 'replace', { é: { '😀': 2, א: 3 } }],
    [{ a: 1.5 }, { a: 'x', b: [true, false] }, 'union', { a: 'x', b: [true, false] }],
    [{ a: [0, '0'] }, { a: [0, '', null] }, 'union', { a: [0, '0', '', null] }],
    [{ a: 1 }, { a: { b: 1 } }, 'replace', { a: { b: 1 } }],
  ];
  it.each(vectors)('deepMerge(%j, %j, %s)', (t, s, strategy, expected) => {
    expect(deepMerge(t as object, s as object, { arrays: strategy })).toEqual(expected);
  });
});
