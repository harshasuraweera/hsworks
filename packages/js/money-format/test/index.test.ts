// Spec: specs/money-format.md. Same vectors as packages/py/money-format/tests/test_money_format.py.
import { describe, expect, it } from 'vitest';
import { allocate, formatMoney, minorUnitDigits, parseMoney } from '../src/index';
import type { FormatMoneyOptions } from '../src/index';

const formatVectors: Array<[bigint | number, string, FormatMoneyOptions | undefined, string]> = [
  [123456, 'USD', { symbol: '$' }, '$1,234.56'],
  [-123456, 'USD', { symbol: '$' }, '-$1,234.56'],
  [-5, 'USD', undefined, '-0.05'],
  [0, 'USD', undefined, '0.00'],
  [100000, 'USD', undefined, '1,000.00'],
  [999, 'USD', undefined, '9.99'],
  [1234567, 'JPY', undefined, '1,234,567'],
  [-1, 'JPY', undefined, '-1'],
  [1234, 'BHD', undefined, '1.234'],
  [5, 'CLF', undefined, '0.0005'],
  [100, 'USD', { group: '' }, '1.00'],
  [12, 'USD', { group: '.', decimal: ',' }, '0,12'],
  [
    123456,
    'EUR',
    { symbol: '€', symbolPosition: 'suffix', group: '.', decimal: ',' },
    '1.234,56 €',
  ],
  [1234567890123456789012n, 'USD', undefined, '12,345,678,901,234,567,890.12'],
  [0, 'JPY', undefined, '0'],
  [123456, 'USD', { symbol: '$', symbolPosition: 'suffix' }, '1,234.56 $'],
  [123456, 'USD', { symbolPosition: 'suffix' }, '1,234.56'],
  [123456789, 'USD', { group: ' ', decimal: '::' }, '1 234 567::89'],
  [123456789, 'USD', { group: '<>' }, '1<>234<>567.89'],
  [-100, 'USD', { symbolPosition: 'prefix', symbol: 'US$' }, '-US$1.00'],
  [100, 'USD', {}, '1.00'],
  [100000, 'USD', { group: '' }, '1000.00'],
];

const parseVectors: Array<[string, string, bigint]> = [
  ['12.34', 'USD', 1234n],
  ['12', 'USD', 1200n],
  ['12.3', 'USD', 1230n],
  ['-0.05', 'USD', -5n],
  ['+5', 'USD', 500n],
  ['-0.00', 'USD', 0n],
  ['12', 'JPY', 12n],
  ['1.234', 'BHD', 1234n],
  ['0.0005', 'CLF', 5n],
  ['00012.5', 'USD', 1250n],
  ['123456789012345678901234567890.12', 'USD', 12345678901234567890123456789012n],
];

const parseErrors: Array<[string, string]> = [
  ['12.345', 'USD'],
  ['12.0', 'JPY'],
  ['1,234.00', 'USD'],
  ['12.', 'USD'],
  ['.5', 'USD'],
  [' 1', 'USD'],
  ['1 ', 'USD'],
  ['', 'USD'],
  ['１２', 'USD'],
  ['1e3', 'USD'],
  ['--1', 'USD'],
  ['1\n', 'USD'],
];

const allocateVectors: Array<[bigint | number, Array<bigint | number>, bigint[]]> = [
  [100, [1, 1, 1], [34n, 33n, 33n]],
  [5, [1, 1], [3n, 2n]],
  [5, [1, 2], [2n, 3n]],
  [100, [70, 30], [70n, 30n]],
  [101, [70, 30], [71n, 30n]],
  [1, [1, 1, 1], [1n, 0n, 0n]],
  [-100, [1, 1, 1], [-34n, -33n, -33n]],
  [0, [1, 2], [0n, 0n]],
  [10, [0, 1], [0n, 10n]],
  [10, [0, 1, 0], [0n, 10n, 0n]],
  [7, [5], [7n]],
  [2, [1, 1, 1, 1, 1], [1n, 1n, 0n, 0n, 0n]],
  [
    10n ** 30n,
    [1n, 1n, 1n],
    [
      333333333333333333333333333334n,
      333333333333333333333333333333n,
      333333333333333333333333333333n,
    ],
  ],
  [-1, [0, 1, 1], [0n, -1n, 0n]],
  [-7, [3.0, 4], [-3n, -4n]],
];

