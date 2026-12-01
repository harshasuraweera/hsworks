import { describe, expect, it } from 'vitest';
import { formatOffset, fromLocal, getOffset, isValidTimeZone, toLocal } from '../src/index';

const MIN_INSTANT = -2_208_988_800_000;
const MAX_INSTANT = 7_258_118_400_000;

describe('tz-offset adversarial', () => {
  describe('instant boundaries and negative timestamps', () => {
    it('accepts exact min and max-1 instants for UTC and non-UTC zones', () => {
      expect(getOffset(MIN_INSTANT, 'UTC')).toBe(0);
      expect(getOffset(MAX_INSTANT - 1, 'UTC')).toBe(0);

      const minLocal = toLocal(MIN_INSTANT, 'UTC');
      expect(minLocal).toEqual({
        year: 1900,
        month: 1,
        day: 1,
        hour: 0,
        minute: 0,
        second: 0,
        millisecond: 0,
        weekday: 1,
        offsetMinutes: 0,
      });

      const maxLocal = toLocal(MAX_INSTANT - 1, 'UTC');
      expect(maxLocal).toEqual({
        year: 2199,
        month: 12,
        day: 31,
        hour: 23,
        minute: 59,
        second: 59,
        millisecond: 999,
        weekday: 2,
        offsetMinutes: 0,
      });

      expect(toLocal(MIN_INSTANT, 'America/New_York')).toEqual({
        year: 1899,
        month: 12,
        day: 31,
        hour: 19,
        minute: 0,
        second: 0,
        millisecond: 0,
        weekday: 0,
        offsetMinutes: -300,
      });
    });

    it('handles negative timestamps and floor-mod milliseconds correctly', () => {
      expect(toLocal(-1, 'UTC')).toEqual({
        year: 1969,
        month: 12,
        day: 31,
        hour: 23,
        minute: 59,
        second: 59,
        millisecond: 999,
        weekday: 3,
        offsetMinutes: 0,
      });

      expect(toLocal(-1, 'America/New_York')).toEqual({
        year: 1969,
        month: 12,
        day: 31,
        hour: 18,
        minute: 59,
        second: 59,
        millisecond: 999,
        weekday: 3,
        offsetMinutes: -300,
      });

      // -0 should normalize cleanly to 0
      expect(Object.is(getOffset(-0, 'UTC'), 0)).toBe(true);
      expect(Object.is(fromLocal({ year: 1970, month: 1, day: 1, hour: -0 }, 'UTC'), 0)).toBe(true);
    });

    it('rejects out-of-range and non-integer instants', () => {
      expect(() => getOffset(MIN_INSTANT - 1, 'UTC')).toThrow(RangeError);
      expect(() => getOffset(MAX_INSTANT, 'UTC')).toThrow(RangeError);
      expect(() => toLocal(MIN_INSTANT - 1, 'UTC')).toThrow(RangeError);
      expect(() => toLocal(MAX_INSTANT, 'UTC')).toThrow(RangeError);

      for (const bad of [
        Number.NaN,
        Number.POSITIVE_INFINITY,
        Number.NEGATIVE_INFINITY,
        1.5,
        -0.5,
      ]) {
        expect(() => getOffset(bad, 'UTC')).toThrow(RangeError);
        expect(() => toLocal(bad, 'UTC')).toThrow(RangeError);
      }

      for (const bad of ['0', null, undefined, true, false, {}, [], 0n] as unknown[]) {
        expect(() => getOffset(bad as number, 'UTC')).toThrow(TypeError);
        expect(() => toLocal(bad as number, 'UTC')).toThrow(TypeError);
      }
    });
  });

  describe('time zone validation and hostile names', () => {
    it('rejects non-strings, malformed names, offset strings, control chars, and path traversal', () => {
      const invalidNames: unknown[] = [
        null,
        undefined,
        0,
        true,
        {},
        [],
        Symbol('UTC'),
        '',
        ' ',
        '  UTC',
        'UTC  ',
        'UTC\n',
        'America/New_York\n',
        'Europe/Paris\u0000',
        '../etc/passwd',
        '/etc/localtime',
        '+05:00',
        '-05:00',
        '+00:00',
        '0UTC',
        'GMT+5',
        'GMT-5',
        'UTC+1',
        'America/New York',
        'Europe/París',
        'Asia/東京',
        'Mars/Phobos',
        'A'.repeat(65),
      ];

      for (const tz of invalidNames) {
        expect(isValidTimeZone(tz)).toBe(false);
        if (typeof tz === 'string') {
          expect(() => getOffset(0, tz)).toThrow(RangeError);
          expect(() => toLocal(0, tz)).toThrow(RangeError);
          expect(() => fromLocal({ year: 2024, month: 1, day: 1 }, tz)).toThrow(RangeError);
        } else {
          expect(() => getOffset(0, tz as string)).toThrow(TypeError);
          expect(() => toLocal(0, tz as string)).toThrow(TypeError);
          expect(() => fromLocal({ year: 2024, month: 1, day: 1 }, tz as string)).toThrow(
            TypeError,
          );
        }
      }
    });

    it('accepts POSIX-sign Etc/GMT zones and checks database consistency across repeated lookups', () => {
      expect(isValidTimeZone('UTC')).toBe(true);
      expect(isValidTimeZone('Etc/GMT+5')).toBe(true);
      expect(isValidTimeZone('Etc/GMT-5')).toBe(true);
      expect(getOffset(0, 'Etc/GMT+5')).toBe(-300);
      expect(getOffset(0, 'Etc/GMT-5')).toBe(300);
      // Repeated calls (cached) return identical results
      expect(getOffset(0, 'Etc/GMT+5')).toBe(-300);
      expect(getOffset(Date.UTC(2024, 6, 15, 12), 'America/New_York')).toBe(-240);
      expect(getOffset(Date.UTC(2024, 6, 15, 12), 'America/New_York')).toBe(-240);
    });

    it('handles huge hostile timeZone strings in O(1) time', () => {
      const hostile = `America/${'a'.repeat(200_000)}`;
      const start = performance.now();
      for (let i = 0; i < 1000; i += 1) {
        expect(isValidTimeZone(hostile)).toBe(false);
      }
      expect(performance.now() - start).toBeLessThan(200);
      expect(() => getOffset(0, hostile)).toThrow(RangeError);
    });
  });

  describe('toLocal and fromLocal edge cases and roundtrips', () => {
    it('supports roundtrip from toLocal output (ignoring extra properties)', () => {
      const instants = [
        MIN_INSTANT,
        -1,
        0,
        Date.UTC(2024, 0, 15, 12, 34, 56, 789),
        Date.UTC(2024, 2, 10, 6, 59, 59, 999),
        Date.UTC(2024, 2, 10, 7, 0, 0, 0),
        Date.UTC(2024, 6, 15, 12, 0, 0, 123),
        MAX_INSTANT - 1,
      ];

      for (const instant of instants) {
        for (const tz of ['UTC', 'Asia/Kolkata', 'Pacific/Chatham', 'Pacific/Auckland']) {
          const local = toLocal(instant, tz);
          expect(fromLocal(local, tz, { disambiguation: 'reject' })).toBe(instant);
        }
      }
    });

    it('handles exact gap start and overlap boundaries', () => {
      // 02:00 exact start of spring-forward gap in New York
      const gapStart = { year: 2024, month: 3, day: 10, hour: 2, minute: 0 };
      expect(() => fromLocal(gapStart, 'America/New_York', { disambiguation: 'reject' })).toThrow(
        RangeError,
      );
      expect(fromLocal(gapStart, 'America/New_York', { disambiguation: 'compatible' })).toBe(
        Date.UTC(2024, 2, 10, 7, 0, 0, 0),
      );
      expect(fromLocal(gapStart, 'America/New_York', { disambiguation: 'earlier' })).toBe(
        Date.UTC(2024, 2, 10, 6, 0, 0, 0),
      );

      // 01:00 exact start of fall-back overlap in New York
      const overlapStart = { year: 2024, month: 11, day: 3, hour: 1, minute: 0 };
      expect(fromLocal(overlapStart, 'America/New_York', { disambiguation: 'earlier' })).toBe(
        Date.UTC(2024, 10, 3, 5, 0, 0, 0),
      );
      expect(fromLocal(overlapStart, 'America/New_York', { disambiguation: 'later' })).toBe(
        Date.UTC(2024, 10, 3, 6, 0, 0, 0),
      );

      // 02:00 first valid local time after fall-back overlap ends is unique
      const afterOverlap = { year: 2024, month: 11, day: 3, hour: 2, minute: 0 };
      expect(fromLocal(afterOverlap, 'America/New_York', { disambiguation: 'reject' })).toBe(
        Date.UTC(2024, 10, 3, 7, 0, 0, 0),
      );
    });

    it('handles 30-minute DST transitions in Australia/Lord_Howe', () => {
      // 2024-04-07 01:45 repeats (+11:00 -> +10:30)
      const overlap = { year: 2024, month: 4, day: 7, hour: 1, minute: 45 };
      expect(fromLocal(overlap, 'Australia/Lord_Howe', { disambiguation: 'earlier' })).toBe(
        Date.UTC(2024, 3, 6, 14, 45, 0, 0),
      );
      expect(fromLocal(overlap, 'Australia/Lord_Howe', { disambiguation: 'later' })).toBe(
        Date.UTC(2024, 3, 6, 15, 15, 0, 0),
      );
    });

    it('validates Gregorian leap years and calendar days strictly', () => {
      expect(fromLocal({ year: 2024, month: 2, day: 29 }, 'UTC')).toBe(
        Date.UTC(2024, 1, 29, 0, 0, 0, 0),
      );
      expect(fromLocal({ year: 2000, month: 2, day: 29 }, 'UTC')).toBe(
        Date.UTC(2000, 1, 29, 0, 0, 0, 0),
      );
      expect(() => fromLocal({ year: 2023, month: 2, day: 29 }, 'UTC')).toThrow(RangeError);
      expect(() => fromLocal({ year: 2100, month: 2, day: 29 }, 'UTC')).toThrow(RangeError);
      expect(() => fromLocal({ year: 2024, month: 4, day: 31 }, 'UTC')).toThrow(RangeError);
      expect(() => fromLocal({ year: 2024, month: 0, day: 1 }, 'UTC')).toThrow(RangeError);
      expect(() => fromLocal({ year: 2024, month: 13, day: 1 }, 'UTC')).toThrow(RangeError);
      expect(() => fromLocal({ year: 2024, month: 1, day: 0 }, 'UTC')).toThrow(RangeError);
      expect(() => fromLocal({ year: 2024, month: 1, day: 32 }, 'UTC')).toThrow(RangeError);
    });

    it('validates time part limits and resulting instant bounds', () => {
      expect(() => fromLocal({ year: 2024, month: 1, day: 1, hour: 24 }, 'UTC')).toThrow(
        RangeError,
      );
      expect(() => fromLocal({ year: 2024, month: 1, day: 1, minute: 60 }, 'UTC')).toThrow(
        RangeError,
      );
      expect(() => fromLocal({ year: 2024, month: 1, day: 1, second: 60 }, 'UTC')).toThrow(
        RangeError,
      );
      expect(() => fromLocal({ year: 2024, month: 1, day: 1, millisecond: 1000 }, 'UTC')).toThrow(
        RangeError,
      );
      expect(() => fromLocal({ year: 2024, month: 1, day: 1, hour: -1 }, 'UTC')).toThrow(
        RangeError,
      );
      expect(() => fromLocal({ year: 0, month: 1, day: 1 }, 'UTC')).toThrow(RangeError);
      expect(() => fromLocal({ year: 10000, month: 1, day: 1 }, 'UTC')).toThrow(RangeError);

      // Valid year 1..9999 parts whose resulting instant is outside [1900, 2200)
      expect(() => fromLocal({ year: 1, month: 1, day: 1 }, 'UTC')).toThrow(RangeError);
      expect(() => fromLocal({ year: 50, month: 1, day: 1 }, 'UTC')).toThrow(RangeError);
      expect(() => fromLocal({ year: 9999, month: 12, day: 31 }, 'UTC')).toThrow(RangeError);
      expect(() => fromLocal({ year: 2200, month: 1, day: 1 }, 'UTC')).toThrow(RangeError);

      // Boundary crosses into/out of [1900-01-01, 2200-01-01) via zone offset
      expect(fromLocal({ year: 1899, month: 12, day: 31, hour: 19 }, 'America/New_York')).toBe(
        MIN_INSTANT,
      );
      expect(() =>
        fromLocal(
          { year: 1899, month: 12, day: 31, hour: 18, minute: 59, second: 59, millisecond: 999 },
          'America/New_York',
        ),
      ).toThrow(RangeError);
      expect(fromLocal({ year: 2200, month: 1, day: 1, hour: 0 }, 'Asia/Tokyo')).toBe(
        Date.UTC(2199, 11, 31, 15, 0, 0, 0),
      );
      expect(() =>
        fromLocal({ year: 2199, month: 12, day: 31, hour: 19 }, 'America/New_York'),
      ).toThrow(RangeError);
    });

    it('rejects bad types, missing parts, null optional parts, and bad options', () => {
      for (const bad of [null, undefined, 42, '2024-01-01', [], true] as unknown[]) {
        expect(() => fromLocal(bad as never, 'UTC')).toThrow(TypeError);
      }

      expect(() => fromLocal({ month: 1, day: 1 } as never, 'UTC')).toThrow(TypeError);
      expect(() => fromLocal({ year: 2024, day: 1 } as never, 'UTC')).toThrow(TypeError);
      expect(() => fromLocal({ year: 2024, month: 1 } as never, 'UTC')).toThrow(TypeError);
      expect(() => fromLocal({ year: 2024, month: 1, day: 1, hour: null } as never, 'UTC')).toThrow(
        TypeError,
      );
      expect(() => fromLocal({ year: 2024.5, month: 1, day: 1 }, 'UTC')).toThrow(TypeError);
      expect(() => fromLocal({ year: Number.NaN, month: 1, day: 1 }, 'UTC')).toThrow(TypeError);
      expect(() =>
        fromLocal({ year: 2024, month: 1, day: 1, millisecond: '0' } as never, 'UTC'),
      ).toThrow(TypeError);

      expect(() => fromLocal({ year: 2024, month: 1, day: 1 }, 'UTC', null as never)).toThrow(
        TypeError,
      );
      expect(() =>
        fromLocal({ year: 2024, month: 1, day: 1 }, 'UTC', { disambiguation: null } as never),
      ).toThrow(TypeError);
      expect(() =>
        fromLocal({ year: 2024, month: 1, day: 1 }, 'UTC', { disambiguation: 'nearest' } as never),
      ).toThrow(RangeError);

      // Undefined optional parts default to 0
      expect(
        fromLocal({ year: 2024, month: 1, day: 1, hour: undefined, minute: undefined }, 'UTC'),
      ).toBe(Date.UTC(2024, 0, 1, 0, 0, 0, 0));

      // Prototype-pollution keys on parts object are ignored safely
      const polluted = JSON.parse(
        '{"year":2024,"month":1,"day":1,"__proto__":{"polluted":true},"constructor":"bad"}',
      );
      expect(fromLocal(polluted, 'UTC')).toBe(Date.UTC(2024, 0, 1, 0, 0, 0, 0));
      expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    });
  });

  describe('formatOffset edge cases', () => {
    it('handles extremes and signs', () => {
      expect(formatOffset(1439)).toBe('+23:59');
      expect(formatOffset(-1439)).toBe('-23:59');
      expect(formatOffset(1439, { colon: false })).toBe('+2359');
      expect(formatOffset(-1439, { colon: false })).toBe('-2359');
      expect(formatOffset(-0)).toBe('+00:00');
      expect(formatOffset(-5, { colon: false })).toBe('-0005');
    });

    it('throws TypeError or RangeError on invalid arguments', () => {
      expect(() => formatOffset(1440)).toThrow(RangeError);
      expect(() => formatOffset(-1440)).toThrow(RangeError);
      expect(() => formatOffset(1.5)).toThrow(RangeError);
      expect(() => formatOffset(Number.NaN)).toThrow(RangeError);
      expect(() => formatOffset(Number.POSITIVE_INFINITY)).toThrow(RangeError);

      for (const bad of ['330', null, undefined, true, {}] as unknown[]) {
        expect(() => formatOffset(bad as number)).toThrow(TypeError);
      }

      expect(() => formatOffset(0, null as never)).toThrow(TypeError);
      expect(() => formatOffset(0, { colon: null } as never)).toThrow(TypeError);
      expect(() => formatOffset(0, { colon: 'false' } as never)).toThrow(TypeError);
    });
  });
});
