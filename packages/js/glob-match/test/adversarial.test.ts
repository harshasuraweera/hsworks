// Adversarial tests. Counterpart: packages/py/glob-match/tests/test_adversarial.py.
import { describe, expect, it } from 'vitest';
import { compileGlob, globMatch } from '../src/index';

// Generous absolute bound (the real cost is a small fraction of it).
const BOUND_MS = 20000;
const TIMEOUT = 60000;

function timed<T>(fn: () => T): { value: T; ms: number } {
  const t0 = Date.now();
  const value = fn();
  return { value, ms: Date.now() - t0 };
}

describe('hostile input finishes in linear time', () => {
  const big = 'a'.repeat(100_000);

  it('100k path against *a*a*a*a*a*b', { timeout: TIMEOUT }, () => {
    const { value, ms } = timed(() => globMatch('*a*a*a*a*a*b', big));
    expect(value).toBe(false);
    expect(ms).toBeLessThan(BOUND_MS);
    expect(globMatch('*a*a*a*a*a*b', `${big}b`)).toBe(true);
  });

  it('100k path against 30 chained {a,b} groups', { timeout: TIMEOUT }, () => {
    const pattern = '{a,b}'.repeat(30);
    const { value, ms } = timed(() => globMatch(pattern, big));
    expect(value).toBe(false);
    expect(ms).toBeLessThan(BOUND_MS);
    expect(globMatch(pattern, 'ab'.repeat(15))).toBe(true);
  });

  it(
    '100k path against 30 star-separated groups that never terminate early',
    { timeout: TIMEOUT },
    () => {
      const pattern = '{a,b}*'.repeat(10);
      const { value, ms } = timed(() => globMatch(pattern, `${big}c`));
      expect(value).toBe(true);
      expect(ms).toBeLessThan(BOUND_MS);
      expect(globMatch(`${pattern}d`, `${big}c`)).toBe(false);
    },
  );

  it('100k characters of segments against a chain of globstars', { timeout: TIMEOUT }, () => {
    const pattern = `${'**/'.repeat(10)}x`;
    const path = 'a/'.repeat(50_000);
    const { value, ms } = timed(() => globMatch(pattern, path));
    expect(value).toBe(false);
    expect(ms).toBeLessThan(BOUND_MS);
    expect(globMatch(pattern, `${path}x`)).toBe(true);
  });

  it('maximal star and set patterns against a long path', { timeout: TIMEOUT }, () => {
    const { value, ms } = timed(() => globMatch(`${'*a'.repeat(10)}*b`, 'a'.repeat(100_000)));
    expect(value).toBe(false);
    expect(ms).toBeLessThan(BOUND_MS);
    const sets = timed(() => globMatch('[ab]*'.repeat(10), 'ab'.repeat(50_000)));
    expect(sets.value).toBe(true);
    expect(sets.ms).toBeLessThan(BOUND_MS);
  });

  it('unterminated brackets and braces in a maximal pattern', { timeout: TIMEOUT }, () => {
    for (const pattern of [
      '['.repeat(1024),
      '{'.repeat(1024),
      '{a,'.repeat(341),
      '[a'.repeat(512),
    ]) {
      const { ms } = timed(() => globMatch(pattern, 'x'.repeat(100_000)));
      expect(ms).toBeLessThan(BOUND_MS);
    }
    expect(globMatch('['.repeat(3), '[[[')).toBe(true);
    expect(globMatch('{'.repeat(3), '{{{')).toBe(true);
  });

  it('rejects an oversized pattern quickly', { timeout: TIMEOUT }, () => {
    const { ms } = timed(() => {
      expect(() => globMatch('a'.repeat(100_000), 'a'.repeat(100_000))).toThrow(RangeError);
    });
    expect(ms).toBeLessThan(BOUND_MS);
  });

  it('long runs of dots and separators', { timeout: TIMEOUT }, () => {
    const dots = '.'.repeat(100_000);
    expect(globMatch('**', dots)).toBe(false);
    expect(globMatch('**', dots, { dot: true })).toBe(true);
    const slashes = '/'.repeat(100_000);
    expect(globMatch('**/', slashes)).toBe(true);
    expect(globMatch('*', slashes)).toBe(false);
  });
});