describe('minorUnitDigits', () => {
  it.each([
    ['JPY', 0],
    ['USD', 2],
    ['BHD', 3],
    ['CLF', 4],
    ['ISK', 0],
    ['ZAR', 2],
  ] as Array<[string, number]>)('%s -> %i', (code, digits) => {
    expect(minorUnitDigits(code)).toBe(digits);
  });

  it.each(['usd', 'XYZ', '', 'USDX', 'constructor', '__proto__', 'toString', ' USD'])(
    'rejects %j',
    (code) => {
      expect(() => minorUnitDigits(code)).toThrow(RangeError);
    },
  );

  it('rejects non-strings', () => {
    for (const bad of [1, null, undefined, {}, ['USD']]) {
      expect(() => minorUnitDigits(bad as never)).toThrow(TypeError);
    }
  });

  it('names the function in errors', () => {
    expect(() => minorUnitDigits('XYZ')).toThrow('minorUnitDigits: unknown currency "XYZ"');
  });
});

describe('formatMoney', () => {
  it.each(formatVectors)('%s %s %s -> %s', (amount, currency, options, expected) => {
    expect(formatMoney(amount, currency, options)).toBe(expected);
  });

  it('README examples', () => {
    expect(formatMoney(123456, 'USD', { symbol: '$' })).toBe('$1,234.56');
    expect(formatMoney(1234567, 'JPY')).toBe('1,234,567');
    expect(
      formatMoney(123456, 'EUR', {
        symbol: '€',
        symbolPosition: 'suffix',
        group: '.',
        decimal: ',',
      }),
    ).toBe('1.234,56 €');
    expect(formatMoney(5n, 'BHD')).toBe('0.005');
  });

  it('accepts bigint amounts with number-equivalent results', () => {
    expect(formatMoney(123456n, 'USD')).toBe('1,234.56');
    expect(formatMoney(-5n, 'USD')).toBe('-0.05');
  });

  it('handles the safe-integer extremes', () => {
    expect(formatMoney(Number.MAX_SAFE_INTEGER, 'JPY')).toBe('9,007,199,254,740,991');
    expect(formatMoney(Number.MIN_SAFE_INTEGER, 'USD')).toBe('-90,071,992,547,409.91');
  });

  it('treats negative zero as zero', () => {
    expect(formatMoney(-0, 'USD')).toBe('0.00');
  });

  it('rejects unknown currencies', () => {
    expect(() => formatMoney(100, 'usd')).toThrow(RangeError);
    expect(() => formatMoney(100, 'XYZ')).toThrow('formatMoney: unknown currency "XYZ"');
  });

  it('rejects wrong types', () => {
    const f = formatMoney as (...args: unknown[]) => string;
    expect(() => f('1', 'USD')).toThrow(TypeError);
    expect(() => f(null, 'USD')).toThrow(TypeError);
    expect(() => f(undefined, 'USD')).toThrow(TypeError);
    expect(() => f(true, 'USD')).toThrow(TypeError);
    expect(() => f(1, 5)).toThrow(TypeError);
    expect(() => f(1, 'USD', null)).toThrow(TypeError);
    expect(() => f(1, 'USD', 'x')).toThrow(TypeError);
    expect(() => f(1, 'USD', { symbol: 5 })).toThrow(TypeError);
    expect(() => f(1, 'USD', { symbol: null })).toThrow(TypeError);
    expect(() => f(1, 'USD', { group: 1 })).toThrow(TypeError);
    expect(() => f(1, 'USD', { decimal: 1 })).toThrow(TypeError);
    expect(() => f(1, 'USD', { symbolPosition: 1 })).toThrow(TypeError);
  });

  it('rejects unsafe numbers', () => {
    for (const bad of [1.5, Number.NaN, Number.POSITIVE_INFINITY, 2 ** 53, -(2 ** 53)]) {
      expect(() => formatMoney(bad, 'USD')).toThrow(RangeError);
    }
  });

  it('rejects invalid options', () => {
    expect(() => formatMoney(1, 'USD', { symbolPosition: 'middle' as never })).toThrow(RangeError);
    expect(() => formatMoney(1, 'USD', { decimal: '' })).toThrow(RangeError);
    expect(() => formatMoney(1, 'USD', { group: '.' })).toThrow(RangeError);
    expect(() => formatMoney(1, 'USD', { group: ',', decimal: ',' })).toThrow(RangeError);
    expect(() => formatMoney(12, 'USD', { decimal: ',' })).toThrow(RangeError);
    expect(() => formatMoney(1, 'USD', { group: '1' })).toThrow(RangeError);
    expect(() => formatMoney(1, 'USD', { decimal: 'a9' })).toThrow(RangeError);
  });
});

