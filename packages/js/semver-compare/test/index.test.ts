// Spec (SemVer 2.0.0 precedence, no ranges). Same vectors as packages/py/semver-compare/tests/test_semver_compare.py.
//   parse(version): Version | null           { major, minor, patch, prerelease, build, version }
//   isValid(version): boolean
//   compare(a, b): -1 | 0 | 1; gt, gte, lt, lte, eq (boolean)
//   sort(versions), rsort(versions): new arrays
//   increment(version, 'major' | 'minor' | 'patch' | 'prerelease'): string
// Accepts one leading "v" and surrounding whitespace. Build metadata is ignored for precedence.
// Errors: TypeError for non-strings, RangeError for invalid versions (message contains the version).
import { describe, expect, it } from 'vitest';
import {
  compare,
  eq,
  gt,
  gte,
  increment,
  isValid,
  lt,
  lte,
  parse,
  rsort,
  sort,
} from '../src/index';

const ordered = [
  '1.0.0-alpha',
  '1.0.0-alpha.1',
  '1.0.0-alpha.beta',
  '1.0.0-beta',
  '1.0.0-beta.2',
  '1.0.0-beta.11',
  '1.0.0-rc.1',
  '1.0.0',
];

const validVectors = [
  '0.0.4',
  '1.2.3',
  '10.20.30',
  '1.1.2-prerelease+meta',
  '1.1.2+meta',
  '1.1.2+meta-valid',
  '1.0.0-alpha',
  '1.0.0-beta',
  '1.0.0-alpha.beta',
  '1.0.0-alpha.beta.1',
  '1.0.0-alpha.1',
  '1.0.0-alpha0.valid',
  '1.0.0-alpha.0valid',
  '1.0.0-alpha-a.b-c-somethinglong+build.1-aef.1-its-okay',
  '1.0.0-rc.1+build.1',
  '2.0.0-rc.1+build.123',
  '1.2.3-beta',
  '10.2.3-DEV-SNAPSHOT',
  '1.2.3-SNAPSHOT-123',
  '1.0.0',
  '2.0.0+build.1848',
  '2.0.1-alpha.1227',
  '1.0.0-alpha+beta',
  '1.2.3----RC-SNAPSHOT.12.9.1--.12+788',
  '1.2.3----R-S.12.9.1--.12+meta',
  '1.2.3----RC-SNAPSHOT.12.9.1--.12',
  '1.0.0+0.build.1-rc.10000aaa-kk-0.1',
  '99999999999999999999999.999999999999999999.99999999999999999',
  '1.0.0-0A.is.legal',
];

const invalidVectors = [
  '',
  '1',
  '1.2',
  '1.2.3-0123',
  '1.2.3-0123.0123',
  '1.1.2+.123',
  '+invalid',
  '-invalid',
  '-invalid+invalid',
  '-invalid.01',
  'alpha',
  'alpha.beta',
  'alpha.beta.1',
  'alpha.1',
  'alpha+beta',
  'alpha_beta',
  'alpha.',
  'alpha..',
  'beta',
  '1.0.0-alpha_beta',
  '-alpha.',
  '1.0.0-alpha..',
  '1.0.0-alpha..1',
  '1.0.0-alpha...1',
  '1.0.0-alpha....1',
  '1.0.0-alpha.....1',
  '1.0.0-alpha......1',
  '1.0.0-alpha.......1',
  '01.1.1',
  '1.01.1',
  '1.1.01',
  '1.2',
  '1.2.3.DEV',
  '1.2-SNAPSHOT',
  '1.2.31.2.3----RC-SNAPSHOT.12.09.1--..12+788',
  '1.2-RC-SNAPSHOT',
  '-1.0.3-gamma+b7718',
  '+justmeta',
  '9.8.7+meta+meta',
  '9.8.7-whatever+meta+meta',
  '1.0.0-a b',
  '1.0.0 beta',
  'vv1.0.0',
  'v 1.0.0',
  '1.0.0-',
  '1.0.0+',
  '１.0.0',
  '1.0.0-é',
  'V1.0.0',
  '1.0.0 x',
  ' 1.0.0',
];

