// Spec:
//   diffLines(a, b, options?), diffWords(a, b, options?): DiffPart[]   options: { ignoreCase=false, ignoreWhitespace=false }
//   diffChars(a, b): DiffPart[]            (by code point)
//   formatUnified(a, b, { context=3, fromFile?, toFile?, ignoreCase?, ignoreWhitespace? }): string
//   DiffPart = { type: 'equal' | 'insert' | 'delete', value: string }; adjacent same-type parts merged; deletes before inserts.
//   Errors: TypeError for non-string input or wrongly typed option; RangeError for a bad context.
// Same vectors as packages/py/text-diff-lite/tests/test_text_diff_lite.py.
import { describe, expect, it } from 'vitest';
import { diffChars, diffLines, diffWords, formatUnified } from '../src/index';
import type { DiffPart } from '../src/index';

type P = [string, string];
const T: Record<string, DiffPart['type']> = { e: 'equal', i: 'insert', d: 'delete' };
const parts = (ps: P[]): DiffPart[] =>
  ps.map(([t, value]) => ({ type: T[t] as DiffPart['type'], value }));

const lineVectors: Array<[string, string, P[]]> = [
  [
    'a\nb\nc\n',
    'a\nc\nd\n',
    [
      ['e', 'a\n'],
      ['d', 'b\n'],
      ['e', 'c\n'],
      ['i', 'd\n'],
    ],
  ],
  ['', '', []],
  ['', 'x\n', [['i', 'x\n']]],
  ['x\n', '', [['d', 'x\n']]],
  ['same\n', 'same\n', [['e', 'same\n']]],
  [
    'a\r\nb',
    'a\nb',
    [
      ['d', 'a\r\n'],
      ['i', 'a\n'],
      ['e', 'b'],
    ],
  ],
  [
    'a\r\nb\r\n',
    'a\r\nc\r\n',
    [
      ['e', 'a\r\n'],
      ['d', 'b\r\n'],
      ['i', 'c\r\n'],
    ],
  ],
  [
    'a\nb',
    'a\nb\n',
    [
      ['e', 'a\n'],
      ['d', 'b'],
      ['i', 'b\n'],
    ],
  ],
  [
    'a\n\n\nb\n',
    'a\nb\n',
    [
      ['e', 'a\n'],
      ['d', '\n\n'],
      ['e', 'b\n'],
    ],
  ],
  [
    '1\n2\n3\n',
    'x\ny\n',
    [
      ['d', '1\n2\n3\n'],
      ['i', 'x\ny\n'],
    ],
  ],
];

const wordVectors: Array<[string, string, P[]]> = [
  [
    'the quick  fox',
    'the slow fox',
    [
      ['e', 'the '],
      ['d', 'quick  '],
      ['i', 'slow '],
      ['e', 'fox'],
    ],
  ],
  ['', '', []],
  ['a', '', [['d', 'a']]],
  ['', ' a', [['i', ' a']]],
  ['one two', 'one two', [['e', 'one two']]],
  [
    'a\tb',
    'a b',
    [
      ['e', 'a'],
      ['d', '\t'],
      ['i', ' '],
      ['e', 'b'],
    ],
  ],
];

const charVectors: Array<[string, string, P[]]> = [
  [
    'kitten',
    'sitting',
    [
      ['d', 'k'],
      ['i', 's'],
      ['e', 'itt'],
      ['d', 'e'],
      ['i', 'i'],
      ['e', 'n'],
      ['i', 'g'],
    ],
  ],
  [
    'a😀b',
    'a😁b',
    [
      ['e', 'a'],
      ['d', '😀'],
      ['i', '😁'],
      ['e', 'b'],
    ],
  ],
  [
    '😀',
    '😀😀',
    [
      ['e', '😀'],
      ['i', '😀'],
    ],
  ],
  ['', 'é', [['i', 'é']]],
  ['abc', 'abc', [['e', 'abc']]],
  ['abc', '', [['d', 'abc']]],
];

const join = (ds: DiffPart[], skip: DiffPart['type']): string =>
  ds
    .filter((p) => p.type !== skip)
    .map((p) => p.value)
    .join('');

