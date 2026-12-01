// Spec: deepMerge(target, source, options?: { arrays: 'replace'|'concat'|'union' = 'replace' }): object
//       deepMergeAll(objects[], options?): object
// Plain objects merge recursively; everything else from source replaces. Inputs are never mutated.
// undefined in source is skipped. __proto__/constructor/prototype keys are ignored.
// TypeError for invalid arguments, RangeError for an unknown arrays value.
// Same vectors as packages/py/deep-merge/tests/test_deep_merge.py.
import { describe, expect, it } from 'vitest';
import { deepMerge, deepMergeAll } from '../src/index';

// biome-ignore lint/suspicious/noExplicitAny: loose view of merge results in tests
type Loose = any;

type Vector = [unknown, unknown, 'replace' | 'concat' | 'union', unknown];
const vectors: Vector[] = [
  [{}, {}, 'replace', {}],
  [{ a: 1 }, {}, 'replace', { a: 1 }],
  [{}, { a: 1 }, 'replace', { a: 1 }],
  [{ a: 1 }, { a: 2 }, 'replace', { a: 2 }],
  [{ a: { b: 1, c: 2 } }, { a: { b: 3, d: 4 } }, 'replace', { a: { b: 3, c: 2, d: 4 } }],
  [{ a: { b: 1 } }, { a: 5 }, 'replace', { a: 5 }],
  [{ a: 5 }, { a: { b: 1 } }, 'replace', { a: { b: 1 } }],
  [{ a: { b: 1 } }, { a: null }, 'replace', { a: null }],
  [{ a: null }, { a: { b: 1 } }, 'replace', { a: { b: 1 } }],
  [{ a: [1, 2] }, { a: [3] }, 'replace', { a: [3] }],
  [{ a: [1, 2] }, { a: [2, 3] }, 'concat', { a: [1, 2, 2, 3] }],
  [{ a: [1, 2] }, { a: [2, 3, 3] }, 'union', { a: [1, 2, 3] }],
  [{ a: [{ x: 1 }] }, { a: [{ x: 1 }] }, 'concat', { a: [{ x: 1 }, { x: 1 }] }],
  [{ a: 1 }, { a: [1] }, 'concat', { a: [1] }],
  [{ a: [1] }, { a: 'x' }, 'union', { a: 'x' }],
  [{ a: [] }, { a: [] }, 'union', { a: [] }],
  [{ ключ: 'a', '😀': [1] }, { ключ: 'b', '😀': [2] }, 'concat', { ключ: 'b', '😀': [1, 2] }],
];

