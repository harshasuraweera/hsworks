// Spec
// score(query, candidate, { caseSensitive? }) -> { score, positions } | null
//   null when query is not a subsequence. Empty query -> { score: 0, positions: [] }.
//   Smart case by default: case-sensitive only if the query has an uppercase letter.
//   Throws TypeError for non-string query/candidate or non-boolean caseSensitive.
// rank(query, candidates, { caseSensitive?, limit?, key? }) -> [{ item, score, positions, index }]
//   Sorted by score desc, then index asc. Non-matches dropped.
//   Throws TypeError for non-array candidates, non-string items/key results, bad key;
//   RangeError for a limit that is not a non-negative safe integer.
// Same vectors as packages/py/fuzzy-score/tests/test_fuzzy_score.py.
import { describe, expect, it } from 'vitest';
import { rank, score } from '../src/index';

const VECTORS: Array<[string, string, { score: number; positions: number[] } | null]> = [
  ['abc', 'abc', { score: 80, positions: [0, 1, 2] }],
  ['abc', 'a_b_c', { score: 78, positions: [0, 2, 4] }],
  ['fb', 'FooBar', { score: 52, positions: [0, 3] }],
  ['fb', 'foo-bar', { score: 53, positions: [0, 4] }],
  ['fb', 'xfoobar', { score: 23, positions: [1, 4] }],
  ['gp', 'get_page', { score: 53, positions: [0, 4] }],
  ['ab', 'aXXb', { score: 42, positions: [0, 3] }],
  ['ab', 'ba', null],
  ['A', 'a', null],
  ['a', 'A', { score: 32, positions: [0] }],
  ['', 'xyz', { score: 0, positions: [] }],
  ['é', 'Café', { score: 7, positions: [3] }],
  ['😀b', 'a😀b', { score: 37, positions: [1, 2] }],
  ['ab', 'abab', { score: 56, positions: [0, 1] }],
  ['ab', 'a b ab', { score: 55, positions: [0, 2] }],
  ['fzf', 'fuzzy finder zf', { score: 68, positions: [0, 13, 14] }],
  ['abc', 'xxaxxbxxc', { score: 30, positions: [2, 5, 8] }],
  ['ss', 'ß ss', { score: 46, positions: [2, 3] }],
  ['i', 'İ i', { score: 22, positions: [2] }],
  ['abc', 'ab', null],
  ['x', '', null],
  ['', '', { score: 0, positions: [] }],
];

describe('score vectors', () => {
  it.each(VECTORS)('score(%j, %j)', (query, candidate, expected) => {
    expect(score(query, candidate)).toEqual(expected);
  });
});

