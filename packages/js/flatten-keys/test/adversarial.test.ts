// Adversarial tests: parity vectors, round trips, prototype safety, hostile input and wrong types.
// Vectors and fuzz hashes are shared with packages/py/flatten-keys/tests/test_adversarial.py.
import { describe, expect, it } from 'vitest';
import { flatten, unflatten } from '../src/index';
import type { FlattenOptions, UnflattenOptions } from '../src/index';

const SMILE = '\u{1F600}';

const FLATTEN_VECTORS: Array<[unknown, FlattenOptions, Record<string, unknown>]> = [
  [{ a: { b: { c: 1 } } }, {}, { 'a.b.c': 1 }],
  [{ 'a.b': 1, c: { 'd.e': 2 } }, {}, { 'a\\.b': 1, 'c.d\\.e': 2 }],
  [{ 'a[0]': 1 }, {}, { 'a\\[0]': 1 }],
  [{ 'a\\b': 1 }, {}, { 'a\\\\b': 1 }],
  [{ '': 1, x: { '': 2 } }, {}, { '': 1, 'x.': 2 }],
  [{ a: [[1, 2], [3]] }, {}, { 'a.0.0': 1, 'a.0.1': 2, 'a.1.0': 3 }],
  [{ a: [[1, 2], [3]] }, { arrays: 'bracket' }, { 'a[0][0]': 1, 'a[0][1]': 2, 'a[1][0]': 3 }],
  [[{ a: [1] }, 2], { arrays: 'bracket' }, { '0.a[0]': 1, '1': 2 }],
  [[[1, 2], [3]], { arrays: 'bracket' }, { '0[0]': 1, '0[1]': 2, '1[0]': 3 }],
  [{ x: { 'a:b': 1 } }, { delimiter: '::' }, { 'x::a\\:b': 1 }],
  [{ x: { 'a-b': 1 } }, { delimiter: '->' }, { 'x->a\\-b': 1 }],
  [{ a: { b: [] }, c: {} }, {}, { 'a.b': [], c: {} }],
  [{ a: [{ b: 1 }] }, { maxDepth: 2 }, { 'a.0': { b: 1 } }],
  [{ a: { b: { c: 1 } } }, { maxDepth: 1 }, { a: { b: { c: 1 } } }],
  [{ a: { b: { c: 1 } } }, { maxDepth: 2 }, { 'a.b': { c: 1 } }],
  [{ é: { [SMILE]: 1 } }, {}, { [`é.${SMILE}`]: 1 }],
  [{ a: { [SMILE]: 1 } }, { delimiter: SMILE }, { [`a${SMILE}\\${SMILE}`]: 1 }],
  [{ é: { x: 1 } }, {}, { 'é.x': 1 }],
  [{ שלום: { '‮': 1 } }, {}, { 'שלום.‮': 1 }],
  [{ a: null, b: { c: null } }, {}, { a: null, 'b.c': null }],
  [{ 'a\nb': { 'c\r\n': 1 } }, {}, { 'a\nb.c\r\n': 1 }],
  [{ a: [1, [2]], b: { c: [3] } }, { arrays: 'keep' }, { a: [1, [2]], 'b.c': [3] }],
  [{ a: [1, [2]] }, { safe: true }, { a: [1, [2]] }],
  [{ 'a.': { b: 1 } }, { delimiter: '..' }, { 'a\\...b': 1 }],
  [
    { a: { b: true, c: false, d: 0, e: '' } },
    {},
    { 'a.b': true, 'a.c': false, 'a.d': 0, 'a.e': '' },
  ],
  [{ a: { b: {} } }, { maxDepth: 2 }, { 'a.b': {} }],
];

