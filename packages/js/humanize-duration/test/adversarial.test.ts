// Adversarial tests for humanize-duration. Parity vectors are mirrored in
// packages/py/humanize-duration/tests/test_adversarial.py and must stay identical.
import { describe, expect, it } from 'vitest';
import { type HumanizeDurationOptions, humanizeDuration } from '../src/index';

// biome-ignore lint/suspicious/noExplicitAny: deliberately invalid arguments
type Loose = any;
const MIN = 60_000;
const HOUR = 3_600_000;
const DAY = 86_400_000;

describe('README examples', () => {
  it('produces the documented output', () => {
    expect(humanizeDuration(7500000)).toBe('2h 5m');
    expect(humanizeDuration(7500000, { long: true })).toBe('2 hours, 5 minutes');
    expect(humanizeDuration(36979200000, { largest: 2 })).toBe('1y 2mo');
    expect(humanizeDuration(59600, { round: true })).toBe('1m');
  });
});

describe('boundaries', () => {
  it('formats zero in every unit and style', () => {
    expect(humanizeDuration(0)).toBe('0s');
    expect(humanizeDuration(-0)).toBe('0s');
    expect(humanizeDuration(0, { long: true })).toBe('0 seconds');
    expect(humanizeDuration(0, { units: ['ms'] })).toBe('0ms');
    expect(humanizeDuration(0, { units: ['ms'], long: true })).toBe('0 milliseconds');
    expect(humanizeDuration(0, { units: ['y', 'w'] })).toBe('0w');
  });

  it('switches units exactly at the boundaries', () => {
    expect(humanizeDuration(1)).toBe('1ms');
    expect(humanizeDuration(999)).toBe('999ms');
    expect(humanizeDuration(1000)).toBe('1s');
    expect(humanizeDuration(MIN)).toBe('1m');
    expect(humanizeDuration(DAY)).toBe('1d');
    expect(humanizeDuration(7 * DAY)).toBe('1w');
    expect(humanizeDuration(30 * DAY)).toBe('1mo');
    expect(humanizeDuration(365 * DAY)).toBe('1y');
    expect(humanizeDuration(365 * DAY - 1000)).toBe('12mo 4d 23h 59m 59s');
  });

  it('uses singular and plural names', () => {
    expect(humanizeDuration(1, { long: true })).toBe('1 millisecond');
    expect(humanizeDuration(2, { long: true })).toBe('2 milliseconds');
    expect(humanizeDuration(HOUR + 1000, { long: true })).toBe('1 hour, 1 second');
  });

  it('handles negative and fractional values', () => {
    expect(humanizeDuration(-7500000)).toBe('-2h 5m');
    expect(humanizeDuration(-1, { long: true })).toBe('-1 millisecond');
    expect(humanizeDuration(0.5)).toBe('0ms');
    expect(humanizeDuration(1.5, { units: ['ms'] })).toBe('1ms');
    expect(humanizeDuration(-0.4, { round: true })).toBe('0ms');
  });

  it('rounds halves up and carries into higher units', () => {
    expect(humanizeDuration(0.5, { round: true })).toBe('1ms');
    expect(humanizeDuration(999.4, { round: true })).toBe('999ms');
    expect(humanizeDuration(999.5, { round: true })).toBe('1s');
    expect(humanizeDuration(HOUR - 500, { round: true })).toBe('1h');
    expect(humanizeDuration(DAY - 500, { round: true })).toBe('1d');
    expect(humanizeDuration(1500, { units: ['s'], round: true })).toBe('2s');
    expect(humanizeDuration(1500, { units: ['s'] })).toBe('1s');
    expect(humanizeDuration(400, { units: ['s'] })).toBe('0s');
    expect(humanizeDuration(-400, { units: ['s'], round: true })).toBe('0s');
    expect(humanizeDuration(-5 * HOUR - 30 * MIN, { round: true, largest: 1 })).toBe('-6h');
  });

  it('respects largest with and without rounding', () => {
    expect(humanizeDuration(90061001, { largest: 2 })).toBe('1d 1h');
    expect(humanizeDuration(90061001, { largest: 1 })).toBe('1d');
    expect(humanizeDuration(7200000, { largest: 5 })).toBe('2h');
    expect(humanizeDuration(HOUR + 29 * MIN, { round: true, largest: 1 })).toBe('1h');
    expect(humanizeDuration(HOUR + 30 * MIN, { round: true, largest: 1 })).toBe('2h');
    expect(humanizeDuration(HOUR + 59 * MIN + 40_000, { round: true, largest: 2 })).toBe('2h');
  });

  it('accepts units in any order, with duplicates, and skips disallowed ones', () => {
    expect(humanizeDuration(3661000, { units: ['s', 'm', 's'] })).toBe('61m 1s');
    expect(humanizeDuration(3661000, { units: ['m', 's'] })).toBe('61m 1s');
    expect(humanizeDuration(90061001, { units: ['ms'] })).toBe('90061001ms');
    expect(humanizeDuration(6 * DAY, { units: ['w'] })).toBe('0w');
    expect(humanizeDuration(3.5 * DAY, { units: ['w'], round: true })).toBe('1w');
    expect(humanizeDuration(90061001, { largest: 2, units: ['d', 'ms'] })).toBe('1d 3661001ms');
  });

  it('supports delimiters including the empty string', () => {
    expect(humanizeDuration(90061001, { delimiter: '' })).toBe('1d1h1m1s');
    expect(humanizeDuration(90061001, { long: true, delimiter: ' and ' })).toBe(
      '1 day and 1 hour and 1 minute and 1 second',
    );
    expect(humanizeDuration(90061001, { delimiter: '😀' })).toBe('1d😀1h😀1m😀1s');
  });

  // Spec question: 360 days renders as '12mo' because mo is 30 days and y is 365 days, so a
  // 12-month duration never promotes to 1y. Documented unit sizes make it consistent.
  it('renders 360 days as 12mo (unit sizes are 30 and 365 days)', () => {
    expect(humanizeDuration(360 * DAY)).toBe('12mo');
  });
});