describe('parse', () => {
  it('parses a full version', () => {
    expect(parse('1.2.3-beta.1+build.5')).toEqual({
      major: 1,
      minor: 2,
      patch: 3,
      prerelease: ['beta', 1],
      build: ['build', '5'],
      version: '1.2.3-beta.1+build.5',
    });
  });

  it('parses a plain version', () => {
    expect(parse('0.0.0')).toEqual({
      major: 0,
      minor: 0,
      patch: 0,
      prerelease: [],
      build: [],
      version: '0.0.0',
    });
  });

  it('keeps numeric-looking build identifiers as strings', () => {
    expect(parse('1.0.0+001.20')?.build).toEqual(['001', '20']);
  });

  it('treats 0A-style prerelease identifiers as strings', () => {
    expect(parse('1.0.0-0A.is.legal')?.prerelease).toEqual(['0A', 'is', 'legal']);
  });

  it('accepts a leading v and surrounding whitespace, and normalizes', () => {
    expect(parse('v1.2.3')?.version).toBe('1.2.3');
    expect(parse('  \t1.2.3-rc.1+b\n')?.version).toBe('1.2.3-rc.1+b');
    expect(parse(' v1.2.3 ')?.major).toBe(1);
  });

  it('returns bigint for unsafe numbers', () => {
    const v = parse('99999999999999999999999.9007199254740991.9007199254740992');
    expect(v?.major).toBe(99999999999999999999999n);
    expect(v?.minor).toBe(9007199254740991);
    expect(v?.patch).toBe(9007199254740992n);
    expect(parse('1.0.0-18446744073709551616.1')?.prerelease).toEqual([18446744073709551616n, 1]);
  });

  it('returns null for invalid input, including non-strings', () => {
    expect(parse('nope')).toBeNull();
    expect(parse(1 as unknown as string)).toBeNull();
    expect(parse(null as unknown as string)).toBeNull();
    expect(parse(undefined as unknown as string)).toBeNull();
  });
});

describe('isValid', () => {
  it.each(validVectors)('valid: %j', (v) => {
    expect(isValid(v)).toBe(true);
    expect(isValid(`v${v}`)).toBe(true);
    expect(isValid(`  ${v}\n`)).toBe(true);
  });

  it.each(invalidVectors)('invalid: %j', (v) => {
    expect(isValid(v)).toBe(false);
  });

  it('rejects non-strings', () => {
    expect(isValid(123 as unknown as string)).toBe(false);
    expect(isValid({} as unknown as string)).toBe(false);
  });
});

