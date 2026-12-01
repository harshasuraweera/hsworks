// Adversarial tests for semver-compare. Parity vectors are mirrored in
// packages/py/semver-compare/tests/test_adversarial.py and must stay identical.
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

// biome-ignore lint/suspicious/noExplicitAny: deliberately invalid arguments
type Loose = any;

// [input, [major, minor, patch, prerelease, build, version] or null, increment major, minor,
// patch, prerelease]. Numbers above Number.MAX_SAFE_INTEGER are written as 'big:<digits>'.
// Errors are normalised to 'ERR_TYPE' (TypeError) or 'ERR_VALUE' (RangeError).
const VECTORS: [string, unknown, unknown, unknown, unknown, unknown][] = [
  [
    'v1.2.3-beta.1+build.5',
    [1, 2, 3, ['beta', 1], ['build', '5'], '1.2.3-beta.1+build.5'],
    '2.0.0',
    '1.3.0',
    '1.2.3',
    '1.2.3-beta.2',
  ],
  ['1.2', null, 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE'],
  ['01.0.0', null, 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE'],
  ['1.0.0', [1, 0, 0, [], [], '1.0.0'], '2.0.0', '1.1.0', '1.0.1', '1.0.1-0'],
  ['1.0.0-0', [1, 0, 0, [0], [], '1.0.0-0'], '1.0.0', '1.0.0', '1.0.0', '1.0.0-1'],
  ['1.0.0-00', null, 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE'],
  ['1.0.0-01', null, 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE'],
  ['1.0.0-0a', [1, 0, 0, ['0a'], [], '1.0.0-0a'], '1.0.0', '1.0.0', '1.0.0', '1.0.0-0a.0'],
  ['1.0.0-a-', [1, 0, 0, ['a-'], [], '1.0.0-a-'], '1.0.0', '1.0.0', '1.0.0', '1.0.0-a-.0'],
  ['1.0.0--', [1, 0, 0, ['-'], [], '1.0.0--'], '1.0.0', '1.0.0', '1.0.0', '1.0.0--.0'],
  ['1.0.0-', null, 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE'],
  ['1.0.0-.', null, 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE'],
  ['1.0.0-a.', null, 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE'],
  ['1.0.0-.a', null, 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE'],
  ['1.0.0+', null, 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE'],
  ['1.0.0+.', null, 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE'],
  ['1.0.0+001', [1, 0, 0, [], ['001'], '1.0.0+001'], '2.0.0', '1.1.0', '1.0.1', '1.0.1-0'],
  ['1.0.0+a..b', null, 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE'],
  ['1.0.0-a+b+c', null, 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE'],
  ['1.0.0 -a', null, 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE'],
  ['V1.0.0', null, 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE'],
  ['vv1.0.0', null, 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE'],
  ['v 1.0.0', null, 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE'],
  [' v1.0.0', [1, 0, 0, [], [], '1.0.0'], '2.0.0', '1.1.0', '1.0.1', '1.0.1-0'],
  [' 1.0.0 ', [1, 0, 0, [], [], '1.0.0'], '2.0.0', '1.1.0', '1.0.1', '1.0.1-0'],
  ['\t1.0.0\n', [1, 0, 0, [], [], '1.0.0'], '2.0.0', '1.1.0', '1.0.1', '1.0.1-0'],
  [' 1.0.0', null, 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE'],
  ['1.0.0 ', null, 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE'],
  ['1.0.0\n\n', [1, 0, 0, [], [], '1.0.0'], '2.0.0', '1.1.0', '1.0.1', '1.0.1-0'],
  ['1.0.0\u0000', null, 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE'],
  ['1.0.0١', null, 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE'],
  ['١.0.0', null, 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE'],
  ['1.0.0-é', null, 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE'],
  ['1.0.0+é', null, 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE'],
  ['1.0.0-😀', null, 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE'],
  ['1.0.0-ａ', null, 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE'],
  ['=1.0.0', null, 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE'],
  ['^1.0.0', null, 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE'],
  ['1.0.0.0', null, 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE'],
  ['1', null, 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE'],
  ['1.x', null, 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE'],
  [
    '1.0.0-alpha.1.2.3.4',
    [1, 0, 0, ['alpha', 1, 2, 3, 4], [], '1.0.0-alpha.1.2.3.4'],
    '1.0.0',
    '1.0.0',
    '1.0.0',
    '1.0.0-alpha.1.2.3.5',
  ],
  ['0.0.0', [0, 0, 0, [], [], '0.0.0'], '1.0.0', '0.1.0', '0.0.1', '0.0.1-0'],
  ['0.0.1', [0, 0, 1, [], [], '0.0.1'], '1.0.0', '0.1.0', '0.0.2', '0.0.2-0'],
  [
    '99999999999999999999.0.0',
    ['big:99999999999999999999', 0, 0, [], [], '99999999999999999999.0.0'],
    '100000000000000000000.0.0',
    '99999999999999999999.1.0',
    '99999999999999999999.0.1',
    '99999999999999999999.0.1-0',
  ],
  [
    '9007199254740991.0.0',
    [9007199254740991, 0, 0, [], [], '9007199254740991.0.0'],
    '9007199254740992.0.0',
    '9007199254740991.1.0',
    '9007199254740991.0.1',
    '9007199254740991.0.1-0',
  ],
  [
    '9007199254740992.0.0',
    ['big:9007199254740992', 0, 0, [], [], '9007199254740992.0.0'],
    '9007199254740993.0.0',
    '9007199254740992.1.0',
    '9007199254740992.0.1',
    '9007199254740992.0.1-0',
  ],
  [
    '1.0.0-9007199254740993',
    [1, 0, 0, ['big:9007199254740993'], [], '1.0.0-9007199254740993'],
    '1.0.0',
    '1.0.0',
    '1.0.0',
    '1.0.0-9007199254740994',
  ],
  [
    '1.0.0-9007199254740993a',
    [1, 0, 0, ['9007199254740993a'], [], '1.0.0-9007199254740993a'],
    '1.0.0',
    '1.0.0',
    '1.0.0',
    '1.0.0-9007199254740993a.0',
  ],
  [
    '1.0.0+9007199254740993',
    [1, 0, 0, [], ['9007199254740993'], '1.0.0+9007199254740993'],
    '2.0.0',
    '1.1.0',
    '1.0.1',
    '1.0.1-0',
  ],
  ['', null, 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE'],
  [' ', null, 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE'],
  ['v', null, 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE'],
  [
    '1.2.3-alpha.beta',
    [1, 2, 3, ['alpha', 'beta'], [], '1.2.3-alpha.beta'],
    '2.0.0',
    '1.3.0',
    '1.2.3',
    '1.2.3-alpha.beta.0',
  ],
  ['1.2.3-rc.1', [1, 2, 3, ['rc', 1], [], '1.2.3-rc.1'], '2.0.0', '1.3.0', '1.2.3', '1.2.3-rc.2'],
  ['1.2.3-rc.9', [1, 2, 3, ['rc', 9], [], '1.2.3-rc.9'], '2.0.0', '1.3.0', '1.2.3', '1.2.3-rc.10'],
  [
    '1.2.3-x.9.y',
    [1, 2, 3, ['x', 9, 'y'], [], '1.2.3-x.9.y'],
    '2.0.0',
    '1.3.0',
    '1.2.3',
    '1.2.3-x.10.y',
  ],
  ['1.2.3-9', [1, 2, 3, [9], [], '1.2.3-9'], '2.0.0', '1.3.0', '1.2.3', '1.2.3-10'],
  ['2.0.0-rc.1', [2, 0, 0, ['rc', 1], [], '2.0.0-rc.1'], '2.0.0', '2.0.0', '2.0.0', '2.0.0-rc.2'],
  ['1.0.0-beta', [1, 0, 0, ['beta'], [], '1.0.0-beta'], '1.0.0', '1.0.0', '1.0.0', '1.0.0-beta.0'],
  ['1.2.0-beta', [1, 2, 0, ['beta'], [], '1.2.0-beta'], '2.0.0', '1.2.0', '1.2.0', '1.2.0-beta.0'],
  ['1.2.3-beta', [1, 2, 3, ['beta'], [], '1.2.3-beta'], '2.0.0', '1.3.0', '1.2.3', '1.2.3-beta.0'],
  ['1.2.3+b', [1, 2, 3, [], ['b'], '1.2.3+b'], '2.0.0', '1.3.0', '1.2.4', '1.2.4-0'],
  [
    '9007199254740991.9007199254740991.9007199254740991',
    [
      9007199254740991,
      9007199254740991,
      9007199254740991,
      [],
      [],
      '9007199254740991.9007199254740991.9007199254740991',
    ],
    '9007199254740992.0.0',
    '9007199254740991.9007199254740992.0',
    '9007199254740991.9007199254740991.9007199254740992',
    '9007199254740991.9007199254740991.9007199254740992-0',
  ],
  [
    '1.1.9999999999999999999999',
    [1, 1, 'big:9999999999999999999999', [], [], '1.1.9999999999999999999999'],
    '2.0.0',
    '1.2.0',
    '1.1.10000000000000000000000',
    '1.1.10000000000000000000000-0',
  ],
  [
    '1.99999999999999999999.0',
    [1, 'big:99999999999999999999', 0, [], [], '1.99999999999999999999.0'],
    '2.0.0',
    '1.100000000000000000000.0',
    '1.99999999999999999999.1',
    '1.99999999999999999999.1-0',
  ],
  [
    '1.2.3-99999999999999999999',
    [1, 2, 3, ['big:99999999999999999999'], [], '1.2.3-99999999999999999999'],
    '2.0.0',
    '1.3.0',
    '1.2.3',
    '1.2.3-100000000000000000000',
  ],
  ['1.2.3-x-1', [1, 2, 3, ['x-1'], [], '1.2.3-x-1'], '2.0.0', '1.3.0', '1.2.3', '1.2.3-x-1.0'],
  ['1.2.3-0a', [1, 2, 3, ['0a'], [], '1.2.3-0a'], '2.0.0', '1.3.0', '1.2.3', '1.2.3-0a.0'],
  [
    '1.2.3-9.alpha',
    [1, 2, 3, [9, 'alpha'], [], '1.2.3-9.alpha'],
    '2.0.0',
    '1.3.0',
    '1.2.3',
    '1.2.3-10.alpha',
  ],
  [
    '1.2.3-a.1.b',
    [1, 2, 3, ['a', 1, 'b'], [], '1.2.3-a.1.b'],
    '2.0.0',
    '1.3.0',
    '1.2.3',
    '1.2.3-a.2.b',
  ],
];

// [a, b, compare(a, b), compare(b, a)]
const COMPARE_VECTORS: [string, string, unknown, unknown][] = [
  ['1.0.0-alpha', '1.0.0-alpha.1', -1, 1],
  ['1.0.0-alpha.1', '1.0.0-alpha.beta', -1, 1],
  ['1.0.0-alpha.beta', '1.0.0-beta', -1, 1],
  ['1.0.0-beta', '1.0.0-beta.2', -1, 1],
  ['1.0.0-beta.2', '1.0.0-beta.11', -1, 1],
  ['1.0.0-beta.11', '1.0.0-rc.1', -1, 1],
  ['1.0.0-rc.1', '1.0.0', -1, 1],
  ['1.0.0-1', '1.0.0-a', -1, 1],
  ['1.0.0-a', '1.0.0-B', 1, -1],
  ['1.0.0-B', '1.0.0-a', -1, 1],
  ['1.0.0-a-', '1.0.0-a', 1, -1],
  ['1.0.0-a', '1.0.0-a-b', -1, 1],
  ['1.0.0-0', '1.0.0-00x', -1, 1],
  ['1.0.0-9', '1.0.0-10', -1, 1],
  ['1.0.0-9007199254740993', '1.0.0-9007199254740992', 1, -1],
  ['99999999999999999999.0.0', '99999999999999999998.0.0', 1, -1],
  ['1.0.0+a', '1.0.0+b', 0, 0],
  ['1.0.0', 'v1.0.0', 0, 0],
  ['1.0.0', ' 1.0.0 ', 0, 0],
  ['1.0.0-x.1', '1.0.0-x.1.0', -1, 1],
  ['1.0.0-x', '1.0.0-X', 1, -1],
  ['2.0.0', '1.9.9', 1, -1],
  ['1.10.0', '1.9.0', 1, -1],
  ['1.0.10', '1.0.9', 1, -1],
  ['0.0.0', '0.0.0-0', 1, -1],
  ['1.0.0-0', '1.0.0--', -1, 1],
  ['1.0.0-0', '1.0.0-0a', -1, 1],
  ['1.0.0-1a', '1.0.0-1b', -1, 1],
  ['1.0.0-a.b.c', '1.0.0-a.b.c', 0, 0],
  ['1.0.0-1.2.3', '1.0.0-1.2.3.0', -1, 1],
  ['1.0.0-alpha', '1.0.0', -1, 1],
  ['1.0.0', '1.0.0-alpha', 1, -1],
  ['1.0', '1.0.0', 'ERR_VALUE', 'ERR_VALUE'],
  ['1.0.0', 'x', 'ERR_VALUE', 'ERR_VALUE'],
  ['0.0.0', '0.0.0', 0, 0],
  ['1.0.0-9007199254740993', '1.0.0-9007199254740993a', -1, 1],
  ['1.0.0-9007199254740992', '1.0.0-9007199254740993', -1, 1],
  ['9007199254740992.0.0', '9007199254740991.0.0', 1, -1],
  ['1.0.0-A', '1.0.0-a', -1, 1],
  ['1.0.0-a1', '1.0.0-a10', -1, 1],
  ['1.0.0-a1', '1.0.0-a2', -1, 1],
];

const big = (n: unknown): unknown => (typeof n === 'bigint' ? `big:${n}` : n);

function attempt(fn: () => unknown): unknown {
  try {
    return fn();
  } catch (e) {
    return e instanceof TypeError ? 'ERR_TYPE' : 'ERR_VALUE';
  }
}

function time(fn: () => unknown): number {
  const t = performance.now();
  fn();
  return performance.now() - t;
}

// The valid and invalid lists published with the semver.org regular expression.
const VALID = [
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
  '2.0.0',
  '1.1.7',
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
const INVALID = [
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
  '1.2.3.DEV',
  '1.2-SNAPSHOT',
  '1.2.31.2.3----RC-SNAPSHOT.12.09.1--..12+788',
  '1.2-RC-SNAPSHOT',
  '-1.0.3-gamma+b7718',
  '+justmeta',
  '9.8.7+meta+meta',
  '9.8.7-whatever+meta+meta',
  '99999999999999999999999.999999999999999999.99999999999999999----RC-SNAPSHOT.12.09.1--------------------------------..12',
];

describe('README examples', () => {
  it('produces the documented output', () => {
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
    expect(() => compare('1.0', '1.0.0')).toThrow('Invalid semantic version: "1.0"');
  });

  it('documents the other helpers and release rules', () => {
    expect(eq('1.0.0+a', '1.0.0+b')).toBe(true);
    expect(lt('1.0.0-alpha', '1.0.0')).toBe(true);
    expect(gte('1.0.0', '1.0.0')).toBe(true);
    expect(lte('1.0.0', '1.0.0-1')).toBe(false);
    expect(increment('1.0.0-beta', 'major')).toBe('1.0.0');
    expect(increment('1.2.0-beta', 'minor')).toBe('1.2.0');
    expect(increment('1.2.3-beta', 'patch')).toBe('1.2.3');
    expect(increment('1.2.4-0', 'prerelease')).toBe('1.2.4-1');
    expect(increment('v1.2.3+build', 'patch')).toBe('1.2.4');
    expect(sort(['1.0.0+b', 'v1.0.0', '1.0.0+a'])).toEqual(['1.0.0+b', 'v1.0.0', '1.0.0+a']);
    expect(rsort(['1.0.0+b', 'v1.0.0', '1.0.0+a'])).toEqual(['1.0.0+b', 'v1.0.0', '1.0.0+a']);
  });
});

describe('semver.org corner cases', () => {
  it('accepts every valid example and rejects every invalid one', () => {
    for (const v of VALID) expect(isValid(v), v).toBe(true);
    for (const v of INVALID) expect(isValid(v), v).toBe(false);
  });

  it('orders the precedence example chain from the specification', () => {
    const chain = [
      '1.0.0-alpha',
      '1.0.0-alpha.1',
      '1.0.0-alpha.beta',
      '1.0.0-beta',
      '1.0.0-beta.2',
      '1.0.0-beta.11',
      '1.0.0-rc.1',
      '1.0.0',
      '2.0.0',
      '2.1.0',
      '2.1.1',
    ];
    for (let i = 0; i < chain.length; i++) {
      for (let j = 0; j < chain.length; j++) {
        expect(compare(chain[i] as string, chain[j] as string), `${chain[i]} ${chain[j]}`).toBe(
          Math.sign(i - j),
        );
      }
    }
    let seed = 7;
    const shuffled = chain.slice();
    for (let i = shuffled.length - 1; i > 0; i--) {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      const j = seed % (i + 1);
      [shuffled[i], shuffled[j]] = [shuffled[j] as string, shuffled[i] as string];
    }
    expect(sort(shuffled)).toEqual(chain);
    expect(rsort(shuffled)).toEqual(chain.slice().reverse());
  });

  it('applies the identifier rules', () => {
    expect(compare('1.0.0-1', '1.0.0-a')).toBe(-1);
    expect(compare('1.0.0-9', '1.0.0-10')).toBe(-1);
    expect(compare('1.0.0-a', '1.0.0-B')).toBe(1);
    expect(compare('1.0.0-A', '1.0.0-a')).toBe(-1);
    expect(compare('1.0.0-a1', '1.0.0-a10')).toBe(-1);
    expect(compare('1.0.0-0', '1.0.0--')).toBe(-1);
    expect(compare('1.0.0-0', '1.0.0-0a')).toBe(-1);
    expect(compare('1.0.0-x.1', '1.0.0-x.1.0')).toBe(-1);
    expect(compare('1.0.0-a-', '1.0.0-a')).toBe(1);
    expect(compare('0.0.0', '0.0.0-0')).toBe(1);
  });

  it('never lets build metadata change precedence', () => {
    expect(compare('1.0.0+a', '1.0.0+b')).toBe(0);
    expect(compare('1.0.0-a+z', '1.0.0-a+a')).toBe(0);
    expect(compare('1.0.0+001', '1.0.0')).toBe(0);
    expect(parse('1.0.0+001')?.build).toEqual(['001']);
    expect(parse('1.0.0-0+0')?.prerelease).toEqual([0]);
  });

  it('accepts a leading v and surrounding ASCII whitespace only', () => {
    for (const ws of [' ', '\t', '\n', '\r', '\f', '\v']) {
      expect(parse(`${ws}v1.2.3${ws}`)?.version).toBe('1.2.3');
    }
    for (const v of [
      'V1.0.0',
      'vv1.0.0',
      'v 1.0.0',
      'v\n1.0.0',
      '1.0.0\n+b',
      '1.0.0 -a',
      ' 1.0.0',
      '1.0.0 ',
      '\u00851.0.0',
      '﻿1.0.0',
      '1.0.0\u0000',
      '1\n.0.0',
    ]) {
      expect(isValid(v), JSON.stringify(v)).toBe(false);
    }
  });
});

describe('Unicode', () => {
  it('rejects non-ASCII digits, letters and symbols everywhere', () => {
    for (const v of [
      '١.0.0',
      '1.١.0',
      '1.0.١',
      '1.0.0-١',
      '1.0.0+١',
      '１.0.0',
      '1.0.0-é',
      '1.0.0+é',
      '1.0.0-😀',
      '1.0.0+😀',
      '1.0.0-ａ',
      '1.0.0-é',
      '1.0.0-שלום',
      '1.0.0-‏',
      '😀',
    ]) {
      expect(isValid(v), JSON.stringify(v)).toBe(false);
      expect(() => compare(v, '1.0.0')).toThrow(RangeError);
      expect(() => increment(v, 'patch')).toThrow(RangeError);
    }
  });

  it('puts the offending version in the error message', () => {
    expect(() => compare('1.0.0-é', '1.0.0')).toThrow('Invalid semantic version: "1.0.0-é"');
    expect(() => compare('1.0\n"x', '1.0.0')).toThrow('Invalid semantic version: "1.0\\n\\"x"');
  });
});

describe('wrong types', () => {
  const bad: unknown[] = [
    null,
    undefined,
    1,
    true,
    {},
    [],
    ['1.0.0'],
    Symbol('v'),
    1n,
    new String('1.0.0'),
  ];

  it('parse and isValid never throw', () => {
    for (const v of bad) {
      expect(parse(v as Loose)).toBeNull();
      expect(isValid(v as Loose)).toBe(false);
    }
  });

  it('comparison helpers and increment throw TypeError for non-strings', () => {
    for (const v of bad) {
      for (const fn of [compare, gt, gte, lt, lte, eq]) {
        expect(() => fn(v as Loose, '1.0.0')).toThrow(TypeError);
        expect(() => fn('1.0.0', v as Loose)).toThrow(TypeError);
      }
      expect(() => increment(v as Loose, 'major')).toThrow(TypeError);
    }
  });

  it('increment rejects bad parts', () => {
    for (const p of [null, undefined, 1, true, {}, ['major']]) {
      expect(() => increment('1.0.0', p as Loose)).toThrow(TypeError);
    }
    for (const p of ['', 'MAJOR', 'premajor', 'constructor', '__proto__', ' major', 'major ']) {
      expect(() => increment('1.0.0', p as Loose)).toThrow(RangeError);
    }
  });

  it('sort and rsort validate the array and its entries', () => {
    for (const v of ['1.0.0', null, undefined, 5, {}, new Set(['1.0.0'])]) {
      expect(() => sort(v as Loose)).toThrow(TypeError);
      expect(() => rsort(v as Loose)).toThrow(TypeError);
    }
    expect(() => sort(['1.0.0', 1] as Loose)).toThrow(TypeError);
    expect(() => sort(['1.0.0', null] as Loose)).toThrow(TypeError);
    expect(() => sort(['1.0.0', 'x'])).toThrow(RangeError);
    expect(sort([])).toEqual([]);
    expect(sort(['1.0.0'])).toEqual(['1.0.0']);
  });

  it('does not modify the input array', () => {
    const input = ['2.0.0', '1.0.0'];
    sort(input);
    rsort(input);
    expect(input).toEqual(['2.0.0', '1.0.0']);
  });

  it('rejects a sparse array', () => {
    const sparse: unknown[] = [];
    sparse[2] = '1.0.0';
    expect(() => sort(sparse as Loose)).toThrow(TypeError);
  });
});

describe('very large numbers', () => {
  it('compares and bumps numbers of any size', () => {
    const huge = '9'.repeat(5000);
    expect(compare(`${huge}.0.0`, `${huge.slice(1)}.0.0`)).toBe(1);
    expect(compare(`1.${huge}.0`, `1.${huge}.1`)).toBe(-1);
    expect(compare(`1.0.0-${huge}`, `1.0.0-${huge}0`)).toBe(-1);
    expect(compare(`1.0.0-${huge}`, '1.0.0-a')).toBe(-1);
    expect(increment(`${huge}.0.0`, 'major')).toBe(`1${'0'.repeat(5000)}.0.0`);
    expect(increment(`1.0.${huge}`, 'patch')).toBe(`1.0.1${'0'.repeat(5000)}`);
    expect(increment(`1.2.3-${huge}`, 'prerelease')).toBe(`1.2.3-1${'0'.repeat(5000)}`);
  });

  it('returns bigint above Number.MAX_SAFE_INTEGER and number at it', () => {
    const at = parse('9007199254740991.0.0');
    const above = parse('9007199254740992.0.0');
    expect(at?.major).toBe(9007199254740991);
    expect(above?.major).toBe(9007199254740992n);
    expect(parse('1.0.0-9007199254740993')?.prerelease).toEqual([9007199254740993n]);
    expect(parse('1.0.0-9007199254740993a')?.prerelease).toEqual(['9007199254740993a']);
    expect(compare('1.0.0-9007199254740993', '1.0.0-9007199254740992')).toBe(1);
  });

  it('parses a million-digit number', () => {
    const v = parse(`${'1'.repeat(1_000_000)}.0.0`);
    expect(typeof v?.major).toBe('bigint');
    expect(compare(`${'1'.repeat(1_000_000)}.0.0`, `${'1'.repeat(999_999)}.0.0`)).toBe(1);
  });
});

describe('very large and hostile inputs', () => {
  it('parses a million identifiers and a million characters of padding', () => {
    expect(parse(`1.0.0-${'a.'.repeat(1_000_000)}a`)?.prerelease).toHaveLength(1_000_001);
    expect(parse(`1.0.0+${'a.'.repeat(1_000_000)}a`)?.build).toHaveLength(1_000_001);
    expect(parse(`${' '.repeat(1_000_000)}1.0.0${'\n'.repeat(1_000_000)}`)?.version).toBe('1.0.0');
  });

  it('rejects long near-miss strings quickly', () => {
    const near = [
      `1.0.0-${'a'.repeat(1_000_000)}!`,
      `1.0.0-${'1.'.repeat(500_000)}!`,
      `1.0.0-${'0.'.repeat(500_000)}!`,
      `1.0.0-${'1a.'.repeat(300_000)}!`,
      `1.0.0-${'-'.repeat(1_000_000)}!`,
      `1.0.0-${'1'.repeat(1_000_000)}!`,
    ];
    for (const v of near) expect(time(() => isValid(v))).toBeLessThan(2000);
    for (const v of near) expect(isValid(v)).toBe(false);
  });

  it('sorts 100,000 versions', () => {
    const versions = Array.from({ length: 100_000 }, (_, i) => `1.${(i * 7919) % 100_003}.0`);
    const out = sort(versions);
    expect(out).toHaveLength(100_000);
    for (let i = 1; i < out.length; i += 997) {
      expect(compare(out[i - 1] as string, out[i] as string)).toBeLessThanOrEqual(0);
    }
  });
});

describe('properties', () => {
  const POOL = [...VALID, ...VECTORS.map((v) => v[0]).filter(isValid)];

  it('compare is antisymmetric, reflexive and agrees with the helpers', () => {
    for (const a of POOL) {
      expect(compare(a, a)).toBe(0);
      for (const b of POOL) {
        const c = compare(a, b);
        expect(compare(b, a) + c).toBe(0);
        expect(gt(a, b)).toBe(c > 0);
        expect(gte(a, b)).toBe(c >= 0);
        expect(lt(a, b)).toBe(c < 0);
        expect(lte(a, b)).toBe(c <= 0);
        expect(eq(a, b)).toBe(c === 0);
      }
    }
  });

  it('sort output is ordered and rsort is its stable mirror', () => {
    const asc = sort(POOL);
    for (let i = 1; i < asc.length; i++) {
      expect(compare(asc[i - 1] as string, asc[i] as string)).toBeLessThanOrEqual(0);
    }
    const desc = rsort(POOL);
    for (let i = 1; i < desc.length; i++) {
      expect(compare(desc[i - 1] as string, desc[i] as string)).toBeGreaterThanOrEqual(0);
    }
    expect([...desc].sort()).toEqual([...asc].sort());
  });

  it('increment returns a valid, strictly higher, build-free version', () => {
    for (const v of POOL) {
      for (const part of ['major', 'minor', 'patch', 'prerelease'] as const) {
        const next = increment(v, part);
        expect(isValid(next), `${v} ${part} -> ${next}`).toBe(true);
        expect(next.includes('+')).toBe(false);
        expect(compare(next, v), `${v} ${part} -> ${next}`).toBe(1);
      }
    }
  });
});

describe('cross-language parity vectors', () => {
  it('matches the expected parse and increment outputs shared with Python', () => {
    for (const [input, parsed, major, minor, patch, pre] of VECTORS) {
      const p = parse(input);
      const got =
        p === null
          ? null
          : [big(p.major), big(p.minor), big(p.patch), p.prerelease.map(big), p.build, p.version];
      expect(got, JSON.stringify(input)).toEqual(parsed);
      expect(
        attempt(() => increment(input, 'major')),
        JSON.stringify(input),
      ).toEqual(major);
      expect(
        attempt(() => increment(input, 'minor')),
        JSON.stringify(input),
      ).toEqual(minor);
      expect(
        attempt(() => increment(input, 'patch')),
        JSON.stringify(input),
      ).toEqual(patch);
      expect(
        attempt(() => increment(input, 'prerelease')),
        JSON.stringify(input),
      ).toEqual(pre);
    }
  });

  it('matches the expected compare outputs shared with Python', () => {
    for (const [a, b, ab, ba] of COMPARE_VECTORS) {
      expect(
        attempt(() => compare(a, b)),
        `${a} ${b}`,
      ).toEqual(ab);
      expect(
        attempt(() => compare(b, a)),
        `${b} ${a}`,
      ).toEqual(ba);
    }
  });
});
