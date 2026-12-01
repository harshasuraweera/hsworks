// Spec:
//   wordCount(text: string): number
//   readingTime(text: string, options?: { wordsPerMinute=200, cjkCharsPerMinute=500 })
//     -> { words, minutes (float), ms (int, half up), text ("N min read", N = ceil, min 1; "0 min read" if no words) }
// Errors: TypeError for non-string text or non-number speeds; RangeError for speeds <= 0 or non-finite.
// Same vectors as packages/py/reading-time/tests/test_reading_time.py.
import { describe, expect, it } from 'vitest';
import { readingTime, wordCount } from '../src/index';

const WORD_VECTORS: Array<[string, number]> = [
  ['Hello world', 2],
  ['', 0],
  ['   \n\t ', 0],
  ["don't stop", 2],
  ['well-known fact', 2],
  ['it’s', 1],
  ["rock'n'roll", 1],
  ["'quoted'", 1],
  ['- - -', 0],
  ['a--b', 2],
  ['x- y', 2],
  ['3-5', 1],
  ['abc123 4.5', 3],
  ['_snake_case_', 2],
  ['日本語', 3],
  ['こんにちは', 5],
  ['한국어', 3],
  ['hello世界', 3],
  ['世界-世', 3],
  ['naïve café', 2],
  ['naïve', 1],
  ['emoji 🎉 party', 2],
  ['١٢٣ words', 2],
  ['मैं हूँ', 2],
  ['<p>Hello <b>world</b></p>', 2],
  ['<b>foo</b>bar', 2],
  ['a < b > c', 3],
  ['<!-- hidden --> text', 1],
  ['<a href="https://example.com/x">link</a>', 1],
  ['See https://example.com/a?b=1 now', 3],
  ['www.example.com', 1],
  ['(https://x.io/a).', 1],
  ['HTTP://X.IO and http://y.io', 3],
  ['```js\ncode here\n```', 3],
  ['# Title\n\n* item one\n* item two', 5],
];

describe('wordCount', () => {
  it.each(WORD_VECTORS)('%j -> %j', (input, expected) => {
    expect(wordCount(input)).toBe(expected);
  });

  it('handles large input', () => {
    expect(wordCount('word '.repeat(200_000))).toBe(200_000);
  });

  it('rejects non-strings', () => {
    expect(() => wordCount(42 as unknown as string)).toThrow(TypeError);
    expect(() => wordCount(null as unknown as string)).toThrow(/got null/);
  });
});

describe('readingTime', () => {
  const words = (n: number) => 'word '.repeat(n);

  it('README example', () => {
    expect(readingTime(words(500))).toEqual({
      words: 500,
      minutes: 2.5,
      ms: 150000,
      text: '3 min read',
    });
    expect(readingTime(words(150), { wordsPerMinute: 100 }).text).toBe('2 min read');
    expect(readingTime('日本語'.repeat(250))).toMatchObject({ words: 750, minutes: 1.5 });
    expect(readingTime('')).toEqual({ words: 0, minutes: 0, ms: 0, text: '0 min read' });
  });

  it('rounds minutes up with a minimum of one', () => {
    expect(readingTime(words(200))).toEqual({
      words: 200,
      minutes: 1,
      ms: 60000,
      text: '1 min read',
    });
    expect(readingTime(words(201))).toMatchObject({ ms: 60300, text: '2 min read' });
    expect(readingTime(words(400)).text).toBe('2 min read');
    expect(readingTime('one')).toMatchObject({
      words: 1,
      minutes: 0.005,
      ms: 300,
      text: '1 min read',
    });
  });

  it('times CJK characters separately', () => {
    expect(readingTime('語')).toMatchObject({ words: 1, ms: 120, text: '1 min read' });
    expect(readingTime(words(100) + '語'.repeat(250))).toMatchObject({
      words: 350,
      minutes: 1,
      text: '1 min read',
    });
    expect(readingTime('語'.repeat(100), { cjkCharsPerMinute: 50 })).toMatchObject({
      minutes: 2,
      text: '2 min read',
    });
  });

  it('reports zero for empty or wordless text', () => {
    expect(readingTime('  \n ').text).toBe('0 min read');
    expect(readingTime('!!! ---').text).toBe('0 min read');
  });

  it('handles large input', () => {
    expect(readingTime(words(200_000))).toMatchObject({
      words: 200_000,
      minutes: 1000,
      text: '1000 min read',
    });
  });

  it('rejects invalid input', () => {
    expect(() => readingTime(42 as unknown as string)).toThrow(TypeError);
    expect(() => readingTime(undefined as unknown as string)).toThrow(TypeError);
    expect(() => readingTime('a', { wordsPerMinute: '200' as unknown as number })).toThrow(
      TypeError,
    );
    for (const bad of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() => readingTime('a', { wordsPerMinute: bad })).toThrow(RangeError);
      expect(() => readingTime('a', { cjkCharsPerMinute: bad })).toThrow(RangeError);
    }
    expect(() => readingTime('', { wordsPerMinute: 0 })).toThrow(RangeError);
  });
});
