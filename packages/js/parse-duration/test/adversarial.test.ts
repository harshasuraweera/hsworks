// Adversarial tests for parse-duration. Parity vectors are mirrored in
// packages/py/parse-duration/tests/test_adversarial.py and must stay identical.
import { describe, expect, it } from 'vitest';
import { humanizeDuration } from '../../humanize-duration/src/index';
import { type DurationUnit, parseDuration } from '../src/index';

// biome-ignore lint/suspicious/noExplicitAny: deliberately invalid arguments
type Loose = any;

// [input, result in ms, result in h, result in mo]; errors are normalised to 'ERR_TYPE'
// (TypeError) or 'ERR_VALUE' (SyntaxError or RangeError).
const VECTORS: [string, unknown, unknown, unknown][] = [
  ['1h30m', 5400000, 1.5, 0.0020833333333333333],
  ['1h 30m', 5400000, 1.5, 0.0020833333333333333],
  ['3 hours, 15 minutes', 11700000, 3.25, 0.0045138888888888885],
  ['1h,30m', 5400000, 1.5, 0.0020833333333333333],
  ['1h ,30m', 5400000, 1.5, 0.0020833333333333333],
  ['PT1H30M', 5400000, 1.5, 0.0020833333333333333],
  ['-5m', -300000, -0.08333333333333333, -0.00011574074074074075],
  ['+5m', 300000, 0.08333333333333333, 0.00011574074074074075],
  ['- 5m', -300000, -0.08333333333333333, -0.00011574074074074075],
  ['1y 2mo', 36720000000, 10200, 14.166666666666666],
  ['1y2mo3w4d5h6m7s8ms', 38898367008, 10805.101946666668, 15.007086037037038],
  ['500', 500, 0.0001388888888888889, 1.9290123456790122e-7],
  ['0', 0, 0, 0],
  ['-0', 0, 0, 0],
  ['+0', 0, 0, 0],
  ['.5s', 500, 0.0001388888888888889, 1.9290123456790122e-7],
  ['5.', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE'],
  ['1.5.5h', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE'],
  ['1,5h', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE'],
  ['1h30', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE'],
  ['1h 30', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE'],
  ['h', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE'],
  ['1h,', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE'],
  ['1h,,30m', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE'],
  [', 1h', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE'],
  ['1H30M', 5400000, 1.5, 0.0020833333333333333],
  ['1 HOURS', 3600000, 1, 0.001388888888888889],
  ['1hour30minutes', 5400000, 1.5, 0.0020833333333333333],
  ['1M', 60000, 0.016666666666666666, 2.3148148148148147e-5],
  ['1Mo', 2592000000, 720, 1],
  ['1MO', 2592000000, 720, 1],
  ['1 month', 2592000000, 720, 1],
  ['1msec', 1, 2.7777777777777776e-7, 3.858024691358025e-10],
  ['1 µs', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE'],
  ['1us', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE'],
  ['2d12h', 216000000, 60, 0.08333333333333333],
  ['1wk 2d', 777600000, 216, 0.3],
  ['1h 1h', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE'],
  ['1h 60m', 7200000, 2, 0.002777777777777778],
  ['60m 1h', 7200000, 2, 0.002777777777777778],
  ['--5m', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE'],
  ['+-5m', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE'],
  ['5m-', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE'],
  ['5 3m', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE'],
  ['5\tm', 300000, 0.08333333333333333, 0.00011574074074074075],
  ['5\nm', 300000, 0.08333333333333333, 0.00011574074074074075],
  ['\n5m\n', 300000, 0.08333333333333333, 0.00011574074074074075],
  ['  5m  ', 300000, 0.08333333333333333, 0.00011574074074074075],
  ['5 m', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE'],
  ['5m ', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE'],
  ['５m', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE'],
  ['5分', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE'],
  ['1e3', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE'],
  ['0x10', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE'],
  ['1_000', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE'],
  ['1,000', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE'],
  ['0.1s', 100, 2.777777777777778e-5, 3.858024691358025e-8],
  ['0.3s', 300, 8.333333333333333e-5, 1.1574074074074074e-7],
  ['1.7m', 102000, 0.028333333333333332, 3.935185185185185e-5],
  ['1.1h', 3960000, 1.1, 0.0015277777777777779],
  ['0.0001ms', 0.0001, 2.7777777777777777e-11, 3.858024691358025e-14],
  ['-0.0001ms', -0.0001, -2.7777777777777777e-11, -3.858024691358025e-14],
  ['0.99999999999999999ms', 0.999999999999, 2.777777777775e-7, 3.8580246913541665e-10],
  ['1.0000000000005ms', 1, 2.7777777777777776e-7, 3.858024691358025e-10],
  ['27.05h', 97380000, 27.05, 0.03756944444444445],
  ['6517.6571m', 391059426, 108.62761833333333, 0.15087169212962964],
  ['9007199254740991', 9007199254740991, 2501999792.9836087, 3474999.712477234],
  ['9007199254740992', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE'],
  ['9007199254740991.5ms', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE'],
  ['-9007199254740991', -9007199254740991, -2501999792.9836087, -3474999.712477234],
  ['-9007199254740992', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE'],
  ['104249991d', 9007199222400000, 2501999784, 3474999.7],
  ['104249992d', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE'],
  ['285616y', 9007186176000000, 2501996160, 3474994.6666666665],
  ['285617y', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE'],
  ['0000000000000000000000000000001ms', 1, 2.7777777777777776e-7, 3.858024691358025e-10],
  ['99999999999999999ms', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE'],
  ['0.1y', 3153600000, 876, 1.2166666666666666],
  ['PT', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE'],
  ['P', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE'],
  ['PT0S', 0, 0, 0],
  ['P0D', 0, 0, 0],
  ['P1D', 86400000, 24, 0.03333333333333333],
  ['PT1H', 3600000, 1, 0.001388888888888889],
  ['P1W', 604800000, 168, 0.23333333333333334],
  ['P1M', 2592000000, 720, 1],
  ['PT1M', 60000, 0.016666666666666666, 2.3148148148148147e-5],
  ['P1Y2M3DT4H5M6.5S', 36993906500, 10276.08513888889, 14.272340470679012],
  ['P1Y2M3W4DT5H6M7S', 38898367000, 10805.101944444445, 15.007086033950618],
  ['P1.5D', 129600000, 36, 0.05],
  ['P1,5D', 129600000, 36, 0.05],
  ['PT.5S', 500, 0.0001388888888888889, 1.9290123456790122e-7],
  ['PT5.S', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE'],
  ['P1DT', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE'],
  ['P1DT1H1H', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE'],
  ['PT1M1H', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE'],
  ['P1D1Y', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE'],
  ['PT1H30', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE'],
  ['p1d', 86400000, 24, 0.03333333333333333],
  ['pt1h', 3600000, 1, 0.001388888888888889],
  ['P-1D', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE'],
  ['-P1D', -86400000, -24, -0.03333333333333333],
  ['+P1D', 86400000, 24, 0.03333333333333333],
  ['P1D ', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE'],
  ['P 1D', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE'],
  ['P1Dx', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE'],
  ['P99999999999999999Y', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE'],
  ['P1.1Y', 34689600000, 9636, 13.383333333333333],
  ['PT1,5H', 5400000, 1.5, 0.0020833333333333333],
  ['P0.0000000000001D', 0, 0, 0],
  ['Pt', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE'],
  ['P1T1H', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE'],
  ['PT1HT1M', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE'],
  ['P1Y1M1W1DT1H1M1S', 34822861000, 9673.016944444444, 13.43474575617284],
  ['1 hours 1 hour', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE'],
  ['1d1D', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE'],
  [' ', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE'],
  ['', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE'],
  ['\t', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE'],
  ['abc', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE'],
  ['1abc', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE'],
  ['h1', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE'],
  ['1 h1', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE'],
  ['1ms1s', 1001, 0.00027805555555555553, 3.8618827160493825e-7],
  ['1m1mo', 2592060000, 720.0166666666667, 1.000023148148148],
  ['1mo1m', 2592060000, 720.0166666666667, 1.000023148148148],
  ['1ns', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE'],
  ['😀', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE'],
  ['1h😀', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE'],
  ['1😀h', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE'],
  ['１h', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE'],
  ['٣h', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE'],
  ['1.1h1.1m', 4026000, 1.1183333333333334, 0.0015532407407407407],
  ['0.5mo0.5w', 1598400000, 444, 0.6166666666666667],
];

const MAX = Number.MAX_SAFE_INTEGER;
const ALL_UNITS: DurationUnit[] = ['y', 'mo', 'w', 'd', 'h', 'm', 's', 'ms'];

const ALIASES: Record<string, string[]> = {
  ms: ['ms', 'msec', 'msecs', 'millisecond', 'milliseconds'],
  s: ['s', 'sec', 'secs', 'second', 'seconds'],
  m: ['m', 'min', 'mins', 'minute', 'minutes'],
  h: ['h', 'hr', 'hrs', 'hour', 'hours'],
  d: ['d', 'day', 'days'],
  w: ['w', 'wk', 'wks', 'week', 'weeks'],
  mo: ['mo', 'mos', 'month', 'months'],
  y: ['y', 'yr', 'yrs', 'year', 'years'],
};
const SIZE: Record<string, number> = {
  ms: 1,
  s: 1000,
  m: 60_000,
  h: 3_600_000,
  d: 86_400_000,
  w: 604_800_000,
  mo: 2_592_000_000,
  y: 31_536_000_000,
};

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

describe('README examples', () => {
  it('produces the documented output', () => {
    expect(parseDuration('1h30m')).toBe(5400000);
    expect(parseDuration('3 hours, 15 minutes')).toBe(11700000);
    expect(parseDuration('PT1H30M')).toBe(5400000);
    expect(parseDuration('90m', { unit: 'h' })).toBe(1.5);
    expect(parseDuration('-5m')).toBe(-300000);
    expect(parseDuration('1y 2mo', { unit: 'd' })).toBe(425);
  });

  it('documents the other accepted forms', () => {
    expect(parseDuration('1h 30m')).toBe(5400000);
    expect(parseDuration('1.5h')).toBe(5400000);
    expect(parseDuration('.5s')).toBe(500);
    expect(parseDuration('-1h30m')).toBe(-5400000);
    expect(parseDuration('500')).toBe(500);
    expect(parseDuration('P1DT2H')).toBe(93_600_000);
    expect(parseDuration('P2W')).toBe(1_209_600_000);
    expect(parseDuration('P1Y2M3DT4H5M6.5S')).toBe(36_993_906_500);
    expect(parseDuration('P1,5D')).toBe(129_600_000);
    expect(parseDuration('p1dt1h')).toBe(90_000_000);
    expect(parseDuration('1.1h')).toBe(3_960_000);
    expect(parseDuration('1.1234567890129s')).toBe(1123.456789012);
  });

  it('names the bad part and its index in errors', () => {
    expect(() => parseDuration('1h 5x')).toThrow(
      'parseDuration: unknown unit "x" at index 4 in "1h 5x"',
    );
    expect(() => parseDuration('1h 2h')).toThrow(SyntaxError);
    expect(() => parseDuration('1h 30')).toThrow(SyntaxError);
  });

  it('accepts every documented unit name in any case', () => {
    for (const [unit, names] of Object.entries(ALIASES)) {
      for (const name of names) {
        expect(parseDuration(`2${name}`), name).toBe(2 * (SIZE[unit] as number));
        expect(parseDuration(`2 ${name.toUpperCase()}`), name).toBe(2 * (SIZE[unit] as number));
      }
    }
    expect(parseDuration('1m')).toBe(60_000);
    expect(parseDuration('1mo')).toBe(2_592_000_000);
  });
});

describe('boundaries', () => {
  it('accepts exactly Number.MAX_SAFE_INTEGER ms and rejects the next value', () => {
    expect(parseDuration('9007199254740991')).toBe(MAX);
    expect(parseDuration('-9007199254740991ms')).toBe(-MAX);
    expect(() => parseDuration('9007199254740992')).toThrow(RangeError);
    expect(() => parseDuration('-9007199254740992')).toThrow(RangeError);
    expect(() => parseDuration('9007199254740991.5ms')).toThrow(RangeError);
    expect(parseDuration('104249991d')).toBe(9_007_199_222_400_000);
    expect(() => parseDuration('104249992d')).toThrow(RangeError);
    expect(() => parseDuration('285617y')).toThrow(RangeError);
    expect(() => parseDuration('P99999999999999999Y')).toThrow(RangeError);
  });

  it('returns zero, never negative zero', () => {
    for (const s of ['0', '-0', '+0', '0.0s', '-0h', 'PT0S', '-P0D', '-0.0000000000001h']) {
      expect(Object.is(parseDuration(s), 0), s).toBe(true);
    }
    expect(Object.is(parseDuration('-0s', { unit: 'h' }), 0)).toBe(true);
  });

  it('ignores fraction digits beyond the twelfth by truncating', () => {
    expect(parseDuration('1.0000000000005ms')).toBe(1);
    expect(parseDuration('0.99999999999999999ms')).toBe(0.999999999999);
    expect(parseDuration('0.0000000000001h')).toBe(0);
    expect(parseDuration(`0.${'0'.repeat(1_000_000)}1h`)).toBe(0);
  });

  it('converts to every output unit', () => {
    for (const unit of ALL_UNITS) {
      expect(parseDuration('1y', { unit })).toBe(31_536_000_000 / (SIZE[unit] as number));
      expect(parseDuration('1ms', { unit })).toBe(1 / (SIZE[unit] as number));
    }
    expect(parseDuration('1mo', { unit: 'w' })).toBe(30 / 7);
  });

  it('accepts all ASCII whitespace separators', () => {
    expect(parseDuration('1h\f30m')).toBe(5_400_000);
    expect(parseDuration('\v1h\v')).toBe(3_600_000);
    expect(parseDuration('1\t\n\r h')).toBe(3_600_000);
  });
});

describe('malformed input', () => {
  it('throws SyntaxError for each malformed string', () => {
    const bad = [
      '',
      ' ',
      '\t',
      'abc',
      'h',
      'h1',
      '1abc',
      '1us',
      '1ns',
      '1e3',
      '0x10',
      '1_000',
      '1,000',
      '5.',
      '1.5.5h',
      '1h30',
      '1 h1',
      '1h,',
      '1h,,30m',
      ', 1h',
      '--5m',
      '+-5m',
      '5m-',
      '5 3m',
      '1h 1h',
      '1d1D',
      '1 hours 1 hour',
      'P',
      'PT',
      'P1DT',
      'PT5.S',
      'PT1H30',
      'P1D1Y',
      'PT1M1H',
      'P1T1H',
      'PT1HT1M',
      'P-1D',
      'P1D ',
      'P 1D',
      'P1Dx',
      'P1E3D',
    ];
    for (const s of bad) expect(() => parseDuration(s), JSON.stringify(s)).toThrow(SyntaxError);
  });

  it('accepts only ASCII digits, letters and whitespace', () => {
    for (const ws of [' ', ' ', '　', '\u0085', '﻿', '​']) {
      expect(() => parseDuration(`1h${ws}30m`), JSON.stringify(ws)).toThrow(SyntaxError);
      expect(() => parseDuration(`${ws}1h`), JSON.stringify(ws)).toThrow(SyntaxError);
    }
    for (const s of ['５m', '٣h', '1ｍ', '5分', '1 µs', '1h😀', '😀1h', '1😀h', 'K']) {
      expect(() => parseDuration(s), JSON.stringify(s)).toThrow(SyntaxError);
    }
  });

  it('does not treat prototype names as units', () => {
    for (const s of ['1constructor', '1toString', '1hasOwnProperty', '1valueOf']) {
      expect(() => parseDuration(s)).toThrow(SyntaxError);
    }
    for (const unit of ['constructor', '__proto__', 'toString', 'H', 'MS', 'hours', '']) {
      expect(() => parseDuration('1h', { unit: unit as Loose })).toThrow(RangeError);
    }
  });
});

describe('wrong types', () => {
  it('throws TypeError for non-string input', () => {
    for (const v of [null, undefined, 5, true, {}, [], ['1h'], Symbol('a'), 1n, new String('1h')]) {
      expect(() => parseDuration(v as Loose)).toThrow(TypeError);
    }
  });

  it('throws TypeError for bad options', () => {
    for (const o of [null, 'h', 5, true]) {
      expect(() => parseDuration('1h', o as Loose)).toThrow(TypeError);
    }
    for (const unit of [5, true, {}, [], Symbol('h')]) {
      expect(() => parseDuration('1h', { unit } as Loose)).toThrow(TypeError);
    }
    expect(parseDuration('1h', {})).toBe(3_600_000);
    expect(parseDuration('1h', { unit: undefined })).toBe(3_600_000);
  });

  it('rejects a null unit', () => {
    expect(() => parseDuration('1h', { unit: null } as Loose)).toThrow(TypeError);
  });
});

describe('numeric precision', () => {
  it('returns the correctly rounded result for fractional conversions', () => {
    expect(parseDuration('27.05h', { unit: 'd' })).toBe(1.1270833333333334);
  });

  it('is exact when the result is representable', () => {
    expect(parseDuration('0.1s')).toBe(100);
    expect(parseDuration('0.3s')).toBe(300);
    expect(parseDuration('1.7m')).toBe(102_000);
    expect(parseDuration('1.1h')).toBe(3_960_000);
    expect(parseDuration('90m', { unit: 'h' })).toBe(1.5);
    expect(parseDuration('1h', { unit: 'mo' })).toBe(1 / 720);
  });
});

describe('Unicode in error messages', () => {
  it('shows a whole astral character in the message', () => {
    expect(() => parseDuration('😀1h')).toThrow('unexpected character "😀" at index 0');
  });

  it('truncates long inputs in messages', () => {
    expect(() => parseDuration('x'.repeat(50))).toThrow(`in "${'x'.repeat(40)}..."`);
  });
});

describe('very large and hostile inputs', () => {
  it('stays linear for a million digits, spaces and letters', () => {
    expect(() => parseDuration(`${'9'.repeat(1_000_000)}h`)).toThrow(RangeError);
    expect(parseDuration(`${'0'.repeat(1_000_000)}1h`)).toBe(3_600_000);
    expect(parseDuration(`${' '.repeat(1_000_000)}1h${' '.repeat(1_000_000)}`)).toBe(3_600_000);
    expect(() => parseDuration(`1${'h'.repeat(1_000_000)}`)).toThrow(SyntaxError);
    expect(() => parseDuration(`P${'1'.repeat(1_000_000)}D`)).toThrow(RangeError);
    expect(() => parseDuration('1h,'.repeat(300_000))).toThrow(SyntaxError);
  });

  it('scales linearly with input length', () => {
    parseDuration(`${'0'.repeat(100_000)}1h`);
    const small = time(() => parseDuration(`${'0'.repeat(250_000)}1h`));
    const large = time(() => parseDuration(`${'0'.repeat(1_000_000)}1h`));
    expect(large).toBeLessThan(small * 10 + 50);
  });
});

describe('round trips with humanize-duration', () => {
  function lcg(seed: number): () => number {
    let s = seed;
    return () => {
      s = (s * 1664525 + 1013904223) % 4294967296;
      return s / 4294967296;
    };
  }

  it('parses what humanizeDuration prints, in short and long form', () => {
    const rnd = lcg(42);
    const values = [
      0,
      1,
      999,
      1000,
      59_999,
      60_000,
      3_600_000,
      86_400_000,
      604_800_000,
      2_592_000_000,
      31_536_000_000,
      MAX,
      31_536_000_001,
    ];
    for (let i = 0; i < 400; i++) values.push(Math.floor(rnd() ** 4 * MAX));
    for (const ms of values) {
      for (const sign of [1, -1]) {
        const v = ms * sign;
        for (const long of [false, true]) {
          const text = humanizeDuration(v, { units: ALL_UNITS, long });
          expect(parseDuration(text), `${text} (${v})`).toBe(v === 0 ? 0 : v);
        }
      }
    }
  });

  it('parses humanizeDuration output with the default units, truncated to whole seconds', () => {
    expect(parseDuration(humanizeDuration(7_500_000))).toBe(7_500_000);
    expect(parseDuration(humanizeDuration(7_500_000, { long: true }))).toBe(7_500_000);
    expect(parseDuration(humanizeDuration(36_979_200_000, { largest: 2 }))).toBe(36_720_000_000);
    expect(parseDuration(humanizeDuration(59_600, { round: true }))).toBe(60_000);
    expect(parseDuration(humanizeDuration(1_234_567))).toBe(1_234_000);
    expect(parseDuration(humanizeDuration(500))).toBe(500);
  });

  it('parses a custom comma delimiter but not a word delimiter', () => {
    expect(parseDuration(humanizeDuration(5_400_000, { delimiter: ',' }))).toBe(5_400_000);
    expect(() => parseDuration(humanizeDuration(5_400_000, { delimiter: ' and ' }))).toThrow(
      SyntaxError,
    );
  });
});

describe('cross-language parity vectors', () => {
  it('matches the expected outputs shared with Python', () => {
    for (const [input, ms, h, mo] of VECTORS) {
      expect(
        attempt(() => parseDuration(input)),
        JSON.stringify(input),
      ).toEqual(ms);
      expect(
        attempt(() => parseDuration(input, { unit: 'h' })),
        JSON.stringify(input),
      ).toEqual(h);
      expect(
        attempt(() => parseDuration(input, { unit: 'mo' })),
        JSON.stringify(input),
      ).toEqual(mo);
    }
  });
});
