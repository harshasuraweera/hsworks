// Spec: truncate(text: string, maxLength: number, options?: { ellipsis='…', position='end'|'start'|'middle', wordBoundary=true }): string
// Length is counted in code points and includes the ellipsis. Text that fits is returned unchanged.
// Errors: TypeError (text/ellipsis not a string), RangeError (maxLength not a non-negative integer, bad position).
// Same vectors as packages/py/smart-truncate/tests/test_smart_truncate.py.
import { describe, expect, it } from 'vitest';
import { truncate } from '../src/index';

type Position = 'end' | 'start' | 'middle';
const vectors: Array<[string, number, string, Position, boolean, string]> = [
  ['Hello world', 20, '…', 'end', true, 'Hello world'],
  ['Hello', 5, '…', 'end', true, 'Hello'],
  ['The quick brown fox jumps', 15, '…', 'end', true, 'The quick…'],
  ['The quick brown fox', 16, '…', 'end', true, 'The quick brown…'],
  ['Hello, world', 9, '…', 'end', true, 'Hello…'],
  ['Hello, world! Foo', 14, '…', 'end', true, 'Hello, world…'],
  ['Supercalifragilistic', 8, '…', 'end', true, 'Superca…'],
  ['The quick brown', 12, '…', 'end', false, 'The quick b…'],
  ['The quick brown fox', 12, '...', 'end', true, 'The quick...'],
  ['a  b  c  d', 6, '…', 'end', true, 'a  b…'],
  ['one\ntwo three', 8, '…', 'end', true, 'one\ntwo…'],
  ['   abcdefgh', 6, '…', 'end', true, '   ab…'],
  ['!!!!!!!!!!', 5, '…', 'end', true, '…'],
  ['日本語のテキスト', 5, '…', 'end', true, '日本語の…'],
  ['😀😀😀😀😀', 3, '…', 'end', true, '😀😀…'],
  ['😀 😀 😀 😀', 5, '…', 'end', true, '😀 😀…'],
  ['The quick brown fox', 10, '…', 'start', true, '…brown fox'],
  ['The quick brown fox', 9, '…', 'start', true, '…fox'],
  ['The quick brown fox', 9, '…', 'start', false, '…rown fox'],
  ['foo, bar baz', 8, '…', 'start', true, '…bar baz'],
  ['The quick brown fox jumps over', 20, '…', 'middle', true, 'The quick…over'],
  ['The quick brown fox jumps over', 20, '…', 'middle', false, 'The quick …umps over'],
  ['abcdefghij', 4, '…', 'middle', true, 'ab…j'],
  ['abcdefghij', 2, '…', 'middle', true, 'a…'],
  ['Hello world', 2, '...', 'end', true, '..'],
  ['Hello world', 0, '…', 'end', true, ''],
  ['', 0, '…', 'end', true, ''],
  ['Hello world', 5, '', 'end', true, 'Hello'],
];

const positions: Position[] = ['end', 'start', 'middle'];

describe('truncate', () => {
  it.each(vectors)(
    '%j max %j ellipsis %j %s wb=%s -> %j',
    (text, max, ellipsis, position, wordBoundary, expected) => {
      const result = truncate(text, max, { ellipsis, position, wordBoundary });
      expect(result).toBe(expected);
      expect(Array.from(result).length).toBeLessThanOrEqual(max);
    },
  );

  it('README example', () => {
    expect(truncate('The quick brown fox jumps', 15)).toBe('The quick…');
    expect(truncate('The quick brown fox', 12, { ellipsis: '...' })).toBe('The quick...');
    expect(truncate('The quick brown fox', 9, { position: 'start' })).toBe('…fox');
    expect(truncate('The quick brown fox jumps over', 20, { position: 'middle' })).toBe(
      'The quick…over',
    );
    expect(truncate('The quick brown', 12, { wordBoundary: false })).toBe('The quick b…');
  });

  it('defaults to end, word boundary and a single-character ellipsis', () => {
    expect(truncate('Hello wonderful world', 14)).toBe('Hello…');
  });

  it('never splits surrogate pairs', () => {
    const text = '😀'.repeat(10);
    const lone = /[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/;
    for (let max = 0; max <= 10; max++) {
      for (const position of positions) {
        const result = truncate(text, max, { position });
        expect(Array.from(result).length).toBeLessThanOrEqual(max);
        expect(result).not.toMatch(lone);
      }
    }
    expect(truncate('😀😀😀', 1, { ellipsis: '😀😀' })).toBe('😀');
  });

  it('never exceeds maxLength', () => {
    const text = 'The quick, brown fox; jumps over the lazy dog.';
    for (const position of positions) {
      for (const wordBoundary of [true, false]) {
        for (let max = 0; max <= 50; max++) {
          const result = truncate(text, max, { position, wordBoundary });
          expect(Array.from(result).length).toBeLessThanOrEqual(max);
        }
      }
    }
  });

  it('handles large input', () => {
    expect(truncate('word '.repeat(100_000), 20)).toBe('word word word word…');
  });

  it('rejects invalid input', () => {
    expect(() => truncate(42 as unknown as string, 5)).toThrow(TypeError);
    expect(() => truncate(null as unknown as string, 5)).toThrow(/got null/);
    expect(() => truncate('a', 5, { ellipsis: 1 as unknown as string })).toThrow(TypeError);
    expect(() => truncate('a', -1)).toThrow(RangeError);
    expect(() => truncate('a', 1.5)).toThrow(RangeError);
    expect(() => truncate('a', Number.POSITIVE_INFINITY)).toThrow(RangeError);
    expect(() => truncate('a', '5' as unknown as number)).toThrow(RangeError);
    expect(() => truncate('a', 5, { position: 'left' as unknown as 'end' })).toThrow(RangeError);
  });
});
