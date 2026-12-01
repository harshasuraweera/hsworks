// Spec: parseDuration(input: string, options?: { unit?: DurationUnit }): number
// - Returns the duration in `unit` (default "ms"). Unit sizes match humanize-duration:
//   y = 365 d, mo = 30 d, w, d, h, m, s, ms.
// - Accepts compact/spaced unit forms, decimals, an optional leading sign, ISO 8601 durations
//   and a bare number (milliseconds). Unit names are case-insensitive; a unit may appear once.
// - SyntaxError for empty/malformed/ambiguous input, TypeError for non-string input or bad
//   options, RangeError for |ms| > Number.MAX_SAFE_INTEGER or an unknown options.unit.
// Same vectors as packages/py/parse-duration/tests/test_parse_duration.py.
import { describe, expect, it } from 'vitest';
import { parseDuration } from '../src/index';

const VECTORS: [string, number][] = [
  ['1h30m', 5400000],
  ['1h 30m', 5400000],
  ['90s', 90000],
  ['1.5h', 5400000],
  ['1.5 hrs', 5400000],
  ['2 days', 172800000],
  ['3 hours, 15 minutes', 11700000],
  ['1h,30m', 5400000],
  ['1y 2mo', 36720000000],
  ['-5m', -300000],
  ['+2h', 7200000],
  ['-1h30m', -5400000],
  ['500ms', 500],
  ['500', 500],
  ['0', 0],
  ['-0', 0],
  ['  5s  ', 5000],
  ['1W', 604800000],
  ['1 Hour', 3600000],
  ['1MO', 2592000000],
  ['1m 1mo', 2592060000],
  ['1min 1sec 1msec', 61001],
  ['2wk 3d', 1468800000],
  ['1.1h', 3960000],
  ['0.5ms', 0.5],
  ['0.1s', 100],
  ['.5s', 500],
  ['5 m', 300000],
  ['1d\n2h', 93600000],
  ['0.1234567890123ms', 0.123456789012],
  [`${'0'.repeat(50)}7ms`, 7],
  ['PT1H30M', 5400000],
  ['P1DT2H', 93600000],
  ['P2W', 1209600000],
  ['P1M', 2592000000],
  ['PT1M', 60000],
  ['P1Y2M3DT4H5M6.5S', 36993906500],
  ['-PT1H', -3600000],
  ['pt1,5h', 5400000],
  ['PT0.5S', 500],
  ['PT0S', 0],
  ['P0D', 0],
  ['9007199254740991', Number.MAX_SAFE_INTEGER],
  ['285616y', 285616 * 31536000000],
];

const SYNTAX_ERRORS = [
  '',
  '   ',
  '-',
  '+',
  'abc',
  'h',
  '5x',
  '5 °',
  '5ｍ',
  '１h',
  '1 h',
  '1h 30',
  '1h,',
  ',1h',
  '1h,,30m',
  '1h 1h',
  '1 2h',
  '5 5',
  '1.h',
  '1..5h',
  '1.5.5h',
  '--5m',
  '1h-30m',
  '1e3',
  '1_000ms',
  '0x10',
  'Infinity',
  'NaN',
  'P',
  'PT',
  'P1DT',
  'P1',
  'PT1',
  'P1H',
  'PT1D',
  'P1M1Y',
  'P1Y1Y',
  'P1Y2',
  'P1.',
  'P 1D',
  'PT1H T',
  'P1DTT1H',
  '+P',
  'PX',
];

