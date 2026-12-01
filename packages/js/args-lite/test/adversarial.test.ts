// Adversarial tests. Time bounds are generous absolute limits (10x or more headroom).
import { describe, expect, it } from 'vitest';
import { ArgsError, type ArgsOptions, parseArgs } from '../src/index';

const BOUND_MS = 10_000;

function timed<T>(fn: () => T): T {
  const start = Date.now();
  const result = fn();
  expect(Date.now() - start).toBeLessThan(BOUND_MS);
  return result;
}

describe('hostile input', () => {
  it('handles 100k arguments', () => {
    const argv: string[] = [];
    for (let i = 0; i < 100_000; i++) argv.push(i % 3 === 0 ? `--k${i % 50}=${i}` : `p${i}`);
    const r = timed(() => parseArgs(argv));
    expect(r.positionals.length).toBe(100_000 - 33_334);
  });

  it('handles 100k array appends and 100k-character values', () => {
    const argv: string[] = [];
    for (let i = 0; i < 100_000; i++) argv.push('--inc', 'v');
    const r = timed(() => parseArgs(argv, { array: ['inc'] }));
    expect((r.flags.inc as string[]).length).toBe(100_000);
    const big = 'x'.repeat(200_000);
    const r2 = timed(() => parseArgs([`--out=${big}`, '--', big], { string: ['out'] }));
    expect((r2.flags.out as string).length).toBe(200_000);
    expect(r2.rest[0]?.length).toBe(200_000);
  });

  it('rejects very long invalid names in linear time', () => {
    const name = `${'a-'.repeat(100_000)}!`;
    expect(() => timed(() => parseArgs([`--${name}`]))).toThrow(ArgsError);
    expect(() => timed(() => parseArgs([`-${'a'.repeat(100_000)}1`]))).toThrow(ArgsError);
    expect(() => timed(() => parseArgs([`--${'-'.repeat(100_000)}`]))).toThrow(ArgsError);
  });

  it('handles very long short clusters and many equals signs', () => {
    const r = timed(() => parseArgs([`-${'a'.repeat(100_000)}`]));
    expect(r.flags.a).toBe(true);
    const r2 = timed(() => parseArgs([`--k=${'='.repeat(100_000)}`]));
    expect((r2.flags.k as string).length).toBe(100_000);
  });

  it('handles a long no- chain', () => {
    const r = timed(() => parseArgs([`--${'no-'.repeat(30_000)}x`]));
    expect(Object.keys(r.flags).length).toBe(1);
  });
});

