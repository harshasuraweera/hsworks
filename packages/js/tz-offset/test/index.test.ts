import { describe, expect, it } from 'vitest';
import { formatOffset, fromLocal, getOffset, isValidTimeZone, toLocal } from '../src/index';

describe('tz-offset shared vectors', () => {
  it('computes offsets for standard, half-hour, 45-min, and DST zones', () => {
    const jan = Date.UTC(2024, 0, 15, 12, 0, 0, 0);
    const jul = Date.UTC(2024, 6, 15, 12, 0, 0, 0);

    expect(getOffset(jan, 'America/New_York')).toBe(-300);
    expect(getOffset(jul, 'America/New_York')).toBe(-240);
    expect(getOffset(jan, 'Asia/Kolkata')).toBe(330);
    expect(getOffset(jan, 'Asia/Kathmandu')).toBe(345);
    expect(getOffset(jan, 'Europe/London')).toBe(0);
    expect(getOffset(jul, 'Europe/London')).toBe(60);
    expect(getOffset(jan, 'Australia/Sydney')).toBe(660);
    expect(getOffset(jul, 'Australia/Sydney')).toBe(600);
    expect(getOffset(jan, 'Australia/Lord_Howe')).toBe(660);
    expect(getOffset(jul, 'Australia/Lord_Howe')).toBe(630);
    expect(getOffset(jan, 'Pacific/Chatham')).toBe(825);
    expect(getOffset(jul, 'Pacific/Chatham')).toBe(765);
    expect(getOffset(jan, 'America/St_Johns')).toBe(-210);
    expect(getOffset(0, 'UTC')).toBe(0);
  });

  it('switches offset at the exact transition millisecond', () => {
    expect(getOffset(Date.UTC(2024, 2, 10, 6, 59, 59, 999), 'America/New_York')).toBe(-300);
    expect(getOffset(Date.UTC(2024, 2, 10, 7, 0, 0, 0), 'America/New_York')).toBe(-240);
  });

  it('converts instants to local calendar fields', () => {
    expect(toLocal(Date.UTC(2024, 2, 10, 7, 0, 0, 0), 'America/New_York')).toEqual({
      year: 2024,
      month: 3,
      day: 10,
      hour: 3,
      minute: 0,
      second: 0,
      millisecond: 0,
      weekday: 0,
      offsetMinutes: -240,
    });

    expect(toLocal(Date.UTC(2024, 2, 10, 6, 59, 59, 999), 'America/New_York')).toEqual({
      year: 2024,
      month: 3,
      day: 10,
      hour: 1,
      minute: 59,
      second: 59,
      millisecond: 999,
      weekday: 0,
      offsetMinutes: -300,
    });
  });

  it('converts unambiguous local parts to instants', () => {
    expect(
      fromLocal({ year: 2024, month: 6, day: 1, hour: 12, minute: 0 }, 'America/New_York'),
    ).toBe(Date.UTC(2024, 5, 1, 16, 0, 0, 0));

    expect(fromLocal({ year: 2024, month: 1, day: 1, hour: 0, minute: 0 }, 'Asia/Kolkata')).toBe(
      Date.UTC(2023, 11, 31, 18, 30, 0, 0),
    );
  });

  it('disambiguates northern hemisphere spring-forward gaps', () => {
    const gap = { year: 2024, month: 3, day: 10, hour: 2, minute: 30 };
    expect(fromLocal(gap, 'America/New_York')).toBe(Date.UTC(2024, 2, 10, 7, 30, 0, 0));
    expect(fromLocal(gap, 'America/New_York', { disambiguation: 'compatible' })).toBe(
      Date.UTC(2024, 2, 10, 7, 30, 0, 0),
    );
    expect(fromLocal(gap, 'America/New_York', { disambiguation: 'later' })).toBe(
      Date.UTC(2024, 2, 10, 7, 30, 0, 0),
    );
    expect(fromLocal(gap, 'America/New_York', { disambiguation: 'earlier' })).toBe(
      Date.UTC(2024, 2, 10, 6, 30, 0, 0),
    );
    expect(() => fromLocal(gap, 'America/New_York', { disambiguation: 'reject' })).toThrow(
      RangeError,
    );
  });

  it('disambiguates northern hemisphere fall-back overlaps', () => {
    const overlap = { year: 2024, month: 11, day: 3, hour: 1, minute: 30 };
    expect(fromLocal(overlap, 'America/New_York')).toBe(Date.UTC(2024, 10, 3, 5, 30, 0, 0));
    expect(fromLocal(overlap, 'America/New_York', { disambiguation: 'compatible' })).toBe(
      Date.UTC(2024, 10, 3, 5, 30, 0, 0),
    );
    expect(fromLocal(overlap, 'America/New_York', { disambiguation: 'earlier' })).toBe(
      Date.UTC(2024, 10, 3, 5, 30, 0, 0),
    );
    expect(fromLocal(overlap, 'America/New_York', { disambiguation: 'later' })).toBe(
      Date.UTC(2024, 10, 3, 6, 30, 0, 0),
    );
    expect(() => fromLocal(overlap, 'America/New_York', { disambiguation: 'reject' })).toThrow(
      RangeError,
    );
  });

  it('disambiguates southern hemisphere DST transitions', () => {
    const overlap = { year: 2024, month: 4, day: 7, hour: 2, minute: 30 };
    expect(fromLocal(overlap, 'Australia/Sydney')).toBe(Date.UTC(2024, 3, 6, 15, 30, 0, 0));
    expect(fromLocal(overlap, 'Australia/Sydney', { disambiguation: 'later' })).toBe(
      Date.UTC(2024, 3, 6, 16, 30, 0, 0),
    );

    const gap = { year: 2024, month: 10, day: 6, hour: 2, minute: 30 };
    expect(fromLocal(gap, 'Australia/Sydney')).toBe(Date.UTC(2024, 9, 5, 16, 30, 0, 0));
    expect(fromLocal(gap, 'Australia/Sydney', { disambiguation: 'earlier' })).toBe(
      Date.UTC(2024, 9, 5, 15, 30, 0, 0),
    );
  });

  it('formats offsets', () => {
    expect(formatOffset(330)).toBe('+05:30');
    expect(formatOffset(-210)).toBe('-03:30');
    expect(formatOffset(0)).toBe('+00:00');
    expect(formatOffset(-5)).toBe('-00:05');
    expect(formatOffset(0, { colon: false })).toBe('+0000');
  });

  it('validates time zone names', () => {
    expect(isValidTimeZone('Europe/Paris')).toBe(true);
    expect(isValidTimeZone('Mars/Phobos')).toBe(false);
    expect(isValidTimeZone('')).toBe(false);
    expect(isValidTimeZone('+05:00')).toBe(false);
    expect(isValidTimeZone(42)).toBe(false);
  });

  it('throws expected errors for invalid zones, instant bounds, and impossible dates', () => {
    expect(() => getOffset(0, 'Mars/Phobos')).toThrow(RangeError);
    expect(() => getOffset(-2_208_988_800_001, 'UTC')).toThrow(RangeError);
    expect(() => getOffset(7_258_118_400_000, 'UTC')).toThrow(RangeError);
    expect(() => fromLocal({ year: 2024, month: 2, day: 30 }, 'UTC')).toThrow(RangeError);
  });

  it('matches all README usage examples', () => {
    expect(isValidTimeZone('Europe/Paris')).toBe(true);
    expect(getOffset(Date.UTC(2024, 6, 15, 12), 'America/New_York')).toBe(-240);
    expect(formatOffset(330)).toBe('+05:30');
    expect(toLocal(Date.UTC(2024, 2, 10, 7), 'America/New_York')).toEqual({
      year: 2024,
      month: 3,
      day: 10,
      hour: 3,
      minute: 0,
      second: 0,
      millisecond: 0,
      weekday: 0,
      offsetMinutes: -240,
    });
    expect(
      fromLocal({ year: 2024, month: 3, day: 10, hour: 2, minute: 30 }, 'America/New_York'),
    ).toBe(1710055800000);
    expect(
      fromLocal({ year: 2024, month: 11, day: 3, hour: 1, minute: 30 }, 'America/New_York', {
        disambiguation: 'later',
      }),
    ).toBe(1730615400000);
  });
});
