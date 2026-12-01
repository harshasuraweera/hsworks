// Adversarial tests: parity vectors, Unicode, hostile input, invariants and wrong types.
// Parity vectors and hashes are shared with packages/py/text-diff-lite/tests/test_adversarial.py.
import { describe, expect, it } from 'vitest';
import { diffChars, diffLines, diffWords, formatUnified } from '../src/index';
import type { DiffPart } from '../src/index';

const COMB = 'é';
const FAM_G = '\u{1F468}‍\u{1F469}‍\u{1F467}';
const FAM_B = '\u{1F468}‍\u{1F469}‍\u{1F466}';
const SMILE = '\u{1F600}';

const PAIRS: Array<[string, string]> = [
  ['', ''],
  ['', 'a\n'],
  ['a', 'a\n'],
  ['a\r\nb', 'a\nb'],
  ['a\rb\n', 'a\nb\n'],
  [`${COMB}x`, 'éx'],
  [`${FAM_G} x`, `${FAM_B} x`],
  ['שלום עולם\n', 'שלום עולם!\n'],
  ['‮abc', 'abc'],
  ['İstanbul\n', 'istanbul\n'],
  ['ΑΣ ΑΣΑ\n', 'ας ασα\n'],
  ['K\n', 'k\n'],
  ['a b c', 'a b c'],
  ['a​b', 'a b'],
  ['a\u001fb', 'a b'],
  ['a﻿b', 'ab'],
  ['x y\n', 'x\ny\n'],
  ['a  b\t\nc\n', 'a b\nc\n'],
  [`${SMILE}\n\u{1F643}\n`, `\u{1F643}\n${SMILE}\n`],
  ['abc\n'.repeat(5), 'abd\n'.repeat(5)],
  ['\n\n\n', '\n\n'],
  ['à́', 'á̀'],
];

const EXPECTED_HASHES: number[] = [
  2352539911, 1498834116, 3895119132, 978001326, 3530426674, 3851277115, 2994296072, 3846879401,
  4073015100, 1063639126, 4109530554, 2133001575, 53520242, 3742422798, 2430821498, 2588949188,
  2327136325, 2971774758, 4040531205, 1957930310, 4201380032, 2887652570,
];

const ser = (parts: DiffPart[]): string =>
  parts.map((p) => `${p.type[0]}:${p.value}\u0001`).join('');

function hash(s: string): number {
  let h = 7;
  for (const ch of s) h = (h * 31 + (ch.codePointAt(0) as number)) % 4294967296;
  return h;
}

function digest(a: string, b: string): number {
  const out: string[] = [];
  for (const ic of [false, true]) {
    for (const iw of [false, true]) {
      const o = { ignoreCase: ic, ignoreWhitespace: iw };
      out.push(ser(diffLines(a, b, o)));
      out.push(ser(diffWords(a, b, o)));
      for (const context of [0, 1, 3])
        out.push(formatUnified(a, b, { ...o, context, fromFile: 'f' }));
    }
  }
  out.push(ser(diffChars(a, b)));
  return hash(out.join('\u0002'));
}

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

const ALPHA = ['a', 'b', 'B', '\n', '\r\n', ' ', '\t', SMILE, 'é', COMB, '　', 'İ', '‍'];

function randText(r: Rng): string {
  let s = '';
  const n = r.below(14);
  for (let i = 0; i < n; i++) s += ALPHA[r.below(ALPHA.length)] as string;
  return s;
}

function fuzzHash(seed: number, cases: number): number {
  const r = new Rng(seed);
  let h = 0;
  for (let i = 0; i < cases; i++) {
    const a = randText(r);
    const b = randText(r);
    h = (h * 31 + digest(a, b)) % 4294967296;
  }
  return h;
}

function lcs(a: string[], b: string[]): number {
  let prev: number[] = new Array(b.length + 1).fill(0);
  for (const x of a) {
    const cur = [0];
    b.forEach((y, j) => {
      cur.push(
        x === y ? (prev[j] as number) + 1 : Math.max(prev[j + 1] as number, cur[j] as number),
      );
    });
    prev = cur;
  }
  return prev[prev.length - 1] as number;
}

const P = (type: DiffPart['type'], value: string): DiffPart => ({ type, value });

describe('parity vectors', () => {
  it('has the same non-empty lists as the Python suite', () => {
    expect(PAIRS.length).toBeGreaterThan(20);
    expect(EXPECTED_HASHES.length).toBe(PAIRS.length);
  });
  PAIRS.forEach(([a, b], idx) => {
    it(`pair ${idx}`, () => {
      expect(digest(a, b)).toBe(EXPECTED_HASHES[idx]);
    });
  });
  it('fuzz with a fixed seed matches Python', () => {
    expect(fuzzHash(20240601, 250)).toBe(1149317371);
  });
});