describe('score', () => {
  it('applies the documented formula', () => {
    // 3 matches (48) + start (16) + 2 consecutive (16)
    expect(score('abc', 'abc')?.score).toBe(80);
    // separator bonus 12 beats camel bonus 10; hump after a lowercase letter
    expect(score('b', 'a-b')?.score).toBe(16 + 12 - 3 * 2);
    expect(score('b', 'aB')?.score).toBe(16 + 10 - 3);
    // leading penalty is capped at 15
    expect(score('z', 'aaaaaaaaaaz')?.score).toBe(16 - 15);
  });

  it('applies gap penalties (start 5, +1 per extra char)', () => {
    const one = score('ab', 'a.b')?.score as number; // separator bonus 12, gap 1
    expect(one).toBe(16 + 16 + 16 + 12 - 5);
    expect(score('ab', 'axxxb')?.score).toBe(16 + 16 + 16 - (5 + 2));
  });

  it('chooses the optimal alignment, not the first one', () => {
    expect(score('ab', 'a b ab')?.positions).toEqual([0, 2]);
    expect(score('ab', 'xaxabx')?.positions).toEqual([3, 4]);
  });

  it('breaks ties deterministically', () => {
    // equal scores for [0,1] and [2,3]? start bonus makes [0,1] win; later ties pick the earliest end
    expect(score('ab', 'abab')?.positions).toEqual([0, 1]);
    expect(score('a', 'xaxa')?.positions).toEqual([1]);
    expect(score('a', 'ZaZa')?.positions).toEqual([1]);
  });

  it('is smart-case by default', () => {
    expect(score('abc', 'ABC')).not.toBeNull();
    expect(score('Abc', 'abc')).toBeNull();
    expect(score('Abc', 'Abc')).not.toBeNull();
  });

  it('honors explicit caseSensitive', () => {
    expect(score('abc', 'ABC', { caseSensitive: true })).toBeNull();
    expect(score('ABC', 'abc', { caseSensitive: false })).not.toBeNull();
    expect(score('abc', 'abc', { caseSensitive: true })).not.toBeNull();
  });

  it('uses code point positions', () => {
    expect(score('c', '😀😀c')?.positions).toEqual([2]);
    expect(score('😀', 'a😀')?.positions).toEqual([1]);
  });

  it('handles an empty query', () => {
    expect(score('', 'anything')).toEqual({ score: 0, positions: [] });
  });

  it('throws on invalid input', () => {
    expect(() => score(1 as never, 'a')).toThrow(TypeError);
    expect(() => score('a', null as never)).toThrow(TypeError);
    expect(() => score('a', 'a', { caseSensitive: 1 as never })).toThrow(TypeError);
    expect(() => score('a', 'a', { caseSensitive: null as never })).toThrow(TypeError);
    expect(() => score('a', 'a', null as never)).toThrow(TypeError);
  });

  it('is linear-ish on large adversarial inputs', () => {
    const big = 'a'.repeat(100_000);
    const t = Date.now();
    expect(score('b', big)).toBeNull();
    expect(score('aaaa', big)?.positions).toEqual([0, 1, 2, 3]);
    expect(score('a'.repeat(50), `${big}b`)?.positions.length).toBe(50);
    expect(Date.now() - t).toBeLessThan(20_000);
    // not a subsequence: rejected by the linear pre-check
    const t2 = Date.now();
    expect(score('ab'.repeat(128), big)).toBeNull();
    expect(Date.now() - t2).toBeLessThan(5_000);
  });

  it('caps the query at 256 code points', () => {
    expect(score('a'.repeat(256), 'a'.repeat(256))?.positions).toHaveLength(256);
    expect(score('a'.repeat(256), 'a'.repeat(10))).toBeNull();
    expect(() => score('a'.repeat(257), 'a'.repeat(300))).toThrow(RangeError);
    expect(() => score('a'.repeat(257), '')).toThrow(RangeError);
    expect(() => rank('a'.repeat(257), [])).toThrow(RangeError);
    expect(rank('a'.repeat(256), ['a'.repeat(256)])).toHaveLength(1);
    // 256 code points that take 512 UTF-16 units are accepted; 257 are not
    expect(score('😀'.repeat(256), '😀'.repeat(256))).not.toBeNull();
    expect(() => score('😀'.repeat(257), '😀')).toThrow(RangeError);
  });
});

const FILES = ['src/index.ts', 'README.md', 'src/IndexParser.ts', 'docs/intro.md', 'package.json'];

