// Spec
// flatten(input, { delimiter = '.', maxDepth, arrays = 'index' | 'bracket' | 'keep', safe = false })
//   -> flat object. Plain objects and arrays are descended; empty ones are kept as values.
//   Keys escape `\`, `[` and the first delimiter character with a backslash.
//   Errors: TypeError (bad input/option type, circular), RangeError (bad option value).
// unflatten(input, { delimiter = '.', arrays = 'auto' | 'never' }) -> nested object/array.
//   Errors: TypeError (bad input/option type, conflicting keys, __proto__/constructor/prototype
//   segments), RangeError (bad option value).
// Same vectors as packages/py/flatten-keys/tests/test_flatten_keys.py.
import { describe, expect, it } from 'vitest';
import { flatten, unflatten } from '../src/index';

type Opts = Parameters<typeof flatten>[1];

const FLATTEN_VECTORS: [unknown, Opts, Record<string, unknown>][] = [
  [{ a: { b: { c: 1 } } }, undefined, { 'a.b.c': 1 }],
  [{ a: 1, b: 'x', c: null, d: true }, undefined, { a: 1, b: 'x', c: null, d: true }],
  [
    { items: [{ name: 'x' }, { name: 'y' }] },
    undefined,
    { 'items.0.name': 'x', 'items.1.name': 'y' },
  ],
  [
    { items: [{ name: 'x' }, { name: 'y' }] },
    { arrays: 'bracket' },
    { 'items[0].name': 'x', 'items[1].name': 'y' },
  ],
  [{ items: [1, 2] }, { arrays: 'keep' }, { items: [1, 2] }],
  [{ items: [1, 2] }, { safe: true }, { items: [1, 2] }],
  [{ a: {}, b: [], c: { d: {} } }, undefined, { a: {}, b: [], 'c.d': {} }],
  [{ 'a.b': 1 }, undefined, { 'a\\.b': 1 }],
  [{ 'a\\b': 1 }, undefined, { 'a\\\\b': 1 }],
  [{ 'a[0]': 1 }, undefined, { 'a\\[0]': 1 }],
  [{ a: { 'b.c': { d: 1 } } }, undefined, { 'a.b\\.c.d': 1 }],
  [{ a: { b: { c: 1 } } }, { maxDepth: 1 }, { a: { b: { c: 1 } } }],
  [{ a: { b: { c: 1 } } }, { maxDepth: 2 }, { 'a.b': { c: 1 } }],
  [{ a: { b: { c: 1 } } }, { maxDepth: 3 }, { 'a.b.c': 1 }],
  [{ a: [1, 2] }, { maxDepth: 1 }, { a: [1, 2] }],
  [{ m: [[1, 2], [3]] }, { arrays: 'bracket' }, { 'm[0][0]': 1, 'm[0][1]': 2, 'm[1][0]': 3 }],
  [[[1], { a: 2 }], { arrays: 'bracket' }, { '0[0]': 1, '1.a': 2 }],
  [[1, [2]], undefined, { '0': 1, '1.0': 2 }],
  [{ a: { 'b:c': 1 } }, { delimiter: '::' }, { 'a::b\\:c': 1 }],
  [{ a: { b: 1 } }, { delimiter: '/' }, { 'a/b': 1 }],
  [{ '': { '': 1 } }, undefined, { '.': 1 }],
  [{ a: { '': [1] } }, { arrays: 'bracket' }, { 'a.[0]': 1 }],
  [{ ключ: { キー: 'значение' } }, undefined, { 'ключ.キー': 'значение' }],
  [{}, undefined, {}],
  [[], undefined, {}],
];

