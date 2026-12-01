// Adversarial tests: parity vectors, injection safety, hostile input and wrong types.
// Vector lists and the fuzz hash are shared with packages/py/template-mini/tests/test_adversarial.py.
import { describe, expect, it } from 'vitest';
import { MissingValueError, compile, render } from '../src/index';

type Data = Record<string, unknown>;

const FLOAT_VECTORS: Array<[number, string]> = [
  [1e21, '1e+21'],
  [1e-7, '1e-7'],
  [0.000001, '0.000001'],
  [123456789012345680000, '123456789012345680000'],
  [5e-324, '5e-324'],
  [1.7976931348623157e308, '1.7976931348623157e+308'],
  [-0, '0'],
  [100, '100'],
  [4.35, '4.35'],
  [0.1 + 0.2, '0.30000000000000004'],
  [1.5e300, '1.5e+300'],
  [-1e-7, '-1e-7'],
  [1e20, '100000000000000000000'],
  [123456789.12345679, '123456789.12345679'],
  [2 ** 53, '9007199254740992'],
  [0.5, '0.5'],
  [-1.5e-10, '-1.5e-10'],
  [1e100, '1e+100'],
  [1.2345678901234567e19, '12345678901234567000'],
  [Number.NaN, 'NaN'],
  [Number.POSITIVE_INFINITY, 'Infinity'],
  [Number.NEGATIVE_INFINITY, '-Infinity'],
];

const ERROR_VECTORS: Array<[string, string]> = [
  ['{{', 'Unclosed tag at position 0'],
  ['ab{{ a', 'Unclosed tag at position 2'],
  ['{{ 1 }}', 'Expected a name at position 3'],
  ['{{ a. }}', 'Expected a name at position 5'],
  ['{{ a[ ] }}', 'Expected an index at position 5'],
  ['{{ a[1 }}', 'Expected "]" at position 6'],
  ['{{ a | b }}', 'Expected a quoted default string at position 7'],
  ['{{ a | "x }}', 'Unterminated string literal at position 7'],
  ['{{ a b }}', 'Unexpected character in tag at position 5'],
  ['\u{1F600}\u{1F600}{{ \u{1F600} }}', 'Expected a name at position 5'],
  ['{{ a }', 'Unexpected character in tag at position 5'],
  ['{{ é }}', 'Expected a name at position 3'],
  ['x\u{1F600}{{ a | "\u{1F600}', 'Unterminated string literal at position 9'],
  ['{{ a | }}', 'Expected a quoted default string at position 7'],
  ['{{ a.1 }}', 'Expected a name at position 5'],
  ['{{ a[-1] }}', 'Expected an index at position 5'],
  ['{{{ a }}}', 'Expected a name at position 2'],
  ['{{ a |', 'Unclosed tag at position 0'],
  ['{{ a\u0000}}', 'Unexpected character in tag at position 4'],
  ['{{ a}}', 'Expected a name at position 2'],
];

const SAFE_DATA: Data = { a: { b: ['x', 'y'], a: 's' }, b: 'q<', n: null, z: 0, e: '' };

class Rng {
  x: number;
  constructor(seed: number) {
    this.x = seed;
  }
  below(n: number): number {
    this.x = (this.x * 48271) % 2147483647;
    return this.x % n;
  }
}

const ALPHA = [
  '{',
  '{',
  '}',
  '}',
  '\\',
  ' ',
  'a',
  'b',
  '.',
  '[',
  ']',
  '0',
  '1',
  '|',
  '"',
  "'",
  '\u{1F600}',
  'n',
  'z',
];

function hash(s: string): number {
  let h = 7;
  for (const ch of s) h = (h * 31 + (ch.codePointAt(0) as number)) % 4294967296;
  return h;
}

function outcome(template: string, strict: boolean, esc: 'html' | 'none'): string {
  try {
    return `OK:${render(template, SAFE_DATA, { strict, escape: esc })}`;
  } catch (e) {
    if (e instanceof MissingValueError || e instanceof SyntaxError) return `ERR:${e.message}`;
    if (e instanceof TypeError) return 'TYPE';
    throw e;
  }
}

function fuzzHash(seed: number, cases: number): number {
  const r = new Rng(seed);
  let h = 0;
  for (let i = 0; i < cases; i++) {
    let tpl = '';
    const len = r.below(16);
    for (let k = 0; k < len; k++) tpl += ALPHA[r.below(ALPHA.length)] as string;
    for (const strict of [false, true]) {
      for (const esc of ['none', 'html'] as const) {
        h = (h * 31 + hash(outcome(tpl, strict, esc))) % 4294967296;
      }
    }
  }
  return h;
}