describe('parseDuration', () => {
  it.each(VECTORS)('parses %j', (input, expected) => {
    const value = parseDuration(input);
    expect(value).toBe(expected);
    expect(Object.is(value, -0)).toBe(false);
  });

  it('matches the README examples', () => {
    expect(parseDuration('1h30m')).toBe(5400000);
    expect(parseDuration('3 hours, 15 minutes')).toBe(11700000);
    expect(parseDuration('PT1H30M')).toBe(5400000);
    expect(parseDuration('90m', { unit: 'h' })).toBe(1.5);
    expect(parseDuration('-5m')).toBe(-300000);
    expect(parseDuration('1y 2mo', { unit: 'd' })).toBe(425);
  });

  it('is the inverse of humanize-duration sizes', () => {
    expect(parseDuration('1y')).toBe(365 * 86400000);
    expect(parseDuration('1mo')).toBe(30 * 86400000);
    expect(parseDuration('1w')).toBe(7 * 86400000);
  });

  it('accepts every unit alias, case-insensitively', () => {
    const aliases: Record<string, string[]> = {
      ms: ['ms', 'msec', 'msecs', 'millisecond', 'milliseconds'],
      s: ['s', 'sec', 'secs', 'second', 'seconds'],
      m: ['m', 'min', 'mins', 'minute', 'minutes'],
      h: ['h', 'hr', 'hrs', 'hour', 'hours'],
      d: ['d', 'day', 'days'],
      w: ['w', 'wk', 'wks', 'week', 'weeks'],
      mo: ['mo', 'mos', 'month', 'months'],
      y: ['y', 'yr', 'yrs', 'year', 'years'],
    };
    for (const [unit, names] of Object.entries(aliases)) {
      const one = parseDuration(`1${unit}`);
      for (const name of names) {
        expect(parseDuration(`1${name}`)).toBe(one);
        expect(parseDuration(`1 ${name.toUpperCase()}`)).toBe(one);
      }
    }
  });

  it('converts to the requested unit', () => {
    expect(parseDuration('1d', { unit: 'h' })).toBe(24);
    expect(parseDuration('1500ms', { unit: 's' })).toBe(1.5);
    expect(parseDuration('1y', { unit: 'd' })).toBe(365);
    expect(parseDuration('1y', { unit: 'y' })).toBe(1);
    expect(parseDuration('2', { unit: 'ms' })).toBe(2);
    expect(parseDuration('-90m', { unit: 'h' })).toBe(-1.5);
    expect(parseDuration('0', { unit: 'h' })).toBe(0);
    expect(parseDuration('1mo', { unit: 'w' })).toBeCloseTo(30 / 7, 12);
    expect(parseDuration('1s', { unit: 'mo' })).toBeCloseTo(1 / 2592000, 15);
  });

  it.each(SYNTAX_ERRORS)('rejects %j with SyntaxError', (input) => {
    expect(() => parseDuration(input)).toThrow(SyntaxError);
  });

  it('points at the bad part', () => {
    expect(() => parseDuration('1h 5x')).toThrow(/unknown unit "x" at index 4/);
    expect(() => parseDuration('1h 30')).toThrow(/missing unit at index 5/);
    expect(() => parseDuration('1h 1h')).toThrow(/duplicate unit "h" at index 4/);
    expect(() => parseDuration('')).toThrow(/empty input/);
    expect(() => parseDuration('PT1D')).toThrow(/designator "D" at index 3/);
  });

  it('truncates long input in messages', () => {
    const err = (() => {
      try {
        parseDuration(`x${'y'.repeat(5000)}`);
      } catch (e) {
        return e as Error;
      }
      return new Error('no throw');
    })();
    expect(err).toBeInstanceOf(SyntaxError);
    expect(err.message.length).toBeLessThan(200);
  });

  it('throws TypeError for non-strings and bad options', () => {
    for (const bad of [5, null, undefined, {}, [], true, Symbol('x')]) {
      expect(() => parseDuration(bad as never)).toThrow(TypeError);
    }
    expect(() => parseDuration('1s', 'ms' as never)).toThrow(TypeError);
    expect(() => parseDuration('1s', null as never)).toThrow(TypeError);
    expect(() => parseDuration('1s', { unit: 5 as never })).toThrow(TypeError);
  });

  it('throws RangeError beyond MAX_SAFE_INTEGER ms or for an unknown unit', () => {
    expect(() => parseDuration('9007199254740992')).toThrow(RangeError);
    expect(() => parseDuration('-9007199254740992ms')).toThrow(RangeError);
    expect(() => parseDuration('285617y')).toThrow(RangeError);
    expect(() => parseDuration('1'.repeat(1000))).toThrow(RangeError);
    expect(() => parseDuration('9'.repeat(100000))).toThrow(RangeError);
    expect(() => parseDuration('P300000Y')).toThrow(RangeError);
    expect(() => parseDuration('1s', { unit: 'x' as never })).toThrow(RangeError);
    expect(() => parseDuration('1s', { unit: 'toString' as never })).toThrow(RangeError);
    expect(() => parseDuration('1toString')).toThrow(SyntaxError);
  });

  it('reports syntax errors before range errors', () => {
    expect(() => parseDuration(`${'9'.repeat(30)}h bogus`)).toThrow(SyntaxError);
  });

  it('runs in linear time on hostile input', () => {
    const n = 1_000_000;
    const hostile = [
      `${'1'.repeat(n)}x`,
      ' '.repeat(n),
      `${'1h,'.repeat(n / 3)}x`,
      '1,'.repeat(n / 2),
      `P${'1Y'.repeat(n / 2)}`,
      `PT${'1'.repeat(n)}`,
      `1.${'0'.repeat(n)}h x`,
      'a'.repeat(n),
      '-'.repeat(n),
    ];
    const start = Date.now();
    for (const input of hostile) expect(() => parseDuration(input)).toThrow();
    expect(parseDuration(`${' '.repeat(n)}1h`)).toBe(3600000);
    expect(parseDuration(`${'0'.repeat(n)}ms`)).toBe(0);
    expect(parseDuration(`0.${'0'.repeat(n)}1ms`)).toBe(0);
    expect(Date.now() - start).toBeLessThan(5000);
  });
});
