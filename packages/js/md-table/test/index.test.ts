// Spec: mdTable(header, rows, { align? }): string and displayWidth(text): number
// Same vectors as packages/py/md-table/tests/test_md_table.py.
import { describe, expect, it } from 'vitest';
import { type Align, type Cell, displayWidth, mdTable } from '../src/index';

type Case = [string, string[], Cell[][], Align[] | undefined, string];

const tableVectors: Case[] = [
  [
    'plain',
    ['Name', 'Qty'],
    [
      ['apple', 3],
      ['kiwi', 12],
    ],
    undefined,
    '| Name  | Qty |\n| ----- | --- |\n| apple | 3   |\n| kiwi  | 12  |',
  ],
  [
    'left and right',
    ['Name', 'Qty'],
    [
      ['apple', 3],
      ['kiwi', 12],
    ],
    ['left', 'right'],
    '| Name  | Qty |\n| :---- | --: |\n| apple |   3 |\n| kiwi  |  12 |',
  ],
  ['center', ['A'], [['x'], ['abcd']], ['center'], '|  A   |\n| :--: |\n|  x   |\n| abcd |'],
  [
    'wide',
    ['名前', 'n'],
    [['日本語', '1']],
    undefined,
    '| 名前   | n   |\n| ------ | --- |\n| 日本語 | 1   |',
  ],
  ['pipe', ['h'], [['a|b']], undefined, '| h    |\n| ---- |\n| a\\|b |'],
  [
    'null cell',
    ['a', 'b'],
    [[null, 'x']],
    undefined,
    '| a   | b   |\n| --- | --- |\n|     | x   |',
  ],
  ['short row', ['a', 'b'], [['x']], undefined, '| a   | b   |\n| --- | --- |\n| x   |     |'],
  ['no rows', ['a', 'b'], [], undefined, '| a   | b   |\n| --- | --- |'],
  ['line feed', ['h'], [['a\nb']], undefined, '| h      |\n| ------ |\n| a<br>b |'],
  [
    'crlf and cr',
    ['h'],
    [['a\r\nb\rc']],
    undefined,
    '| h           |\n| ----------- |\n| a<br>b<br>c |',
  ],
  ['backslash pipe', ['h'], [['a\\|b']], undefined, '| h      |\n| ------ |\n| a\\\\\\|b |'],
  ['trim', ['h'], [['  pad  ']], undefined, '| h   |\n| --- |\n| pad |'],
  ['tab', ['h'], [['a\tb']], undefined, '| h   |\n| --- |\n| a b |'],
  ['control chars', ['h'], [['a\u0000b\u007fc\u001b']], undefined, '| h   |\n| --- |\n| abc |'],
  [
    'booleans and big ints',
    ['h'],
    [[true], [false], [-0], [2 ** 53 - 1]],
    undefined,
    '| h                |\n| ---------------- |\n| true             |\n| false            |\n| 0                |\n| 9007199254740991 |',
  ],
  [
    'center and right header',
    ['abcdef', 'x'],
    [['a', 'b']],
    ['center', 'right'],
    '| abcdef |   x |\n| :----: | --: |\n|   a    |   b |',
  ],
  ['emoji and combining', ['h'], [['😀'], ['é']], undefined, '| h   |\n| --- |\n| 😀  |\n| é   |'],
  ['other chars untouched', ['h'], [['<*>']], undefined, '| h   |\n| --- |\n| <*> |'],
  ['double backslash pipe', ['h'], [['\\\\|']], undefined, '| h     |\n| ----- |\n| \\\\\\\\| |'],
];

const widthVectors: Array<[string, number]> = [
  ['a日', 3],
  ['Ａ', 2],
  ['😀', 2],
  ['한', 2],
  ['é', 1],
  ['é', 1],
  ['‍', 0],
  ['ｱ', 1],
  ['', 0],
  ['日本a', 5],
  ['️', 0],
  ['\u{e0100}', 0],
  ['🇯🇵', 2],
  ['👨‍👩', 4],
  ['שלום', 4],
  ['\ud800', 1],
  ['a\ud800b', 3],
  ['\u{30000}', 2],
  ['\u{40000}', 1],
  ['ÿ̀', 1],
];

describe('mdTable vectors', () => {
  it.each(tableVectors)('%s', (_name, header, rows, align, expected) => {
    expect(mdTable(header, rows, align ? { align } : undefined)).toBe(expected);
  });

  it('README example 1', () => {
    expect(
      mdTable(
        ['Name', 'Qty'],
        [
          ['apple', 3],
          ['kiwi', 12],
        ],
        { align: ['left', 'right'] },
      ),
    ).toBe('| Name  | Qty |\n| :---- | --: |\n| apple |   3 |\n| kiwi  |  12 |');
  });

  it('README example 2', () => {
    expect(mdTable(['名前', 'n'], [['日本語', '1']])).toBe(
      '| 名前   | n   |\n| ------ | --- |\n| 日本語 | 1   |',
    );
  });

  it('README example 3', () => {
    expect(displayWidth('日本a')).toBe(5);
  });

  it('README escaping example', () => {
    expect(mdTable(['h'], [['a|b\nc']])).toBe('| h         |\n| --------- |\n| a\\|b<br>c |');
  });
});

