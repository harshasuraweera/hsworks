import { describe, expect, it } from 'vitest';
import {
  type BusinessDayOptions,
  addBusinessDays,
  businessDaysBetween,
  isBusinessDay,
} from '../src/index';

describe('business-days shared vectors', () => {
  const isBusinessDayVectors: Array<[string, BusinessDayOptions | undefined, boolean]> = [
    ['2024-01-05', undefined, true],
    ['2024-01-06', undefined, false],
    ['2024-01-05', { holidays: ['2024-01-05'] }, false],
    ['2024-01-05', { weekend: [5, 6] }, false],
    ['2024-01-07', { weekend: [5, 6] }, true],
  ];

  it.each(isBusinessDayVectors)('isBusinessDay(%j, %j) -> %j', (date, opts, expected) => {
    expect(isBusinessDay(date, opts)).toBe(expected);
  });

  const addVectors: Array<[string, number, BusinessDayOptions | undefined, string]> = [
    ['2024-01-05', 1, undefined, '2024-01-08'],
    ['2024-01-05', 5, undefined, '2024-01-12'],
    ['2024-01-06', 1, undefined, '2024-01-08'],
    ['2024-01-06', -1, undefined, '2024-01-05'],
    ['2024-01-06', 0, undefined, '2024-01-06'],
    ['2024-01-08', -1, undefined, '2024-01-05'],
    ['2024-01-10', -3, undefined, '2024-01-05'],
    ['2024-01-04', 2, { holidays: ['2024-01-05'] }, '2024-01-09'],
    ['2024-02-28', 2, undefined, '2024-03-01'],
    ['2023-12-29', 1, undefined, '2024-01-01'],
  ];

  it.each(addVectors)('addBusinessDays(%j, %j, %j) -> %j', (date, days, opts, expected) => {
    expect(addBusinessDays(date, days, opts)).toBe(expected);
  });

  const betweenVectors: Array<[string, string, BusinessDayOptions | undefined, number]> = [
    ['2024-01-01', '2024-01-08', undefined, 5],
    ['2024-01-08', '2024-01-01', undefined, -5],
    ['2024-01-06', '2024-01-08', undefined, 0],
    ['2024-01-01', '2024-01-01', undefined, 0],
    ['2024-01-01', '2024-01-08', { holidays: ['2024-01-03'] }, 4],
    ['2024-01-01', '2024-01-08', { weekend: [0] }, 6],
    ['2024-01-01', '2024-01-15', undefined, 10],
  ];

  it.each(betweenVectors)('businessDaysBetween(%j, %j, %j) -> %j', (start, end, opts, expected) => {
    expect(businessDaysBetween(start, end, opts)).toBe(expected);
  });

  it('error vectors', () => {
    expect(() => isBusinessDay('2024-02-30')).toThrow(RangeError);
    expect(() => addBusinessDays('2024-01-01', 1, { weekend: [0, 1, 2, 3, 4, 5, 6] })).toThrow(
      RangeError,
    );
    expect(() => addBusinessDays('9999-12-31', 1, { weekend: [] })).toThrow(RangeError);
  });
});

describe('README examples', () => {
  it('matches all README snippets', () => {
    expect(isBusinessDay('2024-01-06')).toBe(false);
    expect(addBusinessDays('2024-01-05', 1)).toBe('2024-01-08');
    expect(addBusinessDays('2024-01-04', 2, { holidays: ['2024-01-05'] })).toBe('2024-01-09');
    expect(addBusinessDays('2024-01-10', -3)).toBe('2024-01-05');
    expect(businessDaysBetween('2024-01-01', '2024-01-08')).toBe(5);
    expect(businessDaysBetween('2024-01-01', '2024-01-08', { weekend: [0] })).toBe(6);
  });
});

