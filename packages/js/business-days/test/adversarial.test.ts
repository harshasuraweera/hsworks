import { describe, expect, it } from 'vitest';
import {
  type BusinessDayOptions,
  addBusinessDays,
  businessDaysBetween,
  isBusinessDay,
} from '../src/index';

function pad(n: number, width: number): string {
  return String(n).padStart(width, '0');
}

function naiveNextDay(dateStr: string, step: 1 | -1): string {
  const [yStr, mStr, dStr] = dateStr.split('-');
  let y = Number(yStr);
  let m = Number(mStr);
  let d = Number(dStr) + step;
  const daysInMonth = (yr: number, mo: number): number => {
    const leap = yr % 4 === 0 && (yr % 100 !== 0 || yr % 400 === 0);
    return [0, 31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][mo] ?? 0;
  };
  if (d > daysInMonth(y, m)) {
    d = 1;
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  } else if (d < 1) {
    m -= 1;
    if (m < 1) {
      m = 12;
      y -= 1;
    }
    d = daysInMonth(y, m);
  }
  return `${pad(y, 4)}-${pad(m, 2)}-${pad(d, 2)}`;
}

function naiveAddBusinessDays(dateStr: string, days: number, opts?: BusinessDayOptions): string {
  if (days === 0) return dateStr;
  const step: 1 | -1 = days > 0 ? 1 : -1;
  let rem = Math.abs(days);
  let cur = dateStr;
  while (rem > 0) {
    cur = naiveNextDay(cur, step);
    if (isBusinessDay(cur, opts)) {
      rem -= 1;
    }
  }
  return cur;
}

describe('business-days adversarial', () => {
  it('handles 100,000 holidays cleanly and quickly', () => {
    const holidays: string[] = [];
    let cur = '2000-01-01';
    for (let i = 0; i < 100_000; i++) {
      holidays.push(cur);
      cur = naiveNextDay(cur, 1);
    }

    const t0 = performance.now();
    expect(isBusinessDay('2050-06-15', { holidays })).toBe(false);
    expect(addBusinessDays('1999-12-30', 5, { holidays })).toBe('2273-10-21');
    expect(businessDaysBetween('2024-01-01', '2024-01-10', { holidays })).toBe(0);
    const elapsedMs = performance.now() - t0;
    expect(elapsedMs).toBeLessThan(2000);
  });

  it('rejects 200k-character hostile date strings in constant time', () => {
    const hostile = `2024-01-01${'x'.repeat(200_000)}`;
    const t0 = performance.now();
    expect(() => isBusinessDay(hostile)).toThrow(RangeError);
    expect(() => addBusinessDays(hostile, 1)).toThrow(RangeError);
    expect(() => businessDaysBetween('2024-01-01', hostile)).toThrow(RangeError);
    expect(performance.now() - t0).toBeLessThan(100);
  });

  it('matches naive day-stepping across the binary-search threshold with holidays', () => {
    const holidays = [
      '2024-01-01',
      '2024-01-06', // weekend holiday
      '2024-02-19',
      '2024-02-29', // leap day holiday
      '2024-05-27',
      '2024-06-19',
      '2024-07-04',
      '2024-09-02',
      '2024-11-11',
      '2024-11-28',
      '2024-12-25',
      '2025-01-01',
    ];
    const optsList: BusinessDayOptions[] = [
      {},
      { holidays },
      { weekend: [5, 6], holidays },
      { weekend: [], holidays },
      { weekend: [0, 1, 2, 3, 4, 5], holidays },
    ];
    const offsets = [99, 100, 101, 102, 250, -99, -100, -101, -102, -250];
    for (const opts of optsList) {
      for (const n of offsets) {
        expect(addBusinessDays('2024-06-01', n, opts)).toBe(
          naiveAddBusinessDays('2024-06-01', n, opts),
        );
      }
    }
  });

  it('handles maximum offset 1,000,000 and full 0001..9999 span', () => {
    expect(addBusinessDays('0001-01-01', 1_000_000, { weekend: [] })).toBe('2738-11-29');
    expect(addBusinessDays('2738-11-29', -1_000_000, { weekend: [] })).toBe('0001-01-01');

    const fwd = addBusinessDays('2000-01-03', 1_000_000);
    expect(addBusinessDays(fwd, -1_000_000)).toBe('2000-01-03');
    expect(businessDaysBetween('2000-01-03', fwd)).toBe(1_000_000);
    expect(businessDaysBetween(fwd, '2000-01-03')).toBe(-1_000_000);

    expect(businessDaysBetween('0001-01-01', '9999-12-31', { weekend: [] })).toBe(3_652_058);
  });

  it('preserves roundtrip and antisymmetry invariants and avoids -0', () => {
    const opts: BusinessDayOptions = { weekend: [0, 6], holidays: ['2024-03-01', '2024-03-04'] };
    const dates = ['2024-02-26', '2024-02-29', '2024-03-05', '2024-03-11'];
    for (const a of dates) {
      for (const b of dates) {
        const diff = businessDaysBetween(a, b, opts);
        expect(addBusinessDays(a, diff, opts)).toBe(b);
        expect(businessDaysBetween(b, a, opts)).toBe(-diff === 0 ? 0 : -diff);
      }
    }
    const zeroNeg = businessDaysBetween('2024-01-08', '2024-01-06');
    expect(Object.is(zeroNeg, 0)).toBe(true);
  });

  it('rejects out-of-range results at 0001-01-01 and 9999-12-31 including via holidays', () => {
    expect(() => addBusinessDays('0001-01-01', -1)).toThrow(RangeError);
    expect(() => addBusinessDays('9999-12-31', 1)).toThrow(RangeError);
    expect(() => addBusinessDays('0001-01-02', -1, { holidays: ['0001-01-01'] })).toThrow(
      RangeError,
    );
    expect(() => addBusinessDays('9999-12-30', 1, { holidays: ['9999-12-31'] })).toThrow(
      RangeError,
    );
    expect(() => addBusinessDays('9999-12-01', 500)).toThrow(RangeError);
    expect(() => addBusinessDays('0001-02-01', -500)).toThrow(RangeError);
  });

  it('ignores __proto__ / prototype keys on parsed options objects without polluting prototypes', () => {
    const malicious = JSON.parse('{"__proto__":[1],"weekend":[0,6]}') as BusinessDayOptions;
    expect(isBusinessDay('2024-01-08', malicious)).toBe(true);
    expect(({} as Record<string, unknown>).__proto__).toBe(Object.prototype);

    const nullProtoOpts = Object.assign(Object.create(null) as BusinessDayOptions, {
      weekend: [5],
    });
    expect(isBusinessDay('2024-01-05', nullProtoOpts)).toBe(false);
  });

  it('validates options even when days is 0 or start === end', () => {
    expect(() => addBusinessDays('2024-01-06', 0, { weekend: [0, 1, 2, 3, 4, 5, 6] })).toThrow(
      RangeError,
    );
    expect(() => addBusinessDays('2024-01-06', 0, { holidays: ['bad'] })).toThrow(RangeError);
    expect(() => businessDaysBetween('2024-01-01', '2024-01-01', { holidays: ['bad'] })).toThrow(
      RangeError,
    );
  });
});
