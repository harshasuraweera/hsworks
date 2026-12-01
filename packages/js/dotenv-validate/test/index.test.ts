// Spec: parseDotenv(text: string): Record<string, string>
//       validateEnv(env, schema): EnvResult
// Same vectors as packages/py/dotenv-validate/tests/test_dotenv_validate.py.
import { describe, expect, it } from 'vitest';
import { type EnvIssue, type EnvRule, parseDotenv, validateEnv } from '../src/index';

const PARSE_SUCCESS_VECTORS: Array<[string, Record<string, string>]> = [
  ['A=1\nB=two', { A: '1', B: 'two' }],
  ['export A=1', { A: '1' }],
  ['A = 1', { A: '1' }],
  ['A="x y" # c', { A: 'x y' }],
  ['A=x#y', { A: 'x#y' }],
  ['A=x #y', { A: 'x' }],
  ['A="l1\\nl2"', { A: 'l1\nl2' }],
  ["A='l1\\nl2'", { A: 'l1\\nl2' }],
  ['A="a\nb"', { A: 'a\nb' }],
  ['A=$B', { A: '$B' }],
  ['A=1\nA=2\nB=3', { A: '2', B: '3' }],
  ['A=  spaced  ', { A: 'spaced' }],
  ['A=', { A: '' }],
  ['A=#c', { A: '' }],
  ['# c\n\nB=1', { B: '1' }],
  ['A=1\r\nB=2\r\n', { A: '1', B: '2' }],
];

const PARSE_ERROR_VECTORS: Array<[string, string]> = [
  ['A="x" y', 'parseDotenv: unexpected characters after quoted value at line 1'],
  ['1A=x', 'parseDotenv: invalid key at line 1'],
  ['A', "parseDotenv: missing '=' at line 1"],
  ['X=1\nA="x', 'parseDotenv: unterminated quote at line 2'],
];

const VALIDATE_SCHEMA: Record<string, EnvRule> = {
  PORT: { type: 'integer', min: 1, max: 65535 },
  DEBUG: { type: 'boolean', default: 'false' },
  MODE: { oneOf: ['dev', 'prod'] },
  NAME: { required: false },
};

const VALIDATE_VECTORS: Array<
  [
    Record<string, string | undefined>,
    boolean,
    Record<string, string | number | boolean>,
    Array<Pick<EnvIssue, 'key' | 'code'>>,
  ]
> = [
  [{ PORT: '8080', MODE: 'dev' }, true, { PORT: 8080, DEBUG: false, MODE: 'dev' }, []],
  [
    {},
    false,
    { DEBUG: false },
    [
      { key: 'PORT', code: 'missing' },
      { key: 'MODE', code: 'missing' },
    ],
  ],
  [
    { PORT: '0', MODE: 'x' },
    false,
    { DEBUG: false },
    [
      { key: 'PORT', code: 'out_of_range' },
      { key: 'MODE', code: 'not_allowed' },
    ],
  ],
  [
    { PORT: '80a', MODE: 'dev' },
    false,
    { DEBUG: false, MODE: 'dev' },
    [{ key: 'PORT', code: 'invalid_type' }],
  ],
  [
    { PORT: '', MODE: 'dev' },
    false,
    { DEBUG: false, MODE: 'dev' },
    [{ key: 'PORT', code: 'missing' }],
  ],
  [
    { PORT: ' 80', MODE: 'dev' },
    false,
    { DEBUG: false, MODE: 'dev' },
    [{ key: 'PORT', code: 'invalid_type' }],
  ],
  [{ PORT: '+5', MODE: 'dev', DEBUG: 'YES' }, true, { PORT: 5, DEBUG: true, MODE: 'dev' }, []],
  [
    { PORT: '9007199254740992', MODE: 'dev' },
    false,
    { DEBUG: false, MODE: 'dev' },
    [{ key: 'PORT', code: 'invalid_type' }],
  ],
];

