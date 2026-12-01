// Spec: humanizeDuration(ms: number, options?: { largest?, units?, long=false, delimiter?, round=false }): string
// Units: y (365d), mo (30d), w, d, h, m, s, ms. Default units y..s; ms only when 0 < |ms| < 1000 or requested.
// Short "2h 5m" (delimiter " "), long "2 hours, 5 minutes" (delimiter ", "). 0 -> "0s". Negative -> leading "-".
// largest = max non-zero units shown; round rounds the smallest shown unit (with carry) instead of truncating.
// Errors: TypeError (ms/largest/delimiter/units wrong type), RangeError (NaN/Infinity, unknown unit,
// empty units, largest not a positive integer).
// Same vectors as packages/py/humanize-duration/tests/test_humanize_duration.py.
import { describe, expect, it } from 'vitest';
import { type HumanizeDurationOptions, humanizeDuration } from '../src/index';

const vectors: Array<[number, HumanizeDurationOptions, string]> = [
  [0, {}, '0s'],
  [0, { long: true }, '0 seconds'],
  [1000, {}, '1s'],
  [7500000, {}, '2h 5m'],
  [7500000, { long: true }, '2 hours, 5 minutes'],
  [3600000, { long: true }, '1 hour'],
  [500, {}, '500ms'],
  [1, { long: true }, '1 millisecond'],
  [0.4, {}, '0ms'],
  [1500, {}, '1s'],
  [1500, { units: ['s', 'ms'] }, '1s 500ms'],
  [1500.5, { units: ['ms'] }, '1500ms'],
  [36720000000, {}, '1y 2mo'],
  [36979200000, {}, '1y 2mo 3d'],
  [36979200000, { largest: 2 }, '1y 2mo'],
  [36979200000, { largest: 1 }, '1y'],
  [604800000, {}, '1w'],
  [59600, {}, '59s'],
  [59600, { round: true }, '1m'],
  [3599500, { round: true }, '1h'],
  [4840000, { largest: 2 }, '1h 20m'],
  [4840000, { largest: 2, round: true }, '1h 21m'],
  [863940000, { units: ['d', 'h', 'm'], largest: 2, round: true }, '10d'],
  [999.7, { round: true }, '1s'],
  [-7500000, {}, '-2h 5m'],
  [-0.1, {}, '0ms'],
  [7500000, { delimiter: ', ' }, '2h, 5m'],
  [7500000, { long: true, delimiter: ' and ' }, '2 hours and 5 minutes'],
  [7500000, { units: ['m', 'h'] }, '2h 5m'],
  [7500000, { units: ['m'] }, '125m'],
  [1000, { units: ['h'] }, '0h'],
  [1000, { units: ['h'], long: true }, '0 hours'],
  [
    90061001,
    { units: ['d', 'h', 'm', 's', 'ms'], long: true },
    '1 day, 1 hour, 1 minute, 1 second, 1 millisecond',
  ],
  [1e15, { units: ['d'] }, '11574074d'],
  [Number.MAX_SAFE_INTEGER, { units: ['d'] }, '104249991d'],
  [-Number.MAX_SAFE_INTEGER, { units: ['d'] }, '-104249991d'],
];

describe('humanizeDuration', () => {
  it.each(vectors)('%j %j -> %j', (ms, options, expected) => {
    expect(humanizeDuration(ms, options)).toBe(expected);
  });

  it('README examples', () => {
    expect(humanizeDuration(7500000)).toBe('2h 5m');
    expect(humanizeDuration(7500000, { long: true })).toBe('2 hours, 5 minutes');
    expect(humanizeDuration(36979200000, { largest: 2 })).toBe('1y 2mo');
    expect(humanizeDuration(59600, { round: true })).toBe('1m');
  });

  it('throws TypeError for wrong types', () => {
    for (const bad of ['1', null, undefined, true, {}]) {
      expect(() => humanizeDuration(bad as never)).toThrow(TypeError);
    }
    expect(() => humanizeDuration(1, { largest: '2' as never })).toThrow(TypeError);
    expect(() => humanizeDuration(1, { delimiter: 1 as never })).toThrow(TypeError);
    expect(() => humanizeDuration(1, { units: 's' as never })).toThrow(TypeError);
    expect(() => humanizeDuration(1, { units: [1] as never })).toThrow(TypeError);
  });

  it('throws RangeError for invalid values', () => {
    for (const bad of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      expect(() => humanizeDuration(bad)).toThrow(RangeError);
    }
    expect(() => humanizeDuration(Number.MAX_SAFE_INTEGER + 1)).toThrow(RangeError);
    expect(() => humanizeDuration(-(2 ** 53))).toThrow(RangeError);
    expect(() => humanizeDuration(1, { units: ['x' as never] })).toThrow(RangeError);
    expect(() => humanizeDuration(1, { units: [] })).toThrow(RangeError);
    for (const bad of [0, -1, 1.5, Number.NaN]) {
      expect(() => humanizeDuration(1, { largest: bad })).toThrow(RangeError);
    }
  });
});