// null stands for an expected error.
const UNFLATTEN_VECTORS: Array<[Record<string, unknown>, UnflattenOptions, unknown]> = [
  [{ 'a.b': 1, 'a.c': 2 }, {}, { a: { b: 1, c: 2 } }],
  [{ 'a.0': 1, 'a.1': 2 }, {}, { a: [1, 2] }],
  [{ 'a.1': 1, 'a.0': 2 }, {}, { a: [2, 1] }],
  [{ 'a.0': 1, 'a.2': 2 }, {}, { a: { '0': 1, '2': 2 } }],
  [{ 'a.01': 1 }, {}, { a: { '01': 1 } }],
  [{ 'a[0].b': 1, 'a[1].b': 2 }, {}, { a: [{ b: 1 }, { b: 2 }] }],
  [{ 'a[0]b': 1 }, {}, { a: [{ b: 1 }] }],
  [{ 'a[x]': 1 }, {}, { 'a[x]': 1 }],
  [{ 'a[': 1 }, {}, { 'a[': 1 }],
  [{ 'a[1': 1 }, {}, { 'a[1': 1 }],
  [{ 'a[]': 1 }, {}, { 'a[]': 1 }],
  [{ 'a\\.b': 1 }, {}, { 'a.b': 1 }],
  [{ 'a\\x': 1 }, {}, { 'a\\x': 1 }],
  [{ 'a\\': 1 }, {}, { 'a\\': 1 }],
  [{ '\\\\': 1 }, {}, { '\\': 1 }],
  [{ '': 1 }, {}, { '': 1 }],
  [{ '.': 1 }, {}, { '': { '': 1 } }],
  [{ 'a.': 1 }, {}, { a: { '': 1 } }],
  [{ '0': 1, '1': 2 }, {}, [1, 2]],
  [{ '0': 1, '1': 2 }, { arrays: 'never' }, { '0': 1, '1': 2 }],
  [{ 'a.9007199254740993': 1 }, {}, { a: { '9007199254740993': 1 } }],
  [{}, {}, {}],
  [{ 'a/b': 1, 'a/c': { d: 1 } }, { delimiter: '/' }, { a: { b: 1, c: { d: 1 } } }],
  [{ 'a::b': 1 }, { delimiter: '::' }, { a: { b: 1 } }],
  [{ 'a:b': 1 }, { delimiter: '::' }, { 'a:b': 1 }],
  [{ 'a\\:b': 1 }, { delimiter: '::' }, { 'a:b': 1 }],
  [{ '[0]': 1 }, {}, { '': [1] }],
  [{ 'a[0][1]': 1, 'a[0][0]': 2 }, {}, { a: [[2, 1]] }],
  [{ a: 1, 'a.b': 2 }, {}, null],
  [{ 'a.b': 1, a: 2 }, {}, null],
  [{ 'a\\x': 1, 'a\\\\x': 2 }, {}, null],
  [{ 'a.0': 1, 'a[0]': 2 }, {}, null],
  [{ a: { x: 1 }, 'a.b': 2 }, {}, null],
];

class Rng {
  x: number;
  constructor(seed: number) {
    this.x = seed;
  }
  below(n: number): number {
    this.x = (this.x * 48271) % 2147483647;
    return this.x % n;
  }
}

function hash(s: string): number {
  let h = 7;
  for (const ch of s) h = (h * 31 + (ch.codePointAt(0) as number)) % 4294967296;
  return h;
}

function ser(v: unknown): string {
  if (v === null) return 'z';
  if (typeof v === 'boolean') return v ? 'b1' : 'b0';
  if (typeof v === 'number') return `n${v}`;
  if (typeof v === 'string') return `s${v}`;
  if (Array.isArray(v)) return `[${v.map(ser).join(',')}]`;
  return `{${objHash(v as Record<string, unknown>)}}`;
}

function objHash(o: Record<string, unknown>): number {
  let total = 0;
  for (const k of Object.keys(o)) total = (total + hash(`${k}\u0001${ser(o[k])}`)) % 4294967296;
  return total;
}

