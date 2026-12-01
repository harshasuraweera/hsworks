// Attempts to break money-format. Time bounds are generous absolute limits.
import { describe, expect, it } from 'vitest';
import { allocate, formatMoney, minorUnitDigits, parseMoney } from '../src/index';

const BOUND_MS = 20000;

function timed<T>(fn: () => T): { result: T; ms: number } {
  const start = Date.now();
  const result = fn();
  return { result, ms: Date.now() - start };
}

describe('hostile input', () => {
  it('rejects 200k-character parse text quickly', () => {
    const { ms } = timed(() => {
      for (const text of ['9'.repeat(200000), `${'9'.repeat(100000)}.${'9'.repeat(100000)}`]) {
        expect(() => parseMoney(text, 'USD')).toThrow(RangeError);
      }
    });
    expect(ms).toBeLessThan(BOUND_MS);
  });

  it('rejects near-miss 1000-char text in linear time', () => {
    const { ms } = timed(() => {
      expect(() => parseMoney(`${'1'.repeat(999)}x`, 'USD')).toThrow(SyntaxError);
      expect(() => parseMoney(`${'1'.repeat(500)}.${'1'.repeat(498)}.`, 'USD')).toThrow(
        SyntaxError,
      );
    });
    expect(ms).toBeLessThan(BOUND_MS);
  });

  it('formats a 100k-digit amount in linear time', () => {
    const digits = '7'.repeat(100002);
    const { result, ms } = timed(() => formatMoney(BigInt(digits), 'USD'));
    expect(ms).toBeLessThan(BOUND_MS);
    const [whole, minor] = result.split('.');
    expect(minor).toBe('77');
    expect(whole?.replace(/,/g, '')).toBe('7'.repeat(100000));
    expect(whole?.length).toBe(100000 + 33333);
  });

  it('handles a huge separator', () => {
    const group = 'x'.repeat(100000);
    const { result, ms } = timed(() => formatMoney(123456789, 'JPY', { group }));
    expect(ms).toBeLessThan(BOUND_MS);
    expect(result).toBe(`123${group}456${group}789`);
  });

  it('allocates huge bigint amounts across 1000 ratios', () => {
    const amount = 10n ** 5000n + 1n;
    const { result, ms } = timed(() => allocate(amount, new Array(1000).fill(1)));
    expect(ms).toBeLessThan(BOUND_MS);
    expect(result.reduce((s, p) => s + p, 0n)).toBe(amount);
  });

  it('allocates 1000 equal remainders deterministically', () => {
    const a = allocate(999, new Array(1000).fill(1));
    const b = allocate(999, new Array(1000).fill(1));
    expect(a).toEqual(b);
    expect(a.slice(0, 999).every((p) => p === 1n)).toBe(true);
    expect(a[999]).toBe(0n);
  });
});

describe('prototype safety', () => {
  it.each(['__proto__', 'constructor', 'prototype', 'hasOwnProperty', 'toString', 'valueOf'])(
    'treats %s as an unknown currency',
    (code) => {
      expect(() => minorUnitDigits(code)).toThrow(RangeError);
      expect(() => formatMoney(1, code)).toThrow(RangeError);
      expect(() => parseMoney('1', code)).toThrow(RangeError);
    },
  );

  it('does not pollute Object.prototype', () => {
    const options = JSON.parse('{"__proto__": {"polluted": "yes"}, "symbol": "$"}');
    expect(formatMoney(100, 'USD', options)).toBe('$1.00');
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it('rejects sparse ratio arrays', () => {
    expect(() => allocate(10, new Array(3))).toThrow(TypeError);
  });
});

describe('safe-integer parity', () => {
  it('accepts the safe limits and rejects one beyond', () => {
    expect(formatMoney(Number.MAX_SAFE_INTEGER, 'USD')).toBe('90,071,992,547,409.91');
    expect(() => formatMoney(Number.MAX_SAFE_INTEGER + 1, 'USD')).toThrow(RangeError);
    expect(() => formatMoney(Number.MIN_SAFE_INTEGER - 1, 'USD')).toThrow(RangeError);
    expect(() => allocate(1, [Number.MAX_SAFE_INTEGER + 1])).toThrow(RangeError);
  });

  it('accepts the same values as bigint beyond the safe range', () => {
    expect(formatMoney(2n ** 53n, 'JPY')).toBe('9,007,199,254,740,992');
    expect(allocate(2n ** 64n, [2n ** 60n, 2n ** 60n])).toEqual([2n ** 63n, 2n ** 63n]);
  });

  it('does not overflow with huge ratios', () => {
    const big = Number.MAX_SAFE_INTEGER;
    const parts = allocate(Number.MAX_SAFE_INTEGER, [big, big, big]);
    expect(parts.reduce((s, p) => s + p, 0n)).toBe(BigInt(Number.MAX_SAFE_INTEGER));
  });
});

describe('JS/Python output parity', () => {
  // Identical cases and expectations exist in tests/test_adversarial.py.
  it('matches shared expectations', () => {
    expect(formatMoney(10n ** 30n + 5n, 'USD')).toBe('10,000,000,000,000,000,000,000,000,000.05');
    expect(formatMoney(-(10n ** 21n), 'JPY', { group: ' ' })).toBe(
      '-1 000 000 000 000 000 000 000',
    );
    expect(formatMoney(7, 'CLF', { symbol: 'UF', symbolPosition: 'suffix' })).toBe('0.0007 UF');
    expect(parseMoney('-99999999999999999999.99', 'USD')).toBe(-9999999999999999999999n);
    expect(allocate(10n ** 20n + 1n, [1, 2, 3, 0, 4])).toEqual([
      10000000000000000000n,
      20000000000000000000n,
      30000000000000000000n,
      0n,
      40000000000000000001n,
    ]);
    expect(allocate(-1000, [3, 3, 3, 1])).toEqual([-300n, -300n, -300n, -100n]);
    expect(allocate(10, [1, 1, 1, 1, 1, 1, 1])).toEqual([2n, 2n, 2n, 1n, 1n, 1n, 1n]);
  });
});