const UNFLATTEN_VECTORS: [Record<string, unknown>, Parameters<typeof unflatten>[1], unknown][] = [
  [{ 'a.b.c': 1 }, undefined, { a: { b: { c: 1 } } }],
  [
    { 'items.0.name': 'x', 'items.1.name': 'y' },
    undefined,
    { items: [{ name: 'x' }, { name: 'y' }] },
  ],
  [
    { 'items[0].name': 'x', 'items[1].name': 'y' },
    undefined,
    { items: [{ name: 'x' }, { name: 'y' }] },
  ],
  [{ 'items.1': 'y', 'items.0': 'x' }, undefined, { items: ['x', 'y'] }],
  [{ 'items.0': 'x', 'items.2': 'z' }, undefined, { items: { '0': 'x', '2': 'z' } }],
  [{ 'items.1': 'x' }, undefined, { items: { '1': 'x' } }],
  [{ 'items.00': 'x' }, undefined, { items: { '00': 'x' } }],
  [{ 'items.0': 'x', 'items.k': 'z' }, undefined, { items: { '0': 'x', k: 'z' } }],
  [{ 'items.0': 'x' }, { arrays: 'never' }, { items: { '0': 'x' } }],
  [{ 'items[0]': 'x' }, { arrays: 'never' }, { items: { '0': 'x' } }],
  [{ '0': 'a', '1': 'b' }, undefined, ['a', 'b']],
  [{ 'a\\.b': 1 }, undefined, { 'a.b': 1 }],
  [{ 'a\\\\b': 1 }, undefined, { 'a\\b': 1 }],
  [{ 'a\\[0]': 1 }, undefined, { 'a[0]': 1 }],
  [{ 'a::b\\:c': 1 }, { delimiter: '::' }, { a: { 'b:c': 1 } }],
  [
    { 'a[x]': 1, 'b[': 2, 'c[1': 3, 'd\\q': 4, 'e\\': 5 },
    undefined,
    {
      'a[x]': 1,
      'b[': 2,
      'c[1': 3,
      'd\\q': 4,
      'e\\': 5,
    },
  ],
  [{ 'a[0]b': 1 }, undefined, { a: [{ b: 1 }] }],
  [{ '.': 1 }, undefined, { '': { '': 1 } }],
  [{ 'a[0].': 1 }, undefined, { a: [{ '': 1 }] }],
  [{ '[0]': 1 }, undefined, { '': [1] }],
  [{ a: {}, b: [] }, undefined, { a: {}, b: [] }],
  [{ 'a.b': {}, 'a.c': [] }, undefined, { a: { b: {}, c: [] } }],
  [{}, undefined, {}],
];

describe('flatten vectors', () => {
  it.each(FLATTEN_VECTORS)('flatten(%j, %j)', (input, opts, expected) => {
    expect(flatten(input, opts)).toEqual(expected);
  });
});

describe('unflatten vectors', () => {
  it.each(UNFLATTEN_VECTORS)('unflatten(%j, %j)', (input, opts, expected) => {
    expect(unflatten(input, opts)).toEqual(expected);
  });
});

describe('round trip', () => {
  const cases: [unknown, Opts][] = [
    [{ a: { b: [1, { c: [2, [3, 4]] }] }, d: {}, e: [] }, undefined],
    [{ a: { b: [1, { c: [2, [3, 4]] }] }, d: {}, e: [] }, { arrays: 'bracket' }],
    [{ 'a.b': { 'c\\d': { '[0]': 1, 'e[1]': [2], '\\': 3, '': 4 } } }, undefined],
    [{ 'a.b': { 'c\\d': { '[0]': 1, 'e[1]': [2], '\\': 3, '': 4 } } }, { arrays: 'bracket' }],
    [{ '': [1, { '': [2] }] }, { arrays: 'bracket' }],
    [{ 'a::b': { 'c:d': 1, ':': 2, '::': 3 } }, { delimiter: '::' }],
    [{ 'x/y': { '/': 1 }, z: ['/'] }, { delimiter: '/' }],
    [{ __nothing: 'ключ.キー', '🎉.🎉': { '🎉': [1] } }, undefined],
    [{ a: null, b: [null], c: '' }, undefined],
  ];
  it.each(cases)('flatten then unflatten restores %j', (input, opts) => {
    const flat = flatten(input, opts);
    const back = unflatten(flat, { delimiter: opts?.delimiter });
    expect(back).toEqual(input);
  });
});

