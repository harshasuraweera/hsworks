// Shared test vectors and README tests for cron-next.
// Mirrored in packages/py/cron-next/tests/test_cron_next.py.
import { describe, expect, it } from 'vitest';
import { type CronOptions, matches, nextRun, parseCron, prevRun } from '../src/index';

const utc = (
  year: number,
  month: number,
  day: number,
  hour = 0,
  minute = 0,
  second = 0,
  ms = 0,
): number => Date.UTC(year, month - 1, day, hour, minute, second, ms);

describe('cron-next shared vectors', () => {
  const nextVectors: Array<[string, number, CronOptions | undefined, number | null]> = [
    ['*/15 * * * *', utc(2024, 1, 1, 0, 0, 0), undefined, utc(2024, 1, 1, 0, 15, 0)],
    ['*/15 * * * *', utc(2024, 1, 1, 0, 7, 30), undefined, utc(2024, 1, 1, 0, 15, 0)],
    ['*/15 * * * *', utc(2024, 1, 1, 0, 45, 0), undefined, utc(2024, 1, 1, 1, 0, 0)],
    ['* * * * *', utc(2024, 1, 1, 0, 0, 59, 999), undefined, utc(2024, 1, 1, 0, 1, 0)],
    ['0 9 * * 1-5', utc(2024, 1, 5, 9, 0, 0), undefined, utc(2024, 1, 8, 9, 0, 0)],
    ['30 2 29 2 *', utc(2024, 3, 1, 0, 0, 0), undefined, utc(2028, 2, 29, 2, 30, 0)],
    ['0 0 13 * 5', utc(2024, 1, 1, 0, 0, 0), undefined, utc(2024, 1, 5, 0, 0, 0)],
    ['0 0 13 * 5', utc(2024, 1, 12, 0, 0, 0), undefined, utc(2024, 1, 13, 0, 0, 0)],
    ['0 0 13 * 5', utc(2024, 1, 13, 0, 0, 0), undefined, utc(2024, 1, 19, 0, 0, 0)],
    ['0 0 */2 * 1', utc(2024, 1, 1, 0, 0, 0), undefined, utc(2024, 1, 15, 0, 0, 0)],
    ['0 12 * JAN-MAR MON', utc(2024, 1, 1, 0, 0, 0), undefined, utc(2024, 1, 1, 12, 0, 0)],
    ['@daily', utc(2024, 1, 1, 12, 0, 0), undefined, utc(2024, 1, 2, 0, 0, 0)],
    ['@weekly', utc(2024, 1, 1, 0, 0, 0), undefined, utc(2024, 1, 7, 0, 0, 0)],
    ['@yearly', utc(2024, 1, 1, 0, 0, 0), undefined, utc(2025, 1, 1, 0, 0, 0)],
    ['0 9 * * *', utc(2024, 1, 1, 0, 0, 0), { offsetMinutes: 330 }, utc(2024, 1, 1, 3, 30, 0)],
    ['0 9 * * *', utc(2024, 1, 1, 0, 0, 0), { offsetMinutes: -300 }, utc(2024, 1, 1, 14, 0, 0)],
    ['0 0 30 2 *', utc(2024, 1, 1, 0, 0, 0), undefined, null],
  ];

  it.each(nextVectors)('nextRun(%j, %i, %j) -> %j', (expr, after, opts, expected) => {
    expect(nextRun(expr, after, opts)).toBe(expected);
  });

  it('prevRun shared vectors', () => {
    expect(prevRun('0 * * * *', utc(2024, 1, 1, 10, 30, 0))).toBe(utc(2024, 1, 1, 10, 0, 0));
    expect(prevRun('0 * * * *', utc(2024, 1, 1, 10, 0, 0))).toBe(utc(2024, 1, 1, 9, 0, 0));
  });

  it('matches shared vectors', () => {
    expect(matches('0 0 * * 7', utc(2024, 1, 7, 0, 0, 30))).toBe(true);
    expect(matches('0 0 * * 0', utc(2024, 1, 8, 0, 0, 0))).toBe(false);
  });

  it('parseCron shared vectors', () => {
    const s1 = parseCron('*/20 1 * * 7');
    expect(s1).toEqual({
      minutes: [0, 20, 40],
      hours: [1],
      daysOfMonth: Array.from({ length: 31 }, (_, i) => i + 1),
      months: Array.from({ length: 12 }, (_, i) => i + 1),
      daysOfWeek: [0],
      domRestricted: false,
      dowRestricted: true,
    });

    const s2 = parseCron('0 0 1,15 jan,JUL mon-fri');
    expect(s2).toEqual({
      minutes: [0],
      hours: [0],
      daysOfMonth: [1, 15],
      months: [1, 7],
      daysOfWeek: [1, 2, 3, 4, 5],
      domRestricted: true,
      dowRestricted: true,
    });
  });

  it.each([
    '* * * *',
    '60 * * * *',
    '5-1 * * * *',
    '*/0 * * * *',
    '1/5 * * * *',
    '? * * * *',
    '@reboot',
    'jan * * * *',
  ])('rejects invalid vector %j with SyntaxError', (expr) => {
    expect(() => parseCron(expr)).toThrow(SyntaxError);
  });

  it('README examples', () => {
    const t = Date.UTC(2024, 0, 1, 0, 7, 30);
    expect(new Date(nextRun('*/15 * * * *', t) ?? 0).toISOString()).toBe(
      '2024-01-01T00:15:00.000Z',
    );
    expect(new Date(prevRun('0 * * * *', t) ?? 0).toISOString()).toBe('2024-01-01T00:00:00.000Z');
    expect(new Date(nextRun('0 9 * * *', t, { offsetMinutes: 330 }) ?? 0).toISOString()).toBe(
      '2024-01-01T03:30:00.000Z',
    );
    expect(matches('0 0 * * 7', Date.UTC(2024, 0, 7))).toBe(true);
    expect(parseCron('*/20 1 * * 7').minutes).toEqual([0, 20, 40]);
  });
});