describe('prototype safety', () => {
  it('treats prototype-like names as ordinary keys', () => {
    const argv = [
      '--constructor=1',
      '--prototype',
      '--toString=x',
      '--valueOf',
      '--hasOwnProperty=2',
    ];
    const r = parseArgs(argv, { alias: { c: 'constructor' } });
    expect(Object.getPrototypeOf(r.flags)).toBeNull();
    expect(Object.keys(r.flags).sort()).toEqual([
      'constructor',
      'hasOwnProperty',
      'prototype',
      'toString',
      'valueOf',
    ]);
    expect(Object.getPrototypeOf({})).toBe(Object.prototype);
  });

  it('rejects __proto__ in every position', () => {
    expect(() => parseArgs(['--__proto__=x'])).toThrow(ArgsError);
    expect(() => parseArgs(['--__proto__'])).toThrow(ArgsError);
    expect(() => parseArgs([], { boolean: ['__proto__'] })).toThrow(RangeError);
    expect(() => parseArgs([], { alias: JSON.parse('{"__proto__":"a"}') })).toThrow(RangeError);
    expect(() => parseArgs([], { alias: { a: '__proto__' } })).toThrow(RangeError);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it('declares and aliases prototype-like names safely', () => {
    const o: ArgsOptions = {
      string: ['constructor'],
      array: ['toString'],
      alias: { c: 'constructor' },
    };
    const r = parseArgs(['-c', 'v', '--toString', 'a'], o);
    expect(r.flags.constructor).toBe('v');
    expect(r.flags.toString).toEqual(['a']);
    expect(parseArgs([], { array: ['constructor'] }).flags.constructor).toEqual([]);
  });

  it('ignores inherited alias entries', () => {
    const alias = Object.create({ v: 'verbose' }) as Record<string, string>;
    const r = parseArgs(['-v'], { alias });
    expect({ ...r.flags }).toEqual({ v: true });
  });
});

describe('number parity', () => {
  it('keeps numeric-looking values as strings', () => {
    const big = '9007199254740993';
    const r = parseArgs([`--n=${big}`, '--m', '1e999', '-5', '--x=NaN'], { string: ['m'] });
    expect(r.flags.n).toBe(big);
    expect(r.flags.m).toBe('1e999');
    expect(r.flags.x).toBe('NaN');
    expect(r.positionals).toEqual(['-5']);
  });
});

// Deterministic fuzz. The same generator, serializer and hash exist in the Python test and must
// give the same digest, proving identical behaviour on 3000 pseudo-random inputs.
const TOKENS = [
  '-',
  '--',
  '-a',
  '-b',
  '-ab',
  '-c',
  '-cv',
  '-v',
  '-o',
  '-ofile',
  '-o=x',
  '-5',
  '-1.5',
  '-é',
  '-a1',
  '--a',
  '--b=true',
  '--b=false',
  '--b=maybe',
  '--c',
  '--c=1',
  '--out',
  '--out=',
  '--out=a=b',
  '--inc',
  '--inc=x,y',
  '--no-a',
  '--no-out',
  '--no-',
  '--no-zz',
  '--x',
  '--x=1',
  '--verbose',
  '--=x',
  '---x',
  '--_x',
  '--A',
  '--a b',
  'p',
  'q',
  '',
  'x y',
  'ñ',
  '=',
  '--constructor',
  '--toString=1',
  '-vq',
  '-qo',
];

const FUZZ_OPTIONS: ArgsOptions[] = [
  {},
  {
    boolean: ['a', 'b', 'verbose'],
    string: ['out', 'o'],
    array: ['inc', 'c'],
    alias: { v: 'verbose' },
  },
  {
    strict: true,
    boolean: ['a', 'b', 'verbose'],
    string: ['out'],
    array: ['inc'],
    alias: { v: 'verbose', c: 'inc', o: 'out' },
  },
  { stopAtFirstPositional: true, boolean: ['a'], default: { a: true, zz: 'd', inc: ['k'] } },
];

function show(v: string | boolean | string[]): string {
  if (Array.isArray(v)) return `[${v.join('\u001f')}]`;
  return typeof v === 'boolean' ? `b${v}` : `s${v}`;
}

function serialize(argv: string[], options: ArgsOptions): string {
  try {
    const r = parseArgs(argv, options);
    const parts = Object.keys(r.flags)
      .sort()
      .map((k) => `${k}=${show(r.flags[k] as string | boolean | string[])}`);
    return `F${parts.join('\u001e')}|P${r.positionals.join('\u001f')}|R${r.rest.join('\u001f')}`;
  } catch (e) {
    return `E${(e as Error).name}:${(e as Error).message}`;
  }
}

function fnv(text: string, hash: number): number {
  let h = hash;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h;
}

describe('JS/Python parity', () => {
  it('matches the shared fuzz digest', () => {
    let state = 12345;
    const next = (m: number): number => {
      state = (Math.imul(state, 1103515245) + 12345) & 0x7fffffff;
      return (state >>> 8) % m;
    };
    let hash = 2166136261;
    let errors = 0;
    for (let n = 0; n < 3000; n++) {
      const len = next(7);
      const argv: string[] = [];
      for (let k = 0; k < len; k++) argv.push(TOKENS[next(TOKENS.length)] as string);
      const out = serialize(argv, FUZZ_OPTIONS[next(FUZZ_OPTIONS.length)] as ArgsOptions);
      if (out.startsWith('E')) errors++;
      hash = fnv(`${out}\n`, hash);
    }
    expect(errors).toBeGreaterThan(100);
    expect(hash).toBe(1666107315);
  });
});