const KEY_ALPHA = ['a', 'b', '.', '[', ']', '\\', '0', '1', 'é', SMILE, ' ', '/'];
const RAW_ALPHA = ['a', 'b', '.', '[', ']', '\\', '0', '1', '2', 'x', '/', ':'];
const DELIMS = ['.', '/', '::', SMILE, '->'];

const isIndexKey = (k: string): boolean => /^(0|[1-9][0-9]*)$/.test(k);

function genKey(r: Rng): string {
  let k = '';
  const n = r.below(4);
  for (let i = 0; i < n; i++) k += KEY_ALPHA[r.below(KEY_ALPHA.length)] as string;
  return isIndexKey(k) ? `k${k}` : k;
}

function genLeaf(r: Rng): unknown {
  const t = r.below(5);
  if (t === 0) return genKey(r);
  if (t === 1) return r.below(100);
  if (t === 2) return null;
  return r.below(2) === 0;
}

function gen(r: Rng, depth: number): unknown {
  const t = r.below(10);
  if (depth >= 3 || t < 4) return genLeaf(r);
  if (t === 4) return {};
  if (t === 5) return [];
  if (t < 8) return genObj(r, depth + 1, 1 + r.below(3));
  const n = 1 + r.below(3);
  const out: unknown[] = [];
  for (let i = 0; i < n; i++) out.push(gen(r, depth + 1));
  return out;
}

function genObj(r: Rng, depth: number, n: number): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (let i = 0; i < n; i++) {
    const k = genKey(r);
    out[k] = gen(r, depth);
  }
  return out;
}

function roundtripHash(seed: number, cases: number): number {
  const r = new Rng(seed);
  let h = 0;
  for (let c = 0; c < cases; c++) {
    const x = genObj(r, 0, 1 + r.below(4));
    for (const delimiter of DELIMS) {
      for (const arrays of ['index', 'bracket'] as const) {
        const flat = flatten(x, { delimiter, arrays });
        const back = unflatten(flat, { delimiter });
        if (ser(back) !== ser(x)) {
          throw new Error(`round trip failed for ${JSON.stringify(x)} with ${delimiter} ${arrays}`);
        }
        h = (h * 31 + objHash(flat)) % 4294967296;
      }
      h = (h * 31 + objHash(flatten(x, { delimiter, arrays: 'keep' }))) % 4294967296;
    }
  }
  return h;
}

function parseHash(seed: number, cases: number): number {
  const r = new Rng(seed);
  let h = 0;
  for (let c = 0; c < cases; c++) {
    const raw: Record<string, unknown> = {};
    const n = 1 + r.below(5);
    for (let i = 0; i < n; i++) {
      let k = '';
      const len = r.below(9);
      for (let j = 0; j < len; j++) k += RAW_ALPHA[r.below(RAW_ALPHA.length)] as string;
      raw[k] = i;
    }
    for (const delimiter of ['.', '::']) {
      for (const arrays of ['auto', 'never'] as const) {
        let out: string;
        try {
          out = `OK${ser(unflatten(raw, { delimiter, arrays }))}`;
        } catch (e) {
          if (!(e instanceof TypeError)) throw e;
          out = 'ERR';
        }
        h = (h * 31 + hash(out)) % 4294967296;
      }
    }
  }
  return h;
}

describe('parity vectors', () => {
  it('lists are non-empty', () => {
    expect(FLATTEN_VECTORS.length).toBeGreaterThan(20);
    expect(UNFLATTEN_VECTORS.length).toBeGreaterThan(20);
  });
  FLATTEN_VECTORS.forEach(([input, opts, expected], idx) => {
    it(`flatten vector ${idx}`, () => {
      expect(flatten(input, opts)).toEqual(expected);
    });
  });
  UNFLATTEN_VECTORS.forEach(([flat, opts, expected], idx) => {
    it(`unflatten vector ${idx}`, () => {
      if (expected === null) expect(() => unflatten(flat, opts)).toThrow(TypeError);
      else expect(unflatten(flat, opts)).toEqual(expected);
    });
  });
  it('round-trip fuzz output matches Python', () => {
    expect(roundtripHash(555, 300)).toBe(11994920);
  });
  it('parser fuzz output matches Python', () => {
    expect(parseHash(777, 1500)).toBe(2233195447);
  });
});

