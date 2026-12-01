// Adversarial cases. Same inputs and expectations as packages/py/md-table/tests/test_adversarial.py.
import { describe, expect, it } from 'vitest';
import { type Cell, displayWidth, mdTable } from '../src/index';

// Very generous absolute bound (a linear run takes well under a second).
const LIMIT_MS = 20000;

function timed(fn: () => unknown): number {
  const t = Date.now();
  fn();
  return Date.now() - t;
}

describe('hostile input stays linear', () => {
  const N = 200_000;
  const inputs: Array<[string, string]> = [
    ['spaces then text', `${' '.repeat(N)}x`],
    ['text then spaces', `x${' '.repeat(N)}x`],
    ['only spaces', ' '.repeat(N)],
    ['backslashes', '\\'.repeat(N)],
    ['backslash pipe runs', '\\|'.repeat(N / 2)],
    ['pipes', '|'.repeat(N)],
    ['newlines', '\r\n'.repeat(N / 2)],
    ['mixed breaks', '\r\n\r\r\n\n'.repeat(N / 8)],
    ['control characters', '\u0000\u0001\t\u007f'.repeat(N / 4)],
    ['combining marks', `e${'́'.repeat(N)}`],
    ['wide characters', '日'.repeat(N)],
    ['astral characters', '😀'.repeat(N / 2)],
    ['lone surrogates', '\ud800'.repeat(N)],
  ];

  it.each(inputs)('%s', (_name, text) => {
    const ms = timed(() => {
      mdTable(['h'], [[text]], { align: ['center'] });
      displayWidth(text);
    });
    expect(ms).toBeLessThan(LIMIT_MS);
  });

  it('many columns and rows', () => {
    const header = Array.from({ length: 300 }, (_, i) => `h${i}`);
    const rows = Array.from({ length: 300 }, () => header.map(() => 'x|y'));
    expect(timed(() => mdTable(header, rows))).toBeLessThan(LIMIT_MS);
  });

  it('keeps the escaped result well formed', () => {
    const out = mdTable(['h'], [['\\|'.repeat(1000)]]);
    const line = out.split('\n')[2] as string;
    expect(line.startsWith('| ')).toBe(true);
    expect(line.endsWith(' |')).toBe(true);
    // every raw pipe in the cell is escaped, so only the two frame pipes are bare
    const bare = line.slice(1, -1).match(/(?<!\\)(?:\\\\)*\|/g);
    expect(bare).toBeNull();
  });
});

describe('prototype safety', () => {
  it.each(['__proto__', 'constructor', 'prototype', 'toString', 'hasOwnProperty'])(
    '%s as header, cell and align text',
    (key) => {
      const out = mdTable([key], [[key]], undefined);
      expect(out).toContain(key);
      expect(({} as Record<string, unknown>).polluted).toBeUndefined();
      expect(Object.getPrototypeOf({})).toBe(Object.prototype);
    },
  );

  it('rejects prototype names as alignments', () => {
    for (const name of ['__proto__', 'constructor', 'toString', 'hasOwnProperty']) {
      expect(() => mdTable(['a'], [], { align: [name as 'left'] })).toThrow(RangeError);
    }
  });

  it('rejects objects with a hostile toString as cells', () => {
    const evil = { toString: () => 'boom' } as unknown as Cell;
    expect(() => mdTable(['a'], [[evil]])).toThrow(TypeError);
  });
});

describe('safe integer parity', () => {
  const unsafe = [2 ** 53, -(2 ** 53), 2 ** 60, 1e21, Number.MAX_VALUE];
  it.each(unsafe)('%s is a RangeError', (n) => {
    expect(() => mdTable(['a'], [[n]])).toThrow(RangeError);
  });

  it.each([1.5, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, 1e-7])(
    '%s is a TypeError',
    (n) => {
      expect(() => mdTable(['a'], [[n]])).toThrow(TypeError);
    },
  );

  it('accepts the safe boundary and negative zero', () => {
    const out = mdTable(['a'], [[2 ** 53 - 1], [-(2 ** 53 - 1)], [-0], [0]]);
    expect(out).toContain('9007199254740991');
    expect(out).toContain('-9007199254740991');
    expect(out.split('\n')[4]).toBe('| 0                 |');
  });
});

describe('JS and Python output parity', () => {
  // Exact outputs; the same table is asserted in test_adversarial.py.
  const header = ['日本', 'a|b', 'x'];
  const rows: Cell[][] = [
    ['😀\n😀', '\\|', 1],
    ['é\t', null, true],
    [' pad ', 'Ａ'],
  ];

  it('matches the shared expected table', () => {
    expect(mdTable(header, rows, { align: ['center', 'right', 'left'] })).toBe(
      [
        '|   日本   | a\\|b | x    |',
        '| :------: | ---: | :--- |',
        '| 😀<br>😀 | \\\\\\| | 1    |',
        '|    é     |      | true |',
        '|   pad    |   Ａ |      |',
      ].join('\n'),
    );
  });
});
