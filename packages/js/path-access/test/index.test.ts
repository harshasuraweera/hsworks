/*
 * Spec (identical in Python: get, has, set_value, unset, parse_path)
 *
 * parsePath(path: string | (string|number)[]): (string|number)[]
 *   "a.b[0].c", 'a["k.d"]', "l[-1]"; bracket integers become numbers; quotes may
 *   contain backslash escapes; "" is the single key ""; [] is the root.
 *   SyntaxError on malformed strings, TypeError on invalid path types/keys.
 * get(obj, path, defaultValue?)  default when missing (JS: or undefined). Never throws on missing.
 * has(obj, path)                 true if present; [] is always present.
 * set(obj, path, value)          in place, returns root; creates array if next key is a
 *                                non-negative index, else object. Pads with null.
 *                                TypeError: non-object root, unsafe segment, non-index key on array.
 *                                RangeError: empty path, index > 1000000, negative out of range.
 * unset(obj, path)               true if removed; array removal shifts. TypeError on unsafe segments.
 */
import { describe, expect, it } from 'vitest';
import { get, has, parsePath, set, unset } from '../src/index';

const PARSE_VECTORS: [string, (string | number)[]][] = [
  ['a.b[0].c', ['a', 'b', 0, 'c']],
  ['a["key.with.dots"]', ['a', 'key.with.dots']],
  ["a['x']", ['a', 'x']],
  ['list[-1]', ['list', -1]],
  ['[0][1]', [0, 1]],
  ['a.0', ['a', '0']],
  ['', ['']],
  ['a.', ['a', '']],
  ['.a', ['', 'a']],
  ['a..b', ['a', '', 'b']],
  ['a["q\\"uote"]', ['a', 'q"uote']],
  ["a['it\\'s']", ['a', "it's"]],
  ['a["back\\\\slash"]', ['a', 'back\\slash']],
  ['a["]"]', ['a', ']']],
  ['a[""]', ['a', '']],
  ['héllo.日本[0]', ['héllo', '日本', 0]],
  ['a[-0]', ['a', 0]],
  ['a.[0]', ['a', 0]],
];

const BAD_STRINGS = [
  'a[0',
  'a[',
  'a[]',
  'a[abc]',
  'a[1.5]',
  'a["x]',
  'a["x',
  'a["x\\',
  'a["x"',
  'a["x"y]',
  'a[0]b',
  'a]',
  'a[99999999999999999999]',
];

describe('parsePath', () => {
  it.each(PARSE_VECTORS)('parses %j', (input, expected) => {
    expect(parsePath(input)).toEqual(expected);
  });

  it('returns a copy of arrays', () => {
    const src = ['a', 0];
    const out = parsePath(src);
    expect(out).toEqual(src);
    expect(out).not.toBe(src);
    expect(parsePath([])).toEqual([]);
  });

  it.each(BAD_STRINGS)('throws SyntaxError for %j', (bad) => {
    expect(() => parsePath(bad)).toThrow(SyntaxError);
  });

  it('throws TypeError for invalid types', () => {
    expect(() => parsePath(5 as never)).toThrow(TypeError);
    expect(() => parsePath(null as never)).toThrow(TypeError);
    expect(() => parsePath([1.5])).toThrow(TypeError);
    expect(() => parsePath([null as never])).toThrow(TypeError);
    expect(() => parsePath([Number.NaN])).toThrow(TypeError);
  });
});

const data = () => ({
  user: { name: 'Ada', tags: ['a', 'b', 'c'], nothing: null, zero: 0 },
  'a.b': 1,
  list: [{ id: 1 }, { id: 2 }],
});