describe('large inputs', () => {
  it('formats very large safe values', () => {
    expect(humanizeDuration(1e15)).toBe('31709y 9mo 2w 5d 1h 46m 40s');
    expect(humanizeDuration(Number.MAX_SAFE_INTEGER)).toBe('285616y 5mo 1d 8h 59m');
    expect(humanizeDuration(-1e15, { largest: 1 })).toBe('-31709y');
  });

  it('rejects Number.MAX_VALUE with RangeError', () => {
    expect(() => humanizeDuration(Number.MAX_VALUE)).toThrow(RangeError);
    expect(() => humanizeDuration(-Number.MAX_VALUE)).toThrow(RangeError);
  });
});

describe('wrong types and invalid values', () => {
  it('throws TypeError for non-number ms', () => {
    for (const v of ['5', null, undefined, true, {}, [1], 10n, new Date()]) {
      expect(() => humanizeDuration(v as Loose)).toThrow(TypeError);
    }
  });

  it('throws RangeError for NaN and infinite ms', () => {
    for (const v of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      expect(() => humanizeDuration(v)).toThrow(RangeError);
    }
  });

  it('validates largest', () => {
    for (const v of ['2', null, true, {}]) {
      expect(() => humanizeDuration(1, { largest: v as Loose })).toThrow(TypeError);
    }
    for (const v of [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() => humanizeDuration(1, { largest: v })).toThrow(RangeError);
    }
  });

  it('validates units', () => {
    expect(() => humanizeDuration(1, { units: 'h' as Loose })).toThrow(TypeError);
    expect(() => humanizeDuration(1, { units: [1] as Loose })).toThrow(TypeError);
    expect(() => humanizeDuration(1, { units: [null] as Loose })).toThrow(TypeError);
    expect(() => humanizeDuration(1, { units: [] })).toThrow(RangeError);
    for (const u of ['x', 'H', 'sec', '', 'ms ']) {
      expect(() => humanizeDuration(1, { units: [u] as Loose })).toThrow(RangeError);
    }
  });

  it('validates delimiter', () => {
    for (const v of [1, null, [','], {}]) {
      expect(() => humanizeDuration(1, { delimiter: v as Loose })).toThrow(TypeError);
    }
  });

  it('rejects a null options object', () => {
    expect(() => humanizeDuration(1, null as unknown as HumanizeDurationOptions)).toThrow(
      TypeError,
    );
  });
});

describe('cross-language parity vectors', () => {
  const vectors: [number, HumanizeDurationOptions, string][] = [
    [31104000000, {}, '12mo'],
    [31786000000, { largest: 2 }, '1y 2d'],
    [3720000, { units: ['h'], round: true }, '1h'],
    [59999.5, { round: true }, '1m'],
    [59999.5, { round: true, units: ['m', 's', 'ms'] }, '1m'],
    [86399500, { round: true }, '1d'],
    [1e15, { long: true, largest: 3 }, '31709 years, 9 months, 2 weeks'],
    [-90061001, { units: ['d', 's'], round: true }, '-1d 3661s'],
    [123456789, { long: true }, '1 day, 10 hours, 17 minutes, 36 seconds'],
    [123456789, { units: ['h', 'm', 's', 'ms'] }, '34h 17m 36s 789ms'],
    [0.1 + 0.2, {}, '0ms'],
    [1000.9999, { units: ['s', 'ms'] }, '1s'],
  ];
  it.each(vectors)('humanizeDuration(%j, %j)', (ms, opts, expected) => {
    expect(humanizeDuration(ms, opts)).toBe(expected);
  });
});
