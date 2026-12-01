import { describe, expect, it } from 'vitest';
import { type EnvRule, parseDotenv, validateEnv } from '../src/index';

describe('adversarial parseDotenv', () => {
  it('rejects non-string inputs with TypeError', () => {
    for (const bad of [null, undefined, 42, true, {}, [], Symbol('x')]) {
      expect(() => parseDotenv(bad as unknown as string)).toThrow(TypeError);
    }
  });

  it('strips only one leading U+FEFF', () => {
    expect({ ...parseDotenv('\ufeffA=1') }).toEqual({ A: '1' });
    expect(() => parseDotenv('\ufeff\ufeffA=1')).toThrow('parseDotenv: invalid key at line 1');
    expect(() => parseDotenv(' \ufeffA=1')).toThrow('parseDotenv: invalid key at line 1');
  });

  it('treats only space and tab as whitespace', () => {
    // Vertical tab, form feed, NBSP, em-space are NOT whitespace
    for (const ws of ['\v', '\f', '\u00a0', '\u2003', '\u3000']) {
      expect(() => parseDotenv(`${ws}A=1`)).toThrow('parseDotenv: invalid key at line 1');
      expect(parseDotenv(`A=${ws}x${ws}`).A).toBe(`${ws}x${ws}`);
      expect(parseDotenv(`A=x${ws}#c`).A).toBe(`x${ws}#c`);
    }
  });

  it('handles export prefix edge cases', () => {
    expect({ ...parseDotenv('export\tA=1\nexport=2\nexported=3\nexport_x=4') }).toEqual({
      A: '1',
      export: '2',
      exported: '3',
      export_x: '4',
    });
    expect({ ...parseDotenv('export   export=1') }).toEqual({ export: '1' });
    expect(() => parseDotenv('export =1')).toThrow('parseDotenv: invalid key at line 1');
    expect(() => parseDotenv('export   \nA=1')).toThrow('parseDotenv: invalid key at line 1');
    expect(() => parseDotenv('export   # comment')).toThrow('parseDotenv: invalid key at line 1');
    expect(() => parseDotenv('export')).toThrow("parseDotenv: missing '=' at line 1");
    expect(() => parseDotenv('EXPORT A=1')).toThrow("parseDotenv: missing '=' at line 1");
  });

  it('rejects invalid keys and tracks line numbers across CR, LF, CRLF', () => {
    expect(() => parseDotenv('FOO-BAR=1')).toThrow('parseDotenv: invalid key at line 1');
    expect(() => parseDotenv('Aé=1')).toThrow('parseDotenv: invalid key at line 1');
    expect(() => parseDotenv('=1')).toThrow('parseDotenv: invalid key at line 1');
    expect(() => parseDotenv('A=1\rB=2\r\nC=3\n\rD')).toThrow("parseDotenv: missing '=' at line 5");
    expect(() => parseDotenv('A="line1\r\nline2\rline3" trailing')).toThrow(
      'parseDotenv: unexpected characters after quoted value at line 3',
    );
    expect(() => parseDotenv("A='line1\nline2\r\nline3")).toThrow(
      'parseDotenv: unterminated quote at line 1',
    );
    expect(() => parseDotenv('A="abc\\')).toThrow('parseDotenv: unterminated quote at line 1');
  });

  it('handles backslash before line breaks inside double quotes', () => {
    expect(parseDotenv('A="x\\\r\ny\\\nz\\\rw"').A).toBe('x\\\ny\\\nz\\\nw');
  });

  it('handles quoted values followed by whitespace and comments, and unquoted quotes/backticks', () => {
    const parsed = parseDotenv(
      [
        'Q1="a"#c',
        "Q2='b' \t # c",
        'Q3="c" \t  ',
        'U1=foo"bar"',
        "U2=foo'bar'",
        'U3=`cmd`',
        'U4=$(uname) ${HOME} $PATH',
        'U5=a   b   # comment',
      ].join('\n'),
    );
    expect({ ...parsed }).toEqual({
      Q1: 'a',
      Q2: 'b',
      Q3: 'c',
      U1: 'foo"bar"',
      U2: "foo'bar'",
      U3: '`cmd`',
      U4: '$(uname) ${HOME} $PATH',
      U5: 'a   b',
    });
  });

  it('protects against __proto__, constructor, and prototype pollution', () => {
    const beforeProto = Object.getPrototypeOf({});
    const parsed = parseDotenv('__proto__=evil\nconstructor=c\nprototype=p\ntoString=s');
    expect(Object.getPrototypeOf(parsed)).toBeNull();
    expect(Object.getPrototypeOf({})).toBe(beforeProto);
    expect(({} as Record<string, unknown>).evil).toBeUndefined();
    expect(Object.keys(parsed)).toEqual(['__proto__', 'constructor', 'prototype', 'toString']);
    expect(parsed.__proto__).toBe('evil');
    expect(parsed.constructor).toBe('c');
    expect(parsed.prototype).toBe('p');
    expect(parsed.toString).toBe('s');
  });

  it('runs in linear time on 100k+ character lines and 100k+ lines', () => {
    const start1 = performance.now();
    const bigVal = 'x'.repeat(120_000);
    const r1 = parseDotenv(`BIG="${bigVal}"\nRAW=${bigVal}   # comment`);
    expect(r1.BIG?.length).toBe(120_000);
    expect(r1.RAW?.length).toBe(120_000);
    expect(performance.now() - start1).toBeLessThan(30_000);

    const start2 = performance.now();
    const manyLines = Array.from({ length: 100_000 }, (_, idx) => `K_${idx}=${idx}`).join('\n');
    const r2 = parseDotenv(manyLines);
    expect(Object.keys(r2).length).toBe(100_000);
    expect(r2.K_99999).toBe('99999');
    expect(performance.now() - start2).toBeLessThan(30_000);
  });
});

