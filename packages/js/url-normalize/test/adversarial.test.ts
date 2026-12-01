import { describe, expect, it } from 'vitest';
import { type NormalizeUrlOptions, isSameUrl, normalizeUrl } from '../src/index';

describe('url-normalize adversarial', () => {
  it('rejects non-string url inputs with TypeError', () => {
    const badInputs: unknown[] = [null, undefined, 123, true, {}, [], Symbol('x')];
    for (const bad of badInputs) {
      expect(() => normalizeUrl(bad as string)).toThrow(TypeError);
      expect(() => isSameUrl(bad as string, 'https://a.com')).toThrow(TypeError);
      expect(() => isSameUrl('https://a.com', bad as string)).toThrow(TypeError);
    }
  });

  it('rejects invalid options container and option types with TypeError', () => {
    expect(() => normalizeUrl('https://a.com', null as unknown as NormalizeUrlOptions)).toThrow(
      TypeError,
    );
    expect(() => normalizeUrl('https://a.com', [] as unknown as NormalizeUrlOptions)).toThrow(
      TypeError,
    );
    expect(() => normalizeUrl('https://a.com', 'http' as unknown as NormalizeUrlOptions)).toThrow(
      TypeError,
    );

    const badOptionValues: Array<[string, unknown]> = [
      ['defaultScheme', 123],
      ['defaultScheme', true],
      ['forceHttps', null],
      ['forceHttps', 'true'],
      ['stripWww', null],
      ['stripWww', 1],
      ['stripAuth', null],
      ['stripAuth', 0],
      ['stripHash', null],
      ['stripHash', 'false'],
      ['sortQuery', null],
      ['sortQuery', []],
      ['collapseSlashes', null],
      ['collapseSlashes', 'yes'],
      ['trailingSlash', null],
      ['trailingSlash', true],
      ['removeQueryParams', null],
      ['removeQueryParams', 'utm_*'],
      ['removeQueryParams', ['utm_*', 42]],
    ];

    for (const [key, val] of badOptionValues) {
      expect(() => normalizeUrl('https://a.com', { [key]: val } as NormalizeUrlOptions)).toThrow(
        TypeError,
      );
    }
  });

  it('rejects invalid option values with RangeError', () => {
    expect(() => normalizeUrl('https://a.com', { defaultScheme: 'ftp' as 'http' })).toThrow(
      RangeError,
    );
    expect(() => normalizeUrl('https://a.com', { defaultScheme: 'HTTP' as 'http' })).toThrow(
      RangeError,
    );
    expect(() => normalizeUrl('https://a.com', { defaultScheme: '' as 'http' })).toThrow(
      RangeError,
    );
    expect(() => normalizeUrl('https://a.com', { trailingSlash: 'add' as 'keep' })).toThrow(
      RangeError,
    );
    expect(() => normalizeUrl('https://a.com', { trailingSlash: 'KEEP' as 'keep' })).toThrow(
      RangeError,
    );
  });

  it('rejects control chars, embedded whitespace, and unpaired surrogates', () => {
    const badUrls = [
      'http://a.com/\u0000',
      'http://a.com/\u001f',
      'http://a.com/\u007f',
      'http://a.com/\v',
      '\vhttp://a.com',
      'http://a.com\v',
      'http://a.com/a\tb',
      'http://a.com/a\nb',
      'http://a.com/a\rb',
      'http://a.com/a\fb',
      'http://a.com/\uD800',
      'http://a.com/\uDC00',
      'http://a.com/\uD800a',
      'http://a.com/\uDC00\uD800',
      'http://\uD800.com',
    ];
    for (const url of badUrls) {
      expect(() => normalizeUrl(url)).toThrow(RangeError);
    }
    // Non-ASCII whitespace U+00A0 is not trimmed: invalid in host, percent-encoded in path.
    expect(() => normalizeUrl('\u00A0http://a.com')).toThrow(RangeError);
    expect(normalizeUrl('http://a.com/\u00A0')).toBe('http://a.com/%C2%A0');
  });

  it('validates schemes, ports, hosts, and IPv6 literals strictly', () => {
    const invalidUrls = [
      'a+b.c-d://example.com',
      'javascript://example.com',
      'httpss://example.com',
      'http://.',
      'http://..',
      'http://a..b.com',
      'http://.a.com',
      'http://a.com..',
      'http://-a.com',
      'http://a-.com',
      'http://-münchen.de',
      'http://münchen-.de',
      'http://mün!chen.de',
      'http://a%20b.com',
      'http://a!b.com',
      `http://${'a'.repeat(64)}.com`,
      `http://${'a'.repeat(63)}.${'b'.repeat(63)}.${'c'.repeat(63)}.${'d'.repeat(62)}`, // 254 chars
      `http://${'ü'.repeat(60)}.com`, // Punycode > 63 chars
      'http://[',
      'http://[]',
      'http://[::1',
      'http://[::1]extra',
      'http://[::g]',
      'http://[2001:db8::1%25eth0]',
      'http://[::1]:abc',
      'http://[::1]:65536',
      'http://a.com:abc',
      'http://a.com:65536',
      'http://a.com:99999999999999999999',
      'http://a.com:80:90',
    ];
    for (const url of invalidUrls) {
      expect(() => normalizeUrl(url)).toThrow(RangeError);
    }

    // Valid boundary cases
    const label63 = 'a'.repeat(63);
    expect(normalizeUrl(`http://${label63}.com`)).toBe(`http://${label63}.com`);

    const host253 = `${'a'.repeat(63)}.${'b'.repeat(63)}.${'c'.repeat(63)}.${'d'.repeat(61)}`;
    expect(host253.length).toBe(253);
    expect(normalizeUrl(`http://${host253}`)).toBe(`http://${host253}`);
    expect(normalizeUrl(`http://${host253}.`)).toBe(`http://${host253}`);

    expect(normalizeUrl('http://a.com:65535')).toBe('http://a.com:65535');
    expect(normalizeUrl('http://a.com:000000000080')).toBe('http://a.com');
    expect(normalizeUrl('http://a.com:000000000081')).toBe('http://a.com:81');
    expect(normalizeUrl('http://_dmarc.Example.COM')).toBe('http://_dmarc.example.com');
    expect(normalizeUrl('http://192.168.001.001')).toBe('http://192.168.001.001');
    expect(normalizeUrl('http://[::FFFF:192.0.2.1]:0080')).toBe('http://[::ffff:192.0.2.1]');
  });

  it('handles scheme-like edge strings', () => {
    // Starts with digit so does not match scheme regex; treated as host with bad port '//a.com' -> RangeError
    expect(() => normalizeUrl('1http://a.com')).toThrow(RangeError);
    expect(normalizeUrl('localhost:3000/test')).toBe('https://localhost:3000/test');
    expect(normalizeUrl('https://a.com', { defaultScheme: null })).toBe('https://a.com');
    expect(normalizeUrl('http://a.com', { defaultScheme: null, forceHttps: true })).toBe(
      'https://a.com',
    );
  });

  it('handles punycode, no UTS#46 mapping, and stripWww interactions', () => {
    expect(normalizeUrl('http://bücher.de')).toBe('http://xn--bcher-kva.de');
    expect(normalizeUrl('http://日本語.jp')).toBe('http://xn--wgv71a119e.jp');
    expect(normalizeUrl('http://🎉.example')).toBe('http://xn--dk8h.example');
    expect(normalizeUrl('http://a-🎉b.example')).toBe('http://xn--a-b-of13b.example');
    expect(normalizeUrl('http://straße.de')).toBe('http://xn--strae-oqa.de');
    expect(normalizeUrl('http://K.com')).toBe('http://k.com');
    expect(normalizeUrl('http://WWW.www.a.com', { stripWww: true })).toBe('http://www.a.com');
    expect(normalizeUrl('http://www.a.com.', { stripWww: true })).toBe('http://a.com');
  });

  it('handles percent encoding, dot segments, queries, fragments, and __proto__', () => {
    expect(normalizeUrl('http://a.com/a%%41%2%')).toBe('http://a.com/a%25A%252%25');
    expect(normalizeUrl('http://a.com/a%2f%3A?q=1+2?3#f?g#h\\i', { stripHash: false })).toBe(
      'http://a.com/a%2F%3A?q=1+2?3#f?g%23h%5Ci',
    );
    expect(normalizeUrl('http://a.com/a/./b/../')).toBe('http://a.com/a');
    expect(normalizeUrl('http://a.com/a/./b/../', { trailingSlash: 'keep' })).toBe(
      'http://a.com/a/',
    );
    expect(normalizeUrl('http://a.com/a/..', { trailingSlash: 'keep' })).toBe('http://a.com/');
    expect(normalizeUrl('http://a.com/..')).toBe('http://a.com');
    expect(
      normalizeUrl('http://a.com/a//..', { collapseSlashes: false, trailingSlash: 'keep' }),
    ).toBe('http://a.com/a/');
    expect(
      normalizeUrl('http://a.com/a//b/..', { collapseSlashes: false, trailingSlash: 'keep' }),
    ).toBe('http://a.com/a//');
    expect(
      normalizeUrl('http://a.com/a//', { collapseSlashes: false, trailingSlash: 'remove' }),
    ).toBe('http://a.com/a/');
    expect(normalizeUrl('http://a.com/?__proto__=1&constructor=2&prototype=3&a=1=2')).toBe(
      'http://a.com?__proto__=1&a=1=2&constructor=2&prototype=3',
    );
    expect(
      normalizeUrl('http://a.com/?__proto__=1&constructor=2&b=3', {
        removeQueryParams: ['__proto__', 'constructor'],
      }),
    ).toBe('http://a.com?b=3');
    expect(
      normalizeUrl('http://a.com/?utm%5Fsource=1&keep=2', { removeQueryParams: ['utm_*'] }),
    ).toBe('http://a.com?keep=2');
    expect(normalizeUrl('http://a.com/?a=1&b=2', { removeQueryParams: ['*'] })).toBe(
      'http://a.com',
    );
    expect(normalizeUrl('http://a.com/?=1&a=2', { removeQueryParams: [''] })).toBe(
      'http://a.com?a=2',
    );
    expect(normalizeUrl('http://a.com?a=2&a=1')).toBe('http://a.com?a=2&a=1');
  });

  it('runs in linear time on 100k+ character inputs and 10k query pairs', () => {
    const start = performance.now();

    const longPath = `http://example.com/${'a/'.repeat(50_000)}b`;
    expect(normalizeUrl(longPath).length).toBeGreaterThan(100_000);

    const longDots = `http://example.com/${'a/../'.repeat(25_000)}end`;
    expect(normalizeUrl(longDots)).toBe('http://example.com/end');

    const longSlashes = `http://example.com/${'/'.repeat(100_000)}x`;
    expect(normalizeUrl(longSlashes)).toBe('http://example.com/x');

    const longQuery = `http://example.com/?${Array.from({ length: 10_000 }, (_, i) => `k${10_000 - i}=${i}`).join('&')}`;
    const normQuery = normalizeUrl(longQuery);
    expect(normQuery.startsWith('http://example.com?k1=9999&')).toBe(true);

    const longPercents = `http://example.com/${'%20'.repeat(40_000)}`;
    expect(normalizeUrl(longPercents).length).toBe(120_019);

    expect(() => normalizeUrl(`http://${'a'.repeat(100_000)}.com`)).toThrow(RangeError);

    const elapsedMs = performance.now() - start;
    expect(elapsedMs).toBeLessThan(2000);
  });
});
