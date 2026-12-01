// Adversarial tests: parity vectors, optimality oracle, Unicode, hostile input and wrong types.
// Vectors and expected results are shared with packages/py/fuzzy-score/tests/test_adversarial.py.
import { describe, expect, it } from 'vitest';
import { rank, score } from '../src/index';
import type { Match } from '../src/index';

const COMB = 'é';
const FAM = '\u{1F468}‍\u{1F469}‍\u{1F467}';
const SMILE = '\u{1F600}';

// [query, candidate, caseSensitive]
const VECTORS: Array<[string, string, boolean | undefined]> = [
  ['', '', undefined],
  ['', 'abc', undefined],
  ['a', '', undefined],
  ['abc', 'ab', undefined],
  ['fb', 'foo-bar', undefined],
  ['fb', 'xfoobar', undefined],
  ['ab', 'ba', undefined],
  ['abc', 'ABC', undefined],
  ['Abc', 'abc', undefined],
  ['Abc', 'abc', false],
  ['abc', 'ABC', true],
  ['fB', 'fooBar', undefined],
  ['fb', 'fooBar', undefined],
  ['aaa', 'aaaaaa', undefined],
  ['aaa', 'a_a_a', undefined],
  ['ab', `a${'x'.repeat(30)}b`, undefined],
  ['ab', `${'x'.repeat(30)}ab`, undefined],
  ['abcd', 'a-b-c-d', undefined],
  ['abcd', 'abxcxxdxxx', undefined],
  ['e', COMB, undefined],
  ['́', COMB, undefined],
  ['é', COMB, undefined],
  ['e', 'é', undefined],
  ['x', `${SMILE}x`, undefined],
  ['sx', `${SMILE}s${SMILE}x`, undefined],
  ['a', `${FAM}a`, undefined],
  ['fa', `${FAM}fa`, undefined],
  ['i', 'İ', undefined],
  ['İ', 'i', undefined],
  ['İ', 'İ', undefined],
  ['ss', 'ß', undefined],
  ['ß', 'SS', undefined],
  ['σ', 'Σ', undefined],
  ['ς', 'Σ', undefined],
  ['Σ', 'ς', undefined],
  ['ǅ', 'ǆ', undefined],
  ['ǆ', 'ǅ', undefined],
  ['של', 'שלום', undefined],
  ['a', '‮a', undefined],
  ['ab', 'a\u0000b', undefined],
  ['ab', 'a​b', undefined],
  ['a b', 'a b', undefined],
  ['a b', 'a  b', undefined],
  ['/', 'a/b', undefined],
  ['ab', 'aXb', true],
  ['AB', 'aXb', false],
  ['ab', 'xAxBx', undefined],
  ['ab', 'xAxBx', true],
  ['ab', 'a b', undefined],
  ['kk', 'KK', undefined],
  ['kk', 'KK', undefined],
];

const EXPECTED: string[] = [
  '0|',
  '0|',
  'null',
  'null',
  '53|0,4',
  '23|1,4',
  'null',
  '80|0,1,2',
  'null',
  '80|0,1,2',
  'null',
  '52|0,3',
  '52|0,3',
  '80|0,1,2',
  '78|0,2,4',
  '14|0,31',
  '25|30,31',
  '101|0,2,4,6',
  '77|0,1,3,6',
  '32|0',
  '13|1',
  'null',
  'null',
  '13|1',
  '24|1,3',
  '1|5',
  '25|5,6',
  'null',
  'null',
  '32|0',
  'null',
  'null',
  '32|0',
  'null',
  'null',
  'null',
  '32|0',
  '56|0,1',
  '13|1',
  '43|0,2',
  '43|0,2',
  '92|0,1,2',
  '91|0,2,3',
  '13|1',
  '43|0,2',
  '43|0,2',
  '44|1,3',
  'null',
  '43|0,2',
  '56|0,1',
  '56|0,1',
];

const ALPHA = ['a', 'b', 'A', 'B', ' ', '-', '_', '/', '.', ':', SMILE, 'é', '́', 'İ'];
ALPHA.push('ß', 'Σ', 'σ', 'ς', 'ǅ', 'ǆ', 'x');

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