describe('edge cases and validation', () => {
  it('handles holidays on weekends without double-skipping', () => {
    expect(addBusinessDays('2024-01-05', 1, { holidays: ['2024-01-06', '2024-01-07'] })).toBe(
      '2024-01-08',
    );
    expect(
      businessDaysBetween('2024-01-05', '2024-01-09', { holidays: ['2024-01-06', '2024-01-07'] }),
    ).toBe(2);
  });

  it('handles start on a holiday with n = 0, 1, -1', () => {
    const opts = { holidays: ['2024-01-03'] };
    expect(addBusinessDays('2024-01-03', 0, opts)).toBe('2024-01-03');
    expect(addBusinessDays('2024-01-03', 1, opts)).toBe('2024-01-04');
    expect(addBusinessDays('2024-01-03', -1, opts)).toBe('2024-01-02');
  });

  it('supports empty weekend and duplicate entries', () => {
    expect(isBusinessDay('2024-01-06', { weekend: [] })).toBe(true);
    expect(addBusinessDays('2024-01-05', 2, { weekend: [] })).toBe('2024-01-07');
    expect(
      addBusinessDays('2024-01-05', 1, {
        weekend: [0, 0, 6, 6],
        holidays: ['2024-01-08', '2024-01-08'],
      }),
    ).toBe('2024-01-09');
  });

  it('handles leap years and century boundaries', () => {
    expect(isBusinessDay('2024-02-29')).toBe(true);
    expect(isBusinessDay('2000-02-29')).toBe(true);
    expect(() => isBusinessDay('2023-02-29')).toThrow(RangeError);
    expect(() => isBusinessDay('1900-02-29')).toThrow(RangeError);
    expect(addBusinessDays('1899-12-29', 1)).toBe('1900-01-01');
    expect(addBusinessDays('1999-12-31', 1)).toBe('2000-01-03');
    expect(addBusinessDays('0001-01-01', 1, { weekend: [] })).toBe('0001-01-02');
    expect(addBusinessDays('9999-12-31', -1, { weekend: [] })).toBe('9999-12-30');
  });

  it('never mutates input arrays and ignores unknown options', () => {
    const weekend = [0, 6];
    const holidays = ['2024-01-05'];
    const opts = { weekend, holidays, extra: 'ignored' } as BusinessDayOptions;
    expect(addBusinessDays('2024-01-04', 1, opts)).toBe('2024-01-08');
    expect(weekend).toEqual([0, 6]);
    expect(holidays).toEqual(['2024-01-05']);
  });

  it('rejects malformed date formats', () => {
    const badDates = [
      '2024-01-01 ',
      ' 2024-01-01',
      '2024-01-01\n',
      '2024-1-1',
      '20240101',
      '２０２４-01-01',
      '0000-01-01',
      '2024-00-01',
      '2024-13-01',
      '2024-01-00',
      '2024-04-31',
      '2024/01/01',
      '',
    ];
    for (const d of badDates) {
      expect(() => isBusinessDay(d)).toThrow(RangeError);
    }
  });

  it('rejects invalid types with TypeError and invalid numbers with RangeError', () => {
    expect(() => isBusinessDay(123 as unknown as string)).toThrow(TypeError);
    expect(() => isBusinessDay(null as unknown as string)).toThrow(TypeError);
    expect(() => businessDaysBetween('2024-01-01', null as unknown as string)).toThrow(TypeError);
    expect(() => addBusinessDays('2024-01-01', '1' as unknown as number)).toThrow(TypeError);
    expect(() => addBusinessDays('2024-01-01', true as unknown as number)).toThrow(TypeError);
    expect(() => addBusinessDays('2024-01-01', 1.5)).toThrow(RangeError);
    expect(() => addBusinessDays('2024-01-01', Number.NaN)).toThrow(RangeError);
    expect(() => addBusinessDays('2024-01-01', Number.POSITIVE_INFINITY)).toThrow(RangeError);
    expect(() => addBusinessDays('2024-01-01', 1_000_001)).toThrow(RangeError);
    expect(() => addBusinessDays('2024-01-01', -1_000_001)).toThrow(RangeError);

    expect(() => isBusinessDay('2024-01-01', null as unknown as BusinessDayOptions)).toThrow(
      TypeError,
    );
    expect(() => isBusinessDay('2024-01-01', [] as unknown as BusinessDayOptions)).toThrow(
      TypeError,
    );
    expect(() => isBusinessDay('2024-01-01', { weekend: '06' as unknown as number[] })).toThrow(
      TypeError,
    );
    expect(() => isBusinessDay('2024-01-01', { weekend: [null as unknown as number] })).toThrow(
      TypeError,
    );
    expect(() => isBusinessDay('2024-01-01', { weekend: [1.5] })).toThrow(RangeError);
    expect(() => isBusinessDay('2024-01-01', { weekend: [-1] })).toThrow(RangeError);
    expect(() => isBusinessDay('2024-01-01', { weekend: [7] })).toThrow(RangeError);
    expect(() =>
      isBusinessDay('2024-01-01', { holidays: '2024-01-01' as unknown as string[] }),
    ).toThrow(TypeError);
    expect(() => isBusinessDay('2024-01-01', { holidays: [123 as unknown as string] })).toThrow(
      TypeError,
    );
    expect(() => isBusinessDay('2024-01-01', { holidays: ['2024-02-30'] })).toThrow(RangeError);
  });
});