describe('cron-next core behaviour', () => {
  it('expands all supported macros', () => {
    expect(parseCron('@yearly')).toEqual(parseCron('0 0 1 1 *'));
    expect(parseCron('@ANNUALLY')).toEqual(parseCron('0 0 1 1 *'));
    expect(parseCron('@monthly')).toEqual(parseCron('0 0 1 * *'));
    expect(parseCron('@weekly')).toEqual(parseCron('0 0 * * 0'));
    expect(parseCron('@daily')).toEqual(parseCron('0 0 * * *'));
    expect(parseCron('@Midnight')).toEqual(parseCron('0 0 * * *'));
    expect(parseCron('  \t@HOURLY\t  ')).toEqual(parseCron('0 * * * *'));
  });

  it('handles 31-day months and 2100 non-leap year', () => {
    expect(nextRun('0 0 31 * *', utc(2024, 3, 31, 0, 0, 0))).toBe(utc(2024, 5, 31, 0, 0, 0));
    expect(nextRun('0 0 29 2 *', utc(2100, 2, 28, 0, 0, 0))).toBe(utc(2104, 2, 29, 0, 0, 0));
    expect(nextRun('0 0 1 3 *', utc(2100, 2, 28, 0, 0, 0))).toBe(utc(2100, 3, 1, 0, 0, 0));
    expect(prevRun('0 0 28 2 *', utc(2100, 3, 1, 0, 0, 0))).toBe(utc(2100, 2, 28, 0, 0, 0));
  });

  it('handles negative timestamps before 1970', () => {
    expect(nextRun('0 0 1 1 *', utc(1969, 12, 31, 23, 59, 0))).toBe(0);
    expect(nextRun('0 0 1 1 *', utc(1960, 6, 15, 12, 30, 0))).toBe(utc(1961, 1, 1, 0, 0, 0));
    expect(prevRun('0 0 1 1 *', 0)).toBe(utc(1969, 1, 1, 0, 0, 0));
    expect(matches('59 23 31 12 *', -1)).toBe(true);
  });

  it('respects the 3000-day search window', () => {
    // '0 0 */30 2 0' matches Feb 1 only when it falls on Sunday (2015-02-01 and 2026-02-01, 4018 days apart).
    const first = utc(2015, 2, 1, 0, 0, 0);
    const second = utc(2026, 2, 1, 0, 0, 0);
    expect(nextRun('0 0 */30 2 0', second - 3000 * 86_400_000)).toBe(second);
    expect(nextRun('0 0 */30 2 0', second - 3001 * 86_400_000)).toBeNull();
    expect(prevRun('0 0 */30 2 0', first + 3000 * 86_400_000)).toBe(first);
    expect(prevRun('0 0 */30 2 0', first + 3001 * 86_400_000)).toBeNull();
  });

  it('handles names mixed with numbers and stepped ranges', () => {
    const s = parseCron('0 0 * jan,3-5 1,wed-fri,MON-FRI/2');
    expect(s.months).toEqual([1, 3, 4, 5]);
    expect(s.daysOfWeek).toEqual([1, 3, 4, 5]);
  });

  it('handles prevRun across midnight and sub-millisecond boundaries', () => {
    expect(prevRun('* * * * *', utc(2024, 1, 1, 0, 0, 0))).toBe(utc(2023, 12, 31, 23, 59, 0));
    expect(prevRun('* * * * *', utc(2024, 1, 1, 0, 0, 0, 1))).toBe(utc(2024, 1, 1, 0, 0, 0));
    expect(nextRun('* * * * *', utc(2024, 1, 1, 23, 59, 30))).toBe(utc(2024, 1, 2, 0, 0, 0));
    expect(prevRun('30 23 * * *', utc(2024, 1, 2, 0, 0, 0))).toBe(utc(2024, 1, 1, 23, 30, 0));
  });
});