describe('adversarial validateEnv', () => {
  it('rejects invalid env, schema, and rule definitions', () => {
    expect(() => validateEnv(null as unknown as Record<string, string>, {})).toThrow(TypeError);
    expect(() => validateEnv([] as unknown as Record<string, string>, {})).toThrow(TypeError);
    expect(() => validateEnv({}, null as unknown as Record<string, EnvRule>)).toThrow(TypeError);
    expect(() => validateEnv({}, [] as unknown as Record<string, EnvRule>)).toThrow(TypeError);

    expect(() => validateEnv({}, { '1A': {} })).toThrow(RangeError);
    expect(() => validateEnv({}, { 'A-B': {} })).toThrow(RangeError);
    expect(() => validateEnv({}, { A: null as unknown as EnvRule })).toThrow(TypeError);
    expect(() => validateEnv({}, { A: { type: null as unknown as 'string' } })).toThrow(TypeError);
    expect(() => validateEnv({}, { A: { type: 'url' as unknown as 'string' } })).toThrow(
      RangeError,
    );
    expect(() => validateEnv({}, { A: { required: 'yes' as unknown as boolean } })).toThrow(
      TypeError,
    );
    expect(() => validateEnv({}, { A: { allowEmpty: 1 as unknown as boolean } })).toThrow(
      TypeError,
    );
    expect(() => validateEnv({}, { A: { default: 123 as unknown as string } })).toThrow(TypeError);
    expect(() => validateEnv({}, { A: { default: null as unknown as string } })).toThrow(TypeError);

    expect(() => validateEnv({}, { A: { min: 1 } })).toThrow(RangeError);
    expect(() => validateEnv({}, { A: { type: 'boolean', max: 1 } })).toThrow(RangeError);
    expect(() =>
      validateEnv({}, { A: { type: 'integer', min: '1' as unknown as number } }),
    ).toThrow(TypeError);
    expect(() => validateEnv({}, { A: { type: 'number', min: Number.NaN } })).toThrow(RangeError);
    expect(() => validateEnv({}, { A: { type: 'number', max: Number.POSITIVE_INFINITY } })).toThrow(
      RangeError,
    );
    expect(() => validateEnv({}, { A: { type: 'integer', min: 10, max: 5 } })).toThrow(RangeError);

    expect(() => validateEnv({}, { A: { type: 'integer', oneOf: ['1'] } })).toThrow(RangeError);
    expect(() => validateEnv({}, { A: { oneOf: 'dev' as unknown as string[] } })).toThrow(
      TypeError,
    );
    expect(() => validateEnv({}, { A: { oneOf: [1 as unknown as string] } })).toThrow(TypeError);

    expect(() => validateEnv({ A: null as unknown as string }, { A: {} })).toThrow(TypeError);
    expect(() => validateEnv({ A: 123 as unknown as string }, { A: {} })).toThrow(TypeError);
  });

  it('handles integer and number edge cases and -0 normalization', () => {
    const res = validateEnv(
      {
        NEG_ZERO_INT: '-0',
        POS_ZERO_INT: '+0',
        MAX_SAFE: '9007199254740991',
        MIN_SAFE: '-9007199254740991',
        OVER_SAFE: '9007199254740992',
        UNDER_SAFE: '-9007199254740992',
        LEADING_ZEROS: `${'0'.repeat(100_000)}42`,
        HUGE_INT: `1${'0'.repeat(100_000)}`,
        HEX: '0x10',
        NEWLINE_INT: '5\n',
        UNICODE_DIGIT: '٢',
        DOT_LEAD: '.5',
        DOT_TRAIL: '5.',
        NEG_ZERO_NUM: '-0.0',
        INF_NUM: '1e999',
        NAN_STR: 'NaN',
        UNDERSCORE: '1_000',
      },
      {
        NEG_ZERO_INT: { type: 'integer' },
        POS_ZERO_INT: { type: 'integer' },
        MAX_SAFE: { type: 'integer' },
        MIN_SAFE: { type: 'integer' },
        OVER_SAFE: { type: 'integer' },
        UNDER_SAFE: { type: 'integer' },
        LEADING_ZEROS: { type: 'integer' },
        HUGE_INT: { type: 'integer' },
        HEX: { type: 'integer' },
        NEWLINE_INT: { type: 'integer' },
        UNICODE_DIGIT: { type: 'integer' },
        DOT_LEAD: { type: 'number' },
        DOT_TRAIL: { type: 'number' },
        NEG_ZERO_NUM: { type: 'number' },
        INF_NUM: { type: 'number' },
        NAN_STR: { type: 'number' },
        UNDERSCORE: { type: 'number' },
      },
    );

    expect(res.ok).toBe(false);
    expect(Object.is(res.values.NEG_ZERO_INT, 0)).toBe(true);
    expect(Object.is(res.values.POS_ZERO_INT, 0)).toBe(true);
    expect(res.values.MAX_SAFE).toBe(9007199254740991);
    expect(res.values.MIN_SAFE).toBe(-9007199254740991);
    expect(res.values.LEADING_ZEROS).toBe(42);
    expect(res.values.DOT_LEAD).toBe(0.5);
    expect(res.values.DOT_TRAIL).toBe(5);
    expect(Object.is(res.values.NEG_ZERO_NUM, 0)).toBe(true);

    expect(res.errors.map((e) => e.key)).toEqual([
      'OVER_SAFE',
      'UNDER_SAFE',
      'HUGE_INT',
      'HEX',
      'NEWLINE_INT',
      'UNICODE_DIGIT',
      'INF_NUM',
      'NAN_STR',
      'UNDERSCORE',
    ]);
  });

  it('handles boolean ASCII-only lowering, oneOf, defaults, and prototype keys', () => {
    const schema: Record<string, EnvRule> = Object.create(null) as Record<string, EnvRule>;
    Object.defineProperty(schema, '__proto__', {
      value: { type: 'string' },
      enumerable: true,
      writable: true,
      configurable: true,
    });
    Object.defineProperty(schema, 'toString', {
      value: { required: false },
      enumerable: true,
      writable: true,
      configurable: true,
    });
    schema.BOOL_BAD_SPACE = { type: 'boolean' };
    schema.BOOL_LONG = { type: 'boolean' };
    schema.BOOL_KELVIN = { type: 'boolean' };
    schema.MODE = { oneOf: ['Dev', 'Prod'], default: 'dev' };
    schema.OPT = { required: false, type: 'integer' };

    const env = parseDotenv('__proto__=safe\nBOOL_BAD_SPACE=" true"\nBOOL_KELVIN=true\u212a');
    env.BOOL_LONG = 't'.repeat(100_000);

    const res = validateEnv(env, schema);
    expect(res.ok).toBe(false);
    expect(Object.getPrototypeOf(res.values)).toBeNull();
    expect(res.values.__proto__).toBe('safe');
    expect('toString' in res.values).toBe(false);
    expect('OPT' in res.values).toBe(false);
    expect(res.errors).toEqual([
      {
        key: 'BOOL_BAD_SPACE',
        code: 'invalid_type',
        message: 'BOOL_BAD_SPACE must be a boolean',
      },
      { key: 'BOOL_LONG', code: 'invalid_type', message: 'BOOL_LONG must be a boolean' },
      { key: 'BOOL_KELVIN', code: 'invalid_type', message: 'BOOL_KELVIN must be a boolean' },
      { key: 'MODE', code: 'not_allowed', message: 'MODE must be one of: Dev, Prod' },
    ]);
  });

  it('handles inclusive min/max boundaries and allowEmpty with invalid integer', () => {
    const res = validateEnv(
      { AT_MIN: '1', AT_MAX: '10', EMPTY_INT: '' },
      {
        AT_MIN: { type: 'integer', min: 1, max: 10 },
        AT_MAX: { type: 'integer', min: 1, max: 10 },
        EMPTY_INT: { type: 'integer', allowEmpty: true },
      },
    );
    expect(res.ok).toBe(false);
    expect({ ...res.values }).toEqual({ AT_MIN: 1, AT_MAX: 10 });
    expect(res.errors).toEqual([
      { key: 'EMPTY_INT', code: 'invalid_type', message: 'EMPTY_INT must be an integer' },
    ]);
  });
});