describe('compare', () => {
  it('follows the semver.org example ordering', () => {
    for (let i = 0; i < ordered.length - 1; i++) {
      const a = ordered[i] as string;
      const b = ordered[i + 1] as string;
      expect(compare(a, b)).toBe(-1);
      expect(compare(b, a)).toBe(1);
      expect(compare(a, a)).toBe(0);
    }
    expect(compare(ordered[0] as string, ordered[ordered.length - 1] as string)).toBe(-1);
  });

  const cases: Array<[string, string, -1 | 0 | 1]> = [
    ['1.0.0', '2.0.0', -1],
    ['2.0.0', '2.1.0', -1],
    ['2.1.0', '2.1.1', -1],
    ['1.10.0', '1.9.0', 1],
    ['1.0.0+a', '1.0.0+b', 0],
    ['1.0.0-rc.1+a', '1.0.0-rc.1', 0],
    ['v1.0.0', '1.0.0', 0],
    [' 1.0.0 ', '1.0.0', 0],
    ['1.0.0-1', '1.0.0-a', -1],
    ['1.0.0-2', '1.0.0-10', -1],
    ['1.0.0-a', '1.0.0-b', -1],
    ['1.0.0-B', '1.0.0-a', -1],
    ['1.0.0-a.1', '1.0.0-a', 1],
    ['1.0.0-a-1', '1.0.0-a.1', 1],
    ['1.0.0-0A', '1.0.0-1', 1],
    ['1.0.0-alpha', '1.0.0', -1],
    ['99999999999999999999999.0.0', '99999999999999999999998.0.0', 1],
    ['1.0.0-99999999999999999999999', '1.0.0-100000000000000000000000', -1],
    ['9007199254740993.0.0', '9007199254740992.0.0', 1],
    ['1.0.0-9007199254740993', '1.0.0-9007199254740992', 1],
  ];

  it.each(cases)('compare(%j, %j) = %j', (a, b, expected) => {
    expect(compare(a, b)).toBe(expected);
    expect(compare(b, a)).toBe(-expected || 0);
  });

  it('exposes boolean helpers', () => {
    expect(gt('1.0.1', '1.0.0')).toBe(true);
    expect(gt('1.0.0', '1.0.0')).toBe(false);
    expect(gte('1.0.0', '1.0.0')).toBe(true);
    expect(gte('0.9.0', '1.0.0')).toBe(false);
    expect(lt('1.0.0-rc.1', '1.0.0')).toBe(true);
    expect(lt('1.0.0', '1.0.0')).toBe(false);
    expect(lte('1.0.0+x', '1.0.0+y')).toBe(true);
    expect(lte('1.0.1', '1.0.0')).toBe(false);
    expect(eq('1.0.0+a', '1.0.0+b')).toBe(true);
    expect(eq('1.0.0', '1.0.1')).toBe(false);
  });

  it('throws on non-strings', () => {
    expect(() => compare(1 as unknown as string, '1.0.0')).toThrow(TypeError);
    expect(() => compare('1.0.0', null as unknown as string)).toThrow(/got null/);
    expect(() => gt(undefined as unknown as string, '1.0.0')).toThrow(TypeError);
  });

  it('throws RangeError with the bad version in the message', () => {
    expect(() => compare('1.0', '1.0.0')).toThrow(RangeError);
    expect(() => compare('1.0.0', '01.0.0')).toThrow(/"01\.0\.0"/);
    expect(() => eq('bad', '1.0.0')).toThrow(/"bad"/);
  });
});

describe('sort and rsort', () => {
  it('sorts the official example from a shuffled input', () => {
    const shuffled = [
      ordered[5],
      ordered[0],
      ordered[7],
      ordered[3],
      ordered[1],
      ordered[6],
      ordered[2],
      ordered[4],
    ] as string[];
    expect(sort(shuffled)).toEqual(ordered);
    expect(rsort(shuffled)).toEqual([...ordered].reverse());
  });

  it('returns new arrays and does not mutate the input', () => {
    const input = ['2.0.0', '1.0.0'];
    const out = sort(input);
    expect(out).not.toBe(input);
    expect(input).toEqual(['2.0.0', '1.0.0']);
    expect(rsort(input)).not.toBe(input);
  });

  it('is stable and keeps the original strings', () => {
    expect(sort(['v1.0.0+b', '1.0.0+a', '0.1.0'])).toEqual(['0.1.0', 'v1.0.0+b', '1.0.0+a']);
    expect(rsort(['1.0.0+b', '1.0.0+a'])).toEqual(['1.0.0+b', '1.0.0+a']);
  });

  it('sorts numerically, not lexically', () => {
    expect(sort(['1.10.0', '1.2.0', '1.9.0'])).toEqual(['1.2.0', '1.9.0', '1.10.0']);
  });

  it('handles empty input', () => {
    expect(sort([])).toEqual([]);
    expect(rsort([])).toEqual([]);
  });

  it('handles large input', () => {
    const input = Array.from({ length: 20_000 }, (_, i) => `1.${(i * 7919) % 20_000}.0`);
    const out = sort(input);
    expect(out[0]).toBe('1.0.0');
    expect(out[out.length - 1]).toBe('1.19999.0');
  });

  it('rejects invalid input', () => {
    expect(() => sort('1.0.0' as unknown as string[])).toThrow(TypeError);
    expect(() => rsort(null as unknown as string[])).toThrow(/got null/);
    expect(() => sort(['1.0.0', 2 as unknown as string])).toThrow(TypeError);
    expect(() => sort(['1.0.0', 'x.y.z'])).toThrow(/"x\.y\.z"/);
    expect(() => rsort(['1.0.0', 'x.y.z'])).toThrow(RangeError);
  });
});

