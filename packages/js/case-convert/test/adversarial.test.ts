// Adversarial tests for case-convert. Cross-language vectors are mirrored in
// packages/py/case-convert/tests/test_adversarial.py and must stay identical.
import { describe, expect, it } from 'vitest';
import {
  camelCase,
  constantCase,
  kebabCase,
  pascalCase,
  snakeCase,
  titleCase,
  words,
} from '../src/index';

type Fn = (s: string) => string;
const converters: Record<string, Fn> = {
  camelCase,
  pascalCase,
  snakeCase,
  kebabCase,
  constantCase,
  titleCase,
};

describe('README examples', () => {
  it('produces the documented output', () => {
    expect(camelCase('foo-bar baz')).toBe('fooBarBaz');
    expect(pascalCase('XMLHttpRequest')).toBe('XmlHttpRequest');
    expect(snakeCase('getHTTPResponse')).toBe('get_http_response');
    expect(kebabCase('version2Beta')).toBe('version2-beta');
    expect(constantCase('helloWorld')).toBe('HELLO_WORLD');
    expect(titleCase('éclairCafé')).toBe('Éclair Café');
    expect(words('v1.2')).toEqual(['v1', '2']);
  });

  it('matches the documented converter table for getHTTPResponse', () => {
    const input = 'getHTTPResponse';
    expect(camelCase(input)).toBe('getHttpResponse');
    expect(pascalCase(input)).toBe('GetHttpResponse');
    expect(snakeCase(input)).toBe('get_http_response');
    expect(kebabCase(input)).toBe('get-http-response');
    expect(constantCase(input)).toBe('GET_HTTP_RESPONSE');
    expect(titleCase(input)).toBe('Get Http Response');
    expect(camelCase('XMLHttpRequest')).toBe('xmlHttpRequest');
  });
});

describe('boundaries', () => {
  it('returns empty results for empty and separator-only input', () => {
    for (const fn of Object.values(converters)) {
      expect(fn('')).toBe('');
      expect(fn(' -_./😀 ')).toBe('');
    }
    expect(words('')).toEqual([]);
    expect(words('---')).toEqual([]);
  });

  it('handles single characters', () => {
    expect(words('a')).toEqual(['a']);
    expect(words('A')).toEqual(['A']);
    expect(words('1')).toEqual(['1']);
    expect(titleCase('a')).toBe('A');
  });

  it('splits acronym and digit boundaries', () => {
    expect(words('ABCd')).toEqual(['AB', 'Cd']);
    expect(words('aBC')).toEqual(['a', 'BC']);
    expect(words('abc123Def')).toEqual(['abc123', 'Def']);
    expect(words('123abc')).toEqual(['123abc']);
    expect(words('x²Y')).toEqual(['x²', 'Y']);
    expect(words("don't")).toEqual(['don', 't']);
  });
});

describe('unicode', () => {
  it('treats emoji and ZWJ as separators', () => {
    expect(words('foo😀bar')).toEqual(['foo', 'bar']);
    expect(words('a‍b')).toEqual(['a', 'b']);
    expect(snakeCase('👨‍👩 family')).toBe('family');
  });

  it('handles RTL scripts and non-ASCII digits', () => {
    expect(words('שלום עולם')).toEqual(['שלום', 'עולם']);
    expect(words('مرحبا-بالعالم')).toEqual(['مرحبا', 'بالعالم']);
    expect(words('abc٣Def')).toEqual(['abc٣', 'Def']);
  });

  it('keeps CJK as a single word until a separator', () => {
    expect(words('日本語 テスト')).toEqual(['日本語', 'テスト']);
  });

  it('handles Turkish dotted and dotless i like Python', () => {
    expect(snakeCase('İstanbul')).toBe('i̇stanbul');
    expect(snakeCase('ıI')).toBe('ı_i');
    expect(constantCase('ıi')).toBe('II');
  });

  it('applies full case mappings', () => {
    expect(constantCase('straße')).toBe('STRASSE');
    expect(pascalCase('ßa')).toBe('SSa');
    expect(snakeCase('ΟΔΟΣ')).toBe('οδος');
    expect(pascalCase('ﬁne')).toBe('FIne');
    expect(titleCase('ǆemal')).toBe('Ǆemal');
  });

  it('keeps precomposed accents attached', () => {
    expect(words('éCole')).toEqual(['é', 'Cole']);
  });

  it('splits camel humps after a combining mark (NFD input)', () => {
    expect(words('éCole')).toEqual(['é', 'Cole']);
  });

  it('gives NFC and NFD input the same snake_case', () => {
    // Output keeps the input normalization form; the split itself must be identical.
    expect(snakeCase('caféBar').normalize('NFC')).toBe(snakeCase('caféBar'));
    expect(snakeCase('caféBar')).toBe('café_bar');
  });
});

describe('large input', () => {
  it('handles 200k characters', () => {
    const s = 'aB'.repeat(100_000);
    expect(words(s)).toHaveLength(100_001);
    expect(snakeCase('ab '.repeat(100_000).trim()).length).toBe(299_999);
  });
});

describe('wrong types', () => {
  const bad: unknown[] = [
    null,
    undefined,
    123,
    Number.NaN,
    ['a'],
    {},
    Symbol('x'),
    new String('a'),
  ];
  it('throws TypeError from every export', () => {
    for (const v of bad) {
      expect(() => words(v as string)).toThrow(TypeError);
      for (const fn of Object.values(converters)) {
        expect(() => fn(v as string)).toThrow(TypeError);
      }
    }
  });
});

describe('cross-language parity vectors', () => {
  const vectors: [string, string[]][] = [
    ['fooBarBaz', ['foo', 'Bar', 'Baz']],
    ['HTTPServer2Go', ['HTTP', 'Server2', 'Go']],
    ['İstanbul', ['İstanbul']],
    ['ıI', ['ı', 'I']],
    ['ǅa Ǆb', ['ǅa', 'Ǆb']],
    ['日本Go', ['日本Go']],
    ['a_b--c..d', ['a', 'b', 'c', 'd']],
    ['v1.2.3', ['v1', '2', '3']],
    ['Ⅷ Ⅸ', ['Ⅷ', 'Ⅸ']],
  ];
  it.each(vectors)('words(%j)', (input, expected) => {
    expect(words(input)).toEqual(expected);
  });
});