describe('leaf values and purity', () => {
  it('treats non-plain values as leaves', () => {
    class Foo {
      x = 1;
    }
    const d = new Date(0);
    const m = new Map([['a', 1]]);
    const s = new Set([1]);
    const f = new Foo();
    const out = flatten({ d, m, s, f, fn: () => 1, a: { d } });
    expect(out.d).toBe(d);
    expect(out.m).toBe(m);
    expect(out.s).toBe(s);
    expect(out.f).toBe(f);
    expect(out['a.d']).toBe(d);
    expect(Object.keys(out)).toEqual(['d', 'm', 's', 'f', 'fn', 'a.d']);
  });

  it('descends into null-prototype objects', () => {
    const o = Object.create(null) as Record<string, unknown>;
    o.b = 1;
    expect(flatten({ a: o })).toEqual({ 'a.b': 1 });
    expect(unflatten(o)).toEqual({ b: 1 });
  });

  it('keeps undefined values and array holes', () => {
    // biome-ignore lint/suspicious/noSparseArray: intentional hole
    const out = flatten({ a: undefined, b: [1, , 3] });
    expect(Object.keys(out)).toEqual(['a', 'b.0', 'b.1', 'b.2']);
    expect(out['b.1']).toBeUndefined();
  });

  it('does not mutate inputs and returns fresh empty containers', () => {
    const input = { a: { b: [1, { c: 2 }] }, e: {}, f: [] };
    const snapshot = JSON.stringify(input);
    const flat = flatten(input);
    expect(JSON.stringify(input)).toBe(snapshot);
    expect(flat.e).not.toBe(input.e);
    expect(flat.f).not.toBe(input.f);
    const flatSnapshot = JSON.stringify(flat);
    const back = unflatten(flat);
    expect(JSON.stringify(flat)).toBe(flatSnapshot);
    expect(back).toEqual(input);
  });

  it('keeps shared (non-circular) references', () => {
    const shared = { x: 1 };
    expect(flatten({ a: shared, b: shared })).toEqual({ 'a.x': 1, 'b.x': 1 });
  });

  it('handles a key named like an Object.prototype member', () => {
    const input = JSON.parse('{"__proto__":{"x":1},"toString":2}');
    const flat = flatten(input);
    expect(Object.keys(flat)).toEqual(['__proto__.x', 'toString']);
    expect(Object.getPrototypeOf(flat)).toBe(Object.prototype);
    const own = flatten(JSON.parse('{"__proto__":1}'));
    expect(Object.keys(own)).toEqual(['__proto__']);
    expect(Object.getPrototypeOf(own)).toBe(Object.prototype);
  });
});

describe('prototype pollution', () => {
  const payloads = [
    '{"__proto__.polluted":"yes"}',
    '{"a.__proto__.polluted":"yes"}',
    '{"constructor.__proto__.polluted":"yes"}',
    '{"a[0].__proto__.polluted":"yes"}',
    '{"__proto__":{"polluted":"yes"}}',
  ];
  it.each(payloads)('refuses %s', (json) => {
    const payload = JSON.parse(json);
    expect(() => unflatten(payload)).toThrow(TypeError);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect((Object.prototype as Record<string, unknown>).polluted).toBeUndefined();
    expect(Object.getPrototypeOf({})).toBe(Object.prototype);
  });

  const safePayloads = [
    '{"constructor.prototype.polluted":"yes"}',
    '{"constructor.polluted":"yes"}',
    '{"a.prototype.polluted":"yes"}',
    '{"constructor":{"prototype":{"polluted":"yes"}}}',
  ];
  it.each(safePayloads)('accepts %s as own properties without pollution', (json) => {
    const out = unflatten(JSON.parse(json)) as Record<string, unknown>;
    expect(out).toBeDefined();
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect((Object.prototype as Record<string, unknown>).polluted).toBeUndefined();
    expect((Object.prototype as Record<string, unknown>).prototype).toBeUndefined();
    expect(Object.prototype.constructor).toBe(Object);
    expect(Object.getPrototypeOf(out)).toBe(Object.prototype);
    expect(Object.hasOwn(out, 'constructor') || Object.hasOwn(out, 'a')).toBe(true);
  });

  it('names the segment and key in the message', () => {
    expect(() => unflatten({ 'a.__proto__.b': 1 })).toThrow(/__proto__.*a\.__proto__\.b/);
  });

  it('refuses __proto__ with arrays never and custom delimiters', () => {
    expect(() => unflatten({ 'a/__proto__': 1 }, { delimiter: '/', arrays: 'never' })).toThrow(
      TypeError,
    );
  });

  it('allows escaped lookalikes that are ordinary keys', () => {
    expect(unflatten({ 'a.__proto__x': 1 })).toEqual({ a: { __proto__x: 1 } });
    expect(Object.keys(unflatten({ 'a.constructors': 1 }))).toEqual(['a']);
  });
});