describe('increment', () => {
  const cases: Array<[string, 'major' | 'minor' | 'patch' | 'prerelease', string]> = [
    ['1.2.3', 'major', '2.0.0'],
    ['1.2.3', 'minor', '1.3.0'],
    ['1.2.3', 'patch', '1.2.4'],
    ['1.2.3', 'prerelease', '1.2.4-0'],
    ['1.2.4-0', 'prerelease', '1.2.4-1'],
    ['1.2.4-beta', 'prerelease', '1.2.4-beta.0'],
    ['1.2.4-beta.0', 'prerelease', '1.2.4-beta.1'],
    ['1.2.4-beta.9', 'prerelease', '1.2.4-beta.10'],
    ['1.2.4-1.x', 'prerelease', '1.2.4-2.x'],
    ['1.2.4-0A', 'prerelease', '1.2.4-0A.0'],
    ['1.2.4-rc.1+build', 'prerelease', '1.2.4-rc.2'],
    ['1.0.0-beta', 'major', '1.0.0'],
    ['1.2.0-beta', 'major', '2.0.0'],
    ['1.2.0-beta', 'minor', '1.2.0'],
    ['1.2.3-beta', 'minor', '1.3.0'],
    ['1.2.3-beta', 'patch', '1.2.3'],
    ['1.2.3+build', 'patch', '1.2.4'],
    ['v1.2.3', 'minor', '1.3.0'],
    ['  1.2.3 ', 'major', '2.0.0'],
    ['99999999999999999999999.0.0', 'major', '100000000000000000000000.0.0'],
    ['1.2.3-18446744073709551615', 'prerelease', '1.2.3-18446744073709551616'],
  ];

  it.each(cases)('increment(%j, %j) = %j', (version, part, expected) => {
    expect(increment(version, part)).toBe(expected);
  });

  it('rejects invalid input', () => {
    expect(() => increment(1 as unknown as string, 'major')).toThrow(TypeError);
    expect(() => increment('1.0.0', 1 as unknown as 'major')).toThrow(TypeError);
    expect(() => increment('1.0', 'major')).toThrow(/"1\.0"/);
    expect(() => increment('1.0.0', 'premajor' as unknown as 'major')).toThrow(RangeError);
    expect(() => increment('1.0.0', 'premajor' as unknown as 'major')).toThrow(/"premajor"/);
  });
});

describe('README examples', () => {
  it('matches the documented results', () => {
    expect(parse('v1.2.3-beta.1+build.5')).toEqual({
      major: 1,
      minor: 2,
      patch: 3,
      prerelease: ['beta', 1],
      build: ['build', '5'],
      version: '1.2.3-beta.1+build.5',
    });
    expect(parse('1.2')).toBeNull();
    expect(isValid('01.0.0')).toBe(false);
    expect(compare('1.0.0-alpha', '1.0.0')).toBe(-1);
    expect(compare('1.0.0+a', '1.0.0+b')).toBe(0);
    expect(gt('1.10.0', '1.9.0')).toBe(true);
    expect(sort(['1.0.0', '1.0.0-rc.1', '0.9.0'])).toEqual(['0.9.0', '1.0.0-rc.1', '1.0.0']);
    expect(rsort(['1.0.0', '1.0.0-rc.1', '0.9.0'])).toEqual(['1.0.0', '1.0.0-rc.1', '0.9.0']);
    expect(increment('1.2.3', 'minor')).toBe('1.3.0');
    expect(increment('1.2.3', 'prerelease')).toBe('1.2.4-0');
    expect(increment('1.2.4-beta', 'prerelease')).toBe('1.2.4-beta.0');
    expect(() => compare('1.0', '1.0.0')).toThrow(RangeError);
  });
});