function expectInvariant(a: string, b: string, ds: DiffPart[]): void {
  expect(join(ds, 'insert')).toBe(a);
  expect(join(ds, 'delete')).toBe(b);
  for (let i = 1; i < ds.length; i++) expect(ds[i]?.type).not.toBe(ds[i - 1]?.type);
  for (const p of ds) expect(p.value).not.toBe('');
}

function rng(seed: number): () => number {
  let s = seed;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function randomText(r: () => number, alphabet: string[], n: number): string {
  let out = '';
  for (let i = 0; i < n; i++) out += alphabet[Math.floor(r() * alphabet.length)];
  return out;
}

describe('vectors', () => {
  it.each(lineVectors)('diffLines %j -> %j', (a, b, expected) => {
    expect(diffLines(a, b)).toEqual(parts(expected));
  });
  it.each(wordVectors)('diffWords %j -> %j', (a, b, expected) => {
    expect(diffWords(a, b)).toEqual(parts(expected));
  });
  it.each(charVectors)('diffChars %j -> %j', (a, b, expected) => {
    expect(diffChars(a, b)).toEqual(parts(expected));
  });
});

describe('invariants', () => {
  it('holds on vectors', () => {
    for (const [a, b] of lineVectors) expectInvariant(a, b, diffLines(a, b));
    for (const [a, b] of wordVectors) expectInvariant(a, b, diffWords(a, b));
    for (const [a, b] of charVectors) expectInvariant(a, b, diffChars(a, b));
  });

  it('holds on random inputs', () => {
    const r = rng(42);
    const alpha = ['a', 'b', 'c', ' ', '\n', '\r\n', '\t', '😀', 'é'];
    for (let n = 0; n < 150; n++) {
      const a = randomText(r, alpha, Math.floor(r() * 30));
      const b = randomText(r, alpha, Math.floor(r() * 30));
      expectInvariant(a, b, diffLines(a, b));
      expectInvariant(a, b, diffWords(a, b));
      expectInvariant(a, b, diffChars(a, b));
    }
  });

  it('produces a minimal edit script', () => {
    const r = rng(7);
    for (let n = 0; n < 60; n++) {
      const a = randomText(r, ['a', 'b', 'c'], Math.floor(r() * 12));
      const b = randomText(r, ['a', 'b', 'c'], Math.floor(r() * 12));
      const ds = diffChars(a, b);
      const edits = ds.filter((p) => p.type !== 'equal').reduce((s, p) => s + p.value.length, 0);
      const lcs = ds.filter((p) => p.type === 'equal').reduce((s, p) => s + p.value.length, 0);
      expect(edits).toBe(a.length + b.length - 2 * lcs);
      // LCS by dynamic programming on a flat table
      const w = b.length + 1;
      const dp = new Array<number>((a.length + 1) * w).fill(0);
      const at = (i: number, j: number): number => dp[i * w + j] ?? 0;
      for (let i = 1; i <= a.length; i++)
        for (let j = 1; j <= b.length; j++)
          dp[i * w + j] =
            a[i - 1] === b[j - 1] ? at(i - 1, j - 1) + 1 : Math.max(at(i - 1, j), at(i, j - 1));
      expect(lcs).toBe(at(a.length, b.length));
    }
  });
});

describe('options', () => {
  it('ignoreCase for lines keeps the new text', () => {
    expect(diffLines('Hello\nWorld\n', 'hello\nworld\n', { ignoreCase: true })).toEqual(
      parts([['e', 'hello\nworld\n']]),
    );
    expect(diffLines('Hello\n', 'hello\n')).toEqual(
      parts([
        ['d', 'Hello\n'],
        ['i', 'hello\n'],
      ]),
    );
  });

  it('ignoreWhitespace for lines collapses runs and line endings', () => {
    expect(diffLines('a  b\nc\n', 'a b\r\nc\n', { ignoreWhitespace: true })).toEqual(
      parts([['e', 'a b\r\nc\n']]),
    );
    expect(diffLines('  a\n', 'a  \n', { ignoreWhitespace: true })).toEqual(
      parts([['e', 'a  \n']]),
    );
    expect(diffLines('a b\n', 'ab\n', { ignoreWhitespace: true })).toEqual(
      parts([
        ['d', 'a b\n'],
        ['i', 'ab\n'],
      ]),
    );
  });

  it('words options', () => {
    expect(diffWords('a  b', 'a b', { ignoreWhitespace: true })).toEqual(parts([['e', 'a b']]));
    expect(diffWords('Foo bar', 'foo BAR', { ignoreCase: true })).toEqual(
      parts([['e', 'foo BAR']]),
    );
    expect(diffWords('a b', 'a b', { ignoreWhitespace: true })).toEqual(parts([['e', 'a b']]));
  });

  it('accepts explicit undefined and false', () => {
    expect(diffLines('a', 'a', { ignoreCase: undefined, ignoreWhitespace: false })).toEqual(
      parts([['e', 'a']]),
    );
  });
});

describe('formatUnified', () => {
  const numbered = (n: number): string =>
    Array.from({ length: n }, (_, i) => `l${i + 1}\n`).join('');
  const a20 = numbered(20);
  const b20 = a20.replace('l10\n', 'X\n').replace('l15\n', 'Y\n');

  it('returns an empty string for equal input', () => {
    expect(formatUnified('a\n', 'a\n')).toBe('');
    expect(formatUnified('', '')).toBe('');
  });

  it('formats headers and missing newlines like GNU diff', () => {
    expect(formatUnified('a\nb\nc\n', 'a\nB\nc', { fromFile: 'x', toFile: 'y' })).toBe(
      '--- x\n+++ y\n@@ -1,3 +1,3 @@\n a\n-b\n-c\n+B\n+c\n\\ No newline at end of file\n',
    );
    expect(formatUnified('a\n', 'b\n', { fromFile: 'x' })).toBe(
      '--- x\n+++ b\n@@ -1 +1 @@\n-a\n+b\n',
    );
    expect(formatUnified('a\n', 'b\n', { toFile: 'y' })).toBe(
      '--- a\n+++ y\n@@ -1 +1 @@\n-a\n+b\n',
    );
  });

  it('writes empty ranges with the preceding line number', () => {
    expect(formatUnified('', 'x\n')).toBe('@@ -0,0 +1 @@\n+x\n');
    expect(formatUnified('x\n', '')).toBe('@@ -1 +0,0 @@\n-x\n');
    expect(formatUnified('a\n', 'a\nb\n', { context: 0 })).toBe('@@ -1,0 +2 @@\n+b\n');
  });

  it('merges nearby changes and splits distant ones', () => {
    expect(formatUnified(a20, b20, { context: 1 })).toBe(
      '@@ -9,3 +9,3 @@\n l9\n-l10\n+X\n l11\n@@ -14,3 +14,3 @@\n l14\n-l15\n+Y\n l16\n',
    );
    expect(formatUnified(a20, b20, { context: 0 })).toBe(
      '@@ -10 +10 @@\n-l10\n+X\n@@ -15 +15 @@\n-l15\n+Y\n',
    );
    const merged = formatUnified(a20, b20);
    expect(merged.startsWith('@@ -7,12 +7,12 @@\n')).toBe(true);
    expect(merged.match(/^@@/gm)).toHaveLength(1);
  });

  it('handles CRLF and a shared final line without newline', () => {
    expect(formatUnified('a\r\nb', 'c\r\nb')).toBe(
      '@@ -1,2 +1,2 @@\n-a\r\n+c\r\n b\n\\ No newline at end of file\n',
    );
  });

  it('supports ignore options', () => {
    expect(formatUnified('A\n', 'a\n', { ignoreCase: true })).toBe('');
    expect(formatUnified('a  b\n', 'a b\n', { ignoreWhitespace: true })).toBe('');
  });

  it('validates options', () => {
    expect(() => formatUnified('a', 'b', { context: -1 })).toThrow(RangeError);
    expect(() => formatUnified('a', 'b', { context: 1.5 })).toThrow(RangeError);
    expect(() => formatUnified('a', 'b', { context: 2 ** 53 })).toThrow(RangeError);
    expect(() => formatUnified('a', 'b', { context: '1' as unknown as number })).toThrow(TypeError);
    expect(() => formatUnified('a', 'b', { fromFile: 1 as unknown as string })).toThrow(TypeError);
    expect(() => formatUnified('a', 'b', { toFile: null as unknown as string })).toThrow(TypeError);
    expect(() => formatUnified('a', 'b', null as unknown as undefined)).toThrow(TypeError);
    expect(() => formatUnified(1 as unknown as string, 'b')).toThrow(TypeError);
  });
});

describe('README examples', () => {
  it('diffLines', () => {
    expect(diffLines('a\nb\nc\n', 'a\nc\nd\n')).toEqual(
      parts([
        ['e', 'a\n'],
        ['d', 'b\n'],
        ['e', 'c\n'],
        ['i', 'd\n'],
      ]),
    );
  });
  it('diffWords', () => {
    expect(diffWords('the quick  fox', 'the slow fox')).toEqual(
      parts([
        ['e', 'the '],
        ['d', 'quick  '],
        ['i', 'slow '],
        ['e', 'fox'],
      ]),
    );
  });
  it('diffChars', () => {
    expect(diffChars('a😀b', 'a😁b')).toEqual(
      parts([
        ['e', 'a'],
        ['d', '😀'],
        ['i', '😁'],
        ['e', 'b'],
      ]),
    );
  });
  it('formatUnified', () => {
    expect(formatUnified('a\nb\nc\n', 'a\nB\nc', { fromFile: 'old.txt', toFile: 'new.txt' })).toBe(
      '--- old.txt\n+++ new.txt\n@@ -1,3 +1,3 @@\n a\n-b\n-c\n+B\n+c\n\\ No newline at end of file\n',
    );
  });
});

describe('errors', () => {
  const bad: unknown[] = [null, undefined, 1, {}, [], true];
  it.each(bad.map((v) => [v]))('rejects non-string %p', (v) => {
    const s = v as string;
    expect(() => diffLines(s, 'a')).toThrow(TypeError);
    expect(() => diffLines('a', s)).toThrow(TypeError);
    expect(() => diffWords(s, 'a')).toThrow(TypeError);
    expect(() => diffWords('a', s)).toThrow(TypeError);
    expect(() => diffChars(s, 'a')).toThrow(TypeError);
    expect(() => diffChars('a', s)).toThrow(TypeError);
    expect(() => formatUnified(s, 'a')).toThrow(TypeError);
  });

  it('rejects bad options', () => {
    const o = (x: unknown) => x as undefined;
    expect(() => diffLines('a', 'b', o(null))).toThrow(TypeError);
    expect(() => diffLines('a', 'b', o('x'))).toThrow(TypeError);
    expect(() => diffLines('a', 'b', o({ ignoreCase: 1 }))).toThrow(TypeError);
    expect(() => diffWords('a', 'b', o({ ignoreWhitespace: null }))).toThrow(TypeError);
  });
});

describe('performance', () => {
  it('handles 10k lines with few differences quickly', () => {
    const lines = Array.from({ length: 10000 }, (_, i) => `line ${i}\n`);
    const changed = lines.slice();
    changed[100] = 'changed\n';
    changed.splice(5000, 1);
    changed.splice(7000, 0, 'new\n');
    const a = lines.join('');
    const b = changed.join('');
    const start = Date.now();
    const ds = diffLines(a, b);
    formatUnified(a, b);
    expect(Date.now() - start).toBeLessThan(5000);
    expectInvariant(a, b, ds);
    expect(ds.filter((p) => p.type !== 'equal')).toHaveLength(4);
  });

  it('handles 10k lines with differences spread out', () => {
    const a = Array.from({ length: 10000 }, (_, i) => `line ${i}\n`);
    const b = a.map((l, i) => (i % 250 === 0 ? `edited ${i}\n` : l));
    const ds = diffLines(a.join(''), b.join(''));
    expectInvariant(a.join(''), b.join(''), ds);
  });

  it('handles large character and whitespace inputs', () => {
    const big = 'x'.repeat(200000);
    const start = Date.now();
    const ds = diffChars(big, `${big.slice(0, 100000)}y${big.slice(100000)}`);
    expect(ds).toHaveLength(3);
    const ws = diffWords(' \t'.repeat(100000), 'a'.repeat(100000));
    expect(ws).toHaveLength(2);
    diffChars(randomText(rng(1), ['a', 'b', 'c'], 600), randomText(rng(2), ['a', 'b', 'c'], 600));
    expect(Date.now() - start).toBeLessThan(10000);
  });
});