describe('errors', () => {
  it('flatten rejects invalid input', () => {
    for (const bad of [null, undefined, 1, 'str', true, new Date(), new Map(), () => 1]) {
      expect(() => flatten(bad)).toThrow(TypeError);
    }
    class Foo {}
    expect(() => flatten(new Foo())).toThrow(TypeError);
  });

  it('unflatten rejects invalid input', () => {
    for (const bad of [null, undefined, 1, 'str', [], new Date(), new Map()]) {
      expect(() => unflatten(bad)).toThrow(TypeError);
    }
  });

  it('rejects invalid options', () => {
    const f = (o: unknown) => () => flatten({ a: 1 }, o as Opts);
    expect(f(null)).toThrow(TypeError);
    expect(f([])).toThrow(TypeError);
    expect(f('x')).toThrow(TypeError);
    expect(f({ delimiter: 1 })).toThrow(TypeError);
    expect(f({ delimiter: null })).toThrow(TypeError);
    expect(f({ delimiter: '' })).toThrow(RangeError);
    expect(f({ delimiter: '\\' })).toThrow(RangeError);
    expect(f({ delimiter: 'a[' })).toThrow(RangeError);
    expect(f({ delimiter: ']' })).toThrow(RangeError);
    expect(f({ arrays: 1 })).toThrow(TypeError);
    expect(f({ arrays: 'nope' })).toThrow(RangeError);
    expect(f({ arrays: 'auto' })).toThrow(RangeError);
    expect(f({ arrays: null })).toThrow(TypeError);
    expect(f({ safe: 1 })).toThrow(TypeError);
    expect(f({ maxDepth: '2' })).toThrow(TypeError);
    expect(f({ maxDepth: null })).toThrow(TypeError);
    expect(f({ maxDepth: 0 })).toThrow(RangeError);
    expect(f({ maxDepth: -1 })).toThrow(RangeError);
    expect(f({ maxDepth: 1.5 })).toThrow(RangeError);
    expect(f({ maxDepth: Number.NaN })).toThrow(RangeError);
    expect(f({ maxDepth: Number.POSITIVE_INFINITY })).toThrow(RangeError);
    const u = (o: unknown) => () => unflatten({ a: 1 }, o as Parameters<typeof unflatten>[1]);
    expect(u(null)).toThrow(TypeError);
    expect(u({ delimiter: 5 })).toThrow(TypeError);
    expect(u({ delimiter: '' })).toThrow(RangeError);
    expect(u({ arrays: 'keep' })).toThrow(RangeError);
    expect(u({ arrays: false })).toThrow(TypeError);
  });

  it('accepts undefined options', () => {
    expect(flatten({ a: { b: 1 } }, { delimiter: undefined, maxDepth: undefined })).toEqual({
      'a.b': 1,
    });
  });

  it('unflatten raises TypeError naming conflicting keys', () => {
    expect(() => unflatten({ a: 1, 'a.b': 2 })).toThrow(/"a\.b"/);
    expect(() => unflatten({ 'a.b': 2, a: 1 })).toThrow(/"a"/);
    expect(() => unflatten({ 'a.b.c': 1, 'a.b': 2 })).toThrow(TypeError);
    expect(() => unflatten({ 'a.0': 1, 'a[0]': 2 })).toThrow(/"a\[0\]"/);
    expect(() => unflatten({ a: {}, 'a.b': 2 })).toThrow(TypeError);
    expect(() => unflatten({ 'a.b': 2, 'a.b.c': 1 })).toThrow(/"a\.b\.c"/);
  });
});