describe('safety', () => {
  const polluted = (): boolean => (({}) as Record<string, unknown>).x !== undefined;
  it('unflatten rejects forbidden segments and never pollutes', () => {
    const keys = ['__proto__.x', '__proto__', 'a.__proto__.x', 'a[0].__proto__.x'];
    for (const key of keys) {
      expect(() => unflatten(JSON.parse(`{${JSON.stringify(key)}: {"x": 1}}`))).toThrow(TypeError);
      expect(() => unflatten({ [key]: 1 }, { arrays: 'never' })).toThrow(TypeError);
    }
    expect(polluted()).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(Object.prototype, 'x')).toBe(false);
  });
  it('flatten of own __proto__ keys writes only own properties', () => {
    const input = JSON.parse('{"__proto__": {"x": 1}, "a": {"__proto__": 2}}') as object;
    const flat = flatten(input);
    expect(Object.getPrototypeOf(flat)).toBe(Object.prototype);
    expect(Object.keys(flat).sort()).toEqual(['__proto__.x', 'a.__proto__']);
    const top = flatten(JSON.parse('{"__proto__": 5}'));
    expect(Object.getPrototypeOf(top)).toBe(Object.prototype);
    expect(Object.keys(top)).toEqual(['__proto__']);
    expect(polluted()).toBe(false);
  });
  it('treats non-plain values as leaves', () => {
    const d = new Date(0);
    const m = new Map([['a', 1]]);
    class K {
      v = 1;
    }
    const k = new K();
    const fn = () => 1;
    const flat = flatten({ d, m, k, fn, u: undefined, n: Number.NaN, z: -0 });
    expect(flat.d).toBe(d);
    expect(flat.m).toBe(m);
    expect(flat.k).toBe(k);
    expect(flat.fn).toBe(fn);
    expect('u' in flat).toBe(true);
    expect(Object.is(flat.z, -0)).toBe(true);
    expect(() => flatten(d)).toThrow(TypeError);
    expect(() => flatten(k)).toThrow(TypeError);
    expect(() => unflatten(m)).toThrow(TypeError);
  });
  it('accepts null-prototype objects and never mutates frozen input', () => {
    const bare = Object.assign(Object.create(null), {
      a: Object.assign(Object.create(null), { b: 1 }),
    });
    expect(flatten(bare)).toEqual({ 'a.b': 1 });
    const frozen = Object.freeze({ a: Object.freeze({ b: Object.freeze([1, { c: 2 }]) }) });
    expect(flatten(frozen)).toEqual({ 'a.b.0': 1, 'a.b.1.c': 2 });
    const flatFrozen = Object.freeze({ 'a.b': 1 });
    expect(unflatten(flatFrozen)).toEqual({ a: { b: 1 } });
  });
  it('keeps leaves by reference and empties fresh', () => {
    const kept = [1, [2]];
    const e1 = {};
    const e2: unknown[] = [];
    const input = { a: { c: kept, d: e1, e: e2 } };
    expect(flatten(input, { arrays: 'keep' })['a.c']).toBe(kept);
    const flat = flatten(input);
    expect(flat['a.c.1.0']).toBe(2);
    expect(flat['a.d']).toEqual({});
    expect(flat['a.d']).not.toBe(e1);
    expect(flat['a.e']).not.toBe(e2);
  });
  it('shared references are not cycles; real cycles throw', () => {
    const shared = { v: 1 };
    expect(flatten({ a: shared, b: shared, c: [shared, shared] })).toEqual({
      'a.v': 1,
      'b.v': 1,
      'c.0.v': 1,
      'c.1.v': 1,
    });
    const a: Record<string, unknown> = {};
    a.self = a;
    expect(() => flatten(a)).toThrow(/self/);
    const arr: unknown[] = [];
    arr.push({ x: arr });
    expect(() => flatten(arr)).toThrow(TypeError);
  });
});

