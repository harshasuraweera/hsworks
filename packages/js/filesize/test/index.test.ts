// Spec: formatSize(bytes, { standard='si', digits=1, separator=' ' }), parseSize(text, { standard='si' })
// Same vectors as packages/py/filesize/tests/test_filesize.py.
import { describe, expect, it } from 'vitest';
import { formatSize, parseSize } from '../src/index';

type FormatCase = [
  number,
  { standard?: 'si' | 'iec'; digits?: number; separator?: string },
  string,
];

const formatVectors: FormatCase[] = [
  [0, {}, '0 B'],
  [1, {}, '1 B'],
  [999, {}, '999 B'],
  [1000, {}, '1.0 kB'],
  [1536, {}, '1.5 kB'],
  [999500, {}, '999.5 kB'],
  [999950, {}, '1.0 MB'],
  [999999, {}, '1.0 MB'],
  [1000000000000000, {}, '1.0 PB'],
  [9007199254740991, {}, '9.0 PB'],
  [-9007199254740991, {}, '-9.0 PB'],
  [-1500, {}, '-1.5 kB'],
  [-0, {}, '0 B'],
  [1234567, { digits: 2 }, '1.23 MB'],
  [1500, { digits: 0 }, '2 kB'],
  [999500, { digits: 0 }, '1 MB'],
  [1234567, { digits: 6 }, '1.234567 MB'],
  [1, { digits: 6 }, '1 B'],
  [1500, { separator: '' }, '1.5kB'],
  [-1500, { separator: '' }, '-1.5kB'],
  [1500, { separator: ' ' }, '1.5 kB'],
  [1500, { separator: '--' }, '1.5--kB'],
  [5, { separator: '' }, '5B'],
  [1024, { standard: 'iec' }, '1.0 KiB'],
  [1536, { standard: 'iec' }, '1.5 KiB'],
  [1000, { standard: 'iec' }, '1000 B'],
  [1023, { standard: 'iec' }, '1023 B'],
  [1048575, { standard: 'iec' }, '1.0 MiB'],
  [1125899906842624, { standard: 'iec' }, '1.0 PiB'],
  [9007199254740991, { standard: 'iec' }, '8.0 PiB'],
  [1099511627776, { standard: 'iec', digits: 3 }, '1.000 TiB'],
  [1072693248, { standard: 'iec' }, '1023.0 MiB'],
  [1073741823, { standard: 'iec' }, '1.0 GiB'],
  [999949, {}, '999.9 kB'],
  [999999999, {}, '1.0 GB'],
  [999999999999, {}, '1.0 TB'],
  [999999999999999, {}, '1.0 PB'],
  [1049, {}, '1.0 kB'],
  [1050, {}, '1.1 kB'],
  [-1050, {}, '-1.1 kB'],
];

type ParseCase = [string, { standard?: 'si' | 'iec' }, number];

const parseVectors: ParseCase[] = [
  ['512', {}, 512],
  ['0', {}, 0],
  ['1kB', {}, 1000],
  ['1 KiB', {}, 1024],
  ['1.5 MB', {}, 1500000],
  ['1.5k', {}, 1500],
  ['1K', {}, 1000],
  ['1K', { standard: 'iec' }, 1024],
  ['1KB', { standard: 'iec' }, 1024],
  ['1KiB', {}, 1024],
  ['1 b', { standard: 'iec' }, 1],
  ['0.5 B', {}, 1],
  ['0.4 B', {}, 0],
  ['-0.4 B', {}, 0],
  ['-0', {}, 0],
  ['-0.5 B', {}, -1],
  ['1.0000001 kB', {}, 1000],
  ['-2 GB', {}, -2000000000],
  ['+7b', {}, 7],
  ['  3 \t MB ', {}, 3000000],
  ['\t5\t', {}, 5],
  ['1 pib', {}, 1125899906842624],
  ['9 PB', {}, 9000000000000000],
  ['9007199254740991', {}, 9007199254740991],
  ['9007199254740991.4', {}, 9007199254740991],
  ['-9007199254740991', {}, -9007199254740991],
  ['007', {}, 7],
  ['1.5 kib', {}, 1536],
  ['2 Tb', { standard: 'iec' }, 2199023255552],
  ['1 GIB', {}, 1073741824],
];

const rangeErrors: string[] = [
  '9007199254740992',
  '9007199254740991.5',
  '9.1 PB',
  '-9007199254740992',
  '9'.repeat(30),
  'x'.repeat(101),
  `1${' '.repeat(100)}`,
  '😀'.repeat(101),
];

const syntaxErrors: string[] = [
  '',
  '   ',
  '1 XB',
  '1e3',
  '.5',
  '.5 kB',
  '1 kB b',
  '1,000',
  '1.',
  '1.kB',
  '-',
  '+',
  '--1',
  'kB',
  '1 k B',
  '１２',
  '1 kB',
  '1KB',
  '1 ıB',
  '1__proto__',
  '1 constructor',
  '1 prototype',
  '1 toString',
  '1 bits',
  '1 Kbit',
  '1 kilobytes',
  '1 EB',
  '1\nkB',
  '1 kB\n',
  '1٠',
  '1.5.5',
];

describe('formatSize vectors', () => {
  it.each(formatVectors)('%j %j -> %j', (bytes, options, expected) => {
    expect(formatSize(bytes, options)).toBe(expected);
  });

  it('carries at every unit boundary', () => {
    const cases: Array<[number, string]> = [
      [999950, '1.0 MB'],
      [999950000, '1.0 GB'],
      [999950000000, '1.0 TB'],
      [999950000000000, '1.0 PB'],
    ];
    for (const [bytes, expected] of cases) {
      expect(formatSize(bytes)).toBe(expected);
    }
    expect(formatSize(999949)).toBe('999.9 kB');
  });
});

