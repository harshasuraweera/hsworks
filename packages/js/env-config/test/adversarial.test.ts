import { describe, expect, it } from 'vitest';
import { ConfigError, type Field, loadConfig } from '../src/index';

describe('env-config adversarial tests', () => {
  it('handles 100k+ item list in linear time', () => {
    const raw = Array.from({ length: 100_000 }, (_, i) => `item${i}`).join(',');
    const start = performance.now();
    const config = loadConfig({ items: { type: 'list' } }, { env: { ITEMS: raw } });
    const elapsed = performance.now() - start;
    expect(config.items.length).toBe(100_000);
    expect(config.items[0]).toBe('item0');
    expect(config.items[99_999]).toBe('item99999');
    expect(elapsed).toBeLessThan(1000);
  });

  it('handles 100k-line dotenv and 100k-char values in linear time', () => {
    const lines = Array.from({ length: 100_000 }, (_, i) => `K${i}=v${i}`).join('\n');
    const bigVal = 'x'.repeat(120_000);
    const dotenvText = `${lines}\nBIG="${bigVal}"\n`;
    const start = performance.now();
    const config = loadConfig(
      { k0: {}, k99999: {}, big: {} },
      { dotenv: dotenvText, env: {} },
    );
    const elapsed = performance.now() - start;
    expect(config).toEqual({ k0: 'v0', k99999: 'v99999', big: bigVal });
    expect(elapsed).toBeLessThan(2000);
  });

  it('rejects 100k-digit integer/number strings without backtracking or hanging', () => {
    const digits = '9'.repeat(100_000);
    const badNum = `${'1'.repeat(100_000)}x`;
    const start = performance.now();
    let caught: unknown;
    try {
      loadConfig(
        { i: { type: 'integer' }, n: { type: 'number' } },
        { env: { I: digits, N: badNum } },
      );
    } catch (err) {
      caught = err;
    }
    const elapsed = performance.now() - start;
    expect(caught).toBeInstanceOf(ConfigError);
    expect((caught as ConfigError).issues).toEqual([
      { env: 'I', code: 'invalid_type', message: 'I must be an integer' },
      { env: 'N', code: 'invalid_type', message: 'N must be a number' },
    ]);
    expect(elapsed).toBeLessThan(1000);
  });

  it('blocks __proto__, constructor, and prototype as schema keys', () => {
    for (const badKey of ['__proto__', 'constructor', 'prototype']) {
      const schema = JSON.parse(`{"${badKey}": {}}`) as Record<string, Field>;
      expect(() => loadConfig(schema, { env: {} })).toThrow(RangeError);
    }
  });

  it('allows __proto__ as an env var name via field.env and dotenv without polluting prototypes', () => {
    const config = loadConfig(
      { protoVal: { env: '__proto__' } },
      { dotenv: '__proto__=from_dotenv', env: {} },
    );
    expect(config).toEqual({ protoVal: 'from_dotenv' });
    expect(({} as Record<string, unknown>).protoVal).toBeUndefined();

    const envFromJson = JSON.parse('{"__proto__":"from_env"}') as Record<string, string>;
    const config2 = loadConfig({ protoVal: { env: '__proto__' } }, { env: envFromJson });
    expect(config2).toEqual({ protoVal: 'from_env' });
  });

  it('does not read Object.prototype properties like toString from env', () => {
    expect(() =>
      loadConfig({ fn: { env: 'toString' } }, { env: {} }),
    ).toThrow(/toString is required/);
  });

  it('enforces safe integer limits and finite numbers', () => {
    expect(
      loadConfig(
        { maxSafe: { type: 'integer' }, minSafe: { type: 'integer' } },
        { env: { MAX_SAFE: '9007199254740991', MIN_SAFE: '-9007199254740991' } },
      ),
    ).toEqual({ maxSafe: 9007199254740991, minSafe: -9007199254740991 });

    for (const badInt of ['9007199254740992', '-9007199254740992', '0x10', ' 5', '5\n', '1e2']) {
      expect(() =>
        loadConfig({ x: { type: 'integer' } }, { env: { X: badInt } }),
      ).toThrow(/X must be an integer/);
    }

    for (const badNum of ['1e999', 'NaN', 'Infinity', '-Infinity', ' 1.5', '1.5 ', '1_0.5']) {
      expect(() =>
        loadConfig({ x: { type: 'number' } }, { env: { X: badNum } }),
      ).toThrow(/X must be a number/);
    }
  });

  it('uses ASCII-only whitespace, digits, and boolean case-folding', () => {
    // Non-ASCII digits (Arabic-Indic ٥) must fail integer/number
    expect(() => loadConfig({ x: { type: 'integer' } }, { env: { X: '٥' } })).toThrow(ConfigError);
    expect(() => loadConfig({ x: { type: 'number' } }, { env: { X: '٥' } })).toThrow(ConfigError);

    // Non-ASCII / non-space-tab whitespace (\u00a0, \v, \f, \n) is NOT trimmed in lists
    const listCfg = loadConfig({ l: { type: 'list' } }, { env: { L: '\u00a0a\t, b \n' } });
    expect(listCfg).toEqual({ l: ['\u00a0a', 'b \n'] });

    // Unicode values pass through unchanged
    const uniCfg = loadConfig({ msg: {} }, { env: { MSG: 'café 🚀 日本語 e\u0301' } });
    expect(uniCfg).toEqual({ msg: 'café 🚀 日本語 e\u0301' });

    // Non-ASCII keys in dotenv fail with invalid key
    expect(() => loadConfig({}, { dotenv: 'aé=1', env: {} })).toThrow(
      'parseDotenv: invalid key at line 1',
    );
  });

  it('handles dotenv BOM, line endings, quotes, and error lines accurately', () => {
    const cfg = loadConfig(
      { a: {}, b: {}, c: {}, d: {} },
      {
        dotenv: '\uFEFFA="1\\r\\t\\\\\\""\rB=\'x\r\ny\'\r\nC="p\\qz"\nD=val\u00a0',
        env: {},
      },
    );
    expect(cfg).toEqual({
      a: '1\r\t\\"',
      b: 'x\ny',
      c: 'p\\qz',
      d: 'val\u00a0',
    });

    // Double leading BOM fails on second BOM
    expect(() => loadConfig({}, { dotenv: '\uFEFF\uFEFFA=1', env: {} })).toThrow(
      'parseDotenv: invalid key at line 1',
    );

    // Multiline closing quote error reports closing line
    expect(() => loadConfig({}, { dotenv: 'A="line1\nline2" extra', env: {} })).toThrow(
      'parseDotenv: unexpected characters after quoted value at line 2',
    );

    // Multiline unterminated quote reports opening line
    expect(() => loadConfig({}, { dotenv: 'X=1\r\nA="line2\nline3', env: {} })).toThrow(
      'parseDotenv: unterminated quote at line 2',
    );
  });

  it('handles undefined vs empty string overlay and never mutates env or default', () => {
    const env: Record<string, string | undefined> = { A: '', B: undefined };
    const defaultHosts = ['localhost'];
    const cfg = loadConfig(
      {
        a: { default: 'fallback' },
        b: {},
        hosts: { type: 'list', default: defaultHosts },
      },
      { dotenv: 'A=from_file\nB=from_file', env },
    );
    expect(cfg).toEqual({ a: 'fallback', b: 'from_file', hosts: ['localhost'] });
    expect(cfg.hosts).not.toBe(defaultHosts);
    expect(env).toEqual({ A: '', B: undefined });
  });

  it('rejects null in options, env entries, and field properties', () => {
    expect(() =>
      loadConfig({ a: null as unknown as Field }, { env: {} }),
    ).toThrow(TypeError);
    expect(() =>
      loadConfig({ a: {} }, { env: { A: null as unknown as string } }),
    ).toThrow(TypeError);
    expect(() =>
      loadConfig({ a: { type: null as unknown as 'string' } }, { env: { A: 'x' } }),
    ).toThrow(TypeError);
    expect(() =>
      loadConfig({ a: { env: null as unknown as string } }, { env: { A: 'x' } }),
    ).toThrow(TypeError);
    expect(() =>
      loadConfig({ a: { default: null as unknown as string } }, { env: {} }),
    ).toThrow(TypeError);
    expect(() =>
      loadConfig({ a: { optional: null as unknown as boolean } }, { env: { A: 'x' } }),
    ).toThrow(TypeError);
    expect(() =>
      loadConfig({ a: { allowEmpty: null as unknown as boolean } }, { env: { A: 'x' } }),
    ).toThrow(TypeError);
    expect(() =>
      loadConfig({ a: { type: 'integer', min: null as unknown as number } }, { env: { A: '1' } }),
    ).toThrow(TypeError);
    expect(() =>
      loadConfig({ a: { oneOf: null as unknown as string[] } }, { env: { A: 'x' } }),
    ).toThrow(TypeError);
  });

  it('falls back to process.env when options.env is omitted', () => {
    const key = 'HSWORKS_ENV_CONFIG_TEST_VAR';
    const prev = process.env[key];
    process.env[key] = 'hello';
    try {
      const cfg = loadConfig({ val: { env: key } });
      expect(cfg).toEqual({ val: 'hello' });
    } finally {
      if (prev === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = prev;
      }
    }
  });
});
