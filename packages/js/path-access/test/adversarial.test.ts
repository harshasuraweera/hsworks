// Adversarial tests for path-access. Parity vectors are mirrored in
// packages/py/path-access/tests/test_adversarial.py and must stay identical.
import { describe, expect, it } from 'vitest';
import { get, has, parsePath, set, unset } from '../src/index';

// biome-ignore lint/suspicious/noExplicitAny: deliberately invalid arguments
type Loose = any;

// [path, parsePath, get(doc, path, 'DEF'), has, doc after set(path, 'V'), [unset result, doc after unset]]
// Errors are normalised to 'ERR_TYPE' (TypeError) or 'ERR_VALUE' (SyntaxError or RangeError).
const VECTORS: [string, unknown, unknown, unknown, unknown, unknown][] = [
  [
    'a',
    ['a'],
    { '0': 'z', b: [1, { c: 2 }], 'a.b': 3 },
    true,
    { a: 'V', list: [10, 20, 30], '': 'e', x: null, '[0]': 1 },
    [true, { list: [10, 20, 30], '': 'e', x: null, '[0]': 1 }],
  ],
  [
    'a.b',
    ['a', 'b'],
    [1, { c: 2 }],
    true,
    { a: { '0': 'z', b: 'V', 'a.b': 3 }, list: [10, 20, 30], '': 'e', x: null, '[0]': 1 },
    [true, { a: { '0': 'z', 'a.b': 3 }, list: [10, 20, 30], '': 'e', x: null, '[0]': 1 }],
  ],
  [
    'a.b[0]',
    ['a', 'b', 0],
    1,
    true,
    {
      a: { '0': 'z', b: ['V', { c: 2 }], 'a.b': 3 },
      list: [10, 20, 30],
      '': 'e',
      x: null,
      '[0]': 1,
    },
    [
      true,
      { a: { '0': 'z', b: [{ c: 2 }], 'a.b': 3 }, list: [10, 20, 30], '': 'e', x: null, '[0]': 1 },
    ],
  ],
  [
    'a.b[1].c',
    ['a', 'b', 1, 'c'],
    2,
    true,
    {
      a: { '0': 'z', b: [1, { c: 'V' }], 'a.b': 3 },
      list: [10, 20, 30],
      '': 'e',
      x: null,
      '[0]': 1,
    },
    [
      true,
      { a: { '0': 'z', b: [1, {}], 'a.b': 3 }, list: [10, 20, 30], '': 'e', x: null, '[0]': 1 },
    ],
  ],
  [
    'a.b[-1].c',
    ['a', 'b', -1, 'c'],
    2,
    true,
    {
      a: { '0': 'z', b: [1, { c: 'V' }], 'a.b': 3 },
      list: [10, 20, 30],
      '': 'e',
      x: null,
      '[0]': 1,
    },
    [
      true,
      { a: { '0': 'z', b: [1, {}], 'a.b': 3 }, list: [10, 20, 30], '': 'e', x: null, '[0]': 1 },
    ],
  ],
  [
    'a.b[-2]',
    ['a', 'b', -2],
    1,
    true,
    {
      a: { '0': 'z', b: ['V', { c: 2 }], 'a.b': 3 },
      list: [10, 20, 30],
      '': 'e',
      x: null,
      '[0]': 1,
    },
    [
      true,
      { a: { '0': 'z', b: [{ c: 2 }], 'a.b': 3 }, list: [10, 20, 30], '': 'e', x: null, '[0]': 1 },
    ],
  ],
  [
    'a.b[-3]',
    ['a', 'b', -3],
    'DEF',
    false,
    'ERR_VALUE',
    [
      false,
      {
        a: { '0': 'z', b: [1, { c: 2 }], 'a.b': 3 },
        list: [10, 20, 30],
        '': 'e',
        x: null,
        '[0]': 1,
      },
    ],
  ],
  [
    'a.b[2]',
    ['a', 'b', 2],
    'DEF',
    false,
    {
      a: { '0': 'z', b: [1, { c: 2 }, 'V'], 'a.b': 3 },
      list: [10, 20, 30],
      '': 'e',
      x: null,
      '[0]': 1,
    },
    [
      false,
      {
        a: { '0': 'z', b: [1, { c: 2 }], 'a.b': 3 },
        list: [10, 20, 30],
        '': 'e',
        x: null,
        '[0]': 1,
      },
    ],
  ],
  [
    'a["a.b"]',
    ['a', 'a.b'],
    3,
    true,
    {
      a: { '0': 'z', b: [1, { c: 2 }], 'a.b': 'V' },
      list: [10, 20, 30],
      '': 'e',
      x: null,
      '[0]': 1,
    },
    [true, { a: { '0': 'z', b: [1, { c: 2 }] }, list: [10, 20, 30], '': 'e', x: null, '[0]': 1 }],
  ],
  [
    "a['a.b']",
    ['a', 'a.b'],
    3,
    true,
    {
      a: { '0': 'z', b: [1, { c: 2 }], 'a.b': 'V' },
      list: [10, 20, 30],
      '': 'e',
      x: null,
      '[0]': 1,
    },
    [true, { a: { '0': 'z', b: [1, { c: 2 }] }, list: [10, 20, 30], '': 'e', x: null, '[0]': 1 }],
  ],
  [
    'a.a\\.b',
    ['a', 'a\\', 'b'],
    'DEF',
    false,
    {
      a: { '0': 'z', b: [1, { c: 2 }], 'a.b': 3, 'a\\': { b: 'V' } },
      list: [10, 20, 30],
      '': 'e',
      x: null,
      '[0]': 1,
    },
    [
      false,
      {
        a: { '0': 'z', b: [1, { c: 2 }], 'a.b': 3 },
        list: [10, 20, 30],
        '': 'e',
        x: null,
        '[0]': 1,
      },
    ],
  ],
  [
    'a.0',
    ['a', '0'],
    'z',
    true,
    { a: { '0': 'V', b: [1, { c: 2 }], 'a.b': 3 }, list: [10, 20, 30], '': 'e', x: null, '[0]': 1 },
    [true, { a: { b: [1, { c: 2 }], 'a.b': 3 }, list: [10, 20, 30], '': 'e', x: null, '[0]': 1 }],
  ],
  [
    'a["0"]',
    ['a', '0'],
    'z',
    true,
    { a: { '0': 'V', b: [1, { c: 2 }], 'a.b': 3 }, list: [10, 20, 30], '': 'e', x: null, '[0]': 1 },
    [true, { a: { b: [1, { c: 2 }], 'a.b': 3 }, list: [10, 20, 30], '': 'e', x: null, '[0]': 1 }],
  ],
  [
    'a[0]',
    ['a', 0],
    'z',
    true,
    { a: { '0': 'V', b: [1, { c: 2 }], 'a.b': 3 }, list: [10, 20, 30], '': 'e', x: null, '[0]': 1 },
    [true, { a: { b: [1, { c: 2 }], 'a.b': 3 }, list: [10, 20, 30], '': 'e', x: null, '[0]': 1 }],
  ],
  [
    'list[0]',
    ['list', 0],
    10,
    true,
    {
      a: { '0': 'z', b: [1, { c: 2 }], 'a.b': 3 },
      list: ['V', 20, 30],
      '': 'e',
      x: null,
      '[0]': 1,
    },
    [
      true,
      { a: { '0': 'z', b: [1, { c: 2 }], 'a.b': 3 }, list: [20, 30], '': 'e', x: null, '[0]': 1 },
    ],
  ],
  [
    'list[-1]',
    ['list', -1],
    30,
    true,
    {
      a: { '0': 'z', b: [1, { c: 2 }], 'a.b': 3 },
      list: [10, 20, 'V'],
      '': 'e',
      x: null,
      '[0]': 1,
    },
    [
      true,
      { a: { '0': 'z', b: [1, { c: 2 }], 'a.b': 3 }, list: [10, 20], '': 'e', x: null, '[0]': 1 },
    ],
  ],
  [
    'list.1',
    ['list', '1'],
    20,
    true,
    {
      a: { '0': 'z', b: [1, { c: 2 }], 'a.b': 3 },
      list: [10, 'V', 30],
      '': 'e',
      x: null,
      '[0]': 1,
    },
    [
      true,
      { a: { '0': 'z', b: [1, { c: 2 }], 'a.b': 3 }, list: [10, 30], '': 'e', x: null, '[0]': 1 },
    ],
  ],
  [
    'list.01',
    ['list', '01'],
    'DEF',
    false,
    'ERR_TYPE',
    [
      false,
      {
        a: { '0': 'z', b: [1, { c: 2 }], 'a.b': 3 },
        list: [10, 20, 30],
        '': 'e',
        x: null,
        '[0]': 1,
      },
    ],
  ],
  [
    'list[01]',
    ['list', 1],
    20,
    true,
    {
      a: { '0': 'z', b: [1, { c: 2 }], 'a.b': 3 },
      list: [10, 'V', 30],
      '': 'e',
      x: null,
      '[0]': 1,
    },
    [
      true,
      { a: { '0': 'z', b: [1, { c: 2 }], 'a.b': 3 }, list: [10, 30], '': 'e', x: null, '[0]': 1 },
    ],
  ],
  [
    'list[-0]',
    ['list', 0],
    10,
    true,
    {
      a: { '0': 'z', b: [1, { c: 2 }], 'a.b': 3 },
      list: ['V', 20, 30],
      '': 'e',
      x: null,
      '[0]': 1,
    },
    [
      true,
      { a: { '0': 'z', b: [1, { c: 2 }], 'a.b': 3 }, list: [20, 30], '': 'e', x: null, '[0]': 1 },
    ],
  ],
  [
    'list["1"]',
    ['list', '1'],
    20,
    true,
    {
      a: { '0': 'z', b: [1, { c: 2 }], 'a.b': 3 },
      list: [10, 'V', 30],
      '': 'e',
      x: null,
      '[0]': 1,
    },
    [
      true,
      { a: { '0': 'z', b: [1, { c: 2 }], 'a.b': 3 }, list: [10, 30], '': 'e', x: null, '[0]': 1 },
    ],
  ],
  [
    'list.length',
    ['list', 'length'],
    'DEF',
    false,
    'ERR_TYPE',
    [
      false,
      {
        a: { '0': 'z', b: [1, { c: 2 }], 'a.b': 3 },
        list: [10, 20, 30],
        '': 'e',
        x: null,
        '[0]': 1,
      },
    ],
  ],
  [
    'list[3]',
    ['list', 3],
    'DEF',
    false,
    {
      a: { '0': 'z', b: [1, { c: 2 }], 'a.b': 3 },
      list: [10, 20, 30, 'V'],
      '': 'e',
      x: null,
      '[0]': 1,
    },
    [
      false,
      {
        a: { '0': 'z', b: [1, { c: 2 }], 'a.b': 3 },
        list: [10, 20, 30],
        '': 'e',
        x: null,
        '[0]': 1,
      },
    ],
  ],
  [
    'list[1000001]',
    ['list', 1000001],
    'DEF',
    false,
    'ERR_VALUE',
    [
      false,
      {
        a: { '0': 'z', b: [1, { c: 2 }], 'a.b': 3 },
        list: [10, 20, 30],
        '': 'e',
        x: null,
        '[0]': 1,
      },
    ],
  ],
  [
    'a.b[1000001]',
    ['a', 'b', 1000001],
    'DEF',
    false,
    'ERR_VALUE',
    [
      false,
      {
        a: { '0': 'z', b: [1, { c: 2 }], 'a.b': 3 },
        list: [10, 20, 30],
        '': 'e',
        x: null,
        '[0]': 1,
      },
    ],
  ],
  [
    'a.q.1000001',
    ['a', 'q', '1000001'],
    'DEF',
    false,
    'ERR_VALUE',
    [
      false,
      {
        a: { '0': 'z', b: [1, { c: 2 }], 'a.b': 3 },
        list: [10, 20, 30],
        '': 'e',
        x: null,
        '[0]': 1,
      },
    ],
  ],
  [
    '',
    [''],
    'e',
    true,
    { a: { '0': 'z', b: [1, { c: 2 }], 'a.b': 3 }, list: [10, 20, 30], '': 'V', x: null, '[0]': 1 },
    [true, { a: { '0': 'z', b: [1, { c: 2 }], 'a.b': 3 }, list: [10, 20, 30], x: null, '[0]': 1 }],
  ],
  [
    '.',
    ['', ''],
    'DEF',
    false,
    {
      a: { '0': 'z', b: [1, { c: 2 }], 'a.b': 3 },
      list: [10, 20, 30],
      '': { '': 'V' },
      x: null,
      '[0]': 1,
    },
    [
      false,
      {
        a: { '0': 'z', b: [1, { c: 2 }], 'a.b': 3 },
        list: [10, 20, 30],
        '': 'e',
        x: null,
        '[0]': 1,
      },
    ],
  ],
  [
    '..',
    ['', '', ''],
    'DEF',
    false,
    {
      a: { '0': 'z', b: [1, { c: 2 }], 'a.b': 3 },
      list: [10, 20, 30],
      '': { '': { '': 'V' } },
      x: null,
      '[0]': 1,
    },
    [
      false,
      {
        a: { '0': 'z', b: [1, { c: 2 }], 'a.b': 3 },
        list: [10, 20, 30],
        '': 'e',
        x: null,
        '[0]': 1,
      },
    ],
  ],
  [
    'a.',
    ['a', ''],
    'DEF',
    false,
    {
      a: { '0': 'z', b: [1, { c: 2 }], 'a.b': 3, '': 'V' },
      list: [10, 20, 30],
      '': 'e',
      x: null,
      '[0]': 1,
    },
    [
      false,
      {
        a: { '0': 'z', b: [1, { c: 2 }], 'a.b': 3 },
        list: [10, 20, 30],
        '': 'e',
        x: null,
        '[0]': 1,
      },
    ],
  ],
  [
    '.a',
    ['', 'a'],
    'DEF',
    false,
    {
      a: { '0': 'z', b: [1, { c: 2 }], 'a.b': 3 },
      list: [10, 20, 30],
      '': { a: 'V' },
      x: null,
      '[0]': 1,
    },
    [
      false,
      {
        a: { '0': 'z', b: [1, { c: 2 }], 'a.b': 3 },
        list: [10, 20, 30],
        '': 'e',
        x: null,
        '[0]': 1,
      },
    ],
  ],
  [
    'a..b',
    ['a', '', 'b'],
    'DEF',
    false,
    {
      a: { '0': 'z', b: [1, { c: 2 }], 'a.b': 3, '': { b: 'V' } },
      list: [10, 20, 30],
      '': 'e',
      x: null,
      '[0]': 1,
    },
    [
      false,
      {
        a: { '0': 'z', b: [1, { c: 2 }], 'a.b': 3 },
        list: [10, 20, 30],
        '': 'e',
        x: null,
        '[0]': 1,
      },
    ],
  ],
  [
    '[0]',
    [0],
    'DEF',
    false,
    {
      '0': 'V',
      a: { '0': 'z', b: [1, { c: 2 }], 'a.b': 3 },
      list: [10, 20, 30],
      '': 'e',
      x: null,
      '[0]': 1,
    },
    [
      false,
      {
        a: { '0': 'z', b: [1, { c: 2 }], 'a.b': 3 },
        list: [10, 20, 30],
        '': 'e',
        x: null,
        '[0]': 1,
      },
    ],
  ],
  [
    '[0][1]',
    [0, 1],
    'DEF',
    false,
    {
      '0': [null, 'V'],
      a: { '0': 'z', b: [1, { c: 2 }], 'a.b': 3 },
      list: [10, 20, 30],
      '': 'e',
      x: null,
      '[0]': 1,
    },
    [
      false,
      {
        a: { '0': 'z', b: [1, { c: 2 }], 'a.b': 3 },
        list: [10, 20, 30],
        '': 'e',
        x: null,
        '[0]': 1,
      },
    ],
  ],
  ['[]', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE'],
  ['[ 0]', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE'],
  ['[+1]', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE'],
  ['[1.5]', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE'],
  ['[1e3]', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE'],
  ['[０]', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE'],
  ['[٣]', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE'],
  ['[', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE'],
  [']', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE'],
  ['a]', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE'],
  ['a[', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE'],
  ['a[0', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE'],
  ['a[0]x', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE'],
  ['a[0]b', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE'],
  [
    'a[0].b',
    ['a', 0, 'b'],
    'DEF',
    false,
    {
      a: { '0': { b: 'V' }, b: [1, { c: 2 }], 'a.b': 3 },
      list: [10, 20, 30],
      '': 'e',
      x: null,
      '[0]': 1,
    },
    [
      false,
      {
        a: { '0': 'z', b: [1, { c: 2 }], 'a.b': 3 },
        list: [10, 20, 30],
        '': 'e',
        x: null,
        '[0]': 1,
      },
    ],
  ],
  ['a["x', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE'],
  ['a["x"', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE'],
  ['a["x"]y', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE'],
  ['a["x\\"]', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE'],
  [
    'a["x\\"y"]',
    ['a', 'x"y'],
    'DEF',
    false,
    {
      a: { '0': 'z', b: [1, { c: 2 }], 'a.b': 3, 'x"y': 'V' },
      list: [10, 20, 30],
      '': 'e',
      x: null,
      '[0]': 1,
    },
    [
      false,
      {
        a: { '0': 'z', b: [1, { c: 2 }], 'a.b': 3 },
        list: [10, 20, 30],
        '': 'e',
        x: null,
        '[0]': 1,
      },
    ],
  ],
  [
    'a["x\\\\y"]',
    ['a', 'x\\y'],
    'DEF',
    false,
    {
      a: { '0': 'z', b: [1, { c: 2 }], 'a.b': 3, 'x\\y': 'V' },
      list: [10, 20, 30],
      '': 'e',
      x: null,
      '[0]': 1,
    },
    [
      false,
      {
        a: { '0': 'z', b: [1, { c: 2 }], 'a.b': 3 },
        list: [10, 20, 30],
        '': 'e',
        x: null,
        '[0]': 1,
      },
    ],
  ],
  [
    "a['it\\'s']",
    ['a', "it's"],
    'DEF',
    false,
    {
      a: { '0': 'z', b: [1, { c: 2 }], 'a.b': 3, "it's": 'V' },
      list: [10, 20, 30],
      '': 'e',
      x: null,
      '[0]': 1,
    },
    [
      false,
      {
        a: { '0': 'z', b: [1, { c: 2 }], 'a.b': 3 },
        list: [10, 20, 30],
        '': 'e',
        x: null,
        '[0]': 1,
      },
    ],
  ],
  [
    'a["]"]',
    ['a', ']'],
    'DEF',
    false,
    {
      a: { '0': 'z', b: [1, { c: 2 }], 'a.b': 3, ']': 'V' },
      list: [10, 20, 30],
      '': 'e',
      x: null,
      '[0]': 1,
    },
    [
      false,
      {
        a: { '0': 'z', b: [1, { c: 2 }], 'a.b': 3 },
        list: [10, 20, 30],
        '': 'e',
        x: null,
        '[0]': 1,
      },
    ],
  ],
  [
    'a["["]',
    ['a', '['],
    'DEF',
    false,
    {
      a: { '0': 'z', b: [1, { c: 2 }], 'a.b': 3, '[': 'V' },
      list: [10, 20, 30],
      '': 'e',
      x: null,
      '[0]': 1,
    },
    [
      false,
      {
        a: { '0': 'z', b: [1, { c: 2 }], 'a.b': 3 },
        list: [10, 20, 30],
        '': 'e',
        x: null,
        '[0]': 1,
      },
    ],
  ],
  [
    'a[""]',
    ['a', ''],
    'DEF',
    false,
    {
      a: { '0': 'z', b: [1, { c: 2 }], 'a.b': 3, '': 'V' },
      list: [10, 20, 30],
      '': 'e',
      x: null,
      '[0]': 1,
    },
    [
      false,
      {
        a: { '0': 'z', b: [1, { c: 2 }], 'a.b': 3 },
        list: [10, 20, 30],
        '': 'e',
        x: null,
        '[0]': 1,
      },
    ],
  ],
  [
    '[""]',
    [''],
    'e',
    true,
    { a: { '0': 'z', b: [1, { c: 2 }], 'a.b': 3 }, list: [10, 20, 30], '': 'V', x: null, '[0]': 1 },
    [true, { a: { '0': 'z', b: [1, { c: 2 }], 'a.b': 3 }, list: [10, 20, 30], x: null, '[0]': 1 }],
  ],
  [
    'a[" "]',
    ['a', ' '],
    'DEF',
    false,
    {
      a: { '0': 'z', b: [1, { c: 2 }], 'a.b': 3, ' ': 'V' },
      list: [10, 20, 30],
      '': 'e',
      x: null,
      '[0]': 1,
    },
    [
      false,
      {
        a: { '0': 'z', b: [1, { c: 2 }], 'a.b': 3 },
        list: [10, 20, 30],
        '': 'e',
        x: null,
        '[0]': 1,
      },
    ],
  ],
  [
    'x',
    ['x'],
    null,
    true,
    { a: { '0': 'z', b: [1, { c: 2 }], 'a.b': 3 }, list: [10, 20, 30], '': 'e', x: 'V', '[0]': 1 },
    [true, { a: { '0': 'z', b: [1, { c: 2 }], 'a.b': 3 }, list: [10, 20, 30], '': 'e', '[0]': 1 }],
  ],
  [
    'x.y',
    ['x', 'y'],
    'DEF',
    false,
    {
      a: { '0': 'z', b: [1, { c: 2 }], 'a.b': 3 },
      list: [10, 20, 30],
      '': 'e',
      x: { y: 'V' },
      '[0]': 1,
    },
    [
      false,
      {
        a: { '0': 'z', b: [1, { c: 2 }], 'a.b': 3 },
        list: [10, 20, 30],
        '': 'e',
        x: null,
        '[0]': 1,
      },
    ],
  ],
  [
    'x[0]',
    ['x', 0],
    'DEF',
    false,
    {
      a: { '0': 'z', b: [1, { c: 2 }], 'a.b': 3 },
      list: [10, 20, 30],
      '': 'e',
      x: ['V'],
      '[0]': 1,
    },
    [
      false,
      {
        a: { '0': 'z', b: [1, { c: 2 }], 'a.b': 3 },
        list: [10, 20, 30],
        '': 'e',
        x: null,
        '[0]': 1,
      },
    ],
  ],
  [
    '[0]',
    [0],
    'DEF',
    false,
    {
      '0': 'V',
      a: { '0': 'z', b: [1, { c: 2 }], 'a.b': 3 },
      list: [10, 20, 30],
      '': 'e',
      x: null,
      '[0]': 1,
    },
    [
      false,
      {
        a: { '0': 'z', b: [1, { c: 2 }], 'a.b': 3 },
        list: [10, 20, 30],
        '': 'e',
        x: null,
        '[0]': 1,
      },
    ],
  ],
  [
    '["[0]"]',
    ['[0]'],
    1,
    true,
    {
      a: { '0': 'z', b: [1, { c: 2 }], 'a.b': 3 },
      list: [10, 20, 30],
      '': 'e',
      x: null,
      '[0]': 'V',
    },
    [true, { a: { '0': 'z', b: [1, { c: 2 }], 'a.b': 3 }, list: [10, 20, 30], '': 'e', x: null }],
  ],
  [
    '\t',
    ['\t'],
    'DEF',
    false,
    {
      a: { '0': 'z', b: [1, { c: 2 }], 'a.b': 3 },
      list: [10, 20, 30],
      '': 'e',
      x: null,
      '[0]': 1,
      '\t': 'V',
    },
    [
      false,
      {
        a: { '0': 'z', b: [1, { c: 2 }], 'a.b': 3 },
        list: [10, 20, 30],
        '': 'e',
        x: null,
        '[0]': 1,
      },
    ],
  ],
  [
    ' ',
    [' '],
    'DEF',
    false,
    {
      a: { '0': 'z', b: [1, { c: 2 }], 'a.b': 3 },
      list: [10, 20, 30],
      '': 'e',
      x: null,
      '[0]': 1,
      ' ': 'V',
    },
    [
      false,
      {
        a: { '0': 'z', b: [1, { c: 2 }], 'a.b': 3 },
        list: [10, 20, 30],
        '': 'e',
        x: null,
        '[0]': 1,
      },
    ],
  ],
  [
    'a b',
    ['a b'],
    'DEF',
    false,
    {
      a: { '0': 'z', b: [1, { c: 2 }], 'a.b': 3 },
      list: [10, 20, 30],
      '': 'e',
      x: null,
      '[0]': 1,
      'a b': 'V',
    },
    [
      false,
      {
        a: { '0': 'z', b: [1, { c: 2 }], 'a.b': 3 },
        list: [10, 20, 30],
        '': 'e',
        x: null,
        '[0]': 1,
      },
    ],
  ],
  [
    'é',
    ['é'],
    'DEF',
    false,
    {
      a: { '0': 'z', b: [1, { c: 2 }], 'a.b': 3 },
      list: [10, 20, 30],
      '': 'e',
      x: null,
      '[0]': 1,
      é: 'V',
    },
    [
      false,
      {
        a: { '0': 'z', b: [1, { c: 2 }], 'a.b': 3 },
        list: [10, 20, 30],
        '': 'e',
        x: null,
        '[0]': 1,
      },
    ],
  ],
  [
    'é',
    ['é'],
    'DEF',
    false,
    {
      a: { '0': 'z', b: [1, { c: 2 }], 'a.b': 3 },
      list: [10, 20, 30],
      '': 'e',
      x: null,
      '[0]': 1,
      é: 'V',
    },
    [
      false,
      {
        a: { '0': 'z', b: [1, { c: 2 }], 'a.b': 3 },
        list: [10, 20, 30],
        '': 'e',
        x: null,
        '[0]': 1,
      },
    ],
  ],
  [
    '😀',
    ['😀'],
    'DEF',
    false,
    {
      a: { '0': 'z', b: [1, { c: 2 }], 'a.b': 3 },
      list: [10, 20, 30],
      '': 'e',
      x: null,
      '[0]': 1,
      '😀': 'V',
    },
    [
      false,
      {
        a: { '0': 'z', b: [1, { c: 2 }], 'a.b': 3 },
        list: [10, 20, 30],
        '': 'e',
        x: null,
        '[0]': 1,
      },
    ],
  ],
  [
    'a.😀',
    ['a', '😀'],
    'DEF',
    false,
    {
      a: { '0': 'z', b: [1, { c: 2 }], 'a.b': 3, '😀': 'V' },
      list: [10, 20, 30],
      '': 'e',
      x: null,
      '[0]': 1,
    },
    [
      false,
      {
        a: { '0': 'z', b: [1, { c: 2 }], 'a.b': 3 },
        list: [10, 20, 30],
        '': 'e',
        x: null,
        '[0]': 1,
      },
    ],
  ],
  [
    'مفتاح.a',
    ['مفتاح', 'a'],
    'DEF',
    false,
    {
      a: { '0': 'z', b: [1, { c: 2 }], 'a.b': 3 },
      list: [10, 20, 30],
      '': 'e',
      x: null,
      '[0]': 1,
      مفتاح: { a: 'V' },
    },
    [
      false,
      {
        a: { '0': 'z', b: [1, { c: 2 }], 'a.b': 3 },
        list: [10, 20, 30],
        '': 'e',
        x: null,
        '[0]': 1,
      },
    ],
  ],
  [
    '["שלום"]',
    ['שלום'],
    'DEF',
    false,
    {
      a: { '0': 'z', b: [1, { c: 2 }], 'a.b': 3 },
      list: [10, 20, 30],
      '': 'e',
      x: null,
      '[0]': 1,
      שלום: 'V',
    },
    [
      false,
      {
        a: { '0': 'z', b: [1, { c: 2 }], 'a.b': 3 },
        list: [10, 20, 30],
        '': 'e',
        x: null,
        '[0]': 1,
      },
    ],
  ],
  [
    '‏',
    ['‏'],
    'DEF',
    false,
    {
      a: { '0': 'z', b: [1, { c: 2 }], 'a.b': 3 },
      list: [10, 20, 30],
      '': 'e',
      x: null,
      '[0]': 1,
      '‏': 'V',
    },
    [
      false,
      {
        a: { '0': 'z', b: [1, { c: 2 }], 'a.b': 3 },
        list: [10, 20, 30],
        '': 'e',
        x: null,
        '[0]': 1,
      },
    ],
  ],
  [
    'a\u0000b',
    ['a\u0000b'],
    'DEF',
    false,
    {
      a: { '0': 'z', b: [1, { c: 2 }], 'a.b': 3 },
      list: [10, 20, 30],
      '': 'e',
      x: null,
      '[0]': 1,
      'a\u0000b': 'V',
    },
    [
      false,
      {
        a: { '0': 'z', b: [1, { c: 2 }], 'a.b': 3 },
        list: [10, 20, 30],
        '': 'e',
        x: null,
        '[0]': 1,
      },
    ],
  ],
  [
    'a[9007199254740991]',
    ['a', 9007199254740991],
    'DEF',
    false,
    {
      a: { '0': 'z', b: [1, { c: 2 }], 'a.b': 3, '9007199254740991': 'V' },
      list: [10, 20, 30],
      '': 'e',
      x: null,
      '[0]': 1,
    },
    [
      false,
      {
        a: { '0': 'z', b: [1, { c: 2 }], 'a.b': 3 },
        list: [10, 20, 30],
        '': 'e',
        x: null,
        '[0]': 1,
      },
    ],
  ],
  ['a[9007199254740992]', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE'],
  [
    'a[-9007199254740991]',
    ['a', -9007199254740991],
    'DEF',
    false,
    {
      a: { '0': 'z', b: [1, { c: 2 }], 'a.b': 3, '-9007199254740991': 'V' },
      list: [10, 20, 30],
      '': 'e',
      x: null,
      '[0]': 1,
    },
    [
      false,
      {
        a: { '0': 'z', b: [1, { c: 2 }], 'a.b': 3 },
        list: [10, 20, 30],
        '': 'e',
        x: null,
        '[0]': 1,
      },
    ],
  ],
  ['a[-9007199254740992]', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE'],
  ['a[99999999999999999999]', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE', 'ERR_VALUE'],
  [
    'a.99999999999999999999',
    ['a', '99999999999999999999'],
    'DEF',
    false,
    {
      a: { '0': 'z', b: [1, { c: 2 }], 'a.b': 3, '99999999999999999999': 'V' },
      list: [10, 20, 30],
      '': 'e',
      x: null,
      '[0]': 1,
    },
    [
      false,
      {
        a: { '0': 'z', b: [1, { c: 2 }], 'a.b': 3 },
        list: [10, 20, 30],
        '': 'e',
        x: null,
        '[0]': 1,
      },
    ],
  ],
  [
    'list.9999999999999999',
    ['list', '9999999999999999'],
    'DEF',
    false,
    'ERR_TYPE',
    [
      false,
      {
        a: { '0': 'z', b: [1, { c: 2 }], 'a.b': 3 },
        list: [10, 20, 30],
        '': 'e',
        x: null,
        '[0]': 1,
      },
    ],
  ],
  [
    'list[-4]',
    ['list', -4],
    'DEF',
    false,
    'ERR_VALUE',
    [
      false,
      {
        a: { '0': 'z', b: [1, { c: 2 }], 'a.b': 3 },
        list: [10, 20, 30],
        '': 'e',
        x: null,
        '[0]': 1,
      },
    ],
  ],
  [
    'list[-3]',
    ['list', -3],
    10,
    true,
    {
      a: { '0': 'z', b: [1, { c: 2 }], 'a.b': 3 },
      list: ['V', 20, 30],
      '': 'e',
      x: null,
      '[0]': 1,
    },
    [
      true,
      { a: { '0': 'z', b: [1, { c: 2 }], 'a.b': 3 }, list: [20, 30], '': 'e', x: null, '[0]': 1 },
    ],
  ],
  [
    'a.b.0.c',
    ['a', 'b', '0', 'c'],
    'DEF',
    false,
    {
      a: { '0': 'z', b: [{ c: 'V' }, { c: 2 }], 'a.b': 3 },
      list: [10, 20, 30],
      '': 'e',
      x: null,
      '[0]': 1,
    },
    [
      false,
      {
        a: { '0': 'z', b: [1, { c: 2 }], 'a.b': 3 },
        list: [10, 20, 30],
        '': 'e',
        x: null,
        '[0]': 1,
      },
    ],
  ],
  [
    'a.b.1.c',
    ['a', 'b', '1', 'c'],
    2,
    true,
    {
      a: { '0': 'z', b: [1, { c: 'V' }], 'a.b': 3 },
      list: [10, 20, 30],
      '': 'e',
      x: null,
      '[0]': 1,
    },
    [
      true,
      { a: { '0': 'z', b: [1, {}], 'a.b': 3 }, list: [10, 20, 30], '': 'e', x: null, '[0]': 1 },
    ],
  ],
  [
    'a.b.1.c.d',
    ['a', 'b', '1', 'c', 'd'],
    'DEF',
    false,
    {
      a: { '0': 'z', b: [1, { c: { d: 'V' } }], 'a.b': 3 },
      list: [10, 20, 30],
      '': 'e',
      x: null,
      '[0]': 1,
    },
    [
      false,
      {
        a: { '0': 'z', b: [1, { c: 2 }], 'a.b': 3 },
        list: [10, 20, 30],
        '': 'e',
        x: null,
        '[0]': 1,
      },
    ],
  ],
  [
    'a.b.1.c[0]',
    ['a', 'b', '1', 'c', 0],
    'DEF',
    false,
    {
      a: { '0': 'z', b: [1, { c: ['V'] }], 'a.b': 3 },
      list: [10, 20, 30],
      '': 'e',
      x: null,
      '[0]': 1,
    },
    [
      false,
      {
        a: { '0': 'z', b: [1, { c: 2 }], 'a.b': 3 },
        list: [10, 20, 30],
        '': 'e',
        x: null,
        '[0]': 1,
      },
    ],
  ],
  [
    'x.y.z',
    ['x', 'y', 'z'],
    'DEF',
    false,
    {
      a: { '0': 'z', b: [1, { c: 2 }], 'a.b': 3 },
      list: [10, 20, 30],
      '': 'e',
      x: { y: { z: 'V' } },
      '[0]': 1,
    },
    [
      false,
      {
        a: { '0': 'z', b: [1, { c: 2 }], 'a.b': 3 },
        list: [10, 20, 30],
        '': 'e',
        x: null,
        '[0]': 1,
      },
    ],
  ],
  [
    'x[3]',
    ['x', 3],
    'DEF',
    false,
    {
      a: { '0': 'z', b: [1, { c: 2 }], 'a.b': 3 },
      list: [10, 20, 30],
      '': 'e',
      x: [null, null, null, 'V'],
      '[0]': 1,
    },
    [
      false,
      {
        a: { '0': 'z', b: [1, { c: 2 }], 'a.b': 3 },
        list: [10, 20, 30],
        '': 'e',
        x: null,
        '[0]': 1,
      },
    ],
  ],
  [
    'newkey.0',
    ['newkey', '0'],
    'DEF',
    false,
    {
      a: { '0': 'z', b: [1, { c: 2 }], 'a.b': 3 },
      list: [10, 20, 30],
      '': 'e',
      x: null,
      '[0]': 1,
      newkey: ['V'],
    },
    [
      false,
      {
        a: { '0': 'z', b: [1, { c: 2 }], 'a.b': 3 },
        list: [10, 20, 30],
        '': 'e',
        x: null,
        '[0]': 1,
      },
    ],
  ],
  [
    'newkey[0].v',
    ['newkey', 0, 'v'],
    'DEF',
    false,
    {
      a: { '0': 'z', b: [1, { c: 2 }], 'a.b': 3 },
      list: [10, 20, 30],
      '': 'e',
      x: null,
      '[0]': 1,
      newkey: [{ v: 'V' }],
    },
    [
      false,
      {
        a: { '0': 'z', b: [1, { c: 2 }], 'a.b': 3 },
        list: [10, 20, 30],
        '': 'e',
        x: null,
        '[0]': 1,
      },
    ],
  ],
  [
    'newkey.a.0',
    ['newkey', 'a', '0'],
    'DEF',
    false,
    {
      a: { '0': 'z', b: [1, { c: 2 }], 'a.b': 3 },
      list: [10, 20, 30],
      '': 'e',
      x: null,
      '[0]': 1,
      newkey: { a: ['V'] },
    },
    [
      false,
      {
        a: { '0': 'z', b: [1, { c: 2 }], 'a.b': 3 },
        list: [10, 20, 30],
        '': 'e',
        x: null,
        '[0]': 1,
      },
    ],
  ],
  [
    'list.5',
    ['list', '5'],
    'DEF',
    false,
    {
      a: { '0': 'z', b: [1, { c: 2 }], 'a.b': 3 },
      list: [10, 20, 30, null, null, 'V'],
      '': 'e',
      x: null,
      '[0]': 1,
    },
    [
      false,
      {
        a: { '0': 'z', b: [1, { c: 2 }], 'a.b': 3 },
        list: [10, 20, 30],
        '': 'e',
        x: null,
        '[0]': 1,
      },
    ],
  ],
  [
    'list[-5]',
    ['list', -5],
    'DEF',
    false,
    'ERR_VALUE',
    [
      false,
      {
        a: { '0': 'z', b: [1, { c: 2 }], 'a.b': 3 },
        list: [10, 20, 30],
        '': 'e',
        x: null,
        '[0]': 1,
      },
    ],
  ],
];

const doc = (): Record<string, unknown> => ({
  a: { b: [1, { c: 2 }], 'a.b': 3, '0': 'z' },
  list: [10, 20, 30],
  '': 'e',
  x: null,
  '[0]': 1,
});

function attempt(fn: () => unknown): unknown {
  try {
    return fn();
  } catch (e) {
    return e instanceof TypeError ? 'ERR_TYPE' : 'ERR_VALUE';
  }
}

function time(fn: () => unknown): number {
  const t = performance.now();
  fn();
  return performance.now() - t;
}

describe('README examples', () => {
  it('produces the documented output', () => {
    const user = { name: 'Ada', tags: ['x', 'y'], 'a.b': 1 };
    expect(get(user, 'name')).toBe('Ada');
    expect(get(user, 'tags[-1]')).toBe('y');
    expect(get(user, '["a.b"]')).toBe(1);
    expect(get(user, 'address.city', 'unknown')).toBe('unknown');
    expect(has(user, 'tags[1]')).toBe(true);
    expect(set({}, 'a.b[0].c', 1)).toEqual({ a: { b: [{ c: 1 }] } });
    expect(unset(user, 'tags[0]')).toBe(true);
    expect(user.tags).toEqual(['y']);
    expect(parsePath('a["x.y"][-1]')).toEqual(['a', 'x.y', -1]);
  });

  it('documents the empty string and empty array paths', () => {
    expect(get({ '': 1 }, '')).toBe(1);
    expect(get({ a: 1 }, [])).toEqual({ a: 1 });
    expect(has(5, [])).toBe(true);
    expect(unset({}, [])).toBe(false);
    expect(() => set({}, [], 1)).toThrow(RangeError);
    expect(get({ a: [5, 6] }, 'a.0')).toBe(5);
    expect(set([], '[3]', 'x')).toEqual([null, null, null, 'x']);
  });
});

describe('boundaries', () => {
  it('accepts index 1000000 and rejects 1000001', () => {
    expect(set([], '[1000000]', 'x')).toHaveLength(1_000_001);
    expect(() => set([], '[1000001]', 'x')).toThrow(RangeError);
  });

  it('accepts the largest safe index in a path and rejects the next one', () => {
    expect(parsePath('a[9007199254740991]')).toEqual(['a', Number.MAX_SAFE_INTEGER]);
    expect(() => parsePath('a[9007199254740992]')).toThrow(SyntaxError);
    expect(() => parsePath('a[-9007199254740992]')).toThrow(SyntaxError);
  });

  it('handles negative indexes at both ends', () => {
    expect(get([1, 2, 3], '[-3]')).toBe(1);
    expect(get([1, 2, 3], '[-4]', 'D')).toBe('D');
    expect(set([1, 2], '[-1]', 'x')).toEqual([1, 'x']);
    expect(() => set([1], '[-2]', 'x')).toThrow(RangeError);
    expect(set({}, 'a[-1]', 9)).toEqual({ a: { '-1': 9 } });
  });

  it('distinguishes missing, null and undefined values', () => {
    expect(get({ a: null }, 'a', 'D')).toBeNull();
    expect(get({ a: undefined }, 'a', 'D')).toBe('D');
    expect(has({ a: undefined }, 'a')).toBe(true);
    expect(has({ a: null }, 'a')).toBe(true);
    const holey: unknown[] = [1];
    holey[2] = 3;
    expect(has(holey, '[1]')).toBe(false);
  });

  it('shifts array elements on unset', () => {
    const o = { a: [1, 2, 3] };
    expect(unset(o, 'a[-1]')).toBe(true);
    expect(unset(o, 'a[0]')).toBe(true);
    expect(o.a).toEqual([2]);
    expect(unset(o, 'a[5]')).toBe(false);
  });
});

describe('malformed paths', () => {
  it('throws SyntaxError for each malformed string', () => {
    for (const p of [
      '[',
      ']',
      'a]',
      'a[',
      'a[0',
      'a[]',
      'a[ 0]',
      'a[+1]',
      'a[1.5]',
      'a[1e3]',
      'a[０]',
      'a[٣]',
      'a[0]x',
      'a["x',
      'a["x"',
      'a["x"]y',
      'a["x\\"]',
      'a["x\\',
    ]) {
      expect(() => parsePath(p), p).toThrow(SyntaxError);
      expect(() => get({}, p), p).toThrow(SyntaxError);
      expect(() => has({}, p), p).toThrow(SyntaxError);
      expect(() => set({}, p, 1), p).toThrow(SyntaxError);
      expect(() => unset({}, p), p).toThrow(SyntaxError);
    }
  });

  it('parses odd but valid strings', () => {
    expect(parsePath('')).toEqual(['']);
    expect(parsePath('.')).toEqual(['', '']);
    expect(parsePath('a.')).toEqual(['a', '']);
    expect(parsePath('.a')).toEqual(['', 'a']);
    expect(parsePath('a..b')).toEqual(['a', '', 'b']);
    expect(parsePath('[0][1]')).toEqual([0, 1]);
    expect(parsePath('a[01]')).toEqual(['a', 1]);
    expect(parsePath('a[-0]')).toEqual(['a', 0]);
    expect(parsePath('a[0].b')).toEqual(['a', 0, 'b']);
    expect(parsePath('["a]b"]')).toEqual(['a]b']);
    expect(parsePath('a[""]')).toEqual(['a', '']);
    expect(parsePath('a["x\\"y"]')).toEqual(['a', 'x"y']);
    expect(parsePath('a["x\\\\y"]')).toEqual(['a', 'x\\y']);
    expect(parsePath("a['it\\'s']")).toEqual(['a', "it's"]);
    expect(parsePath('a.a\\.b')).toEqual(['a', 'a\\', 'b']);
  });
});

describe('wrong types', () => {
  it('throws TypeError for invalid paths', () => {
    for (const p of [null, undefined, 5, true, {}, Symbol('a'), 1n, () => 'a']) {
      expect(() => parsePath(p as Loose)).toThrow(TypeError);
      expect(() => get({}, p as Loose)).toThrow(TypeError);
      expect(() => has({}, p as Loose)).toThrow(TypeError);
      expect(() => set({}, p as Loose, 1)).toThrow(TypeError);
      expect(() => unset({}, p as Loose)).toThrow(TypeError);
    }
  });

  it('throws TypeError for invalid keys inside an array path', () => {
    for (const k of [
      1.5,
      Number.NaN,
      Number.POSITIVE_INFINITY,
      2 ** 53,
      null,
      undefined,
      true,
      {},
      ['a'],
      Symbol('a'),
      1n,
    ]) {
      expect(() => parsePath(['a', k] as Loose)).toThrow(TypeError);
    }
    const sparse: unknown[] = [];
    sparse[1] = 'a';
    expect(() => parsePath(sparse as Loose)).toThrow(TypeError);
  });

  it('throws TypeError when set receives a non-container root', () => {
    for (const root of [null, undefined, 5, 'abc', true, Symbol('a')]) {
      expect(() => set(root as Loose, 'a', 1)).toThrow(TypeError);
    }
    expect(() => set(() => 1, 'a', 1)).toThrow(TypeError);
  });

  it('never throws from get, has or unset on odd roots', () => {
    for (const root of [
      null,
      undefined,
      5,
      'abc',
      true,
      Symbol('a'),
      () => 1,
      new Map([['a', 1]]),
      new Date(),
    ]) {
      expect(get(root, 'a.b', 'D')).toBe('D');
      expect(has(root, 'a.b')).toBe(false);
      expect(unset(root, 'a.b')).toBe(false);
    }
    expect(get('abc', 'length', 'D')).toBe('D');
    expect(get([1, 2], 'length', 'D')).toBe('D');
  });

  it('refuses a non-index key on an array and a frozen root', () => {
    expect(() => set([], 'a', 1)).toThrow(TypeError);
    expect(() => set([1, 2, 3], 'length', 0)).toThrow(TypeError);
    expect(() => set(Object.freeze({}), 'a', 1)).toThrow(TypeError);
  });

  it('replaces non-object intermediates', () => {
    expect(set({ a: 5 }, 'a.b', 1)).toEqual({ a: { b: 1 } });
    expect(set({ a: null }, 'a[0]', 1)).toEqual({ a: [1] });
  });
});

describe('prototype pollution', () => {
  const clean = () => {
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(Object.keys(Object.prototype)).toEqual([]);
    expect(Object.getPrototypeOf([])).toBe(Array.prototype);
    expect(Object.prototype.hasOwnProperty.call(Object.prototype, 'polluted')).toBe(false);
  };

  it('refuses every dangerous segment in set and unset', () => {
    for (const p of [
      '__proto__.polluted',
      '__proto__',
      'a.__proto__.polluted',
      'constructor.prototype.polluted',
      'a.constructor.prototype.polluted',
      'prototype.polluted',
      '["__proto__"].polluted',
      "['constructor']['prototype'].polluted",
      '["\\_\\_proto\\_\\_"].polluted',
      "['__pro\\to__'].polluted",
    ]) {
      expect(() => set({}, p, 'x'), p).toThrow(TypeError);
      expect(() => set([], p, 'x'), p).toThrow(TypeError);
      expect(() => unset({}, p), p).toThrow(TypeError);
    }
    expect(() => set({}, ['a', '__proto__', 'polluted'], 'x')).toThrow(TypeError);
    expect(() => set(Object.create(null), ['constructor'], 'x')).toThrow(TypeError);
    clean();
  });

  it('treats dangerous segments as missing in get and has', () => {
    expect(get({}, '__proto__', 'D')).toBe('D');
    expect(get({}, 'constructor.name', 'D')).toBe('D');
    expect(get([], ['constructor'], 'D')).toBe('D');
    expect(get({}, 'toString', 'D')).toBe('D');
    expect(has({}, '__proto__')).toBe(false);
    expect(has({}, 'hasOwnProperty')).toBe(false);
    expect(get(JSON.parse('{"__proto__":{"a":1}}'), '__proto__.a', 'D')).toBe('D');
    expect(get(Object.create({ a: 1 }), 'a', 'D')).toBe('D');
  });

  it('does not write through an inherited intermediate', () => {
    const shared = { x: 1 };
    const child = Object.create({ shared }) as Record<string, unknown>;
    set(child, 'shared.y', 2);
    expect(shared).toEqual({ x: 1 });
    expect(Object.hasOwn(child, 'shared')).toBe(true);
    clean();
  });

  it('allows ordinary keys that merely look similar', () => {
    expect(set({}, '__proto__x.a', 1)).toEqual({ __proto__x: { a: 1 } });
    expect(set({}, 'Constructor.a', 1)).toEqual({ Constructor: { a: 1 } });
    expect(set({}, 'toString', 1)).toEqual({ toString: 1 });
    expect(set(Object.create(null), 'a.b', 1)).toEqual(
      Object.assign(Object.create(null), { a: { b: 1 } }),
    );
    clean();
  });
});

describe('Unicode', () => {
  it('handles emoji, RTL and combining marks in keys', () => {
    expect(get({ é: { '😀': 1 } }, 'é.😀')).toBe(1);
    expect(get({ مفتاح: { a: 1 } }, 'مفتاح.a')).toBe(1);
    expect(get({ é: 1 }, 'é')).toBe(1);
    expect(get({ é: 1 }, 'é', 'D')).toBe('D');
    expect(get({ שלום: 1 }, '["שלום"]')).toBe(1);
    expect(set({}, 'a.😀', 1)).toEqual({ a: { '😀': 1 } });
  });

  it('only accepts ASCII digits as indexes', () => {
    expect(get({ a: [1, 2] }, 'a.١', 'D')).toBe('D');
    expect(() => parsePath('a[١]')).toThrow(SyntaxError);
    expect(() => parsePath('a[0]\n')).toThrow(SyntaxError);
  });
});

describe('very large inputs', () => {
  it('parses a path with 200,000 segments quickly and linearly', () => {
    const path = `${'a.'.repeat(200_000)}b`;
    expect(parsePath(path)).toHaveLength(200_001);
    expect(time(() => parsePath('[0]'.repeat(200_000)))).toBeLessThan(1000);
  });

  it('handles a million-character quoted key', () => {
    const key = 'k'.repeat(1_000_000);
    expect(parsePath(`["${key}"]`)).toEqual([key]);
  });

  it('sets and reads a 100,000-level deep path without recursion', () => {
    const keys = Array.from({ length: 100_000 }, () => 'a');
    const o = set({}, keys, 1);
    expect(get(o, keys)).toBe(1);
    expect(has(o, keys)).toBe(true);
    expect(unset(o, keys)).toBe(true);
  });

  it('rejects an unbounded array pad', () => {
    expect(() => set({}, 'a[2000000]', 1)).toThrow(RangeError);
    expect(() => set([], [Number.MAX_SAFE_INTEGER], 1)).toThrow(RangeError);
  });

  it('stays fast for many unterminated brackets', () => {
    expect(() => parsePath('['.repeat(200_000))).toThrow(SyntaxError);
    expect(() => parsePath('[0'.repeat(200_000))).toThrow(SyntaxError);
  });
});

describe('known defects and spec questions', () => {
  it('allows large numeric keys on an existing plain object', () => {
    expect(set({ users: {} }, 'users.1234567', 'x')).toEqual({ users: { '1234567': 'x' } });
    expect(() => set({}, 'a.1234567', 'x')).toThrow(RangeError);
    expect(() => set({ a: [] }, 'a.1234567', 'x')).toThrow(RangeError);
    const o = {};
    expect(() => set(o, 'a.b.c[1234567]', 'x')).toThrow(RangeError);
    expect(o).toEqual({});
  });
});

describe('cross-language parity vectors', () => {
  it('matches the expected outputs shared with Python', () => {
    for (const [path, parsed, got, exists, afterSet, afterUnset] of VECTORS) {
      expect(
        attempt(() => parsePath(path)),
        `parse ${path}`,
      ).toEqual(parsed);
      expect(
        attempt(() => get(doc(), path, 'DEF')),
        `get ${path}`,
      ).toEqual(got);
      expect(
        attempt(() => has(doc(), path)),
        `has ${path}`,
      ).toEqual(exists);
      expect(
        attempt(() => set(doc(), path, 'V')),
        `set ${path}`,
      ).toEqual(afterSet);
      expect(
        attempt(() => {
          const o = doc();
          return [unset(o, path), o];
        }),
        `unset ${path}`,
      ).toEqual(afterUnset);
    }
  });
});
