import vm from 'node:vm';
import { describe, expect, it } from 'vitest';
import { type RelativeTimeOptions, relativeTime } from '../src/index';

const BASE = 1_704_067_200_000;

describe('relativeTime adversarial', () => {
  it('handles every unit threshold in truncate and round modes', () => {
    const cases: Array<[number, boolean, string]> = [
      // now / second boundary
      [999, false, 'just now'],
      [-999, false, 'just now'],
      [1_000, false, 'in 1s'],
      [-1_000, false, '1s ago'],
      [499, true, 'just now'],
      [-499, true, 'just now'],
      [500, true, 'in 1s'],
      [-500, true, '1s ago'],
      [1_499, true, 'in 1s'],
      [1_500, true, 'in 2s'],
      // second / minute boundary
      [59_999, false, 'in 59s'],
      [60_000, false, 'in 1m'],
      [59_499, true, 'in 59s'],
      [59_500, true, 'in 1m'],
      // minute / hour boundary
      [3_599_999, false, 'in 59m'],
      [3_600_000, false, 'in 1h'],
      [3_569_999, true, 'in 59m'],
      [3_570_000, true, 'in 1h'],
      [-3_570_000, true, '1h ago'],
      // hour / day boundary
      [86_399_999, false, 'in 23h'],
      [86_400_000, false, 'in 1d'],
      [84_599_999, true, 'in 23h'],
      [84_600_000, true, 'in 1d'],
      // day / week boundary
      [604_799_999, false, 'in 6d'],
      [604_800_000, false, 'in 1w'],
      [561_599_999, true, 'in 6d'],
      [561_600_000, true, 'in 1w'],
      // week / month boundary (30 days = 4w + 2d; 4.5w = 31.5d > 30d so never rounds to 5w)
      [2_591_999_999, false, 'in 4w'],
      [2_591_999_999, true, 'in 4w'],
      [2_592_000_000, false, 'in 1mo'],
      // month / year boundary (365 days = 12mo + 5d; 12.5mo = 375d > 365d so stays 12mo)
      [31_535_999_999, false, 'in 12mo'],
      [31_535_999_999, true, 'in 12mo'],
      [31_536_000_000, false, 'in 1y'],
    ];

    for (const [diff, round, expected] of cases) {
      expect(relativeTime(BASE + diff, { now: BASE, round })).toBe(expected);
    }
  });

  it('floors fractional milliseconds before subtracting', () => {
    expect(relativeTime(1_000.9, { now: 0.1 })).toBe('in 1s');
    expect(relativeTime(999.9, { now: 0.0 })).toBe('just now');
    expect(relativeTime(999.9, { now: -0.1 })).toBe('in 1s');
    expect(relativeTime(-0.1, { now: 0 })).toBe('just now');
    expect(relativeTime(-1_000.1, { now: -0.9 })).toBe('1s ago');
    expect(relativeTime(-1_000.1, { now: 0 })).toBe('1s ago');
    expect(relativeTime(-0, { now: -0 })).toBe('just now');
  });

  it('avoids float64 division rounding errors near MAX_SAFE_INTEGER', () => {
    // 285_616 * 31_536_000_000 - 1 = 9_007_185_715_999_999
    const date = 4_503_592_858_000_000;
    const now = -4_503_592_857_999_999;
    expect(relativeTime(date, { now })).toBe('in 285615y');
    expect(relativeTime(date, { now, round: true })).toBe('in 285616y');
    expect(relativeTime(now, { now: date })).toBe('285615y ago');

    // Exact boundary at 2**53 - 1 = 9_007_199_254_740_991
    const maxDate = 4_503_599_627_370_496;
    const minNow = -4_503_599_627_370_495;
    expect(relativeTime(maxDate, { now: minNow })).toBe('in 285616y');
    expect(relativeTime(maxDate, { now: minNow, long: true })).toBe('in 285616 years');

    // One step past 2**53 - 1
    expect(() => relativeTime(maxDate, { now: minNow - 1 })).toThrow(RangeError);
    expect(() => relativeTime(minNow - 1, { now: maxDate })).toThrow(RangeError);
  });

  it('handles extreme ±8.64e15 ms timestamps when difference is safe', () => {
    const max = 8_640_000_000_000_000;
    expect(relativeTime(max, { now: max - 1_000 })).toBe('in 1s');
    expect(relativeTime(-max, { now: -max + 1_000 })).toBe('1s ago');
    expect(relativeTime(new Date(max), { now: new Date(max) })).toBe('just now');
    expect(relativeTime(new Date(-max), { now: new Date(-max) })).toBe('just now');

    expect(() => relativeTime(max + 1, { now: max })).toThrow(RangeError);
    expect(() => relativeTime(-max - 1, { now: -max })).toThrow(RangeError);
    expect(() => relativeTime(0, { now: max + 1 })).toThrow(RangeError);
  });

  it('supports cross-realm Date and null-prototype options', () => {
    const realmDate = vm.runInNewContext('new Date(1704067200000)') as Date;
    const opts = Object.assign(Object.create(null) as RelativeTimeOptions, {
      now: 1_704_153_600_000,
      long: true,
    });
    expect(relativeTime(realmDate, opts)).toBe('1 day ago');
  });

  it('is safe against prototype pollution and fake Date objects', () => {
    const malicious = JSON.parse('{"__proto__": {"long": true}}') as RelativeTimeOptions;
    expect(relativeTime(BASE - 1_000, { ...malicious, now: BASE })).toBe('1s ago');
    expect(relativeTime(BASE - 1_000, Object.assign(malicious, { now: BASE }))).toBe('1s ago');
    expect(({} as Record<string, unknown>).long).toBeUndefined();

    const fakeDate = Object.create(Date.prototype) as Date;
    expect(() => relativeTime(fakeDate, { now: BASE })).toThrow(TypeError);
    const spoofedTag = { [Symbol.toStringTag]: 'Date' } as unknown as Date;
    expect(() => relativeTime(spoofedTag, { now: BASE })).toThrow(TypeError);
  });

  it('rejects non-plain options and bad types', () => {
    for (const badOpts of [null, [], 'str', 42, true, new Date(BASE)]) {
      expect(() => relativeTime(BASE, badOpts as unknown as RelativeTimeOptions)).toThrow(
        TypeError,
      );
    }
    for (const badVal of [undefined, null, '1000', 1000n, true, false, {}, [], () => 0]) {
      expect(() => relativeTime(badVal as unknown as number, { now: BASE })).toThrow(TypeError);
    }
    expect(() => relativeTime(BASE, { now: new Date('bad') })).toThrow(RangeError);
    expect(() => relativeTime(BASE, { now: Number.NEGATIVE_INFINITY })).toThrow(RangeError);
  });

  it('handles huge nowText linearly without delay', () => {
    const huge = 'x'.repeat(200_000);
    const t0 = performance.now();
    const out = relativeTime(BASE + 100, { now: BASE, nowText: huge });
    const elapsed = performance.now() - t0;
    expect(out.length).toBe(200_000);
    expect(elapsed).toBeLessThan(100);
  });
});
