// Spec: normalizeUrl(url, options?) and isSameUrl(a, b, options?)
// Shared vectors match packages/py/url-normalize/tests/test_url_normalize.py.
import { describe, expect, it } from 'vitest';
import { type NormalizeUrlOptions, isSameUrl, normalizeUrl } from '../src/index';

const vectors: Array<[string, NormalizeUrlOptions | undefined, string]> = [
  ['HTTP://Example.COM:80/a/./b/../c/?b=2&a=1#frag', undefined, 'http://example.com/a/c?a=1&b=2'],
  ['example.com', undefined, 'https://example.com'],
  ['//Example.com/x', { defaultScheme: 'http' }, 'http://example.com/x'],
  ['https://example.com:443/', undefined, 'https://example.com'],
  ['https://example.com:8443/a//b///c', undefined, 'https://example.com:8443/a/b/c'],
  ['https://example.com/a/', { trailingSlash: 'keep' }, 'https://example.com/a/'],
  ['https://example.com', { trailingSlash: 'keep' }, 'https://example.com/'],
  ['http://münchen.de/Über?q=ä', undefined, 'http://xn--mnchen-3ya.de/%C3%9Cber?q=%C3%A4'],
  [
    'http://a.com/%7euser/%e2%82%ac?x=%7e&y=a%20b',
    undefined,
    'http://a.com/~user/%E2%82%AC?x=~&y=a%20b',
  ],
  [
    'http://a.com/?utm_source=x&b=2&a=1&fbclid=z',
    { removeQueryParams: ['utm_*', 'fbclid'] },
    'http://a.com?a=1&b=2',
  ],
  ['http://www.a.com/x/#top', { stripWww: true }, 'http://a.com/x'],
  ['http://www.com', { stripWww: true }, 'http://www.com'],
  ['http://user:pw@A.com', undefined, 'http://user:pw@a.com'],
  ['http://user:pw@A.com', { stripAuth: true }, 'http://a.com'],
  ['http://[::1]:8080/p', undefined, 'http://[::1]:8080/p'],
  ['http://a.com/a%zz', undefined, 'http://a.com/a%25zz'],
  ['http://a.com?b=2&a=&a=1&c', undefined, 'http://a.com?a=&a=1&b=2&c'],
  ['http://a.com?b=2&a=1', { sortQuery: false }, 'http://a.com?b=2&a=1'],
  ['http://a.com/x#frag', { stripHash: false }, 'http://a.com/x#frag'],
  ['http://a.com:80', { forceHttps: true }, 'https://a.com:80'],
  ['http://a.com/a/../../b', undefined, 'http://a.com/b'],
];

const errorVectors: Array<[string, NormalizeUrlOptions | undefined]> = [
  ['ftp://a.com', undefined],
  ['http://a.com:99999', undefined],
  ['http://a.com/a b', undefined],
  ['', undefined],
  [' \t\n\r\f ', undefined],
  ['http://', undefined],
  ['http:///path', undefined],
  ['example.com', { defaultScheme: null }],
  ['//example.com', { defaultScheme: null }],
];

describe('url-normalize', () => {
  it.each(vectors)('%j (%j) -> %j', (input, options, expected) => {
    expect(normalizeUrl(input, options)).toBe(expected);
  });

  it.each(errorVectors)('rejects %j (%j)', (input, options) => {
    expect(() => normalizeUrl(input, options)).toThrow(RangeError);
  });

  it('README examples', () => {
    expect(normalizeUrl('HTTP://Example.COM:80/a/./b/../c/?b=2&a=1#frag')).toBe(
      'http://example.com/a/c?a=1&b=2',
    );
    expect(normalizeUrl('example.com')).toBe('https://example.com');
    expect(normalizeUrl('http://www.a.com/x/', { stripWww: true })).toBe('http://a.com/x');
    expect(normalizeUrl('http://a.com/?utm_source=x&b=2', { removeQueryParams: ['utm_*'] })).toBe(
      'http://a.com?b=2',
    );
    expect(isSameUrl('https://a.com/', 'HTTPS://A.COM:443')).toBe(true);
  });

  it('handles edge cases consistently', () => {
    expect(normalizeUrl(' \t\r\n\fhttp://a.com/x\f\n\r\t ')).toBe('http://a.com/x');
    expect(normalizeUrl('http://a.com\\b\\c?x=\\y#\\z', { stripHash: false })).toBe(
      'http://a.com/b/c?x=%5Cy#%5Cz',
    );
    expect(normalizeUrl('http:\\\\a.com\\b')).toBe('http://a.com/b');
    expect(normalizeUrl('http://u@1:pw@A.com')).toBe('http://u@1:pw@a.com');
    expect(normalizeUrl('http://@a.com')).toBe('http://a.com');
    expect(normalizeUrl('http://a.com:')).toBe('http://a.com');
    expect(normalizeUrl('http://a.com:0080')).toBe('http://a.com');
    expect(normalizeUrl('http://a.com:0081')).toBe('http://a.com:81');
    expect(normalizeUrl('http://a.com:0000')).toBe('http://a.com:0');
    expect(normalizeUrl('http://a.com/x/%2e%2e/y')).toBe('http://a.com/y');
    expect(normalizeUrl('http://a.com/x/%252e%252e/y')).toBe('http://a.com/x/%252e%252e/y');
    expect(normalizeUrl('http://a.com/🎉?q=🚀#✨', { stripHash: false })).toBe(
      'http://a.com/%F0%9F%8E%89?q=%F0%9F%9A%80#%E2%9C%A8',
    );
    expect(normalizeUrl('http://a.com/%c3%bc')).toBe('http://a.com/%C3%BC');
    expect(normalizeUrl('http://m\u00fcnchen.de')).toBe('http://xn--mnchen-3ya.de');
    expect(normalizeUrl('http://mu\u0308nchen.de')).toBe('http://xn--mnchen-3ya.de');
    expect(normalizeUrl('http://Example.COM.')).toBe('http://example.com');
    expect(normalizeUrl('http://a.com/a//b/', { collapseSlashes: false })).toBe(
      'http://a.com/a//b',
    );
    expect(normalizeUrl('http://a.com/x#', { stripHash: false })).toBe('http://a.com/x');
    expect(normalizeUrl('http://a.com/x?&&')).toBe('http://a.com/x');
    expect(normalizeUrl('http://a.com/x?utm_source=1', { removeQueryParams: ['UTM_*'] })).toBe(
      'http://a.com/x',
    );
    expect(normalizeUrl('http://[2001:DB8::1]:443/p', { forceHttps: true })).toBe(
      'https://[2001:db8::1]/p',
    );
  });

  it('isSameUrl compares with options and throws on invalid input', () => {
    expect(isSameUrl('http://www.a.com/x/', 'http://a.com/x', { stripWww: true })).toBe(true);
    expect(isSameUrl('http://a.com/x', 'https://a.com/x')).toBe(false);
    expect(() => isSameUrl('http://a.com', 'ftp://a.com')).toThrow(RangeError);
    expect(() => isSameUrl(null as unknown as string, 'http://a.com')).toThrow(TypeError);
  });
});