describe('get', () => {
  it('reads nested values', () => {
    expect(get(data(), 'user.name')).toBe('Ada');
    expect(get(data(), 'user.tags[1]')).toBe('b');
    expect(get(data(), 'user.tags[-1]')).toBe('c');
    expect(get(data(), 'user.tags[-3]')).toBe('a');
    expect(get(data(), 'user.tags.1')).toBe('b');
    expect(get(data(), '["a.b"]')).toBe(1);
    expect(get(data(), 'list[1].id')).toBe(2);
    expect(get(data(), ['list', -1, 'id'])).toBe(2);
    expect(get(data(), 'user.zero')).toBe(0);
    expect(get(data(), 'user.nothing')).toBeNull();
  });

  it('returns the root for an empty array path', () => {
    const d = data();
    expect(get(d, [])).toBe(d);
  });

  it('returns the default for missing values without throwing', () => {
    expect(get(data(), 'missing.deep.er', 'n/a')).toBe('n/a');
    expect(get(data(), 'user.tags[3]', 'x')).toBe('x');
    expect(get(data(), 'user.tags[-4]', 'x')).toBe('x');
    expect(get(data(), 'user.tags.length', 'x')).toBe('x');
    expect(get(data(), 'user.tags.01', 'x')).toBe('x');
    expect(get(data(), 'user.name.first', 'x')).toBe('x');
    expect(get(data(), 'user.nothing.x', 'x')).toBe('x');
    expect(get(null, 'a', 'x')).toBe('x');
    expect(get(undefined, 'a')).toBeUndefined();
    expect(get('abc', 'length', 'x')).toBe('x');
    expect(get(data(), '')).toBeUndefined();
  });

  it('ignores inherited properties', () => {
    expect(get({}, 'toString', 'x')).toBe('x');
    expect(get([], 'length', 'x')).toBe('x');
  });

  it('reads the empty-string key', () => {
    expect(get({ '': 7 }, '')).toBe(7);
    expect(get({ a: { '': 8 } }, 'a.')).toBe(8);
  });

  it('treats undefined values as missing', () => {
    expect(get({ a: undefined }, 'a', 'd')).toBe('d');
  });

  it('treats array holes as missing', () => {
    // biome-ignore lint/suspicious/noSparseArray: sparse array is the point
    expect(get([, 1], '[0]', 'x')).toBe('x');
  });
});

describe('has', () => {
  it('reports presence', () => {
    expect(has(data(), 'user.name')).toBe(true);
    expect(has(data(), 'user.nothing')).toBe(true);
    expect(has(data(), 'user.tags[-1]')).toBe(true);
    expect(has(data(), '["a.b"]')).toBe(true);
    expect(has(data(), [])).toBe(true);
    expect(has({ a: undefined }, 'a')).toBe(true);
  });

  it('reports absence without throwing', () => {
    expect(has(data(), 'user.age')).toBe(false);
    expect(has(data(), 'user.tags[3]')).toBe(false);
    expect(has(data(), 'user.name.x')).toBe(false);
    expect(has(null, 'a')).toBe(false);
    expect(has(data(), '')).toBe(false);
  });
});

describe('set', () => {
  it('sets existing and new values and returns the root', () => {
    const d = data();
    expect(set(d, 'user.name', 'Bob')).toBe(d);
    expect(d.user.name).toBe('Bob');
    set(d, 'user.tags[-1]', 'z');
    expect(d.user.tags).toEqual(['a', 'b', 'z']);
    set(d, 'user.tags.0', 'y');
    expect(d.user.tags[0]).toBe('y');
  });

  it('creates intermediates', () => {
    expect(set({}, 'a.b[0].c', 1)).toEqual({ a: { b: [{ c: 1 }] } });
    expect(set({}, 'a.b', 1)).toEqual({ a: { b: 1 } });
    expect(set({}, 'a.0', 1)).toEqual({ a: [1] });
    expect(set({}, 'a[-1]', 1)).toEqual({ a: { '-1': 1 } });
    expect(set({}, ['a', 'x.y', 2], 1)).toEqual({ a: { 'x.y': [null, null, 1] } });
    expect(set({}, '', 5)).toEqual({ '': 5 });
  });

  it('replaces non-object intermediates', () => {
    expect(set({ a: 5 }, 'a.b', 1)).toEqual({ a: { b: 1 } });
    expect(set({ a: null }, 'a[0]', 1)).toEqual({ a: [1] });
  });

  it('pads arrays with null and appends at the end', () => {
    const arr: unknown[] = [1];
    set(arr, '[3]', 'x');
    expect(arr).toEqual([1, null, null, 'x']);
    set(arr, '[4]', 'y');
    expect(arr).toHaveLength(5);
  });

  it('accepts an array as root', () => {
    expect(set([], '[0].a', 1)).toEqual([{ a: 1 }]);
  });

  it('throws TypeError for a non-object root', () => {
    expect(() => set(null, 'a', 1)).toThrow(TypeError);
    expect(() => set('str', 'a', 1)).toThrow(TypeError);
    expect(() => set(5, 'a', 1)).toThrow(TypeError);
  });

  it('throws on the root path, bad indices and bad keys', () => {
    expect(() => set({}, [], 1)).toThrow(RangeError);
    expect(() => set({ a: [1] }, 'a[-2]', 1)).toThrow(RangeError);
    expect(() => set({}, 'a[1000001]', 1)).toThrow(RangeError);
    expect(() => set({ a: [] }, 'a.foo', 1)).toThrow(TypeError);
    expect(() => set({}, 'a[', 1)).toThrow(SyntaxError);
  });

  it('does not mutate when it throws', () => {
    const d = {};
    expect(() => set(d, 'a.b[1000001]', 1)).toThrow(RangeError);
    expect(() => set(d, 'a.__proto__.x', 1)).toThrow(TypeError);
    expect(d).toEqual({});
  });
});

