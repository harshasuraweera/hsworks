// Spec: parseArgs(argv, options?) -> { flags, positionals, rest }
// Same vectors as packages/py/args-lite/tests/test_args_lite.py.
import { describe, expect, it } from 'vitest';
import { ArgsError, type ArgsOptions, parseArgs } from '../src/index';

interface Plain {
  flags: Record<string, unknown>;
  positionals: string[];
  rest: string[];
}

const run = (argv: string[], options?: ArgsOptions): Plain => {
  const r = parseArgs(argv, options);
  return { flags: { ...r.flags }, positionals: r.positionals, rest: r.rest };
};

const B = (...n: string[]): ArgsOptions => ({ boolean: n });
const S = (...n: string[]): ArgsOptions => ({ string: n });
const A = (...n: string[]): ArgsOptions => ({ array: n });

const vectors: Array<[string, string[], ArgsOptions | undefined, Plain]> = [
  ['positionals', ['a', 'b'], undefined, { flags: {}, positionals: ['a', 'b'], rest: [] }],
  ['loose flag', ['--verbose'], undefined, { flags: { verbose: true }, positionals: [], rest: [] }],
  [
    'string next',
    ['--out', 'x.txt'],
    S('out'),
    { flags: { out: 'x.txt' }, positionals: [], rest: [] },
  ],
  ['string eq', ['--out=x=y'], S('out'), { flags: { out: 'x=y' }, positionals: [], rest: [] }],
  ['cluster', ['-ab'], B('a', 'b'), { flags: { a: true, b: true }, positionals: [], rest: [] }],
  ['short attached', ['-ofile'], S('o'), { flags: { o: 'file' }, positionals: [], rest: [] }],
  ['short eq', ['-o=file'], S('o'), { flags: { o: 'file' }, positionals: [], rest: [] }],
  ['short next', ['-o', 'file'], S('o'), { flags: { o: 'file' }, positionals: [], rest: [] }],
  ['negation', ['--no-color'], undefined, { flags: { color: false }, positionals: [], rest: [] }],
  [
    'double dash',
    ['--', '--x', 'y'],
    undefined,
    { flags: {}, positionals: [], rest: ['--x', 'y'] },
  ],
  [
    'numbers and dash',
    ['-5', '-', 'x'],
    undefined,
    { flags: {}, positionals: ['-5', '-', 'x'], rest: [] },
  ],
  [
    'array',
    ['--inc', 'a', '--inc', 'b'],
    A('inc'),
    { flags: { inc: ['a', 'b'] }, positionals: [], rest: [] },
  ],
  ['array empty', [], A('inc'), { flags: { inc: [] }, positionals: [], rest: [] }],
  [
    'alias',
    ['-v'],
    { boolean: ['verbose'], alias: { v: 'verbose' } },
    { flags: { verbose: true }, positionals: [], rest: [] },
  ],
  ['dash value', ['--out', '-x'], S('out'), { flags: { out: '-x' }, positionals: [], rest: [] }],
  [
    'default',
    [],
    { string: ['level'], default: { level: 'info' } },
    { flags: { level: 'info' }, positionals: [], rest: [] },
  ],
  [
    'stop',
    ['--a', 'cmd', '--b'],
    { stopAtFirstPositional: true },
    { flags: { a: true }, positionals: ['cmd', '--b'], rest: [] },
  ],
  ['bool false', ['--a=false'], B('a'), { flags: { a: false }, positionals: [], rest: [] }],
  [
    'loose last wins',
    ['--x=1', '--x=2'],
    undefined,
    { flags: { x: '2' }, positionals: [], rest: [] },
  ],
  ['empty argv', [], undefined, { flags: {}, positionals: [], rest: [] }],
  ['double dash only', ['--'], undefined, { flags: {}, positionals: [], rest: [] }],
  ['double dash last', ['a', '--'], undefined, { flags: {}, positionals: ['a'], rest: [] }],
  ['empty value', ['--out='], S('out'), { flags: { out: '' }, positionals: [], rest: [] }],
  [
    'unicode value',
    ['--name=héllo 日本 🎉'],
    undefined,
    { flags: { name: 'héllo 日本 🎉' }, positionals: [], rest: [] },
  ],
  ['digit value', ['--out', '-5'], S('out'), { flags: { out: '-5' }, positionals: [], rest: [] }],
  ['negative float', ['-1.5'], undefined, { flags: {}, positionals: ['-1.5'], rest: [] }],
  [
    'alias twice',
    ['-v', '-v'],
    { boolean: ['verbose'], alias: { v: 'verbose' } },
    { flags: { verbose: true }, positionals: [], rest: [] },
  ],
  [
    'long alias value',
    ['--out', 'a'],
    { string: ['output'], alias: { out: 'output' } },
    { flags: { output: 'a' }, positionals: [], rest: [] },
  ],
  [
    'array eq comma',
    ['--inc=a,b'],
    A('inc'),
    { flags: { inc: ['a,b'] }, positionals: [], rest: [] },
  ],
  [
    'array short',
    ['-i', 'a', '-ib'],
    { array: ['inc'], alias: { i: 'inc' } },
    { flags: { inc: ['a', 'b'] }, positionals: [], rest: [] },
  ],
  [
    'short value ends cluster',
    ['-vofile', '-q'],
    { boolean: ['v', 'q'], string: ['o'] },
    { flags: { v: true, o: 'file', q: true }, positionals: [], rest: [] },
  ],
  ['short empty eq', ['-o='], S('o'), { flags: { o: '' }, positionals: [], rest: [] }],
  ['short double eq', ['-o==x'], S('o'), { flags: { o: '=x' }, positionals: [], rest: [] }],
  [
    'negation of alias',
    ['--no-v'],
    { boolean: ['verbose'], alias: { v: 'verbose' } },
    { flags: { verbose: false }, positionals: [], rest: [] },
  ],
  [
    'negation of boolean',
    ['--no-color'],
    { boolean: ['color'], default: { color: true } },
    { flags: { color: false }, positionals: [], rest: [] },
  ],
  [
    'declared no- name',
    ['--no-color'],
    B('no-color'),
    { flags: { 'no-color': true }, positionals: [], rest: [] },
  ],
  [
    'negation of string is loose',
    ['--no-out'],
    S('out'),
    { flags: { 'no-out': true }, positionals: [], rest: [] },
  ],
  [
    'negation with eq is loose',
    ['--no-x=1'],
    undefined,
    { flags: { 'no-x': '1' }, positionals: [], rest: [] },
  ],
  [
    'bare no- is loose',
    ['--no-'],
    undefined,
    { flags: { 'no-': true }, positionals: [], rest: [] },
  ],
  [
    'uppercase No- is loose',
    ['--No-color'],
    undefined,
    { flags: { 'No-color': true }, positionals: [], rest: [] },
  ],
  [
    'no case folding',
    ['--dry-run'],
    undefined,
    { flags: { 'dry-run': true }, positionals: [], rest: [] },
  ],
  [
    'constructor key',
    ['--constructor'],
    undefined,
    { flags: { constructor: true }, positionals: [], rest: [] },
  ],
  [
    'default not applied when seen',
    ['--level=x'],
    { string: ['level'], default: { level: 'info' } },
    { flags: { level: 'x' }, positionals: [], rest: [] },
  ],
  [
    'default array',
    [],
    { array: ['inc'], default: { inc: ['a'] } },
    { flags: { inc: ['a'] }, positionals: [], rest: [] },
  ],
  [
    'default loose boolean',
    [],
    { default: { x: true } },
    { flags: { x: true }, positionals: [], rest: [] },
  ],
  [
    'default loose array',
    [],
    { default: { x: ['a'] } },
    { flags: { x: ['a'] }, positionals: [], rest: [] },
  ],
  [
    'stop keeps dashdash',
    ['a', '--', 'b'],
    { stopAtFirstPositional: true },
    { flags: {}, positionals: ['a', '--', 'b'], rest: [] },
  ],
  [
    'stop dashdash first',
    ['--', 'a'],
    { stopAtFirstPositional: true },
    { flags: {}, positionals: [], rest: ['a'] },
  ],
  [
    'stop on dash',
    ['-', '--x'],
    { stopAtFirstPositional: true },
    { flags: {}, positionals: ['-', '--x'], rest: [] },
  ],
  [
    'rest untouched',
    ['a', '--', '-x', '--', ''],
    undefined,
    { flags: {}, positionals: ['a'], rest: ['-x', '--', ''] },
  ],
  ['empty positional', [''], undefined, { flags: {}, positionals: [''], rest: [] }],
];