describe('known divergences and bugs', () => {
  it('constructor and prototype segments round-trip as own properties', () => {
    const x = { constructor: 1, a: { prototype: { y: 1 }, constructor: [2] } };
    const out = unflatten(flatten(x)) as Record<string, unknown>;
    expect(out).toEqual(x);
    expect(Object.hasOwn(out, 'constructor')).toBe(true);
    expect(Object.getPrototypeOf(out)).toBe(Object.prototype);
    expect(Object.prototype.constructor).toBe(Object);
    expect(({} as Record<string, unknown>).y).toBeUndefined();
  });
  it('astral delimiter does not escape sibling emoji', () => {
    expect(flatten({ '\u{1F601}': 1 }, { delimiter: SMILE })).toEqual({ '\u{1F601}': 1 });
    expect(unflatten({ '\u{1F601}': 1 }, { delimiter: SMILE })).toEqual({ '\u{1F601}': 1 });
  });
  it('rejects delimiters containing digits', () => {
    expect(() => flatten({ a: ['x'] }, { delimiter: '0' })).toThrow(RangeError);
    expect(() => flatten({}, { delimiter: 'a1' })).toThrow(RangeError);
    expect(() => unflatten({}, { delimiter: '-9' })).toThrow(RangeError);
  });
  it('a root empty array flattens to an empty object', () => {
    expect(flatten([])).toEqual({});
    expect(unflatten(flatten([]))).toEqual({});
  });
});

describe('wrong types', () => {
  const f = flatten as unknown as (i: unknown, o?: unknown) => unknown;
  const u = unflatten as unknown as (i: unknown, o?: unknown) => unknown;
  it('rejects bad input', () => {
    for (const bad of [null, undefined, 1, 'abc', true, Symbol('s'), () => 1, new Set([1]), 1n]) {
      expect(() => f(bad)).toThrow(TypeError);
      expect(() => u(bad)).toThrow(TypeError);
    }
    expect(() => u([1])).toThrow(TypeError);
  });
  it('rejects bad options', () => {
    for (const bad of [null, 1, 'x', true, []]) {
      expect(() => f({}, bad)).toThrow(TypeError);
      expect(() => u({}, bad)).toThrow(TypeError);
    }
    for (const bad of [null, 1, ['.'], {}]) {
      expect(() => f({}, { delimiter: bad })).toThrow(TypeError);
      expect(() => u({}, { delimiter: bad })).toThrow(TypeError);
    }
    for (const bad of ['', '\\', '[', ']', 'a[', '.]', 'a\\']) {
      expect(() => f({}, { delimiter: bad })).toThrow(RangeError);
      expect(() => u({}, { delimiter: bad })).toThrow(RangeError);
    }
    for (const bad of [null, 1, ['index']]) {
      expect(() => f({}, { arrays: bad })).toThrow(TypeError);
      expect(() => u({}, { arrays: bad })).toThrow(TypeError);
    }
    for (const bad of ['', 'INDEX', 'keep ', 'auto']) {
      expect(() => f({}, { arrays: bad })).toThrow(RangeError);
    }
    for (const bad of ['', 'never ', 'index'])
      expect(() => u({}, { arrays: bad })).toThrow(RangeError);
    for (const bad of [null, 0, 1, 'yes', []])
      expect(() => f({}, { safe: bad })).toThrow(TypeError);
    for (const bad of [null, true, '1', [1]])
      expect(() => f({}, { maxDepth: bad })).toThrow(TypeError);
    for (const bad of [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() => f({}, { maxDepth: bad })).toThrow(RangeError);
    }
    expect(f({ a: { b: 1 } }, { maxDepth: 2 ** 53 })).toEqual({ 'a.b': 1 });
    expect(f({ a: 1 }, { delimiter: undefined, arrays: undefined, safe: undefined })).toEqual({
      a: 1,
    });
  });
});