describe('parity vectors', () => {
  it('lists are non-empty', () => {
    expect(FLOAT_VECTORS.length).toBeGreaterThan(15);
    expect(ERROR_VECTORS.length).toBeGreaterThan(15);
  });
  for (const [value, expected] of FLOAT_VECTORS) {
    it(`formats ${expected}`, () => {
      expect(render('{{ n }}', { n: value })).toBe(expected);
    });
  }
  for (const [template, message] of ERROR_VECTORS) {
    it(`error for ${JSON.stringify(template)}`, () => {
      expect(() => compile(template)).toThrow(SyntaxError);
      try {
        compile(template);
      } catch (e) {
        expect((e as Error).message).toBe(message);
      }
    });
  }
  it('fuzz with a fixed seed matches Python', () => {
    expect(fuzzHash(4242, 600)).toBe(2916214400);
  });
});

describe('injection and prototype safety', () => {
  const paths = [
    '__proto__',
    'constructor',
    'prototype',
    'toString',
    'hasOwnProperty',
    '__class__',
    '__dict__',
    'keys',
    'items',
    'a.__class__',
    'a.__init__',
    'a.b.length',
    'a.b.__len__',
    'b.length',
    'b[0]',
    'a[0]',
    '__proto__.polluted',
    'constructor.prototype.polluted',
    'a.constructor.constructor',
  ];
  for (const path of paths) {
    it(`never resolves ${path}`, () => {
      expect(render(`{{ ${path} }}`, SAFE_DATA)).toBe('');
      expect(() => render(`{{ ${path} }}`, SAFE_DATA, { strict: true })).toThrow(MissingValueError);
      expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    });
  }
  it('reads an own __proto__ key as plain data; null-prototype data works', () => {
    const data = JSON.parse('{"__proto__": {"x": "y"}}') as object;
    expect(render('{{ __proto__.x }}', data)).toBe('y');
    expect(Object.getPrototypeOf(data)).toBe(Object.prototype);
    const bare = Object.create(null) as Data;
    bare.a = 'ok';
    expect(render('{{ a }}{{ toString }}', bare)).toBe('ok');
    expect(render('{{ a }}', { a: '{{ b }}', b: 'NO' })).toBe('{{ b }}');
  });
  it('treats defaults and values as inert text', () => {
    expect(render('{{ q | "${x} {0} %s {{b}} <%= 1 %> $(id) ${process.exit()}" }}', {})).toBe(
      '${x} {0} %s {{b}} <%= 1 %> $(id) ${process.exit()}',
    );
    expect(render('{0} %s ${a} <%= a %> {a}', SAFE_DATA)).toBe('{0} %s ${a} <%= a %> {a}');
    expect(render('{{ b }}', { b: '{{ b }} \\{{ b }}' })).toBe('{{ b }} \\{{ b }}');
  });
});

describe('semantics', () => {
  it('escapes html once and leaves defaults alone', () => {
    expect(render('{{ v }}', { v: '<>&"\'' }, { escape: 'html' })).toBe('&lt;&gt;&amp;&quot;&#39;');
    expect(render('{{ v }}', { v: '&amp;' }, { escape: 'html' })).toBe('&amp;amp;');
    expect(render("{{ v | '<b>' }}", {}, { escape: 'html' })).toBe('<b>');
    expect(render('<i>{{ v }}</i>', { v: 1 }, { escape: 'html' })).toBe('<i>1</i>');
  });
  it('handles zero-padded and huge indices', () => {
    const data = { items: ['a', 'b'] };
    expect(render('{{ items[001] }}', data)).toBe('b');
    expect(render('{{ items[99999999999999999999999999999] }}', data)).toBe('');
    expect(render('{{ items[000000000000000000000000001] }}', data)).toBe('b');
  });
  it('passes Unicode, CR/LF and NUL through', () => {
    const fam = '\u{1F468}‍\u{1F469}‍\u{1F467}';
    const tpl = 'שלום {{ v }} \r\n é \u0000 {{ w }}‮';
    expect(render(tpl, { v: fam, w: 'a\u0000b' })).toBe(`שלום ${fam} \r\n é \u0000 a\u0000b‮`);
    expect(render('{{\r\n\t a \r\n}}', { a: 'ok' })).toBe('ok');
  });
  it('rejects unrenderable values', () => {
    for (const bad of [{}, [], 1n, Symbol('s'), () => 1, new Date(0), new Map()]) {
      expect(() => render('{{ v }}', { v: bad })).toThrow(TypeError);
    }
    expect(render('{{ v }}{{ w }}', { v: true, w: false })).toBe('truefalse');
    expect(render('{{ v | "d" }}', { v: undefined })).toBe('d');
  });
  it('distinguishes present null from missing', () => {
    expect(render('{{ n | "d" }}', SAFE_DATA)).toBe('');
    expect(render('{{ nope | "d" }}', SAFE_DATA)).toBe('d');
    expect(render('{{ n }}', SAFE_DATA, { strict: true })).toBe('');
    expect(render('{{ z }}{{ e }}', SAFE_DATA, { strict: true })).toBe('0');
    try {
      render('{{ a.b[5] }}', SAFE_DATA, { strict: true });
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(MissingValueError);
      expect((e as MissingValueError).path).toBe('a.b[5]');
      expect((e as Error).message).toBe('Missing value for "a.b[5]"');
      expect((e as Error).name).toBe('MissingValueError');
    }
  });
  it('compiled templates are reusable and do not mutate data', () => {
    const fn = compile('{{ a.b[0] }}-{{ b }}', { escape: 'html' });
    const data = { a: { b: ['1'] }, b: '<' };
    expect(fn(data)).toBe('1-&lt;');
    expect(fn(data)).toBe('1-&lt;');
    expect(data).toEqual({ a: { b: ['1'] }, b: '<' });
  });
});