const fmt = (m: Match | null): string =>
  m === null ? 'null' : `${m.score}|${m.positions.join(',')}`;

function text(r: Rng, hi: number): string {
  let s = '';
  const n = r.below(hi);
  for (let i = 0; i < n; i++) s += ALPHA[r.below(ALPHA.length)] as string;
  return s;
}

function fuzzHash(seed: number, cases: number): number {
  const r = new Rng(seed);
  let h = 0;
  for (let i = 0; i < cases; i++) {
    const q = text(r, 5);
    const c = text(r, 14);
    for (const cs of [undefined, true, false]) {
      h = (h * 31 + hash(fmt(score(q, c, { caseSensitive: cs })))) % 4294967296;
    }
    const items: string[] = [];
    for (let k = 0; k < 6; k++) items.push(text(r, 8));
    const res = rank(q, items);
    h = (h * 31 + hash(res.map((x) => `${x.index}:${x.score}`).join(';'))) % 4294967296;
  }
  return h;
}

const isUpper = (c: string): boolean => c.toLowerCase() !== c;
const isLower = (c: string): boolean => c.toUpperCase() !== c && c.toLowerCase() === c;

function formula(cand: string[], pos: number[]): number {
  let total = -Math.min(3 * (pos[0] as number), 15);
  pos.forEach((j, k) => {
    let bonus = 0;
    if (j === 0) bonus = 16;
    else if (' -_/.:'.includes(cand[j - 1] as string)) bonus = 12;
    else if (isUpper(cand[j] as string) && isLower(cand[j - 1] as string)) bonus = 10;
    total += 16 + bonus;
    if (k > 0) {
      const gap = j - (pos[k - 1] as number) - 1;
      total += gap === 0 ? 8 : -(5 + gap - 1);
    }
  });
  return total;
}

function combos(m: number, n: number): number[][] {
  const out: number[][] = [];
  const rec = (start: number, acc: number[]): void => {
    if (acc.length === n) {
      out.push([...acc]);
      return;
    }
    for (let j = start; j < m; j++) {
      acc.push(j);
      rec(j + 1, acc);
      acc.pop();
    }
  };
  rec(0, []);
  return out;
}

function brute(q: string, c: string, sensitive: boolean | undefined): number | null {
  const sens = sensitive ?? Array.from(q).some(isUpper);
  const cl = Array.from(c);
  const qf = Array.from(q).map((x) => (sens ? x : x.toLowerCase()));
  const cf = cl.map((x) => (sens ? x : x.toLowerCase()));
  let best: number | null = null;
  for (const pos of combos(cl.length, qf.length)) {
    if (pos.every((j, k) => cf[j] === qf[k])) {
      const s = formula(cl, pos);
      if (best === null || s > best) best = s;
    }
  }
  return best;
}

describe('parity vectors', () => {
  it('lists are non-empty and aligned', () => {
    expect(VECTORS.length).toBeGreaterThan(40);
    expect(EXPECTED.length).toBe(VECTORS.length);
  });
  VECTORS.forEach(([q, c, cs], idx) => {
    it(`vector ${idx}`, () => {
      expect(fmt(score(q, c, { caseSensitive: cs }))).toBe(EXPECTED[idx]);
    });
  });
  it('fuzz with a fixed seed matches Python', () => {
    expect(fuzzHash(31337, 400)).toBe(1127696834);
  });
});