describe('unset', () => {
  it('removes keys and array elements', () => {
    const d = data();
    expect(unset(d, 'user.name')).toBe(true);
    expect('name' in d.user).toBe(false);
    expect(unset(d, 'user.tags[0]')).toBe(true);
    expect(d.user.tags).toEqual(['b', 'c']);
    expect(unset(d, 'user.tags[-1]')).toBe(true);
    expect(d.user.tags).toEqual(['b']);
    expect(unset(d, ['a.b'])).toBe(true);
  });

  it('returns false when nothing is removed', () => {
    const d = data();
    expect(unset(d, 'user.age')).toBe(false);
    expect(unset(d, 'user.tags[9]')).toBe(false);
    expect(unset(d, 'x.y.z')).toBe(false);
    expect(unset(d, 'user.name.first')).toBe(false);
    expect(unset(d, [])).toBe(false);
    expect(unset(null, 'a')).toBe(false);
  });
});

describe('prototype pollution', () => {
  const payloads = [
    '{"__proto__": {"polluted": true}}',
    '{"a": {"constructor": {"prototype": {"polluted": true}}}}',
  ];

  it.each(['__proto__.polluted', 'constructor.prototype.polluted', 'a.__proto__.polluted'])(
    'set and unset refuse %s',
    (path) => {
      expect(() => set({}, path, true)).toThrow(TypeError);
      expect(() => unset({}, path)).toThrow(TypeError);
      expect(() => set({}, path.split('.'), true)).toThrow(TypeError);
      expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    },
  );

  it('refuses prototype as a segment', () => {
    expect(() => set({}, 'prototype', 1)).toThrow(TypeError);
  });

  it('treats unsafe segments as missing in get and has', () => {
    for (const json of payloads) {
      const parsed = JSON.parse(json);
      expect(get(parsed, '__proto__.polluted', 'safe')).toBe('safe');
      expect(has(parsed, '__proto__')).toBe(false);
      expect(has(parsed, 'a.constructor.prototype.polluted')).toBe(false);
      expect(get(parsed, 'a.constructor.prototype.polluted', 'safe')).toBe('safe');
    }
    expect(get({}, 'constructor', 'x')).toBe('x');
    expect(has({}, 'prototype')).toBe(false);
  });

  it('never pollutes Object.prototype through parsed payloads', () => {
    const parsed = JSON.parse(payloads[0] as string);
    expect(() => set(parsed, '__proto__.polluted', true)).toThrow(TypeError);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });
});

describe('README examples', () => {
  it('matches the documented results', () => {
    const user = { name: 'Ada', tags: ['x', 'y'], 'a.b': 1 };
    expect(get(user, 'name')).toBe('Ada');
    expect(get(user, 'tags[-1]')).toBe('y');
    expect(get(user, '["a.b"]')).toBe(1);
    expect(get(user, 'address.city', 'unknown')).toBe('unknown');
    expect(has(user, 'tags[1]')).toBe(true);
    expect(set({}, 'a.b[0].c', 1)).toEqual({ a: { b: [{ c: 1 }] } });
    expect(unset(user, 'tags[0]')).toBe(true);
    expect(user.tags).toEqual(['y']);
    expect(parsePath('a["x.y"][-1]')).toEqual(['a', 'x.y', -1]);
  });
});
