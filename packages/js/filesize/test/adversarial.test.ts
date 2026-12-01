// Tries to break filesize: hostile input, hostile keys, safe-integer limits and JS/Python parity.
import { describe, expect, it } from 'vitest';
import { formatSize, parseSize } from '../src/index';

// Generous absolute bound: these inputs take well under 100 ms.
const LIMIT_MS = 5000;

function timed(fn: () => void): number {
  const start = Date.now();
  fn();
  return Date.now() - start;
}

function swallow(fn: () => unknown): void {
  try {
    fn();
  } catch {
    // errors are expected here
  }
}

describe('hostile input stays linear and typed', () => {
  it('rejects 100k+ character text quickly', () => {
    const inputs = [
      '1'.repeat(200000),
      ' '.repeat(200000),
      `1${' '.repeat(200000)}kB`,
      '1.'.repeat(100000),
      '\t'.repeat(150000),
      'k'.repeat(300000),
      '😀'.repeat(150000),
      '9'.repeat(100001),
    ];
    const ms = timed(() => {
      for (const text of inputs) expect(() => parseSize(text)).toThrow(RangeError);
    });
    expect(ms).toBeLessThan(LIMIT_MS);
  });

  it('handles many maximal valid-length inputs quickly', () => {
    const worst = [
      '9'.repeat(100),
      `${'9'.repeat(40)}.${'9'.repeat(40)} PiB`,
      `${' '.repeat(49)}1${' '.repeat(49)}`,
      `1${' '.repeat(90)}x`,
      '0'.repeat(100),
      `0.${'0'.repeat(97)}`,
    ];
    const ms = timed(() => {
      for (let i = 0; i < 2000; i++) {
        for (const text of worst) swallow(() => parseSize(text));
      }
    });
    expect(ms).toBeLessThan(LIMIT_MS);
  });

  it('formats extremes in bounded time', () => {
    const ms = timed(() => {
      for (let i = 0; i < 20000; i++) {
        formatSize(Number.MAX_SAFE_INTEGER - i, { digits: 6, standard: i % 2 ? 'iec' : 'si' });
      }
    });
    expect(ms).toBeLessThan(LIMIT_MS);
  });

  it('long-digit values parse exactly or fail with RangeError', () => {
    expect(parseSize(`${'0'.repeat(80)}12345`)).toBe(12345);
    expect(parseSize(`0.${'0'.repeat(90)}1`)).toBe(0);
    expect(() => parseSize('9'.repeat(100))).toThrow(RangeError);
    expect(() => parseSize(`${'9'.repeat(50)} PiB`)).toThrow(RangeError);
  });
});

describe('prototype safety', () => {
  const keys = ['__proto__', 'constructor', 'prototype', 'toString', 'hasOwnProperty', 'valueOf'];

  it('treats hostile unit names as unknown units', () => {
    for (const key of keys) {
      expect(() => parseSize(`1 ${key}`)).toThrow(SyntaxError);
      expect(() => parseSize(`1${key}`)).toThrow(SyntaxError);
    }
  });

  it('never pollutes Object.prototype', () => {
    for (const key of keys) swallow(() => parseSize(`1 ${key}`));
    swallow(() => formatSize(1, JSON.parse('{"__proto__": {"polluted": true}}')));
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(Object.keys(Object.prototype)).toEqual([]);
  });

  it('rejects hostile option objects without leaking other errors', () => {
    expect(() => formatSize(1, JSON.parse('{"standard": "__proto__"}'))).toThrow(RangeError);
    expect(() => formatSize(1, JSON.parse('{"standard": "constructor"}'))).toThrow(RangeError);
    expect(() => formatSize(1, { separator: '__proto__' })).not.toThrow();
  });
});

describe('safe-integer limits', () => {
  it('accepts exactly the safe range', () => {
    expect(formatSize(Number.MAX_SAFE_INTEGER)).toBe('9.0 PB');
    expect(formatSize(Number.MIN_SAFE_INTEGER)).toBe('-9.0 PB');
    expect(parseSize('9007199254740991')).toBe(Number.MAX_SAFE_INTEGER);
    expect(parseSize('-9007199254740991')).toBe(Number.MIN_SAFE_INTEGER);
  });

  it('rejects one past the safe range', () => {
    expect(() => formatSize(2 ** 53)).toThrow(RangeError);
    expect(() => formatSize(-(2 ** 53))).toThrow(RangeError);
    expect(() => parseSize('9007199254740992')).toThrow(RangeError);
    expect(() => parseSize('-9007199254740992')).toThrow(RangeError);
  });

  it('rejects the rounding boundary exactly', () => {
    expect(parseSize('9007199254740990.5')).toBe(9007199254740991);
    expect(() => parseSize('9007199254740991.5')).toThrow(RangeError);
  });

  it('never returns -0', () => {
    expect(Object.is(parseSize('-0'), 0)).toBe(true);
    expect(Object.is(parseSize('-0.4'), 0)).toBe(true);
    expect(formatSize(-0)).toBe('0 B');
  });

  it('only ever throws the documented error types', () => {
    const odd = [
      '',
      '-',
      '1e999',
      '1'.repeat(100),
      '\u0000',
      '\ud800',
      '1 \ud800',
      'Infinity',
      'NaN',
      '0x10',
    ];
    for (const text of odd) {
      try {
        parseSize(text);
      } catch (error) {
        expect(error instanceof SyntaxError || error instanceof RangeError).toBe(true);
      }
    }
  });
});

describe('JS and Python parity', () => {
  // The same generator and checksum run in tests/test_adversarial.py with the same expected value.
  const MASK = (1n << 64n) - 1n;

  function fnv1a(text: string): number {
    let hash = 0x811c9dc5;
    for (let i = 0; i < text.length; i++) {
      hash ^= text.charCodeAt(i);
      hash = Math.imul(hash, 0x01000193) >>> 0;
    }
    return hash;
  }

  function digest(): number {
    let state = 12345n;
    let log = '';
    for (let i = 0; i < 3000; i++) {
      state = (state * 6364136223846793005n + 1442695040888963407n) & MASK;
      const shift = state >> 59n;
      const value = Number((state >> 11n) >> (shift + (state & 31n)));
      const bytes = (state >> 7n) & 1n ? -value : value;
      const standard = (state >> 8n) & 1n ? 'iec' : 'si';
      const digits = Number((state >> 9n) % 7n);
      const separator = (state >> 12n) & 1n ? '' : ' ';
      const text = formatSize(bytes, { standard, digits, separator });
      let back: string;
      try {
        back = String(parseSize(text, { standard }));
      } catch (error) {
        back = (error as Error).name;
      }
      log += `${text}|${back}\n`;
    }
    return fnv1a(log);
  }

  it('produces the pinned checksum', () => {
    expect(digest()).toBe(633196467);
  });
});