describe('circular references', () => {
  it('throws TypeError for object cycles', () => {
    const a: Record<string, unknown> = { x: 1 };
    a.self = a;
    expect(() => flatten(a)).toThrow(TypeError);
    expect(() => flatten(a)).toThrow(/self/);
  });

  it('throws TypeError for indirect and array cycles', () => {
    const a: Record<string, unknown> = {};
    const b: unknown[] = [a];
    a.b = b;
    expect(() => flatten({ top: a })).toThrow(/Circular/);
    const arr: unknown[] = [1];
    arr.push(arr);
    expect(() => flatten(arr, { arrays: 'bracket' })).toThrow(TypeError);
  });

  it('does not descend into cycles that are kept', () => {
    const a: Record<string, unknown> = {};
    const arr: unknown[] = [a];
    a.arr = arr;
    expect(flatten({ a }, { arrays: 'keep' })).toEqual({ 'a.arr': arr });
    expect(flatten({ a }, { maxDepth: 1 }).a).toBe(a);
  });
});

describe('large and deep inputs', () => {
  it('flattens and unflattens 10k levels without stack overflow', () => {
    const depth = 10_000;
    let root: Record<string, unknown> = { leaf: 1 };
    for (let i = 0; i < depth; i++) root = { a: root };
    const flat = flatten(root);
    const keys = Object.keys(flat);
    expect(keys).toHaveLength(1);
    expect(keys[0]?.length).toBe(depth * 2 + 4);
    const back = unflatten(flat);
    let node: unknown = back;
    let levels = 0;
    while (typeof node === 'object' && node !== null && 'a' in node) {
      node = (node as Record<string, unknown>).a;
      levels++;
    }
    expect(levels).toBe(depth);
    expect(node).toEqual({ leaf: 1 });
  });

  it('flattens 10k nested arrays in bracket mode', () => {
    let root: unknown = 'x';
    for (let i = 0; i < 10_000; i++) root = [root];
    const flat = flatten(root, { arrays: 'bracket' });
    const key = Object.keys(flat)[0] as string;
    expect(key.startsWith('0[0][0]')).toBe(true);
    expect(key.length).toBe(1 + 3 * 9_999);
    const back = unflatten(flat);
    let node: unknown = back;
    let levels = 0;
    while (Array.isArray(node)) {
      node = node[0];
      levels++;
    }
    expect(levels).toBe(10_000);
    expect(node).toBe('x');
  });

  it('detects a cycle at 10k depth', () => {
    const top: Record<string, unknown> = {};
    let cur = top;
    for (let i = 0; i < 10_000; i++) {
      const next: Record<string, unknown> = {};
      cur.n = next;
      cur = next;
    }
    cur.back = top;
    expect(() => flatten(top)).toThrow(TypeError);
  });

  it('handles wide objects and long keys in linear time', () => {
    const wide: Record<string, unknown> = {};
    for (let i = 0; i < 100_000; i++) wide[`k${i}`] = { v: i };
    const start = Date.now();
    const flat = flatten(wide);
    expect(Object.keys(flat)).toHaveLength(100_000);
    expect(Object.keys(unflatten(flat))).toHaveLength(100_000);
    expect(Date.now() - start).toBeLessThan(10_000);
  });

  it('parses adversarial keys quickly', () => {
    const t = Date.now();
    const keys = [
      '['.repeat(100_000),
      '\\'.repeat(100_001),
      '[1'.repeat(50_000),
      `${'['.repeat(50_000)}0]`,
    ];
    for (const k of keys) unflatten({ [k]: 1 });
    unflatten({ ['a.'.repeat(100_000)]: 1 });
    unflatten({ ['[0]'.repeat(50_000)]: 1 });
    expect(Date.now() - t).toBeLessThan(10_000);
  });

  it('turns a large contiguous index range into an array', () => {
    const input: Record<string, unknown> = {};
    for (let i = 0; i < 50_000; i++) input[`a.${i}`] = i;
    const out = unflatten(input) as { a: number[] };
    expect(out.a).toHaveLength(50_000);
    expect(out.a[49_999]).toBe(49_999);
  });

  it('does not treat very long numeric segments as indices', () => {
    expect(unflatten({ 'a.1234567890123456': 1 })).toEqual({ a: { '1234567890123456': 1 } });
  });
});

describe('README examples', () => {
  it('basic usage', () => {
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