describe('parseSize vectors', () => {
  it.each(parseVectors)('%j %j -> %j', (text, options, expected) => {
    const result = parseSize(text, options);
    expect(result).toBe(expected);
    expect(Object.is(result, -0)).toBe(false);
  });

  it.each(rangeErrors.map((t) => [t.length > 20 ? `${t.slice(0, 20)}...` : t, t]))(
    'RangeError for %j',
    (_label, text) => {
      expect(() => parseSize(text as string)).toThrow(RangeError);
    },
  );

  it.each(syntaxErrors.map((t) => [t]))('SyntaxError for %j', (text) => {
    expect(() => parseSize(text)).toThrow(SyntaxError);
  });

  it('accepts exactly 100 characters', () => {
    expect(parseSize(`${'0'.repeat(99)}7`)).toBe(7);
    expect(parseSize('0'.repeat(100))).toBe(0);
    expect(() => parseSize('😀'.repeat(100))).toThrow(SyntaxError);
  });

  it('error messages name the problem', () => {
    expect(() => parseSize('1 xb')).toThrow('parseSize: unknown unit "xb"');
    expect(() => parseSize('')).toThrow('parseSize: empty text');
    expect(() => parseSize('x')).toThrow('parseSize: expected a digit at index 0');
    expect(() => parseSize('1.')).toThrow('parseSize: expected a digit at index 2');
    expect(() => formatSize(1.5)).toThrow('formatSize: bytes must be a safe integer');
  });
});

describe('type and range errors', () => {
  it('formatSize rejects non-numbers with TypeError', () => {
    for (const bad of ['1', null, undefined, 1n, true, {}, []]) {
      expect(() => formatSize(bad as never)).toThrow(TypeError);
    }
  });

  it('formatSize rejects non-integers and unsafe numbers with RangeError', () => {
    const bad = [
      1.5,
      Number.NaN,
      Number.POSITIVE_INFINITY,
      Number.NEGATIVE_INFINITY,
      2 ** 53,
      -(2 ** 53),
      1e300,
    ];
    for (const value of bad) {
      expect(() => formatSize(value)).toThrow(RangeError);
    }
  });

  it('formatSize validates options', () => {
    for (const bad of [null, 'iec', 5, true, []]) {
      expect(() => formatSize(1, bad as never)).toThrow(TypeError);
    }
    expect(() => formatSize(1, { standard: 'x' as never })).toThrow(RangeError);
    expect(() => formatSize(1, { standard: 'IEC' as never })).toThrow(RangeError);
    expect(() => formatSize(1, { standard: null as never })).toThrow(TypeError);
    expect(() => formatSize(1, { standard: 1 as never })).toThrow(TypeError);
    for (const bad of [-1, 7, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() => formatSize(1, { digits: bad })).toThrow(RangeError);
    }
    for (const bad of ['1', null, true, 1n]) {
      expect(() => formatSize(1, { digits: bad as never })).toThrow(TypeError);
    }
    for (const bad of [null, 1, true, []]) {
      expect(() => formatSize(1, { separator: bad as never })).toThrow(TypeError);
    }
  });

  it('treats undefined options as not provided', () => {
    expect(formatSize(1500, { standard: undefined, digits: undefined, separator: undefined })).toBe(
      '1.5 kB',
    );
    expect(parseSize('1k', { standard: undefined })).toBe(1000);
    expect(formatSize(1500, undefined)).toBe('1.5 kB');
  });

  it('parseSize validates arguments', () => {
    for (const bad of [1, null, undefined, {}, ['1'], 1n]) {
      expect(() => parseSize(bad as never)).toThrow(TypeError);
    }
    for (const bad of [null, 'iec', 5, []]) {
      expect(() => parseSize('1', bad as never)).toThrow(TypeError);
    }
    expect(() => parseSize('1', { standard: 'x' as never })).toThrow(RangeError);
    expect(() => parseSize('1', { standard: 3 as never })).toThrow(TypeError);
    expect(() => parseSize('1', { standard: null as never })).toThrow(TypeError);
  });
});

describe('round trips', () => {
  it('parses what it formats for exact values', () => {
    expect(parseSize(formatSize(1500))).toBe(1500);
    expect(parseSize(formatSize(1536, { standard: 'iec' }), { standard: 'iec' })).toBe(1536);
    expect(parseSize(formatSize(-2000000, { digits: 0 }))).toBe(-2000000);
    expect(parseSize(formatSize(7, { separator: '' }))).toBe(7);
  });
});

describe('README examples', () => {
  it('JavaScript usage', () => {
    expect(formatSize(1536)).toBe('1.5 kB');
    expect(formatSize(1536, { standard: 'iec' })).toBe('1.5 KiB');
    expect(formatSize(999999)).toBe('1.0 MB');
    expect(formatSize(1500, { digits: 0 })).toBe('2 kB');
    expect(formatSize(-1500, { separator: '' })).toBe('-1.5kB');
    expect(parseSize('1.5 MB')).toBe(1500000);
    expect(parseSize('1K', { standard: 'iec' })).toBe(1024);
    expect(parseSize('1 KiB')).toBe(1024);
    expect(parseSize('0.5 B')).toBe(1);
    expect(() => parseSize('1 XB')).toThrow(SyntaxError);
    expect(() => parseSize('9007199254740992')).toThrow(RangeError);
  });
});