describe('rank', () => {
  it('sorts by score desc then index asc, with positions and index', () => {
    const r = rank('ind', FILES);
    expect(r.map((x) => x.item)).toEqual(['src/index.ts', 'src/IndexParser.ts', 'docs/intro.md']);
    // 3 matches (48) + separator (12) + 2 consecutive (16) - leading (12)
    expect(r[0]).toEqual({ item: 'src/index.ts', score: 64, positions: [4, 5, 6], index: 0 });
    expect(r[1]).toEqual({ item: 'src/IndexParser.ts', score: 64, positions: [4, 5, 6], index: 2 });
  });

  it('orders ties by original index', () => {
    const r = rank('a', ['ba', 'ca', 'da']);
    expect(r.map((x) => x.index)).toEqual([0, 1, 2]);
  });

  it('drops non-matches and handles empty input', () => {
    expect(rank('zzz', FILES)).toEqual([]);
    expect(rank('a', [])).toEqual([]);
  });

  it('returns everything in order for an empty query', () => {
    const r = rank('', ['b', 'a']);
    expect(r).toEqual([
      { item: 'b', score: 0, positions: [], index: 0 },
      { item: 'a', score: 0, positions: [], index: 1 },
    ]);
  });

  it('applies limit after sorting', () => {
    expect(rank('a', ['xa', 'a', 'xxa'], { limit: 1 }).map((x) => x.item)).toEqual(['a']);
    expect(rank('a', ['a', 'a'], { limit: 0 })).toEqual([]);
    expect(rank('a', ['a'], { limit: 5 })).toHaveLength(1);
  });

  it('supports key as a function or property name', () => {
    const items = [{ name: 'foo-bar' }, { name: 'xfoobar' }];
    expect(rank('fb', items, { key: 'name' }).map((x) => x.index)).toEqual([0, 1]);
    expect(
      rank('fb', items, { key: (i) => i.name.toUpperCase(), caseSensitive: false }),
    ).toHaveLength(2);
    expect(rank('fb', items, { key: 'name' })[0]?.item).toBe(items[0]);
  });

  it('honors caseSensitive', () => {
    expect(rank('a', ['A'], { caseSensitive: true })).toEqual([]);
    expect(rank('a', ['A'])).toHaveLength(1);
  });

  it('throws on invalid input', () => {
    expect(() => rank(1 as never, [])).toThrow(TypeError);
    expect(() => rank('a', 'abc' as never)).toThrow(TypeError);
    expect(() => rank('a', [1] as never)).toThrow(TypeError);
    expect(() => rank('a', [null] as never)).toThrow(TypeError);
    expect(() => rank('a', new Array(2) as never)).toThrow(TypeError);
    expect(() => rank('a', [{ n: 1 }], { key: 'n' })).toThrow(TypeError);
    expect(() => rank('a', [{ n: 'a' }], { key: 'missing' })).toThrow(TypeError);
    expect(() => rank('a', ['a'], { key: 'length' })).toThrow(TypeError);
    expect(() => rank('a', [null], { key: 'n' })).toThrow(TypeError);
    expect(() => rank('a', [{}], { key: () => 3 as never })).toThrow(TypeError);
    expect(() => rank('a', ['a'], { key: 5 as never })).toThrow(TypeError);
    expect(() => rank('a', ['a'], { key: null as never })).toThrow(TypeError);
    expect(() => rank('a', ['a'], { caseSensitive: 'yes' as never })).toThrow(TypeError);
    expect(() => rank('a', ['a'], null as never)).toThrow(TypeError);
  });

  it('throws RangeError for a bad limit', () => {
    for (const limit of [-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, 2 ** 53, '3', null]) {
      expect(() => rank('a', ['a'], { limit: limit as never })).toThrow(RangeError);
    }
  });

  it('ignores prototype keys', () => {
    expect(() => rank('a', [{}], { key: '__proto__' })).toThrow(TypeError);
    expect(() => rank('a', [{}], { key: 'constructor' })).toThrow(TypeError);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it('ranks many candidates quickly', () => {
    const items = Array.from({ length: 20_000 }, (_, i) => `item-${i}-file.ts`);
    const t = Date.now();
    const r = rank('if', items, { limit: 3 });
    expect(r).toHaveLength(3);
    expect(Date.now() - t).toBeLessThan(10_000);
  });
});

describe('README examples', () => {
  it('score examples', () => {
    expect(score('fb', 'foo-bar')).toEqual({ score: 53, positions: [0, 4] });
    expect(score('fb', 'xfoobar')).toEqual({ score: 23, positions: [1, 4] });
    expect(score('ab', 'ba')).toBeNull();
    expect(score('abc', 'ABC')?.positions).toEqual([0, 1, 2]);
    expect(score('Abc', 'abc')).toBeNull();
    expect(score('', 'anything')).toEqual({ score: 0, positions: [] });
  });

  it('rank examples', () => {
    const files = ['src/index.ts', 'README.md', 'src/IndexParser.ts', 'docs/intro.md'];
    expect(rank('ind', files).map((r) => [r.item, r.index])).toEqual([
      ['src/index.ts', 0],
      ['src/IndexParser.ts', 2],
      ['docs/intro.md', 3],
    ]);
    const users = [{ name: 'Ada Lovelace' }, { name: 'Alan Turing' }];
    expect(rank('al', users, { key: 'name' }).map((r) => r.item.name)).toEqual([
      'Alan Turing',
      'Ada Lovelace',
    ]);
    expect(rank('a', ['xa', 'a'], { limit: 1 }).map((r) => r.item)).toEqual(['a']);
  });
});
