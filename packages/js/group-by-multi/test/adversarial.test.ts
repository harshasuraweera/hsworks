import { describe, expect, it } from 'vitest';
import { countBy, groupBy } from '../src/index';

describe('group-by-multi adversarial tests', () => {
  it('preserves first-seen order for integer-like string keys and item order', () => {
    const items = [{ k: '10' }, { k: '2' }, { k: 1 }, { k: '0' }, { k: 'a' }, { k: 2 }];
    const res = groupBy(items, ['k']);
    expect(Array.from(res.keys())).toEqual(['10', '2', '1', '0', 'a']);
    const bucket = res.get('2') as typeof items;
    expect(bucket).toEqual([items[1], items[5]]);
    expect(bucket[0]).toBe(items[1]);
    expect(bucket[1]).toBe(items[5]);
  });

  it('keeps item references intact without copying', () => {
    const a = { k: 'x', nested: { v: 1 } };
    const b = { k: 'x', nested: { v: 2 } };
    const res = groupBy([a, b], ['k']);
    const list = res.get('x') as Array<typeof a>;
    expect(list[0]).toBe(a);
    expect(list[1]).toBe(b);
  });

  it('treats dots and brackets as literal property names, not paths', () => {
    const items = [
      { 'a.b': 'dot', 'a[0]': 'bracket', a: { b: 'nested' } },
      { 'a.b': 'dot2', 'a[0]': 'bracket' },
    ];
    const res = groupBy(items, ['a.b', 'a[0]']);
    expect(Array.from(res.keys())).toEqual(['dot', 'dot2']);
    expect((res.get('dot') as Map<string, unknown>).get('bracket')).toEqual([items[0]]);
    expect(() => groupBy([{ a: { b: 'nested' } }], ['a.b'])).toThrow(TypeError);
  });

  it('normalizes -0, 0, negative integers, and safe integer bounds', () => {
    const maxSafe = Number.MAX_SAFE_INTEGER;
    const minSafe = Number.MIN_SAFE_INTEGER;
    const items = [{ k: -0 }, { k: 0 }, { k: '0' }, { k: -42 }, { k: maxSafe }, { k: minSafe }];
    const res = groupBy(items, ['k']);
    expect(Array.from(res.keys())).toEqual(['0', '-42', String(maxSafe), String(minSafe)]);
    expect(res.get('0')).toEqual([items[0], items[1], items[2]]);
  });

  it('rejects integers outside safe range with RangeError', () => {
    expect(() => groupBy([{ k: 2 ** 53 }], ['k'])).toThrow(RangeError);
    expect(() => groupBy([{ k: -(2 ** 53) }], ['k'])).toThrow(RangeError);
    expect(() => groupBy([{ k: 1e20 }], ['k'])).toThrow(RangeError);
    expect(() => countBy([{ k: 2 ** 53 }], ['k'])).toThrow(RangeError);
  });

  it('rejects non-integer numbers and unsupported key types with TypeError', () => {
    const badValues: unknown[] = [
      1.5,
      -0.1,
      Number.NaN,
      Number.POSITIVE_INFINITY,
      Number.NEGATIVE_INFINITY,
      true,
      false,
      [],
      {},
      1n,
      Symbol('s'),
      () => 'x',
      new Number(1),
      new String('a'),
    ];
    for (const bad of badValues) {
      expect(() => groupBy([{ k: bad }], ['k'])).toThrow(TypeError);
      expect(() => countBy([{ k: bad }], ['k'])).toThrow(TypeError);
      expect(() => groupBy([1], [() => bad as string])).toThrow(TypeError);
    }
  });

  it('treats empty string key as valid and distinct from missingKey', () => {
    const items = [{ k: '' }, {}, { k: null }, { k: undefined }];
    const res = groupBy(items, ['k'], { missingKey: 'missing' });
    expect(Array.from(res.entries())).toEqual([
      ['', [items[0]]],
      ['missing', [items[1], items[2], items[3]]],
    ]);

    const resEmptyFallback = groupBy([{ k: 'a' }, {}], ['k'], { missingKey: '' });
    expect(Array.from(resEmptyFallback.entries())).toEqual([
      ['a', [{ k: 'a' }]],
      ['', [{}]],
    ]);
  });

  it('compares Unicode keys by exact code point equality without normalization', () => {
    const nfc = '\u00e9'; // é
    const nfd = 'e\u0301'; // e + combining acute
    const items = [{ k: nfc }, { k: nfd }, { k: '🎉' }, { k: '日本語' }];
    const res = groupBy(items, ['k']);
    expect(res.size).toBe(4);
    expect(Array.from(res.keys())).toEqual([nfc, nfd, '🎉', '日本語']);
  });

  it('is immune to prototype pollution and ignores inherited properties', () => {
    const inherited = Object.create({ team: 'proto-team' }) as { team?: string };
    expect(() => groupBy([inherited], ['team'])).toThrow(TypeError);
    const withMissing = groupBy([inherited], ['team'], { missingKey: 'none' });
    expect(withMissing.get('none')).toEqual([inherited]);

    const empty = {};
    expect(() => groupBy([empty], ['toString'])).toThrow(TypeError);
    expect(() => groupBy([empty], ['constructor'])).toThrow(TypeError);
    expect(() => groupBy([empty], ['__proto__'])).toThrow(TypeError);

    const nullProto = Object.create(null) as Record<string, string>;
    Object.defineProperty(nullProto, '__proto__', { value: 'own-proto', enumerable: true });
    Object.defineProperty(nullProto, 'constructor', { value: 'own-ctor', enumerable: true });
    const protoKeys = groupBy(
      [{ k: '__proto__' }, { k: 'constructor' }, { k: 'prototype' }, { k: 'toString' }],
      ['k'],
    );
    expect(Array.from(protoKeys.keys())).toEqual([
      '__proto__',
      'constructor',
      'prototype',
      'toString',
    ]);
    expect(Object.prototype).not.toHaveProperty('0');

    const ownProtoRes = groupBy([nullProto], ['__proto__', 'constructor']);
    expect((ownProtoRes.get('own-proto') as Map<string, unknown>).get('own-ctor')).toEqual([
      nullProto,
    ]);
  });

  it('reads own properties on class instances and ignores prototype getters/methods', () => {
    class RecordItem {
      own = 'val';
      get inheritedGetter(): string {
        return 'nope';
      }
      method(): string {
        return 'nope';
      }
    }
    const inst = new RecordItem();
    expect(Array.from(groupBy([inst], ['own']).entries())).toEqual([['val', [inst]]]);
    expect(() => groupBy([inst], ['inheritedGetter'])).toThrow(TypeError);
    expect(() => groupBy([inst], ['method'])).toThrow(TypeError);
    expect(Array.from(groupBy([inst], [(x) => x.inheritedGetter]).entries())).toEqual([
      ['nope', [inst]],
    ]);
  });

  it('calls function specs once per item per level in item-then-key order and stops on first error', () => {
    const calls: string[] = [];
    const customErr = new Error('boom');
    const items = [1, 2, 3];
    expect(() =>
      groupBy(items, [
        (n) => {
          calls.push(`k1:${n}`);
          return `a${n}`;
        },
        (n) => {
          calls.push(`k2:${n}`);
          if (n === 2) throw customErr;
          return `b${n}`;
        },
      ]),
    ).toThrow(customErr);
    expect(calls).toEqual(['k1:1', 'k2:1', 'k1:2', 'k2:2']);
  });

  it('handles function specs returning undefined or null as missing keys', () => {
    const items = [{ v: 'ok' }, { v: undefined }, { v: null }];
    const res = groupBy(items, [(x) => x.v], { missingKey: 'miss' });
    expect(Array.from(res.entries())).toEqual([
      ['ok', [items[0]]],
      ['miss', [items[1], items[2]]],
    ]);
    expect(() => groupBy([{ v: undefined }], [(x) => x.v])).toThrow(TypeError);
    expect(() => groupBy([{ v: null }], [(x) => x.v])).toThrow(TypeError);
  });

  it('supports primitive items when only function specs are used, rejects non-objects for string specs', () => {
    const res = groupBy([1, 2, 3, 4], [(n) => (n % 2 === 0 ? 'even' : 'odd')]);
    expect(Array.from(res.entries())).toEqual([
      ['odd', [1, 3]],
      ['even', [2, 4]],
    ]);

    for (const badItem of [null, undefined, 42, 'str', true, () => {}]) {
      expect(() => groupBy([badItem], ['a'])).toThrow(TypeError);
    }
  });

  it('validates top-level arguments and options strictly', () => {
    expect(() => groupBy(null as unknown as [], ['a'])).toThrow(TypeError);
    expect(() => groupBy(undefined as unknown as [], ['a'])).toThrow(TypeError);
    expect(() => groupBy('abc' as unknown as [], ['a'])).toThrow(TypeError);
    expect(() => groupBy(new Set() as unknown as [], ['a'])).toThrow(TypeError);
    expect(() => groupBy({} as unknown as [], ['a'])).toThrow(TypeError);

    expect(() => groupBy([], null as unknown as string[])).toThrow(TypeError);
    expect(() => groupBy([], undefined as unknown as string[])).toThrow(TypeError);
    expect(() => groupBy([], 'a' as unknown as string[])).toThrow(TypeError);
    expect(() => groupBy([], new Set(['a']) as unknown as string[])).toThrow(TypeError);

    expect(() => groupBy([], [])).toThrow(RangeError);
    expect(() => countBy([], [])).toThrow(RangeError);

    expect(() => groupBy([], [123 as unknown as string])).toThrow(TypeError);
    expect(() => groupBy([], [null as unknown as string])).toThrow(TypeError);

    expect(() => groupBy([], ['a'], null as unknown as { missingKey?: string })).toThrow(TypeError);
    expect(() => groupBy([], ['a'], [] as unknown as { missingKey?: string })).toThrow(TypeError);
    expect(() => groupBy([], ['a'], { missingKey: null as unknown as string })).toThrow(TypeError);
    expect(() => groupBy([], ['a'], { missingKey: 123 as unknown as string })).toThrow(TypeError);
  });

  it('handles 3-4 levels deep and 1,000,000 items in linear time', () => {
    const deep = countBy(
      [
        { a: '1', b: '2', c: '3', d: '4' },
        { a: '1', b: '2', c: '3', d: '4' },
      ],
      ['a', 'b', 'c', 'd'],
    );
    const l1 = deep.get('1') as Map<string, unknown>;
    const l2 = l1.get('2') as Map<string, unknown>;
    const l3 = l2.get('3') as Map<string, number>;
    expect(l3.get('4')).toBe(2);

    const n = 1_000_000;
    const bigItems: Array<{ a: string; b: number; c: string }> = new Array(n);
    for (let i = 0; i < n; i++) {
      bigItems[i] = { a: i % 2 === 0 ? 'even' : 'odd', b: i % 5, c: i % 3 === 0 ? 'x' : 'y' };
    }

    const start = performance.now();
    const counted = countBy(bigItems, ['a', 'b', 'c']);
    const elapsedMs = performance.now() - start;

    expect(elapsedMs).toBeLessThan(5000);
    expect(counted.size).toBe(2);
    const evenMap = counted.get('even') as Map<string, Map<string, number>>;
    expect(evenMap.get('0')?.get('x')).toBe(33_334);
  }, 15_000);
});