const errorVectors: Array<[string, string[], ArgsOptions | undefined, string]> = [
  [
    'bad boolean',
    ['--a=maybe'],
    B('a'),
    'parseArgs: invalid value "maybe" for boolean option "--a"',
  ],
  ['missing value', ['--out'], S('out'), 'parseArgs: option "--out" requires a value'],
  ['missing array value', ['--inc'], A('inc'), 'parseArgs: option "--inc" requires a value'],
  ['missing short value', ['-o'], S('o'), 'parseArgs: option "-o" requires a value'],
  ['strict unknown', ['--zzz'], { strict: true }, 'parseArgs: unknown option "--zzz"'],
  ['strict unknown short', ['-x'], { strict: true }, 'parseArgs: unknown option "-x"'],
  [
    'strict unknown negation',
    ['--no-color'],
    { strict: true },
    'parseArgs: unknown option "--no-color"',
  ],
  ['non-ascii short', ['-é'], undefined, 'parseArgs: invalid option "-é"'],
  ['empty name', ['--=x'], undefined, 'parseArgs: invalid option "--=x"'],
  ['triple dash', ['---x'], undefined, 'parseArgs: invalid option "---x"'],
  ['underscore start', ['--__proto__'], undefined, 'parseArgs: invalid option "--__proto__"'],
  ['space in name', ['--a b'], undefined, 'parseArgs: invalid option "--a b"'],
  ['trailing newline', ['--a\n'], undefined, 'parseArgs: invalid option "--a\n"'],
  ['short with digit', ['-a1'], undefined, 'parseArgs: invalid option "-a1"'],
  ['short bool with eq', ['-a=1'], B('a'), 'parseArgs: invalid option "-a=1"'],
];

