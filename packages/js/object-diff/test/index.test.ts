// Spec: diff(a, b, options?), isEqual(a, b, options?)
// Same vectors as packages/py/object-diff/tests/test_object_diff.py.
import { describe, expect, it } from 'vitest';
import { type Change, type DiffOptions, diff, isEqual } from '../src/index';

const vectors: Array<[string, unknown, unknown, DiffOptions | undefined, Change[]]> = [
  ['equal objects', { a: 1 }, { a: 1 }, undefined, []],
  [
    'changed scalar',
    { a: 1 },
    { a: 2 },
    undefined,
    [{ op: 'change', path: ['a'], oldValue: 1, newValue: 2 }],
  ],
  [
    'remove and add',
    { a: 1, b: 2 },
    { b: 2, c: 3 },
    undefined,
    [
      { op: 'remove', path: ['a'], oldValue: 1 },
      { op: 'add', path: ['c'], newValue: 3 },
    ],
  ],
  [
    'sorted keys on add',
    {},
    { b: 1, a: 2 },
    undefined,
    [
      { op: 'add', path: ['a'], newValue: 2 },
      { op: 'add', path: ['b'], newValue: 1 },
    ],
  ],
  [
    'nested array shrink and change',
    { x: { y: [1, 2, 3] } },
    { x: { y: [1, 5] } },
    undefined,
    [
      { op: 'change', path: ['x', 'y', 1], oldValue: 2, newValue: 5 },
      { op: 'remove', path: ['x', 'y', 2], oldValue: 3 },
    ],
  ],
  [
    'array vs object kind change',
    { a: [1] },
    { a: { '0': 1 } },
    undefined,
    [{ op: 'change', path: ['a'], oldValue: [1], newValue: { '0': 1 } }],
  ],
  ['int and float equal', 1, 1.0, undefined, []],
  [
    'boolean vs number',
    true,
    1,
    undefined,
    [{ op: 'change', path: [], oldValue: true, newValue: 1 }],
  ],
  ['NaN equals NaN', Number.NaN, Number.NaN, undefined, []],
  [
    'null vs missing key',
    { a: null },
    {},
    undefined,
    [{ op: 'remove', path: ['a'], oldValue: null }],
  ],
  [
    'ignoreKeys skips key',
    { a: 1, id: 1 },
    { a: 2, id: 2 },
    { ignoreKeys: ['id'] },
    [{ op: 'change', path: ['a'], oldValue: 1, newValue: 2 }],
  ],
  ['empty array to single element', [], [1], undefined, [{ op: 'add', path: [0], newValue: 1 }]],
  [
    'nested key order independent',
    { b: { z: 1 }, a: 1 },
    { a: 1, b: { z: 2 } },
    undefined,
    [{ op: 'change', path: ['b', 'z'], oldValue: 1, newValue: 2 }],
  ],
];

describe('object-diff', () => {
  it.each(vectors)('%s', (_name, a, b, options, expected) => {
    expect(diff(a, b, options)).toEqual(expected);
    expect(isEqual(a, b, options)).toBe(expected.length === 0);
  });

  it('README examples', () => {
    expect(diff({ a: 1, b: 2 }, { b: 3, c: 4 })).toEqual([
      { op: 'remove', path: ['a'], oldValue: 1 },
      { op: 'change', path: ['b'], oldValue: 2, newValue: 3 },
      { op: 'add', path: ['c'], newValue: 4 },
    ]);
    expect(diff({ x: [1, 2, 3] }, { x: [1, 5] })).toEqual([
      { op: 'change', path: ['x', 1], oldValue: 2, newValue: 5 },
      { op: 'remove', path: ['x', 2], oldValue: 3 },
    ]);
    expect(diff({ a: 1, id: 1 }, { a: 2, id: 2 }, { ignoreKeys: ['id'] })).toEqual([
      { op: 'change', path: ['a'], oldValue: 1, newValue: 2 },
    ]);
    expect(isEqual({ a: [1] }, { a: [1] })).toBe(true);
  });

  it('omits inapplicable oldValue/newValue properties', () => {
    const changes = diff({ a: 1, b: 2 }, { b: 3, c: 4 });
    expect(changes).toHaveLength(3);
    expect('newValue' in (changes[0] as Change)).toBe(false);
    expect('oldValue' in (changes[1] as Change)).toBe(true);
    expect('newValue' in (changes[1] as Change)).toBe(true);
    expect('oldValue' in (changes[2] as Change)).toBe(false);
  });

  it('handles empty containers and root primitives', () => {
    expect(diff({}, {})).toEqual([]);
    expect(diff([], [])).toEqual([]);
    expect(diff({}, [])).toEqual([{ op: 'change', path: [], oldValue: {}, newValue: [] }]);
    expect(diff(null, null)).toEqual([]);
    expect(diff(0, -0)).toEqual([]);
    expect(isEqual(0, -0)).toBe(true);
    expect(diff(Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY)).toEqual([
      {
        op: 'change',
        path: [],
        oldValue: Number.POSITIVE_INFINITY,
        newValue: Number.NEGATIVE_INFINITY,
      },
    ]);
    expect(diff(Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY)).toEqual([]);
  });

  it('preserves original references and never mutates inputs', () => {
    const nested = { inner: [1, 2] };
    const a: Record<string, unknown> = { x: 1 };
    const b: Record<string, unknown> = { x: 1, y: nested };
    const changes = diff(a, b);
    expect(changes).toHaveLength(1);
    expect(changes[0]?.newValue).toBe(nested);
    expect(a).toEqual({ x: 1 });
    expect(b).toEqual({ x: 1, y: { inner: [1, 2] } });
  });
});