describe('parseMoney', () => {
  it.each(parseVectors)('%j %s -> %s', (text, currency, expected) => {
    expect(parseMoney(text, currency)).toBe(expected);
  });

  it('README example', () => {
    expect(parseMoney('-12.5', 'USD')).toBe(-1250n);
  });

  it('never returns negative zero', () => {
    expect(Object.is(parseMoney('-0', 'JPY'), 0n)).toBe(true);
  });

  it.each(parseErrors)('rejects %j for %s', (text, currency) => {
    expect(() => parseMoney(text, currency)).toThrow(/^parseMoney: /);
  });

  it('uses the right error types', () => {
    expect(() => parseMoney('12.345', 'USD')).toThrow(RangeError);
    expect(() => parseMoney('12.0', 'JPY')).toThrow(RangeError);
    expect(() => parseMoney('12.', 'USD')).toThrow(SyntaxError);
    expect(() => parseMoney('', 'USD')).toThrow(SyntaxError);
    expect(() => parseMoney('1', 'usd')).toThrow(RangeError);
    expect(() => parseMoney('1'.repeat(1001), 'USD')).toThrow(RangeError);
  });

  it('accepts exactly 1000 characters', () => {
    expect(parseMoney('1'.repeat(1000), 'JPY')).toBe(BigInt('1'.repeat(1000)));
  });

  it('rejects wrong types', () => {
    const p = parseMoney as (...args: unknown[]) => bigint;
    expect(() => p(12, 'USD')).toThrow(TypeError);
    expect(() => p(null, 'USD')).toThrow(TypeError);
    expect(() => p('12', 5)).toThrow(TypeError);
  });

  it('round-trips with formatMoney', () => {
    for (const amount of [0n, 1n, -1n, 99n, 100n, -123456n, 10n ** 40n + 7n]) {
      const text = formatMoney(amount, 'USD', { group: '' });
      expect(parseMoney(text, 'USD')).toBe(amount);
    }
  });
});

describe('allocate', () => {
  it.each(allocateVectors)('%s %s -> %s', (amount, ratios, expected) => {
    expect(allocate(amount, ratios)).toEqual(expected);
  });

  it('README examples', () => {
    expect(allocate(100, [1, 1, 1])).toEqual([34n, 33n, 33n]);
    expect(allocate(101, [70n, 30n])).toEqual([71n, 30n]);
  });

  it('rejects invalid ratios', () => {
    expect(() => allocate(10, [])).toThrow(RangeError);
    expect(() => allocate(10, [0, 0])).toThrow(RangeError);
    expect(() => allocate(10, [-1, 2])).toThrow(RangeError);
    expect(() => allocate(10, [-1n, 2n])).toThrow(RangeError);
    expect(() => allocate(10, new Array(1001).fill(1))).toThrow(RangeError);
    expect(() => allocate(10, [1.5, 1])).toThrow(RangeError);
    expect(() => allocate(10, [Number.NaN])).toThrow(RangeError);
    expect(() => allocate(10, [2 ** 53])).toThrow(RangeError);
    expect(() => allocate(1.5, [1])).toThrow(RangeError);
  });

  it('rejects wrong types', () => {
    const a = allocate as (...args: unknown[]) => bigint[];
    expect(() => a('10', [1])).toThrow(TypeError);
    expect(() => a(10, 'ab')).toThrow(TypeError);
    expect(() => a(10, null)).toThrow(TypeError);
    expect(() => a(10, { length: 1, 0: 1 })).toThrow(TypeError);
    expect(() => a(10, ['1'])).toThrow(TypeError);
    expect(() => a(10, [null])).toThrow(TypeError);
  });

  it('accepts 1000 ratios', () => {
    const parts = allocate(12345, new Array(1000).fill(1));
    expect(parts).toHaveLength(1000);
    expect(parts.reduce((s, p) => s + p, 0n)).toBe(12345n);
    expect(parts.slice(0, 345).every((p) => p === 13n)).toBe(true);
    expect(parts.slice(345).every((p) => p === 12n)).toBe(true);
  });

  it('gives the extra unit to the largest remainder, ties to the lowest index', () => {
    expect(allocate(10, [1, 1, 1])).toEqual([4n, 3n, 3n]);
    // remainders: 8*1 mod 6 = 2, 8*2 mod 6 = 4, 8*3 mod 6 = 0; one left goes to index 1
    expect(allocate(8, [1, 2, 3])).toEqual([1n, 3n, 4n]);
  });

  it('sums exactly for assorted inputs', () => {
    for (let amount = -50; amount <= 50; amount++) {
      for (const ratios of [[1], [1, 2], [3, 0, 5], [1, 1, 1, 1], [7, 11, 13]]) {
        const parts = allocate(amount, ratios);
        expect(parts.reduce((s, p) => s + p, 0n)).toBe(BigInt(amount));
        parts.forEach((p, i) => {
          if (ratios[i] === 0) expect(p).toBe(0n);
        });
      }
    }
  });
});
