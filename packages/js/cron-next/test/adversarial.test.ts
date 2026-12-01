// Adversarial and parity tests for cron-next.
// Parity vectors are mirrored in packages/py/cron-next/tests/test_adversarial.py.
import { describe, expect, it } from 'vitest';
import { type CronOptions, matches, nextRun, parseCron, prevRun } from '../src/index';

// biome-ignore lint/suspicious/noExplicitAny: deliberately invalid arguments
type Loose = any;

const MAX_INSTANT = 8_640_000_000_000_000;
const utc = (
  year: number,
  month: number,
  day: number,
  hour = 0,
  minute = 0,
  second = 0,
  ms = 0,
): number => Date.UTC(year, month - 1, day, hour, minute, second, ms);

describe('cron-next adversarial syntax and parity', () => {
  const validExpressions: Array<
    [string, number[], number[], number[], number[], number[], boolean, boolean]
  > = [
    ['05 00 01 01 07', [5], [0], [1], [1], [0], true, true],
    [
      '  \t 0 \t 12 \t * \t jan-DEC/3 \t 5-7/2 \t ',
      [0],
      [12],
      Array.from({ length: 31 }, (_, i) => i + 1),
      [1, 4, 7, 10],
      [0, 5],
      false,
      true,
    ],
    ['*/99 */99 */99 */99 */99', [0], [0], [1], [1], [0], false, false],
    [
      '0 0 *,5 * *,0',
      [0],
      [0],
      [
        1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25,
        26, 27, 28, 29, 30, 31,
      ],
      [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
      [0, 1, 2, 3, 4, 5, 6],
      false,
      false,
    ],
    [
      '0 0 1,* * 0,*',
      [0],
      [0],
      [
        1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25,
        26, 27, 28, 29, 30, 31,
      ],
      [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
      [0, 1, 2, 3, 4, 5, 6],
      true,
      true,
    ],
    ['0 0 1 1 7-7', [0], [0], [1], [1], [0], true, true],
    ['0 0 1 1 0-7', [0], [0], [1], [1], [0, 1, 2, 3, 4, 5, 6], true, true],
    ['0 0 1 1 SUN-SAT', [0], [0], [1], [1], [0, 1, 2, 3, 4, 5, 6], true, true],
  ];

  it.each(validExpressions)(
    'parses valid edge expression %j',
    (expr, minutes, hours, daysOfMonth, months, daysOfWeek, domRestricted, dowRestricted) => {
      expect(parseCron(expr)).toEqual({
        minutes,
        hours,
        daysOfMonth,
        months,
        daysOfWeek,
        domRestricted,
        dowRestricted,
      });
    },
  );

  const invalidSyntaxExpressions = [
    '',
    '   ',
    '\t\t',
    '\n* * * * *',
    '* * * * *\n',
    '* *\n* * *',
    '* *\r* * *',
    '* *\v* * *',
    '* *\f* * *',
    '* *\u00a0* * *',
    '* *\u2003* * *',
    '* *\u200b* * *',
    '@daily\n',
    '@daily extra',
    '@ daily',
    '@',
    '@unknown',
    '@reboot',
    '@ſ',
    '* * * *',
    '* * * * * *',
    '* * * * * * *',
    '1,,2 * * * *',
    ',1 * * * *',
    '1, * * * *',
    '005 * * * *',
    '* * 00 * *',
    '* * * 00 *',
    '* * 32 * *',
    '* * * 13 *',
    '* 24 * * *',
    '60 * * * *',
    '* * * * 8',
    '*/0 * * * *',
    '*/00 * * * *',
    '*/100 * * * *',
    '1-5/0 * * * *',
    '1-5/100 * * * *',
    '*/ * * * *',
    '/5 * * * *',
    '*/2/3 * * * *',
    '1-5/2/3 * * * *',
    '1/5 * * * *',
    '* * * JAN/2 *',
    '* * * * MON/2',
    '5-1 * * * *',
    '22-2 * * * *',
    '* * * DEC-JAN *',
    '* * * * MON-SUN',
    '* * * * 7-SUN',
    '-5 * * * *',
    '5- * * * *',
    '1-2-3 * * * *',
    '+5 * * * *',
    'a * * * *',
    '１ * * * *',
    '* * * JA\u004e\u0301 *',
    '* * * KAN *',
    '* * * * ſun',
    '* * * İAN *',
    '? * * * *',
    '* * ? * *',
    '* * L * *',
    '* * 15W * *',
    '* * * * 1#2',
    'H * * * *',
    '__proto__ * * * *',
    'constructor * * * *',
    'prototype * * * *',
    '* * * toString *',
    '* * * * valueOf',
  ];

  it.each(invalidSyntaxExpressions)('rejects invalid syntax %j with SyntaxError', (expr) => {
    expect(() => parseCron(expr)).toThrow(SyntaxError);
  });
});

describe('cron-next adversarial evaluation and boundary parity', () => {
  it('handles MAX_INSTANT and -MAX_INSTANT boundaries with and without offsets', () => {
    expect(nextRun('* * * * *', MAX_INSTANT)).toBeNull();
    expect(nextRun('* * * * *', MAX_INSTANT - 60_000)).toBe(MAX_INSTANT);
    expect(nextRun('* * * * *', MAX_INSTANT - 59_999)).toBe(MAX_INSTANT);
    expect(nextRun('* * * * *', MAX_INSTANT - 1)).toBe(MAX_INSTANT);
    expect(nextRun('1 0 * * *', MAX_INSTANT - 60_000)).toBeNull();
    expect(prevRun('* * * * *', -MAX_INSTANT)).toBeNull();
    expect(prevRun('* * * * *', -MAX_INSTANT + 60_000)).toBe(-MAX_INSTANT);
    expect(prevRun('* * * * *', -MAX_INSTANT + 1)).toBe(-MAX_INSTANT);

    // MAX_INSTANT is 275760-09-13T00:00:00Z (even minute 00:00 UTC)
    expect(matches('0 0 * * *', MAX_INSTANT)).toBe(true);
    expect(matches('30 0 * * *', MAX_INSTANT, { offsetMinutes: 30 })).toBe(true);
    expect(prevRun('0 * * * *', MAX_INSTANT, { offsetMinutes: 30 })).toBe(
      MAX_INSTANT - 30 * 60_000,
    );
    expect(nextRun('0 * * * *', -MAX_INSTANT, { offsetMinutes: 30 })).toBe(
      -MAX_INSTANT + 30 * 60_000,
    );
    expect(prevRun('0 * * * *', -MAX_INSTANT, { offsetMinutes: -30 })).toBeNull();
    expect(nextRun('0 * * * *', MAX_INSTANT, { offsetMinutes: 30 })).toBeNull();
  });

  it('handles large negative and positive offsets across day/month/year boundaries', () => {
    // 2024-01-01T00:00:00Z with offset -1439 (-23:59) is local 2023-12-31T00:01:00
    expect(matches('1 0 31 12 0', utc(2024, 1, 1, 0, 0, 0), { offsetMinutes: -1439 })).toBe(true);
    // 2024-01-01T00:00:00Z with offset +1439 (+23:59) is local 2024-01-01T23:59:00
    expect(matches('59 23 1 1 1', utc(2024, 1, 1, 0, 0, 0), { offsetMinutes: 1439 })).toBe(true);
    expect(nextRun('0 0 2 1 *', utc(2024, 1, 1, 0, 0, 0), { offsetMinutes: 1439 })).toBe(
      utc(2024, 1, 1, 0, 1, 0),
    );
    expect(prevRun('0 0 31 12 *', utc(2024, 1, 1, 0, 0, 0), { offsetMinutes: -1439 })).toBe(
      utc(2023, 12, 31, 23, 59, 0),
    );
  });

  it('handles century leap year boundary 2096-02-29 -> 2104-02-29 within 3000 days', () => {
    // 2096-02-29 + 2922 days = 2104-02-29
    expect(nextRun('0 0 29 2 *', utc(2096, 2, 29, 0, 0, 0))).toBe(utc(2104, 2, 29, 0, 0, 0));
    expect(prevRun('0 0 29 2 *', utc(2104, 2, 29, 0, 0, 0))).toBe(utc(2096, 2, 29, 0, 0, 0));
  });

  it('handles -0 and exact minute boundaries around epoch', () => {
    expect(nextRun('* * * * *', -0)).toBe(60_000);
    expect(prevRun('* * * * *', -0)).toBe(-60_000);
    expect(matches('* * * * *', -0)).toBe(true);
    expect(nextRun('* * * * *', -1)).toBe(0);
    expect(prevRun('* * * * *', 1)).toBe(0);
    expect(nextRun('0 * * * *', 0, { offsetMinutes: -0 })).toBe(3_600_000);
  });

  it('handles hostile 100k+ character inputs in linear time', () => {
    const t0 = performance.now();
    expect(() => parseCron(`${'*'.repeat(100_000)} * * * *`)).toThrow(SyntaxError);
    expect(() => parseCron(`${'1,'.repeat(50_000)} * * * *`)).toThrow(SyntaxError);
    expect(() => parseCron(' '.repeat(120_000))).toThrow(SyntaxError);
    const validLong = parseCron(`${'1,'.repeat(50_000)}2 * * * *`);
    expect(validLong.minutes).toEqual([1, 2]);
    const elapsed = performance.now() - t0;
    expect(elapsed).toBeLessThan(1000);
  });

  it('supports null-prototype options object safely', () => {
    const opts = Object.assign(Object.create(null) as CronOptions, { offsetMinutes: 60 });
    expect(nextRun('0 2 * * *', utc(2024, 1, 1, 0, 0, 0), opts)).toBe(utc(2024, 1, 1, 1, 0, 0));
  });

  it('enforces strict TypeError and RangeError on invalid argument types and bounds', () => {
    expect(() => parseCron(123 as Loose)).toThrow(TypeError);
    expect(() => parseCron(null as Loose)).toThrow(TypeError);
    expect(() => parseCron(undefined as Loose)).toThrow(TypeError);
    expect(() => nextRun('* * * * *', '0' as Loose)).toThrow(TypeError);
    expect(() => nextRun('* * * * *', true as Loose)).toThrow(TypeError);
    expect(() => nextRun('* * * * *', null as Loose)).toThrow(TypeError);
    expect(() => prevRun('* * * * *', {} as Loose)).toThrow(TypeError);
    expect(() => matches('* * * * *', 0n as Loose)).toThrow(TypeError);
    expect(() => nextRun('* * * * *', 0, null as Loose)).toThrow(TypeError);
    expect(() => nextRun('* * * * *', 0, [] as Loose)).toThrow(TypeError);
    expect(() => nextRun('* * * * *', 0, 'utc' as Loose)).toThrow(TypeError);
    expect(() => nextRun('* * * * *', 0, { offsetMinutes: null as Loose })).toThrow(TypeError);
    expect(() => nextRun('* * * * *', 0, { offsetMinutes: true as Loose })).toThrow(TypeError);
    expect(() => nextRun('* * * * *', 0, { offsetMinutes: '60' as Loose })).toThrow(TypeError);

    expect(() => nextRun('* * * * *', Number.NaN)).toThrow(RangeError);
    expect(() => nextRun('* * * * *', Number.POSITIVE_INFINITY)).toThrow(RangeError);
    expect(() => nextRun('* * * * *', Number.NEGATIVE_INFINITY)).toThrow(RangeError);
    expect(() => nextRun('* * * * *', 1.5)).toThrow(RangeError);
    expect(() => nextRun('* * * * *', MAX_INSTANT + 1)).toThrow(RangeError);
    expect(() => prevRun('* * * * *', -MAX_INSTANT - 1)).toThrow(RangeError);
    expect(() => matches('* * * * *', MAX_INSTANT + 1)).toThrow(RangeError);
    expect(() => nextRun('* * * * *', 0, { offsetMinutes: 1440 })).toThrow(RangeError);
    expect(() => nextRun('* * * * *', 0, { offsetMinutes: -1440 })).toThrow(RangeError);
    expect(() => nextRun('* * * * *', 0, { offsetMinutes: 1.5 })).toThrow(RangeError);
    expect(() => nextRun('* * * * *', 0, { offsetMinutes: Number.NaN })).toThrow(RangeError);
  });
});