describe('displayWidth', () => {
  it.each(widthVectors)('%j -> %i', (text, expected) => {
    expect(displayWidth(text)).toBe(expected);
  });

  it('rejects non-strings', () => {
    expect(() => displayWidth(1 as unknown as string)).toThrow(TypeError);
  });
});

describe('options and shape', () => {
  it('missing align entries mean none', () => {
    expect(mdTable(['a', 'b'], [], { align: ['right'] })).toBe('|   a | b   |\n| --: | --- |');
  });

  it('renders bigint cells of any size (JS only)', () => {
    expect(mdTable(['h'], [[10n ** 20n]])).toContain('100000000000000000000');
  });

  it('accepts an empty options object and explicit undefined align', () => {
    expect(mdTable(['a'], [], {})).toBe('| a   |\n| --- |');
    expect(mdTable(['a'], [], { align: undefined })).toBe('| a   |\n| --- |');
  });

  it('treats holes in rows as empty cells', () => {
    // biome-ignore lint/suspicious/noSparseArray: deliberate hole
    expect(mdTable(['a', 'b'], [[, 'x']])).toBe('| a   | b   |\n| --- | --- |\n|     | x   |');
  });

  it('handles a large table', () => {
    const header = Array.from({ length: 20 }, (_, i) => `c${i}`);
    const rows = Array.from({ length: 10000 }, (_, r) => header.map((_h, c) => r * c));
    const out = mdTable(header, rows);
    expect(out.split('\n')).toHaveLength(10002);
  });
});

describe('errors', () => {
  const bad = (fn: () => unknown, type: ErrorConstructor, msg?: RegExp) => {
    expect(fn).toThrow(type);
    if (msg) expect(fn).toThrow(msg);
  };

  it('TypeError cases', () => {
    bad(() => mdTable('x' as unknown as string[], []), TypeError);
    bad(() => mdTable(['a'], 'x' as unknown as Cell[][]), TypeError);
    bad(() => mdTable(['a'], [], 'x' as unknown as object), TypeError);
    bad(() => mdTable(['a'], [], null as unknown as object), TypeError);
    bad(() => mdTable([1 as unknown as string], []), TypeError, /header cell 0/);
    bad(() => mdTable(['a'], ['x' as unknown as Cell[]]), TypeError, /row 0/);
    bad(() => mdTable(['a'], [[1.5]]), TypeError, /row 0, column 0/);
    bad(() => mdTable(['a'], [[Number.NaN]]), TypeError);
    bad(() => mdTable(['a'], [[Number.POSITIVE_INFINITY]]), TypeError);
    bad(() => mdTable(['a'], [[{} as unknown as Cell]]), TypeError);
    bad(() => mdTable(['a'], [[Symbol('s') as unknown as Cell]]), TypeError);
    bad(() => mdTable(['a'], [[(() => 1) as unknown as Cell]]), TypeError);
    bad(() => mdTable(['a'], [[new Date() as unknown as Cell]]), TypeError);
    bad(() => mdTable(['a'], [], { align: 'left' as unknown as Align[] }), TypeError);
    bad(() => mdTable(['a'], [], { align: null as unknown as Align[] }), TypeError);
    bad(() => mdTable(['a'], [], { align: [1 as unknown as Align] }), TypeError, /align entry 0/);
  });

  it('RangeError cases', () => {
    bad(() => mdTable([], []), RangeError);
    bad(
      () => mdTable(['a', 'b'], [['1', '2', '3']]),
      RangeError,
      /row 0 has 3 cells but the header has 2/,
    );
    bad(
      () => mdTable(['a'], [['1'], ['1', '2']]),
      RangeError,
      /row 1 has 2 cells but the header has 1/,
    );
    bad(() => mdTable(['a'], [], { align: ['left', 'right'] }), RangeError);
    bad(() => mdTable(['a'], [], { align: ['middle' as Align] }), RangeError, /middle/);
    bad(() => mdTable(['a'], [[2 ** 53]]), RangeError);
    bad(() => mdTable(['a'], [[-(2 ** 53)]]), RangeError);
    bad(() => mdTable(['a'], [[1e21]]), RangeError);
  });

  it('accepts the largest safe integers', () => {
    expect(mdTable(['a'], [[Number.MAX_SAFE_INTEGER], [-Number.MAX_SAFE_INTEGER]])).toContain(
      '9007199254740991',
    );
  });
});