describe('prototype safety', () => {
  it('ignores options inherited from a polluted prototype', () => {
    const proto = Object.prototype as unknown as Record<string, unknown>;
    try {
      proto.dot = true;
      proto.nocase = true;
      proto.windowsPaths = true;
      expect(globMatch('*', '.a')).toBe(false);
      expect(globMatch('a', 'A')).toBe(false);
      expect(globMatch('a/b', 'a\\b')).toBe(false);
      expect(globMatch('*', '.a', {})).toBe(false);
    } finally {
      Reflect.deleteProperty(proto, 'dot');
      Reflect.deleteProperty(proto, 'nocase');
      Reflect.deleteProperty(proto, 'windowsPaths');
    }
  });

  it('does not let option keys write through to prototypes', () => {
    const options = JSON.parse(
      '{"__proto__":{"dot":true},"constructor":{"prototype":{"dot":true}}}',
    );
    expect(globMatch('*', '.a', options)).toBe(false);
    expect(({} as Record<string, unknown>).dot).toBeUndefined();
    expect((Object.prototype as unknown as Record<string, unknown>).dot).toBeUndefined();
  });

  it('treats prototype-looking text as plain literals', () => {
    for (const word of ['__proto__', 'constructor', 'prototype', 'toString', 'hasOwnProperty']) {
      expect(globMatch(word, word)).toBe(true);
      expect(globMatch(`**/${word}`, `a/${word}`)).toBe(true);
      expect(globMatch(word, 'x')).toBe(false);
      expect(compileGlob(`{${word},b}`)(word)).toBe(true);
    }
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it('accepts options with a null prototype', () => {
    const options = Object.create(null) as { dot?: boolean };
    options.dot = true;
    expect(globMatch('*', '.a', options)).toBe(true);
  });
});

describe('number inputs', () => {
  it('rejects every non-string input, including unsafe integers', () => {
    const values = [
      2 ** 53,
      2 ** 53 - 1,
      -1,
      0,
      Number.NaN,
      Number.POSITIVE_INFINITY,
      1.5,
      10n ** 30n,
    ];
    for (const value of values) {
      expect(() => globMatch(value as unknown as string, 'a')).toThrow(TypeError);
      expect(() => globMatch('a', value as unknown as string)).toThrow(TypeError);
    }
  });
});

// Deterministic cross-language parity check: the same generator and digest run in Python.
const PATTERN_TOKENS = [
  'a',
  'b',
  '.',
  '/',
  '*',
  '**',
  '?',
  '[',
  'a-c',
  ']',
  '!',
  '{',
  ',',
  '}',
  '\\',
  '😀',
  '-',
  '^',
];
const PATH_TOKENS = ['a', 'b', 'c', '.', '/', '😀', '\\', '{', ',', '[', 'A'];

function parityDigest(): string {
  let seed = 20240607;
  const next = (n: number): number => {
    seed = (seed * 48271) % 2147483647;
    return seed % n;
  };
  const pick = (tokens: string[], max: number): string => {
    let out = '';
    for (let k = next(max + 1); k > 0; k--) out += tokens[next(tokens.length)];
    return out;
  };
  let hash = 2166136261;
  let trues = 0;
  let errors = 0;
  for (let i = 0; i < 6000; i++) {
    const pattern = pick(PATTERN_TOKENS, 10);
    const path = pick(PATH_TOKENS, 8);
    const bits = next(8);
    const options = {
      dot: (bits & 1) !== 0,
      nocase: (bits & 2) !== 0,
      windowsPaths: (bits & 4) !== 0,
    };
    let code: string;
    try {
      const result = globMatch(pattern, path, options);
      code = result ? '1' : '0';
      if (result) trues++;
    } catch (error) {
      errors++;
      code = error instanceof SyntaxError ? 'S' : 'R';
    }
    hash = Math.imul(hash ^ code.charCodeAt(0), 16777619) >>> 0;
  }
  return `${hash}:${trues}:${errors}`;
}

describe('JS and Python parity', () => {
  it('produces the digest recorded for the Python implementation', () => {
    expect(parityDigest()).toBe('463850601:120:276');
  });
});