describe('invariants', () => {
  it('reconstructs both sides, merges, orders deletes first, and is minimal', () => {
    const r = new Rng(777);
    for (let i = 0; i < 200; i++) {
      const a = randText(r);
      const b = randText(r);
      for (const fn of [diffLines, diffWords, diffChars]) {
        const parts = fn(a, b);
        expect(
          parts
            .filter((p) => p.type !== 'insert')
            .map((p) => p.value)
            .join(''),
        ).toBe(a);
        expect(
          parts
            .filter((p) => p.type !== 'delete')
            .map((p) => p.value)
            .join(''),
        ).toBe(b);
        parts.forEach((p, k) => {
          expect(p.value.length).toBeGreaterThan(0);
          const q = parts[k + 1];
          if (q) {
            expect(p.type).not.toBe(q.type);
            expect(p.type === 'insert' && q.type === 'delete').toBe(false);
          }
        });
      }
      const eq = diffChars(a, b)
        .filter((p) => p.type === 'equal')
        .reduce((n, p) => n + Array.from(p.value).length, 0);
      expect(eq).toBe(lcs(Array.from(a), Array.from(b)));
    }
  });
});

describe('Unicode and line endings', () => {
  it('unified edges', () => {
    expect(formatUnified('x\ny\n', 'x\ny\n')).toBe('');
    expect(formatUnified('', '')).toBe('');
    expect(formatUnified('', 'x\n')).toBe('@@ -0,0 +1 @@\n+x\n');
    expect(formatUnified('x\n', '')).toBe('@@ -1 +0,0 @@\n-x\n');
  });
  it('never splits surrogate pairs, ZWJ sequences split at code points', () => {
    expect(diffChars(SMILE, '\u{1F601}')).toEqual([P('delete', SMILE), P('insert', '\u{1F601}')]);
    expect(diffChars(COMB, 'e')).toEqual([P('equal', 'e'), P('delete', '́')]);
    expect(diffChars(FAM_G, FAM_B)).toEqual([
      P('equal', FAM_G.slice(0, -2)),
      P('delete', FAM_G.slice(-2)),
      P('insert', FAM_B.slice(-2)),
    ]);
  });
  it('CRLF stays attached; lone CR does not split', () => {
    expect(diffLines('a\r\nb', 'a\nb')).toEqual([
      P('delete', 'a\r\n'),
      P('insert', 'a\n'),
      P('equal', 'b'),
    ]);
    expect(diffLines('a\rb', 'a\rb')).toEqual([P('equal', 'a\rb')]);
  });
  it('look-alike characters are not whitespace; documented whitespace is', () => {
    for (const ch of ['​', '﻿', '᠎', '\u001f', '\u001c']) {
      expect(diffWords(`a${ch}b`, 'a b')).toEqual([P('delete', `a${ch}b`), P('insert', 'a b')]);
    }
    for (const ch of [' ', ' ', '　', '\u000b', '\u0085']) {
      expect(diffWords(`a${ch}b`, 'a b', { ignoreWhitespace: true })).toEqual([P('equal', 'a b')]);
    }
  });
  it('ignore flags carry the text of b', () => {
    expect(diffLines('Hello  \n', 'hello\n', { ignoreCase: true, ignoreWhitespace: true })).toEqual(
      [P('equal', 'hello\n')],
    );
    expect(formatUnified('a\n', 'A\n', { ignoreCase: true })).toBe('');
  });
});

describe('wrong types', () => {
  const bads: unknown[] = [
    null,
    undefined,
    1,
    1.5,
    Number.NaN,
    {},
    ['a'],
    new String('a'),
    Symbol('s'),
  ];
  const fns = [diffLines, diffWords, diffChars, formatUnified] as Array<
    (a: unknown, b: unknown) => unknown
  >;
  it('rejects non-string inputs', () => {
    for (const bad of bads) {
      for (const fn of fns) {
        expect(() => fn(bad, 'a')).toThrow(TypeError);
        expect(() => fn('a', bad)).toThrow(TypeError);
      }
    }
  });
  it('rejects bad options', () => {
    const f = diffLines as (a: string, b: string, o: unknown) => unknown;
    for (const bad of [null, 0, 1, 'yes', []]) {
      expect(() => f('a', 'b', { ignoreCase: bad })).toThrow(TypeError);
      expect(() => f('a', 'b', { ignoreWhitespace: bad })).toThrow(TypeError);
    }
    for (const bad of [null, 'x', 1, true]) expect(() => f('a', 'b', bad)).toThrow(TypeError);
  });
  it('rejects bad context', () => {
    const u = formatUnified as (a: string, b: string, o: unknown) => string;
    for (const bad of ['1', true, null]) {
      expect(() => u('a\n', 'b\n', { context: bad })).toThrow(TypeError);
    }
    for (const bad of [-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, 2 ** 53]) {
      expect(() => u('a\n', 'b\n', { context: bad })).toThrow(RangeError);
    }
    expect(u('a\nb\n', 'a\nc\n', { context: 2 ** 53 - 1 })).toBe('@@ -1,2 +1,2 @@\n a\n-b\n+c\n');
  });
  it('rejects bad file names', () => {
    const u = formatUnified as (a: string, b: string, o: unknown) => string;
    for (const bad of [1, null, ['x']]) {
      expect(() => u('a\n', 'b\n', { fromFile: bad })).toThrow(TypeError);
      expect(() => u('a\n', 'b\n', { toFile: bad })).toThrow(TypeError);
    }
    expect(formatUnified('a\n', 'b\n', { toFile: 'n' }).startsWith('--- a\n+++ n\n')).toBe(true);
  });
});