describe('optimality and ranking', () => {
  it('matches a brute-force oracle', () => {
    const r = new Rng(99);
    const small = ['a', 'b', 'A', 'B', ' ', '-', '_', '.', 'é', 'x'];
    let checked = 0;
    for (let i = 0; i < 400; i++) {
      let q = '';
      const qn = 1 + r.below(4);
      for (let k = 0; k < qn; k++) q += small[r.below(small.length)] as string;
      let c = '';
      const cn = r.below(10);
      for (let k = 0; k < cn; k++) c += small[r.below(small.length)] as string;
      for (const cs of [undefined, true, false]) {
        const expected = brute(q, c, cs);
        const got = score(q, c, { caseSensitive: cs });
        if (expected === null) {
          expect(got).toBeNull();
        } else {
          expect(got).not.toBeNull();
          const m = got as Match;
          expect(m.score).toBe(expected);
          expect(formula(Array.from(c), m.positions)).toBe(m.score);
          expect(m.positions).toEqual([...new Set(m.positions)].sort((x, y) => x - y));
          checked++;
        }
      }
    }
    expect(checked).toBeGreaterThan(100);
  });
  it('is deterministic and stable', () => {
    const items = [...Array(50).fill('abc'), ...Array(50).fill('xabc'), ...Array(50).fill('a-b-c')];
    const first = rank('abc', items);
    expect(rank('abc', items)).toEqual(first);
    const top = first.filter((r) => r.score === (first[0] as { score: number }).score);
    expect(top.map((r) => r.index)).toEqual(Array.from({ length: 50 }, (_, i) => i));
    for (let i = 1; i < first.length; i++) {
      const a = first[i - 1] as { score: number; index: number };
      const b = first[i] as { score: number; index: number };
      expect(a.score > b.score || (a.score === b.score && a.index < b.index)).toBe(true);
    }
    expect(rank('abc', items, { limit: 3 }).map((r) => r.index)).toEqual([0, 1, 2]);
    expect(rank('abc', items, { limit: 0 })).toEqual([]);
    expect(rank('abc', [...items].reverse(), { limit: 1 }).map((r) => r.index)).toEqual([100]);
  });
});

describe('Unicode', () => {
  it('positions are code points', () => {
    expect(score('sx', `${SMILE}s${SMILE}x`)?.positions).toEqual([1, 3]);
    expect(score('x', `${SMILE}x`)?.positions).toEqual([1]);
    expect(score('a', `${FAM}a`)?.positions).toEqual([5]);
    expect(score('́', COMB)?.positions).toEqual([1]);
  });
  it('case folding specials', () => {
    expect(score('i', 'İ')).toBeNull();
    expect(score('kk', 'KK')).not.toBeNull();
    expect(score('σ', 'Σ')).not.toBeNull();
    expect(score('ς', 'Σ')).toBeNull();
  });
});

describe('wrong types', () => {
  const asAny = score as unknown as (...a: unknown[]) => unknown;
  const rankAny = rank as unknown as (...a: unknown[]) => unknown;
  it('rejects bad strings', () => {
    for (const bad of [null, undefined, 1, 1.5, ['a'], {}, Symbol('s'), new String('a')]) {
      expect(() => asAny(bad, 'a')).toThrow(TypeError);
      expect(() => asAny('a', bad)).toThrow(TypeError);
      expect(() => rankAny(bad, ['a'])).toThrow(TypeError);
    }
  });
  it('rejects bad options', () => {
    for (const bad of [null, 0, 1, 'yes', [], 1.5]) {
      expect(() => asAny('a', 'a', { caseSensitive: bad })).toThrow(TypeError);
      expect(() => rankAny('a', ['a'], { caseSensitive: bad })).toThrow(TypeError);
    }
    for (const bad of [null, 1, 'x', true]) {
      expect(() => asAny('a', 'a', bad)).toThrow(TypeError);
      expect(() => rankAny('a', ['a'], bad)).toThrow(TypeError);
    }
  });
  it('rejects bad candidates and keys', () => {
    for (const bad of ['abc', 5, null, undefined, { length: 1, 0: 'a' }, new Set(['a'])]) {
      expect(() => rankAny('a', bad)).toThrow(TypeError);
    }
    for (const bad of [null, undefined, 1, {}, ['a']]) {
      expect(() => rankAny('a', [bad])).toThrow(TypeError);
    }
    expect(() => rankAny('a', ['a'], { key: 5 })).toThrow(TypeError);
    expect(() => rankAny('a', ['a'], { key: null })).toThrow(TypeError);
    expect(() => rankAny('a', ['a'], { key: true })).toThrow(TypeError);
    expect(() => rankAny('a', [{ name: null }], { key: 'name' })).toThrow(TypeError);
    expect(() => rankAny('a', [{ nope: 'a' }], { key: 'name' })).toThrow(TypeError);
    expect(() => rankAny('a', [{ name: 5 }], { key: 'name' })).toThrow(TypeError);
    expect(() => rankAny('a', [1], { key: (x: unknown) => x })).toThrow(TypeError);
    expect(rank('a', [{ n: 'a' }], { key: (x) => x.n }).map((r) => r.index)).toEqual([0]);
  });
  it('rejects bad limits', () => {
    for (const bad of [-1, 1.5, '1', true, null, 2 ** 53, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() => rankAny('a', ['a'], { limit: bad })).toThrow(RangeError);
    }
    expect(rank('a', ['a', 'ba'], { limit: 2 ** 53 - 1 }).map((r) => r.index)).toEqual([0, 1]);
  });
  it('does not read inherited properties via key', () => {
    class Item {
      title = 'own';
      get doc(): string {
        return 'xyz';
      }
    }
    expect(() => rank('xyz', [new Item()], { key: 'doc' })).toThrow(TypeError);
    expect(() => rank('x', [{}], { key: 'toString' })).toThrow(TypeError);
    expect(() => rank('x', [{}], { key: '__proto__' })).toThrow(TypeError);
    expect(rank('own', [new Item()], { key: 'title' })).toHaveLength(1);
  });
  it('handles empty inputs', () => {
    expect(rank('a', [])).toEqual([]);
    expect(rank('', ['x', 'y']).map((r) => r.score)).toEqual([0, 0]);
    const sparse: unknown[] = [];
    sparse[1] = 'a';
    expect(() => rankAny('a', sparse)).toThrow(TypeError);
  });
});

