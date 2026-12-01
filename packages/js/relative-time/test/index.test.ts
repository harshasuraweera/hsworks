// Spec: relativeTime(date: Date | number, options?: { now?, long?, round?, nowText? }): string
// Same vectors as packages/py/relative-time/tests/test_relative_time.py.
import { describe, expect, it } from 'vitest';
import { type RelativeTimeOptions, relativeTime } from '../src/index';

const BASE_NOW = 1_704_067_200_000; // 2024-01-01T00:00:00.000Z

const vectors: Array<[number, RelativeTimeOptions | undefined, string]> = [
  [0, undefined, 'just now'],
  [-999, undefined, 'just now'],
  [-1_000, undefined, '1s ago'],
  [-1_000, { long: true }, '1 second ago'],
  [5_400_000, undefined, 'in 1h'],
  [5_400_000, { round: true }, 'in 2h'],
  [3_580_000, undefined, 'in 59m'],
  [3_580_000, { round: true }, 'in 1h'],
  [-259_200_000, undefined, '3d ago'],
  [-259_200_000, { long: true }, '3 days ago'],
  [-2_505_600_000, undefined, '4w ago'],
  [-2_592_000_000, { long: true }, '1 month ago'],
  [-31_449_600_000, undefined, '12mo ago'],
  [31_536_000_000, undefined, 'in 1y'],
  [31_536_000_000, { long: true }, 'in 1 year'],
  [7_200_000, { long: true }, 'in 2 hours'],
  [561_600_000, undefined, 'in 6d'],
  [561_600_000, { round: true }, 'in 1w'],
  [85_000_000, { round: true }, 'in 1d'],
  [500, { round: true }, 'in 1s'],
  [499, { round: true }, 'just now'],
  [200, { nowText: 'now' }, 'now'],
];

describe('relativeTime', () => {
  it.each(vectors)('diff=%i options=%j -> %j', (diff, opts, expected) => {
    expect(relativeTime(BASE_NOW + diff, { ...opts, now: BASE_NOW })).toBe(expected);
  });

  it('matches explicit date/now epoch vector', () => {
    expect(relativeTime(1_704_067_200_000, { now: 1_704_153_600_000 })).toBe('1d ago');
  });

  it('covers README examples', () => {
    const now = Date.UTC(2024, 0, 4);
    expect(relativeTime(Date.UTC(2024, 0, 1), { now })).toBe('3d ago');
    expect(relativeTime(Date.UTC(2024, 0, 1), { now, long: true })).toBe('3 days ago');
    expect(relativeTime(now + 5_400_000, { now })).toBe('in 1h');
    expect(relativeTime(now + 5_400_000, { now, round: true })).toBe('in 2h');
    expect(relativeTime(now + 200, { now })).toBe('just now');
    expect(
      relativeTime(new Date('2024-01-01T00:00:00Z'), {
        now: new Date('2024-01-02T00:00:00Z'),
      }),
    ).toBe('1d ago');
  });

  it('accepts Date objects and defaults now to current time', () => {
    const target = new Date(Date.now() - 125_000);
    expect(relativeTime(target)).toBe('2m ago');
  });

  it('supports empty and unicode nowText', () => {
    expect(relativeTime(BASE_NOW + 100, { now: BASE_NOW, nowText: '' })).toBe('');
    expect(relativeTime(BASE_NOW - 100, { now: BASE_NOW, nowText: "à l'instant" })).toBe(
      "à l'instant",
    );
  });

  it('rejects invalid inputs with expected error types', () => {
    expect(() => relativeTime('2024-01-01' as unknown as Date)).toThrow(TypeError);
    expect(() => relativeTime(null as unknown as Date)).toThrow(TypeError);
    expect(() => relativeTime(BASE_NOW, { now: 'bad' as unknown as number })).toThrow(TypeError);
    expect(() => relativeTime(BASE_NOW, { now: null as unknown as number })).toThrow(TypeError);
    expect(() => relativeTime(BASE_NOW, { long: 1 as unknown as boolean })).toThrow(TypeError);
    expect(() => relativeTime(BASE_NOW, { round: 'yes' as unknown as boolean })).toThrow(TypeError);
    expect(() => relativeTime(BASE_NOW, { nowText: 123 as unknown as string })).toThrow(TypeError);
    expect(() => relativeTime(BASE_NOW, null as unknown as RelativeTimeOptions)).toThrow(TypeError);

    expect(() => relativeTime(new Date('invalid'), { now: BASE_NOW })).toThrow(RangeError);
    expect(() => relativeTime(Number.NaN, { now: BASE_NOW })).toThrow(RangeError);
    expect(() => relativeTime(Number.POSITIVE_INFINITY, { now: BASE_NOW })).toThrow(RangeError);
    expect(() => relativeTime(8_640_000_000_000_001, { now: 0 })).toThrow(RangeError);
    expect(() => relativeTime(-8_640_000_000_000_000, { now: 8_640_000_000_000_000 })).toThrow(
      RangeError,
    );
  });
});