describe('parseArgs vectors', () => {
  it.each(vectors)('%s', (_label, argv, options, expected) => {
    expect(run(argv, options)).toEqual(expected);
  });

  it.each(errorVectors)('error: %s', (_label, argv, options, message) => {
    expect(() => parseArgs(argv, options)).toThrow(ArgsError);
    expect(() => parseArgs(argv, options)).toThrow(message);
  });

  it('strict accepts declared options', () => {
    const o: ArgsOptions = {
      boolean: ['a'],
      string: ['out'],
      array: ['inc'],
      strict: true,
      alias: { o: 'out' },
    };
    expect(run(['--a', '-o', 'x', '--no-a', '--inc=1'], o).flags).toEqual({
      a: false,
      out: 'x',
      inc: ['1'],
    });
  });
});

describe('README examples', () => {
  it('full example', () => {
    const r = parseArgs(
      ['-v', '--out=a.txt', 'in.txt', '--inc', 'x', '--inc', 'y', '--', '--raw'],
      {
        boolean: ['verbose'],
        string: ['out'],
        array: ['inc'],
        alias: { v: 'verbose' },
      },
    );
    expect({ ...r.flags }).toEqual({ verbose: true, out: 'a.txt', inc: ['x', 'y'] });
    expect(r.positionals).toEqual(['in.txt']);
    expect(r.rest).toEqual(['--raw']);
  });

  it('stopAtFirstPositional, negation and defaults', () => {
    const r = parseArgs(['--watch', 'build', '--minify'], { stopAtFirstPositional: true });
    expect(r.positionals).toEqual(['build', '--minify']);
    expect({ ...parseArgs(['--no-color']).flags }).toEqual({ color: false });
    expect({ ...parseArgs([], { string: ['level'], default: { level: 'info' } }).flags }).toEqual({
      level: 'info',
    });
  });

  it('errors', () => {
    expect(() => parseArgs(['--out'], { string: ['out'] })).toThrow(ArgsError);
    expect(() => parseArgs(['--zzz'], { strict: true })).toThrow('unknown option "--zzz"');
  });
});