describe('README examples', () => {
  it('run exactly as written', () => {
    expect(diffLines('a\nb\nc\n', 'a\nc\nd\n')).toEqual([
      P('equal', 'a\n'),
      P('delete', 'b\n'),
      P('equal', 'c\n'),
      P('insert', 'd\n'),
    ]);
    expect(diffWords('the quick  fox', 'the slow fox')).toEqual([
      P('equal', 'the '),
      P('delete', 'quick  '),
      P('insert', 'slow '),
      P('equal', 'fox'),
    ]);
    expect(diffChars('a😀b', 'a😁b')).toEqual([
      P('equal', 'a'),
      P('delete', '😀'),
      P('insert', '😁'),
      P('equal', 'b'),
    ]);
    expect(formatUnified('a\nb\nc\n', 'a\nB\nc', { fromFile: 'old.txt', toFile: 'new.txt' })).toBe(
      '--- old.txt\n+++ new.txt\n@@ -1,3 +1,3 @@\n a\n-b\n-c\n+B\n+c\n\\ No newline at end of file\n',
    );
  });
});

describe('hostile and huge inputs', () => {
  it('handles 100k lines with one change quickly', () => {
    const lines: string[] = [];
    for (let i = 0; i < 100_000; i++) lines.push(`line ${i}\n`);
    const a = lines.join('');
    const b = a.replace('line 50000\n', 'changed\n');
    const t = Date.now();
    expect(diffLines(a, b).map((p) => p.type)).toEqual(['equal', 'delete', 'insert', 'equal']);
    expect(formatUnified(a, b)).toContain('@@ -49998,7 +49998,7 @@');
    expect(Date.now() - t).toBeLessThan(20_000);
  });
  it('handles 200k characters and words quickly', () => {
    const t = Date.now();
    expect(diffChars('ab'.repeat(100_000), 'ba'.repeat(100_000)).length).toBeGreaterThan(0);
    const words = Array(200_000).fill('w').join(' ');
    expect(diffWords(words, `${words} z`).at(-1)?.type).toBe('insert');
    expect(Date.now() - t).toBeLessThan(20_000);
  });
  it('completely different 10k-line inputs finish', () => {
    const a = Array.from({ length: 10_000 }, (_, i) => `a${i}\n`).join('');
    const b = Array.from({ length: 10_000 }, (_, i) => `b${i}\n`).join('');
    const t = Date.now();
    expect(diffLines(a, b).map((p) => p.type)).toEqual(['delete', 'insert']);
    formatUnified(a, b);
    expect(Date.now() - t).toBeLessThan(20_000);
  });
  it('dissimilar inputs with shared lines stay correct and bounded', () => {
    const a = Array.from({ length: 1500 }, (_, i) => `${i % 7}\n`).join('');
    const b = Array.from({ length: 1500 }, (_, i) => `${(i * 3) % 7}\n`).join('');
    const t = Date.now();
    const parts = diffLines(a, b);
    expect(
      parts
        .filter((p) => p.type !== 'insert')
        .map((p) => p.value)
        .join(''),
    ).toBe(a);
    expect(
      parts
        .filter((p) => p.type !== 'delete')
        .map((p) => p.value)
        .join(''),
    ).toBe(b);
    expect(Date.now() - t).toBeLessThan(60_000);
  });
  it('dissimilar 600-line inputs finish', () => {
    const a = Array.from({ length: 600 }, (_, i) => `a${i}\n`).join('');
    const b = Array.from({ length: 600 }, (_, i) => `b${i}\n`).join('');
    expect(diffLines(a, b).map((p) => p.type)).toEqual(['delete', 'insert']);
  });
  // Regression: a very large single hunk used to be spread into `out.push(header, ...body)`,
  // exceeding the engine argument limit and throwing RangeError.
  it('formats a 200k-line single hunk', () => {
    const lines: string[] = [];
    for (let i = 0; i < 200_000; i++) lines.push(`${i}\n`);
    const a = lines.join('');
    const b = a.replace('100000\n', 'x\n');
    const out = formatUnified(a, b, { context: 1_000_000 });
    expect(out.startsWith('@@ -1,200000 +1,200000 @@\n')).toBe(true);
  });
});
