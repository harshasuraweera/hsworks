// Shared test vectors and README examples for @hsworks/env-config.
// Mirrors packages/py/env-config/tests/test_env_config.py.
import { describe, expect, it } from 'vitest';
import { ConfigError, type Field, loadConfig } from '../src/index';

describe('env-config shared vectors', () => {
  it('uses integer default when variable is absent', () => {
    const config = loadConfig({ port: { type: 'integer', default: 3000 } }, { env: {} });
    expect(config).toEqual({ port: 3000 });
  });

  it('overrides integer default from env', () => {
    const config = loadConfig(
      { port: { type: 'integer', default: 3000 } },
      { env: { PORT: '8080' } },
    );
    expect(config).toEqual({ port: 8080 });
  });

  it('converts camelCase key to UPPER_SNAKE_CASE', () => {
    const config = loadConfig({ dbUrl: {} }, { env: { DB_URL: 'x' } });
    expect(config).toEqual({ dbUrl: 'x' });
  });

  it('throws ConfigError when required field is missing', () => {
    let caught: unknown;
    try {
      loadConfig({ dbUrl: {} }, { env: {} });
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeInstanceOf(ConfigError);
    expect(caught).toBeInstanceOf(Error);
    const err = caught as ConfigError;
    expect(err.name).toBe('ConfigError');
    expect(err.message).toBe('loadConfig: invalid configuration: DB_URL is required');
    expect(err.issues).toEqual([
      { env: 'DB_URL', code: 'missing', message: 'DB_URL is required' },
    ]);
  });

  it('parses case-insensitive ASCII booleans', () => {
    const config = loadConfig(
      { debug: { type: 'boolean', default: false } },
      { env: { DEBUG: 'Off' } },
    );
    expect(config).toEqual({ debug: false });
  });

  it('parses comma-separated list dropping empty trimmed items', () => {
    const config = loadConfig(
      { hosts: { type: 'list', default: [] } },
      { env: { HOSTS: 'a, b,,c' } },
    );
    expect(config).toEqual({ hosts: ['a', 'b', 'c'] });
  });

  it('parses scientific notation number', () => {
    const config = loadConfig({ n: { type: 'number' } }, { env: { N: '1.5e2' } });
    expect(config).toEqual({ n: 150 });
  });

  it('aggregates multiple field issues in schema order', () => {
    let caught: unknown;
    try {
      loadConfig(
        {
          p: { type: 'integer', max: 10 },
          m: { oneOf: ['a', 'b'] },
        },
        { env: { P: '11', M: 'c' } },
      );
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeInstanceOf(ConfigError);
    const err = caught as ConfigError;
    expect(err.message).toBe(
      'loadConfig: invalid configuration: P is out of range; M must be one of: a, b',
    );
    expect(err.issues).toEqual([
      { env: 'P', code: 'out_of_range', message: 'P is out of range' },
      { env: 'M', code: 'not_allowed', message: 'M must be one of: a, b' },
    ]);
  });

  it('applies prefix verbatim with camelCase conversion', () => {
    const config = loadConfig(
      { maxRetries: { type: 'integer' } },
      { env: { APP_MAX_RETRIES: '3' }, prefix: 'APP_' },
    );
    expect(config).toEqual({ maxRetries: 3 });
  });

  it('uses explicit field.env verbatim and ignores prefix', () => {
    const config = loadConfig(
      { x: { env: 'CUSTOM', type: 'integer' } },
      { env: { CUSTOM: '7' }, prefix: 'APP_' },
    );
    expect(config).toEqual({ x: 7 });
  });

  it('keeps optional field without default as own property with undefined', () => {
    const config = loadConfig({ x: { optional: true } }, { env: {} });
    expect(config).toEqual({ x: undefined });
    expect(Object.keys(config)).toEqual(['x']);
    expect(Object.prototype.hasOwnProperty.call(config, 'x')).toBe(true);
  });

  it('overrides dotenv value with live env', () => {
    const config = loadConfig({ a: {} }, { dotenv: 'A=file', env: { A: 'live' } });
    expect(config).toEqual({ a: 'live' });
  });

  it('reads value from dotenv when absent in env', () => {
    const config = loadConfig({ a: {} }, { dotenv: 'A=file', env: {} });
    expect(config).toEqual({ a: 'file' });
  });

  it('rejects underscores in integer literals', () => {
    let caught: unknown;
    try {
      loadConfig({ a: { type: 'integer' } }, { env: { A: '1_000' } });
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeInstanceOf(ConfigError);
    expect((caught as ConfigError).message).toBe(
      'loadConfig: invalid configuration: A must be an integer',
    );
  });
});

describe('env-config README examples', () => {
  it('matches primary README usage example', () => {
    const config = loadConfig(
      {
        port: { type: 'integer', default: 3000 },
        dbUrl: {},
        debug: { type: 'boolean', default: false },
        hosts: { type: 'list', default: [] },
      },
      { env: { PORT: '8080', DB_URL: 'pg://x', HOSTS: 'a, b,,c' } },
    );
    expect(config).toEqual({
      port: 8080,
      dbUrl: 'pg://x',
      debug: false,
      hosts: ['a', 'b', 'c'],
    });
    expect(Object.isFrozen(config)).toBe(true);
  });

  it('matches dotenv and prefix README example', () => {
    const config = loadConfig(
      {
        port: { type: 'integer', min: 1, max: 65535 },
        mode: { oneOf: ['dev', 'prod'] },
        note: { optional: true },
      },
      {
        dotenv: 'APP_PORT=4000\nAPP_MODE="dev" # comment\n',
        env: { APP_PORT: '8080' },
        prefix: 'APP_',
      },
    );
    expect(config).toEqual({ port: 8080, mode: 'dev', note: undefined });
  });
});

describe('dotenv grammar shared vectors', () => {
  it('parses basic multi-line entries', () => {
    const config = loadConfig({ a: {}, b: {} }, { dotenv: 'A=1\nB=two', env: {} });
    expect(config).toEqual({ a: '1', b: 'two' });
  });

  it('handles export prefix and spaces around equals', () => {
    const config = loadConfig(
      { a: {}, b: {}, exp: { env: 'export' } },
      { dotenv: 'export A=1\nB = 2\nexport=3', env: {} },
    );
    expect(config).toEqual({ a: '1', b: '2', exp: '3' });
  });

  it('handles double-quoted value with trailing comment', () => {
    const config = loadConfig({ a: {} }, { dotenv: 'A="x y" # c', env: {} });
    expect(config).toEqual({ a: 'x y' });
  });

  it('treats # after space as comment but keeps # inside unquoted word', () => {
    const config = loadConfig({ a: {}, b: {} }, { dotenv: 'A=x#y\nB=x #y', env: {} });
    expect(config).toEqual({ a: 'x#y', b: 'x' });
  });

  it('handles double-quoted escapes vs single-quoted literal backslashes', () => {
    const config = loadConfig(
      { a: {}, b: {}, c: {} },
      { dotenv: 'A="l1\\nl2"\nB=\'l1\\nl2\'\nC="a\nb"', env: {} },
    );
    expect(config).toEqual({ a: 'l1\nl2', b: 'l1\\nl2', c: 'a\nb' });
  });

  it('keeps $B literal without variable expansion', () => {
    const config = loadConfig({ a: {}, b: {} }, { dotenv: 'A=$B\nB=${A}', env: {} });
    expect(config).toEqual({ a: '$B', b: '${A}' });
  });

  it('last duplicate key wins', () => {
    const config = loadConfig({ a: {}, b: {} }, { dotenv: 'A=1\nA=2\nB=3', env: {} });
    expect(config).toEqual({ a: '2', b: '3' });
  });

  it('trims unquoted surrounding whitespace and handles empty values', () => {
    const config = loadConfig(
      {
        a: {},
        b: { allowEmpty: true },
        c: { allowEmpty: true },
      },
      { dotenv: 'A=  spaced  \nB=\nC=#c', env: {} },
    );
    expect(config).toEqual({ a: 'spaced', b: '', c: '' });
  });

  it('handles comments, blank lines, and CRLF', () => {
    const config = loadConfig(
      { a: {}, b: {} },
      { dotenv: '# c\r\n\r\nA=1\r\nB=2\r\n', env: {} },
    );
    expect(config).toEqual({ a: '1', b: '2' });
  });

  it.each([
    ['A="x" y', 'parseDotenv: unexpected characters after quoted value at line 1'],
    ['1A=x', 'parseDotenv: invalid key at line 1'],
    ['A', "parseDotenv: missing '=' at line 1"],
    ['X=1\nA="x', 'parseDotenv: unterminated quote at line 2'],
  ])('throws SyntaxError for malformed dotenv %j', (dotenvText, expectedMessage) => {
    let caught: unknown;
    try {
      loadConfig({}, { dotenv: dotenvText, env: {} });
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeInstanceOf(SyntaxError);
    expect((caught as SyntaxError).message).toBe(expectedMessage);
  });
});

describe('schema, coercion, and edge cases', () => {
  it('returns empty frozen object for empty schema', () => {
    const config = loadConfig({}, { env: { EXTRA: 'ignored' } });
    expect(config).toEqual({});
    expect(Object.isFrozen(config)).toBe(true);
    expect(Object.keys(config)).toEqual([]);
  });

  it('handles name conversion examples', () => {
    const config = loadConfig(
      {
        maxRetries: { type: 'integer' },
        dbURL: {},
        http2Port: { type: 'integer' },
        db_url: {},
      },
      {
        env: {
          MAX_RETRIES: '2',
          DB_URL: 'pg://',
          HTTP2_PORT: '443',
        },
      },
    );
    expect(config).toEqual({
      maxRetries: 2,
      dbURL: 'pg://',
      http2Port: 443,
      db_url: 'pg://',
    });
  });

  it('handles allowEmpty with and without default', () => {
    const withEmpty = loadConfig({ a: { allowEmpty: true } }, { env: { A: '' } });
    expect(withEmpty).toEqual({ a: '' });

    const withoutEmpty = loadConfig({ a: { default: 'fallback' } }, { env: { A: '' } });
    expect(withoutEmpty).toEqual({ a: 'fallback' });
  });

  it('handles list with spaces only and min/max/oneOf on list', () => {
    const emptyList = loadConfig({ items: { type: 'list' } }, { env: { ITEMS: ' , ' } });
    expect(emptyList).toEqual({ items: [] });

    const validList = loadConfig(
      { items: { type: 'list', min: 1, max: 3, oneOf: ['dev', 'prod'] } },
      { env: { ITEMS: 'dev, prod' } },
    );
    expect(validList).toEqual({ items: ['dev', 'prod'] });

    expect(() =>
      loadConfig({ items: { type: 'list', max: 1 } }, { env: { ITEMS: 'a,b' } }),
    ).toThrow(ConfigError);

    expect(() =>
      loadConfig({ items: { type: 'list', oneOf: ['dev'] } }, { env: { ITEMS: 'dev,qa' } }),
    ).toThrow(/ITEMS must be one of: dev/);
  });

  it('uses default as-is without range or oneOf checking', () => {
    const config = loadConfig(
      {
        n: { type: 'integer', min: 10, default: 1 },
        s: { oneOf: ['a'], default: 'z' },
        l: { type: 'list', min: 2, default: ['only'] },
      },
      { env: {} },
    );
    expect(config).toEqual({ n: 1, s: 'z', l: ['only'] });
  });

  it('handles all boolean true and false values and rejects invalid', () => {
    const trues = ['true', 'TRUE', '1', 'yes', 'Yes', 'on', 'ON'];
    const falses = ['false', 'FALSE', '0', 'no', 'No', 'off', 'OFF'];
    for (const v of trues) {
      expect(loadConfig({ b: { type: 'boolean' } }, { env: { B: v } })).toEqual({ b: true });
    }
    for (const v of falses) {
      expect(loadConfig({ b: { type: 'boolean' } }, { env: { B: v } })).toEqual({ b: false });
    }
    expect(() => loadConfig({ b: { type: 'boolean' } }, { env: { B: 'maybe' } })).toThrow(
      /B must be a boolean/,
    );
  });

  it('handles -0 normalization and +5 for integer and number', () => {
    const config = loadConfig(
      {
        i1: { type: 'integer' },
        i2: { type: 'integer' },
        n1: { type: 'number' },
        n2: { type: 'number' },
      },
      { env: { I1: '-0', I2: '+5', N1: '-0', N2: '.5' } },
    );
    expect(Object.is(config.i1, 0)).toBe(true);
    expect(config.i2).toBe(5);
    expect(Object.is(config.n1, 0)).toBe(true);
    expect(config.n2).toBe(0.5);
  });

  it('rejects bad argument types with TypeError', () => {
    expect(() => loadConfig(null as unknown as Record<string, Field>)).toThrow(TypeError);
    expect(() => loadConfig([] as unknown as Record<string, Field>)).toThrow(TypeError);
    expect(() => loadConfig({}, null as unknown as undefined)).toThrow(TypeError);
    expect(() => loadConfig({}, { env: null as unknown as Record<string, string> })).toThrow(
      TypeError,
    );
    expect(() => loadConfig({}, { dotenv: 123 as unknown as string })).toThrow(TypeError);
    expect(() => loadConfig({}, { prefix: 123 as unknown as string })).toThrow(TypeError);
    expect(() =>
      loadConfig({ a: { type: 'integer', default: '3000' as unknown as number } }, { env: {} }),
    ).toThrow(TypeError);
    expect(() =>
      loadConfig({ a: { type: 'integer', default: 1.5 } }, { env: {} }),
    ).toThrow(TypeError);
    expect(() =>
      loadConfig({ a: { type: 'boolean', default: 1 as unknown as boolean } }, { env: {} }),
    ).toThrow(TypeError);
    expect(() =>
      loadConfig({ a: { type: 'list', default: 'a' as unknown as string[] } }, { env: {} }),
    ).toThrow(TypeError);
  });

  it('rejects invalid schema definitions with RangeError', () => {
    expect(() => loadConfig({ '1bad': {} })).toThrow(RangeError);
    expect(() => loadConfig({ 'a-b': {} })).toThrow(RangeError);
    expect(() => loadConfig({ a: { type: 'float' as unknown as 'number' } })).toThrow(RangeError);
    expect(() => loadConfig({ a: { env: '' } })).toThrow(RangeError);
    expect(() => loadConfig({ a: { type: 'string', min: 1 } })).toThrow(RangeError);
    expect(() => loadConfig({ a: { type: 'boolean', max: 1 } })).toThrow(RangeError);
    expect(() => loadConfig({ a: { type: 'integer', min: 10, max: 5 } })).toThrow(RangeError);
    expect(() => loadConfig({ a: { type: 'integer', oneOf: ['1'] } })).toThrow(RangeError);
    expect(() => loadConfig({ a: { type: 'number', oneOf: ['1'] } })).toThrow(RangeError);
    expect(() => loadConfig({ a: { type: 'boolean', oneOf: ['true'] } })).toThrow(RangeError);
  });
});