describe('README examples', () => {
  it('run exactly as written', () => {
    expect(score('fb', 'foo-bar')).toEqual({ score: 53, positions: [0, 4] });
    expect(score('fb', 'xfoobar')).toEqual({ score: 23, positions: [1, 4] });
    expect(score('ab', 'ba')).toBeNull();
    expect(score('abc', 'ABC')).not.toBeNull();
    expect(score('Abc', 'abc')).toBeNull();
    expect(score('', 'anything')).toEqual({ score: 0, positions: [] });
    const files = ['src/index.ts', 'README.md', 'src/IndexParser.ts', 'docs/intro.md'];
    expect(rank('ind', files).map((r) => r.item)).toEqual([
      'src/index.ts',
      'src/IndexParser.ts',
      'docs/intro.md',
    ]);
    const users = [{ name: 'Ada Lovelace' }, { name: 'Alan Turing' }];
    expect(rank('al', users, { key: 'name' }).map((r) => r.item.name)).toEqual([
      'Alan Turing',
      'Ada Lovelace',
    ]);
    expect(rank('a', ['xa', 'a'], { limit: 1 }).map((r) => r.item)).toEqual(['a']);
  });
});

describe('hostile and huge inputs', () => {
  it('handles large candidates quickly', () => {
    const t = Date.now();
    expect(score('a'.repeat(40), `${'a'.repeat(4000)}b`)).not.toBeNull();
    expect(score('z', 'a'.repeat(1_000_000))).toBeNull();
    expect(score('ab', 'a'.repeat(500_000))).toBeNull();
    expect(score('ab', `a${'x'.repeat(300_000)}b`)?.positions).toEqual([0, 300_001]);
    expect(score('a'.repeat(256), 'ab'.repeat(1500))).not.toBeNull();
    expect(Date.now() - t).toBeLessThan(60_000);
  });
  it('ranks many candidates', () => {
    const items = Array.from({ length: 20_000 }, (_, i) => `src/module${i}/file_${i % 97}.ts`);
    const t = Date.now();
    const res = rank('mf9', items, { limit: 5 });
    expect(res).toHaveLength(5);
    for (let i = 1; i < res.length; i++) {
      const a = res[i - 1] as { score: number; index: number };
      const b = res[i] as { score: number; index: number };
      expect(a.score > b.score || (a.score === b.score && a.index < b.index)).toBe(true);
    }
    expect(Date.now() - t).toBeLessThan(60_000);
  });
});