describe('README examples', () => {
  it('run exactly as written', () => {
    expect(flatten({ user: { name: 'Ada', tags: ['x', 'y'] } })).toEqual({
      'user.name': 'Ada',
      'user.tags.0': 'x',
      'user.tags.1': 'y',
    });
    expect(flatten({ items: [{ name: 'a' }] }, { arrays: 'bracket' })).toEqual({
      'items[0].name': 'a',
    });
    expect(flatten({ items: [1, 2] }, { arrays: 'keep' })).toEqual({ items: [1, 2] });
    expect(flatten({ a: { b: { c: 1 } } }, { maxDepth: 2 })).toEqual({ 'a.b': { c: 1 } });
    expect(flatten({ 'a.b': 1 })).toEqual({ 'a\\.b': 1 });
    expect(flatten({ a: {}, b: [] })).toEqual({ a: {}, b: [] });
    expect(flatten({ a: { b: 1 } }, { delimiter: '/' })).toEqual({ 'a/b': 1 });
    expect(unflatten({ 'user.name': 'Ada', 'user.tags.0': 'x', 'user.tags.1': 'y' })).toEqual({
      user: { name: 'Ada', tags: ['x', 'y'] },
    });
    expect(unflatten({ 'a.0': 'x' }, { arrays: 'never' })).toEqual({ a: { '0': 'x' } });
    expect(() => unflatten({ a: 1, 'a.b': 2 })).toThrow(TypeError);
    expect(() => unflatten(JSON.parse('{"__proto__.x":1}'))).toThrow(TypeError);
  });
});

describe('hostile and huge inputs', () => {
  it('handles 100k levels, wide objects and big arrays', () => {
    const t = Date.now();
    let deep: Record<string, unknown> = { v: 1 };
    for (let i = 0; i < 100_000; i++) deep = { a: deep };
    const flat = flatten(deep);
    const keys = Object.keys(flat);
    expect(keys).toHaveLength(1);
    expect((keys[0] as string).length).toBe(200_001);
    let back = unflatten(flat) as Record<string, unknown>;
    let depth = 0;
    while ('a' in back) {
      back = back.a as Record<string, unknown>;
      depth++;
    }
    expect(depth).toBe(100_000);
    expect(back).toEqual({ v: 1 });
    const wide: Record<string, unknown> = {};
    for (let i = 0; i < 100_000; i++) wide[`k${i}`] = { x: i, y: [i, i] };
    const wf = flatten(wide);
    expect(Object.keys(wf)).toHaveLength(300_000);
    expect(Object.keys(unflatten(wf))).toHaveLength(100_000);
    const arr: Record<string, unknown> = {};
    for (let i = 0; i < 200_000; i++) arr[`items.${i}`] = i;
    const out = unflatten(arr) as { items: number[] };
    expect(out.items[199_999]).toBe(199_999);
    expect(Date.now() - t).toBeLessThan(60_000);
  });
  it('parses hostile keys in linear time', () => {
    const t = Date.now();
    const keys = [
      '['.repeat(300_000),
      '\\'.repeat(300_000),
      '[0'.repeat(150_000),
      '[0]'.repeat(100_000),
      '.'.repeat(200_000),
      `${'a.'.repeat(100_000)}\\`,
      `[${'9'.repeat(300_000)}`,
    ];
    for (const key of keys) unflatten({ [key]: 1 });
    expect(
      Object.keys(flatten({ ['['.repeat(100_000)]: { ['\\'.repeat(100_000)]: 1 } })),
    ).toHaveLength(1);
    expect(Date.now() - t).toBeLessThan(60_000);
  });
});