describe('result shape', () => {
  it('flags has a null prototype and ArgsError is an Error', () => {
    const r = parseArgs(['--toString', '--hasOwnProperty=1']);
    expect(Object.getPrototypeOf(r.flags)).toBeNull();
    expect(r.flags.toString).toBe(true);
    expect(r.flags.hasOwnProperty).toBe('1');
    const e = new ArgsError('x');
    expect(e).toBeInstanceOf(Error);
    expect(e.name).toBe('ArgsError');
  });

  it('copies array defaults', () => {
    const def = ['a'];
    const r = parseArgs([], { array: ['inc'], default: { inc: def } });
    (r.flags.inc as string[]).push('b');
    expect(def).toEqual(['a']);
  });

  it('does not mutate inputs', () => {
    const argv = ['--a', '--', 'b'];
    parseArgs(argv);
    expect(argv).toEqual(['--a', '--', 'b']);
  });

  it('accepts explicit undefined options', () => {
    expect(
      run(['x'], {
        boolean: undefined,
        string: undefined,
        array: undefined,
        alias: undefined,
        default: undefined,
        strict: undefined,
        stopAtFirstPositional: undefined,
      }).positionals,
    ).toEqual(['x']);
  });
});

describe('invalid configuration', () => {
  const bad = (argv: unknown, options?: unknown) => () =>
    parseArgs(argv as string[], options as ArgsOptions);

  it('throws TypeError for wrong types', () => {
    expect(bad('a')).toThrow(TypeError);
    expect(bad(null)).toThrow(TypeError);
    expect(bad([1])).toThrow(TypeError);
    expect(bad([undefined])).toThrow(TypeError);
    expect(bad(new Array(2))).toThrow(TypeError);
    expect(bad([], null)).toThrow(TypeError);
    expect(bad([], 'x')).toThrow(TypeError);
    expect(bad([], [])).toThrow(TypeError);
    expect(bad([], { boolean: 'a' })).toThrow(TypeError);
    expect(bad([], { string: [1] })).toThrow(TypeError);
    expect(bad([], { array: null })).toThrow(TypeError);
    expect(bad([], { alias: [] })).toThrow(TypeError);
    expect(bad([], { alias: null })).toThrow(TypeError);
    expect(bad([], { alias: { a: 1 } })).toThrow(TypeError);
    expect(bad([], { default: 'x' })).toThrow(TypeError);
    expect(bad([], { default: null })).toThrow(TypeError);
    expect(bad([], { strict: 1 })).toThrow(TypeError);
    expect(bad([], { strict: null })).toThrow(TypeError);
    expect(bad([], { stopAtFirstPositional: 'yes' })).toThrow(TypeError);
  });

  it('throws TypeError for defaults of the wrong type', () => {
    expect(bad([], { boolean: ['a'], default: { a: 'x' } })).toThrow(TypeError);
    expect(bad([], { string: ['a'], default: { a: true } })).toThrow(TypeError);
    expect(bad([], { array: ['a'], default: { a: 'x' } })).toThrow(TypeError);
    expect(bad([], { array: ['a'], default: { a: [1] } })).toThrow(TypeError);
    expect(bad([], { default: { a: 1 } })).toThrow(TypeError);
    expect(bad([], { default: { a: null } })).toThrow(TypeError);
  });

  it('throws RangeError for invalid names and conflicts', () => {
    expect(bad([], { boolean: ['_x'] })).toThrow(RangeError);
    expect(bad([], { boolean: [''] })).toThrow(RangeError);
    expect(bad([], { string: ['a b'] })).toThrow(RangeError);
    expect(bad([], { boolean: ['a'], string: ['a'] })).toThrow(RangeError);
    expect(bad([], { string: ['a'], array: ['a'] })).toThrow(RangeError);
    expect(bad([], { alias: { a: 'b', b: 'c' } })).toThrow(RangeError);
    expect(bad([], { alias: { a: 'a' } })).toThrow(RangeError);
    expect(bad([], { alias: { _a: 'b' } })).toThrow(RangeError);
    expect(bad([], { alias: { a: '' } })).toThrow(RangeError);
    expect(bad([], { boolean: ['v'], alias: { v: 'verbose' } })).toThrow(RangeError);
    expect(bad([], { default: { _a: 'x' } })).toThrow(RangeError);
    expect(bad([], { alias: { v: 'verbose' }, default: { v: 'x' } })).toThrow(RangeError);
    expect(bad([], { default: JSON.parse('{"__proto__":"x"}') })).toThrow(RangeError);
  });

  it('allows the same name twice in one list', () => {
    expect(run([], { boolean: ['a', 'a'] }).flags).toEqual({});
  });
});