describe('wrong types', () => {
  const asAny = compile as unknown as (t: unknown, o?: unknown) => unknown;
  it('rejects bad templates', () => {
    for (const bad of [null, undefined, 1, 1.5, {}, ['x'], Symbol('s'), new String('x')]) {
      expect(() => asAny(bad)).toThrow(TypeError);
    }
  });
  it('rejects bad data', () => {
    for (const bad of [null, undefined, 1, 'x', true, 0.5]) {
      expect(() => render('{{ a }}', bad as never)).toThrow(TypeError);
    }
  });
  it('rejects bad options', () => {
    for (const bad of [null, 0, 'x', true]) expect(() => asAny('x', bad)).toThrow(TypeError);
    for (const bad of [null, 0, 1, 'yes', []]) {
      expect(() => asAny('x', { strict: bad })).toThrow(TypeError);
    }
    for (const bad of [null, 1, ['html'], {}]) {
      expect(() => asAny('x', { escape: bad })).toThrow(TypeError);
    }
    for (const bad of ['HTML', '', 'html ', 'none\u0000']) {
      expect(() => asAny('x', { escape: bad })).toThrow(RangeError);
    }
    expect(asAny('x', { strict: undefined, escape: undefined })).toBeTypeOf('function');
  });
});

describe('README examples', () => {
  it('run exactly as written', () => {
    expect(render('Hello {{ user.name }}!', { user: { name: 'Ada' } })).toBe('Hello Ada!');
    expect(render('{{ name | "Guest" }}', {})).toBe('Guest');
    expect(render('First: {{ items[0] }}', { items: ['a', 'b'] })).toBe('First: a');
    expect(render('Use \\{{ name }} for names', { name: 'x' })).toBe('Use {{ name }} for names');
    expect(render('<p>{{ text }}</p>', { text: '<b>&</b>' }, { escape: 'html' })).toBe(
      '<p>&lt;b&gt;&amp;&lt;/b&gt;</p>',
    );
    const greet = compile('Hi {{ name }}', { strict: true });
    expect(greet({ name: 'Ann' })).toBe('Hi Ann');
    expect(() => greet({})).toThrow(MissingValueError);
    expect(render('{{ n }} {{ t }} {{ z }}', { n: 1e21, t: true, z: null })).toBe('1e+21 true ');
  });
});

describe('hostile and huge inputs', () => {
  it('renders large templates in linear time', () => {
    const t = Date.now();
    expect(render('x'.repeat(2_000_000), {})).toBe('x'.repeat(2_000_000));
    expect(render('{{ a }}'.repeat(50_000), { a: 'ab' })).toBe('ab'.repeat(50_000));
    const deep = Array(50_000).fill('a').join('.');
    expect(render(`{{ ${deep} }}`, { a: 'x' })).toBe('');
    let nested: Data = { a: 'leaf' };
    for (let i = 0; i < 2000; i++) nested = { a: nested };
    expect(render(`{{ ${Array(2001).fill('a').join('.')} }}`, nested)).toBe('leaf');
    expect(Date.now() - t).toBeLessThan(30_000);
  });
  const hostile: Array<[string, string]> = [
    ['unclosed with 1M spaces', `{{${' '.repeat(1_000_000)}`],
    ['unterminated string', `{{ a | '${'x'.repeat(1_000_000)}`],
    ['many dots', `{{ a${'.'.repeat(500_000)}`],
    ['huge index', `{{ a[${'1'.repeat(1_000_000)} }}`],
    ['escaped braces then unclosed', `${'\\{{'.repeat(200_000)}{{`],
    ['200k open braces', '{{'.repeat(200_000)],
  ];
  for (const [name, template] of hostile) {
    it(`fails fast: ${name}`, () => {
      const t = Date.now();
      expect(() => compile(template)).toThrow(SyntaxError);
      expect(Date.now() - t).toBeLessThan(20_000);
    });
  }
  it('compiles 100k tags quickly', () => {
    const t = Date.now();
    expect(compile('{{a}}'.repeat(100_000))({ a: '1' })).toBe('1'.repeat(100_000));
    expect(Date.now() - t).toBeLessThan(30_000);
  });
});
