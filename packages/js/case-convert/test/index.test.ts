// Spec: words(input): string[] splits on non letter/mark/number characters, camel humps, acronyms
//   (XMLHttp -> XML, Http) and before an uppercase letter after a digit. Digits stay with the
//   preceding word ("v1.2" -> "v1", "2"). Original casing is preserved by words().
// camelCase, pascalCase, snakeCase, kebabCase, constantCase, titleCase (input: string): string.
// Every function throws TypeError for non-string input. Empty / separator-only input gives ''.
// Same vectors as packages/py/case-convert/tests/test_case_convert.py.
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

// [input, words, camel, pascal, snake, kebab, constant, title]
type Row = [string, string[], string, string, string, string, string, string];
const vectors: Row[] = [
  [
    'hello world',
    ['hello', 'world'],
    'helloWorld',
    'HelloWorld',
    'hello_world',
    'hello-world',
    'HELLO_WORLD',
    'Hello World',
  ],
  [
    'foo-bar_baz.qux/quux',
    ['foo', 'bar', 'baz', 'qux', 'quux'],
    'fooBarBazQuxQuux',
    'FooBarBazQuxQuux',
    'foo_bar_baz_qux_quux',
    'foo-bar-baz-qux-quux',
    'FOO_BAR_BAZ_QUX_QUUX',
    'Foo Bar Baz Qux Quux',
  ],
  [
    'XMLHttpRequest',
    ['XML', 'Http', 'Request'],
    'xmlHttpRequest',
    'XmlHttpRequest',
    'xml_http_request',
    'xml-http-request',
    'XML_HTTP_REQUEST',
    'Xml Http Request',
  ],
  [
    'getHTTPResponse',
    ['get', 'HTTP', 'Response'],
    'getHttpResponse',
    'GetHttpResponse',
    'get_http_response',
    'get-http-response',
    'GET_HTTP_RESPONSE',
    'Get Http Response',
  ],
  [
    'version2Beta',
    ['version2', 'Beta'],
    'version2Beta',
    'Version2Beta',
    'version2_beta',
    'version2-beta',
    'VERSION2_BETA',
    'Version2 Beta',
  ],
  ['v1.2', ['v1', '2'], 'v12', 'V12', 'v1_2', 'v1-2', 'V1_2', 'V1 2'],
  ['A1B2', ['A1', 'B2'], 'a1B2', 'A1B2', 'a1_b2', 'a1-b2', 'A1_B2', 'A1 B2'],
  [
    'éclairCafé',
    ['éclair', 'Café'],
    'éclairCafé',
    'ÉclairCafé',
    'éclair_café',
    'éclair-café',
    'ÉCLAIR_CAFÉ',
    'Éclair Café',
  ],
  [
    '日本語 text',
    ['日本語', 'text'],
    '日本語Text',
    '日本語Text',
    '日本語_text',
    '日本語-text',
    '日本語_TEXT',
    '日本語 Text',
  ],
  ['HTTP', ['HTTP'], 'http', 'Http', 'http', 'http', 'HTTP', 'Http'],
  ['fooBAR', ['foo', 'BAR'], 'fooBar', 'FooBar', 'foo_bar', 'foo-bar', 'FOO_BAR', 'Foo Bar'],
  [
    '  --Leading and trailing__ ',
    ['Leading', 'and', 'trailing'],
    'leadingAndTrailing',
    'LeadingAndTrailing',
    'leading_and_trailing',
    'leading-and-trailing',
    'LEADING_AND_TRAILING',
    'Leading And Trailing',
  ],
  [
    'emoji 🎉 party',
    ['emoji', 'party'],
    'emojiParty',
    'EmojiParty',
    'emoji_party',
    'emoji-party',
    'EMOJI_PARTY',
    'Emoji Party',
  ],
  ['éCole', ['é', 'Cole'], 'éCole', 'ÉCole', 'é_cole', 'é-cole', 'É_COLE', 'É Cole'],
  ['', [], '', '', '', '', '', ''],
  [' - _ . / ', [], '', '', '', '', '', ''],
];

describe('case-convert', () => {
  it.each(vectors)('%j', (input, w, camel, pascal, snake, kebab, constant, title) => {
    expect(words(input)).toEqual(w);
    expect(camelCase(input)).toBe(camel);
    expect(pascalCase(input)).toBe(pascal);
    expect(snakeCase(input)).toBe(snake);
    expect(kebabCase(input)).toBe(kebab);
    expect(constantCase(input)).toBe(constant);
    expect(titleCase(input)).toBe(title);
  });

  it('README example', () => {
    expect(camelCase('foo-bar baz')).toBe('fooBarBaz');
    expect(pascalCase('XMLHttpRequest')).toBe('XmlHttpRequest');
    expect(snakeCase('getHTTPResponse')).toBe('get_http_response');
    expect(kebabCase('version2Beta')).toBe('version2-beta');
    expect(constantCase('helloWorld')).toBe('HELLO_WORLD');
    expect(titleCase('éclairCafé')).toBe('Éclair Café');
    expect(words('v1.2')).toEqual(['v1', '2']);
  });

  it('round-trips between styles', () => {
    expect(camelCase(snakeCase('someMixedInput'))).toBe('someMixedInput');
  });

  it('handles large input', () => {
    expect(words('word '.repeat(100_000)).length).toBe(100_000);
    expect(snakeCase('FooBar'.repeat(50_000)).length).toBe(399_999);
  });

  it('rejects non-string input', () => {
    for (const fn of [
      words,
      camelCase,
      pascalCase,
      snakeCase,
      kebabCase,
      constantCase,
      titleCase,
    ]) {
      expect(() => fn(42 as unknown as string)).toThrow(TypeError);
      expect(() => fn(undefined as unknown as string)).toThrow(TypeError);
    }
    expect(() => words(null as unknown as string)).toThrow(/got null/);
  });
});
