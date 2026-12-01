// Spec: slugify(input: string, options?: { separator='-', lowercase=true, maxLength?, replacements? }): string
// Same vectors as packages/py/slugify/tests/test_slugify.py.
import { describe, expect, it } from 'vitest';
import { slugify } from '../src/index';

const vectors: Array<[string, string]> = [
  ['Hello World', 'hello-world'],
  ['  Hello,   World!  ', 'hello-world'],
  ['Crème Brûlée', 'creme-brulee'],
  ['Straße', 'strasse'],
  ['Æsir Øresund Łódź', 'aesir-oresund-lodz'],
  ['Tom & Jerry', 'tom-and-jerry'],
  ['me@example.com', 'me-at-example-com'],
  ['already-a-slug', 'already-a-slug'],
  ['snake_case_text', 'snake-case-text'],
  ['ﬁle №5', 'file-no5'],
  ['日本語 text', 'text'],
  ['emoji 🎉 party', 'emoji-party'],
  ['', ''],
  ['!!!', ''],
  ['Version 2.0.1', 'version-2-0-1'],
];

describe('slugify', () => {
  it.each(vectors)('%j -> %j', (input, expected) => {
    expect(slugify(input)).toBe(expected);
  });

  it('README example', () => {
    expect(slugify('Crème Brûlée & Café!')).toBe('creme-brulee-and-cafe');
    expect(slugify('Hello World', { separator: '_' })).toBe('hello_world');
    expect(slugify('Hello World', { lowercase: false })).toBe('Hello-World');
    expect(slugify('The quick brown fox', { maxLength: 12 })).toBe('the-quick');
    expect(slugify('I ♥ JS', { replacements: [['♥', 'love']] })).toBe('i-love-js');
  });

  it('supports empty and multi-character separators', () => {
    expect(slugify('Hello World', { separator: '' })).toBe('helloworld');
    expect(slugify('a b c', { separator: '--' })).toBe('a--b--c');
    expect(slugify('alpha beta gamma', { separator: '--', maxLength: 12 })).toBe('alpha--beta');
  });

  it('cuts at word boundaries for maxLength', () => {
    expect(slugify('hello world', { maxLength: 5 })).toBe('hello');
    expect(slugify('hello world', { maxLength: 6 })).toBe('hello');
    expect(slugify('hello world', { maxLength: 8 })).toBe('hello');
    expect(slugify('hello world', { maxLength: 11 })).toBe('hello-world');
    expect(slugify('supercalifragilistic', { maxLength: 5 })).toBe('super');
    expect(slugify('hello world', { maxLength: 3, separator: '' })).toBe('hel');
  });

  it('applies replacements in order and ignores empty keys', () => {
    expect(
      slugify('a+b', {
        replacements: [
          ['+', ' plus '],
          ['', 'x'],
        ],
      }),
    ).toBe('a-plus-b');
  });

  it('handles large input', () => {
    expect(slugify('word '.repeat(100_000)).length).toBe(499_999);
  });

  it('rejects invalid input', () => {
    expect(() => slugify(42 as unknown as string)).toThrow(TypeError);
    expect(() => slugify(null as unknown as string)).toThrow(/got null/);
    expect(() => slugify('a', { separator: 1 as unknown as string })).toThrow(TypeError);
    expect(() => slugify('a', { maxLength: 0 })).toThrow(RangeError);
    expect(() => slugify('a', { maxLength: 1.5 })).toThrow(RangeError);
  });
});