describe('deepMerge', () => {
  it.each(vectors)('%j + %j (%s)', (target, source, arrays, expected) => {
    expect(deepMerge(target as object, source as object, { arrays })).toEqual(expected);
  });

  it('README example', () => {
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

  it('never mutates inputs and does not share structure', () => {
    const target = { a: { b: [1] }, c: { d: 1 } };
    const source = { a: { b: [2] }, e: { f: [3] } };
    const t = structuredClone(target);
    const s = structuredClone(source);
    const out = deepMerge(target, source, { arrays: 'concat' }) as Loose;
    expect(target).toEqual(t);
    expect(source).toEqual(s);
    out.c.d = 99;
    out.e.f.push(4);
    out.a.b.push(5);
    expect(target).toEqual(t);
    expect(source).toEqual(s);
    expect(deepMerge(target, {})).not.toBe(target);
  });

  it('replaces non-plain values from source', () => {
    const date = new Date(0);
    const map = new Map([[1, 2]]);
    class Foo {
      x = 1;
    }
    const foo = new Foo();
    const out = deepMerge(
      { d: { a: 1 }, m: { a: 1 }, f: { a: 1 } },
      { d: date, m: map, f: foo },
    ) as Loose;
    expect(out.d).toBe(date);
    expect(out.m).toBe(map);
    expect(out.f).toBe(foo);
  });

  it('does not recurse into class instances in the target', () => {
    class Foo {
      x = 1;
    }
    const out = deepMerge({ f: new Foo() }, { f: { y: 2 } }) as Loose;
    expect(out.f).toEqual({ y: 2 });
  });

  it('skips undefined in source but keeps null', () => {
    expect(deepMerge({ a: 1, b: 2 }, { a: undefined, b: null, c: undefined })).toEqual({
      a: 1,
      b: null,
    });
  });

  it('supports null-prototype objects', () => {
    const t = Object.assign(Object.create(null), { a: { x: 1 } });
    const s = Object.assign(Object.create(null), { a: { y: 2 } });
    expect(deepMerge(t, s)).toEqual({ a: { x: 1, y: 2 } });
  });

  it('union uses SameValueZero', () => {
    expect(
      deepMerge({ a: [Number.NaN, 0] }, { a: [Number.NaN, -0, 1] }, { arrays: 'union' }),
    ).toEqual({
      a: [Number.NaN, 0, 1],
    });
  });

  it('merges large inputs', () => {
    const big: Record<string, number> = {};
    for (let i = 0; i < 10000; i++) big[`k${i}`] = i;
    expect(Object.keys(deepMerge(big, { extra: 1 }))).toHaveLength(10001);
  });

  describe('prototype pollution', () => {
    it('ignores dangerous keys from untrusted JSON', () => {
      const payload = JSON.parse(
        '{"__proto__":{"polluted":true},"constructor":{"prototype":{"polluted":true}},"prototype":{"polluted":true},"safe":{"__proto__":{"polluted":true}}}',
      );
      const out = deepMerge({}, payload) as Loose;
      expect(({} as Loose).polluted).toBeUndefined();
      expect(Object.hasOwn(out, '__proto__')).toBe(false);
      expect(Object.getPrototypeOf(out)).toBe(Object.prototype);
      expect(out.polluted).toBeUndefined();
      expect(Object.keys(out)).toEqual(['safe']);
      expect(Object.keys(out.safe)).toEqual([]);
    });

    it('ignores dangerous keys in the target and in arrays', () => {
      const target = JSON.parse('{"__proto__":{"x":1},"a":[{"constructor":1,"ok":1}]}');
      const out = deepMerge(target, { a: [] }, { arrays: 'concat' }) as Loose;
      expect(Object.keys(out)).toEqual(['a']);
      expect(out.a).toEqual([{ ok: 1 }]);
      expect(({} as Loose).x).toBeUndefined();
    });

    it('does not pollute through deepMergeAll', () => {
      deepMergeAll([JSON.parse('{"__proto__":{"polluted2":true}}'), { a: 1 }]);
      expect(({} as Loose).polluted2).toBeUndefined();
    });
  });

  describe('errors', () => {
    it.each([[null], [undefined], [1], ['s'], [[1]], [new Date()], [new Map()]])(
      'rejects target %j',
      (bad) => {
        expect(() => deepMerge(bad as never, {})).toThrow(TypeError);
      },
    );
    it.each([[null], [undefined], [1], [[1]], [new Date()]])('rejects source %j', (bad) => {
      expect(() => deepMerge({}, bad as never)).toThrow(TypeError);
    });
    it('rejects invalid options', () => {
      expect(() => deepMerge({}, {}, null as never)).toThrow(TypeError);
      expect(() => deepMerge({}, {}, [] as never)).toThrow(TypeError);
      expect(() => deepMerge({}, {}, 'union' as never)).toThrow(TypeError);
    });
    it('rejects unknown arrays values', () => {
      expect(() => deepMerge({}, {}, { arrays: 'nope' as never })).toThrow(RangeError);
      expect(() => deepMerge({}, {}, { arrays: 1 as never })).toThrow(RangeError);
      expect(() => deepMerge({}, {}, { arrays: null as never })).toThrow(RangeError);
    });
    it('accepts empty options', () => {
      expect(deepMerge({ a: 1 }, { b: 2 }, {})).toEqual({ a: 1, b: 2 });
      expect(deepMerge({ a: 1 }, { b: 2 }, { arrays: undefined })).toEqual({ a: 1, b: 2 });
    });
  });
});

describe('deepMergeAll', () => {
  it('merges left to right', () => {
    expect(deepMergeAll([{ a: { x: 1 } }, { a: { y: 2 } }, { a: { x: 3 } }])).toEqual({
      a: { x: 3, y: 2 },
    });
  });
  it('handles empty and single lists', () => {
    expect(deepMergeAll([])).toEqual({});
    const one = { a: { b: 1 } };
    const out = deepMergeAll([one]);
    expect(out).toEqual(one);
    expect(out).not.toBe(one);
  });
  it('applies array strategies', () => {
    expect(deepMergeAll([{ a: [1] }, { a: [1, 2] }, { a: [3] }], { arrays: 'union' })).toEqual({
      a: [1, 2, 3],
    });
    expect(deepMergeAll([{ a: [1] }, { a: [2] }], { arrays: 'concat' })).toEqual({ a: [1, 2] });
  });
  it('throws on invalid arguments', () => {
    expect(() => deepMergeAll(null as never)).toThrow(TypeError);
    expect(() => deepMergeAll({} as Loose)).toThrow(TypeError);
    expect(() => deepMergeAll([{}, 1] as never)).toThrow(TypeError);
    expect(() => deepMergeAll([{}], { arrays: 'x' as never })).toThrow(RangeError);
  });
});