describe('parseDotenv', () => {
  it.each(PARSE_SUCCESS_VECTORS)('parses %j', (input, expected) => {
    const actual = parseDotenv(input);
    expect(Object.getPrototypeOf(actual)).toBeNull();
    expect({ ...actual }).toEqual(expected);
  });

  it.each(PARSE_ERROR_VECTORS)('rejects %j', (input, message) => {
    expect(() => parseDotenv(input)).toThrow(SyntaxError);
    expect(() => parseDotenv(input)).toThrow(message);
  });

  it('preserves first key position on duplicates', () => {
    const parsed = parseDotenv('A=1\nB=2\nA=3');
    expect(Object.keys(parsed)).toEqual(['A', 'B']);
    expect(parsed.A).toBe('3');
  });

  it('handles empty, comment-only, and BOM inputs', () => {
    expect({ ...parseDotenv('') }).toEqual({});
    expect({ ...parseDotenv('# comment\n  \n\t# second') }).toEqual({});
    expect({ ...parseDotenv('\ufeffA=1') }).toEqual({ A: '1' });
  });

  it('handles double-quoted escapes and multiline quotes', () => {
    const parsed = parseDotenv('A="\\r\\t\\"\\\\\\q"\nB=\'1\r\n2\r3\'');
    expect(parsed.A).toBe('\r\t"\\\\q');
    expect(parsed.B).toBe('1\n2\n3');
  });
});

describe('validateEnv', () => {
  it.each(VALIDATE_VECTORS)('validates %j', (env, ok, values, issueCodes) => {
    const result = validateEnv(env, VALIDATE_SCHEMA);
    expect(result.ok).toBe(ok);
    expect(Object.getPrototypeOf(result.values)).toBeNull();
    expect({ ...result.values }).toEqual(values);
    expect(result.errors.map((e) => ({ key: e.key, code: e.code }))).toEqual(issueCodes);
  });

  it('README example', () => {
    const env = parseDotenv('PORT=8080\nexport MODE="dev" # comment\n');
    expect({ ...env }).toEqual({ PORT: '8080', MODE: 'dev' });

    const r = validateEnv(env, {
      PORT: { type: 'integer', min: 1, max: 65535 },
      MODE: { oneOf: ['dev', 'prod'] },
      DEBUG: { type: 'boolean', default: 'false' },
    });
    expect(r.ok).toBe(true);
    expect({ ...r.values }).toEqual({ PORT: 8080, MODE: 'dev', DEBUG: false });

    expect(validateEnv({}, { PORT: { type: 'integer' } }).errors).toEqual([
      { key: 'PORT', code: 'missing', message: 'PORT is required' },
    ]);
  });

  it('supports number, boolean, allowEmpty, and ignores extra env keys', () => {
    const res = validateEnv(
      {
        RATE: '0.5',
        EXP: '-1.5e2',
        FLAG_ON: 'on',
        FLAG_OFF: 'off',
        FLAG_ZERO: '0',
        FLAG_ONE: '1',
        FLAG_NO: 'No',
        EMPTY_OK: '',
        EXTRA: 'ignored',
      },
      {
        RATE: { type: 'number', min: 0, max: 1 },
        EXP: { type: 'number' },
        FLAG_ON: { type: 'boolean' },
        FLAG_OFF: { type: 'boolean' },
        FLAG_ZERO: { type: 'boolean' },
        FLAG_ONE: { type: 'boolean' },
        FLAG_NO: { type: 'boolean' },
        EMPTY_OK: { allowEmpty: true },
      },
    );
    expect(res.ok).toBe(true);
    expect({ ...res.values }).toEqual({
      RATE: 0.5,
      EXP: -150,
      FLAG_ON: true,
      FLAG_OFF: false,
      FLAG_ZERO: false,
      FLAG_ONE: true,
      FLAG_NO: false,
      EMPTY_OK: '',
    });
  });
});
