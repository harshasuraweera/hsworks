// Spec:
//   render(template: string, data: object, options?: { strict?: boolean; escape?: 'html' | 'none' }): string
//   compile(template: string, options?): (data: object) => string
//   class MissingValueError extends Error { path: string }
// Syntax: {{ a.b[0] | "default" }}, \{{ -> literal {{. Own properties only; arrays by index only.
// Values: string as-is, number via String(n), boolean true/false, null -> '', object/array -> TypeError.
// Errors: SyntaxError "<msg> at position N" (code points), TypeError, RangeError (bad escape), MissingValueError (strict).
// Same vectors as packages/py/template-mini/tests/test_template_mini.py.
import { describe, expect, it } from 'vitest';
import { MissingValueError, compile, render } from '../src/index';

type Data = Record<string, unknown>;
const vectors: Array<[string, Data, string]> = [
  ['Hello {{name}}!', { name: 'World' }, 'Hello World!'],
  ['{{ name }}', { name: 'x' }, 'x'],
  ['{{\t\n name \r\n}}', { name: 'x' }, 'x'],
  ['{{  user.address.city  }}', { user: { address: { city: 'Oslo' } } }, 'Oslo'],
  ['{{ items[0] }}-{{items[2]}}', { items: ['a', 'b', 'c'] }, 'a-c'],
  ['{{ a.b[1].c }}', { a: { b: [{ c: 1 }, { c: 2 }] } }, '2'],
  ['{{ m[1][0] }}', { m: [[1], [2, 3]] }, '2'],
  ['{{ name | "Guest" }}', {}, 'Guest'],
  ["{{ name | 'Guest' }}", {}, 'Guest'],
  ['{{ name | "Guest" }}', { name: 'Ann' }, 'Ann'],
  ['{{name|"a}}b"}}', {}, 'a}}b'],
  ['{{ name | "" }}', {}, ''],
  ['{{ a.b | "d" }}', { a: null }, 'd'],
  ['{{ name | "it\'s" }}', {}, "it's"],
  ['\\{{ name }}', { name: 'x' }, '{{ name }}'],
  ['a \\ b \\{{x}}', {}, 'a \\ b {{x}}'],
  ['\\\\{{ x }}', { x: '1' }, '\\{{ x }}'],
  ['}} {{ x }} }}', { x: '1' }, '}} 1 }}'],
  ['{ {{ x }} }', { x: '1' }, '{ 1 }'],
  ['{{ missing }}', {}, ''],
  ['{{ a.b.c }}', { a: { b: 5 } }, ''],
  ['{{ a }}', { a: null }, ''],
  ['{{ items[5] }}', { items: [1] }, ''],
  ['{{ items[99999999999999999999] }}', { items: [1] }, ''],
  ['{{ a[0] }}', { a: { 0: 'zero' } }, ''],
  ['', {}, ''],
  ['no tags', {}, 'no tags'],
  ['héllo {{ n }} 🎉', { n: '日本' }, 'héllo 日本 🎉'],
  ['{{ n }}', { n: 'á' }, 'á'],
  ['{{ x }}{{ x }}', { x: 'ab' }, 'abab'],
  ['{{ b1 }} {{ b2 }}', { b1: true, b2: false }, 'true false'],
  ['[{{ n }}]', { n: null }, '[]'],
  ['{{ constructor }}', {}, ''],
  ['{{ toString }}', {}, ''],
  ['{{ __proto__ }}', {}, ''],
  ['{{ hasOwnProperty }}', {}, ''],
  ['{{ a.constructor.name }}', { a: {} }, ''],
  ['{{ items.length }}', { items: [1, 2] }, ''],
  ['{{ s.length }}', { s: 'abc' }, ''],
  ['{{ s[0] }}', { s: 'abc' }, ''],
  ['{{ a.b }}', { a: [1] }, ''],
];

// Numbers: [value, expected]. Python uses the same floats.
const numbers: Array<[number, string]> = [
  [1, '1'],
  [-42, '-42'],
  [0, '0'],
  [-0, '0'],
  [1.5, '1.5'],
  [123.456, '123.456'],
  [0.1 + 0.2, '0.30000000000000004'],
  [1e21, '1e+21'],
  [1e20, '100000000000000000000'],
  [123456789012345680000, '123456789012345680000'],
  [1.2345e25, '1.2345e+25'],
  [1e-6, '0.000001'],
  [1e-7, '1e-7'],
  [1.5e-7, '1.5e-7'],
  [0.00001234, '0.00001234'],
  [5e-324, '5e-324'],
  [1.7976931348623157e308, '1.7976931348623157e+308'],
  [-1.5e300, '-1.5e+300'],
  [2 ** 53, '9007199254740992'],
  [Number.NaN, 'NaN'],
  [Number.POSITIVE_INFINITY, 'Infinity'],
  [Number.NEGATIVE_INFINITY, '-Infinity'],
];

const syntaxErrors: Array<[string, string]> = [
  ['{{ name', 'Unclosed tag at position 0'],
  ['ab {{', 'Unclosed tag at position 3'],
  ['{{ a }}{{ b', 'Unclosed tag at position 7'],
  ['{{ a.', 'Unclosed tag at position 0'],
  ['{{ a | "x', 'Unterminated string literal at position 7'],
  ['x{{ }}', 'Expected a name at position 4'],
  ['{{ a. }}', 'Expected a name at position 5'],
  ['{{ 1a }}', 'Expected a name at position 3'],
  ['{{ {{ x }} }}', 'Expected a name at position 3'],
  ['{{ a[ ]}}', 'Expected an index at position 5'],
  ['{{ a[-1] }}', 'Expected an index at position 5'],
  ['{{ a[0 }}', 'Expected "]" at position 6'],
  ['{{ a | b }}', 'Expected a quoted default string at position 7'],
  ['{{ a | }}', 'Expected a quoted default string at position 7'],
  ['{{ a b }}', 'Unexpected character in tag at position 5'],
  ['{{ a-b }}', 'Unexpected character in tag at position 4'],
  ['{{ a }', 'Unexpected character in tag at position 5'],
  ['{{ a | "x" "y" }}', 'Unexpected character in tag at position 11'],
  ['{{ a | "x" | "y" }}', 'Unexpected character in tag at position 11'],
  ['{{ a + b }}', 'Unexpected character in tag at position 5'],
  ['{{ a(1) }}', 'Unexpected character in tag at position 4'],
  ['{{ a.b c }}', 'Unexpected character in tag at position 7'],
  ['{{ .a }}', 'Expected a name at position 3'],
  ['{{ [0] }}', 'Expected a name at position 3'],
  ['{{ a | "x" }', 'Unexpected character in tag at position 11'],
  ['🎉{{ x y }}', 'Unexpected character in tag at position 6'],
  ['{{ é }}', 'Expected a name at position 3'],
];

describe('render vectors', () => {
  it.each(vectors)('%j with %j -> %j', (template, data, expected) => {
    expect(render(template, data)).toBe(expected);
  });

  it.each(vectors)('compile matches render for %j', (template, data, expected) => {
    expect(compile(template)(data)).toBe(expected);
  });
});

describe('number formatting', () => {
  it.each(numbers)('%s -> %j', (n, expected) => {
    expect(render('{{ n }}', { n })).toBe(expected);
  });
});

describe('syntax errors', () => {
  it.each(syntaxErrors)('%j', (template, message) => {
    expect(() => render(template, {})).toThrow(SyntaxError);
    expect(() => compile(template)).toThrow(message);
  });
});

describe('README examples', () => {
  it('renders the usage section', () => {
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

describe('escape', () => {
  const nasty = `<a href="x">Tom & 'Jerry'</a>`;
  it('escapes & < > " \' in values only', () => {
    expect(render('{{ x }}', { x: nasty }, { escape: 'html' })).toBe(
      '&lt;a href=&quot;x&quot;&gt;Tom &amp; &#39;Jerry&#39;&lt;/a&gt;',
    );
    expect(render('<i>{{ y | "<d>" }}</i>', {}, { escape: 'html' })).toBe('<i><d></i>');
    expect(render('{{ x }}', { x: nasty }, { escape: 'none' })).toBe(nasty);
    expect(render('{{ x }}', { x: nasty })).toBe(nasty);
  });
  it('does not double-escape and escapes formatted numbers safely', () => {
    expect(render('{{ x }}', { x: '&amp;' }, { escape: 'html' })).toBe('&amp;amp;');
    expect(render('{{ x }}', { x: 1.5 }, { escape: 'html' })).toBe('1.5');
  });
});

describe('strict mode', () => {
  it('throws MissingValueError naming the path', () => {
    let error: unknown;
    try {
      render('{{ a.b[0] }}', {}, { strict: true });
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(MissingValueError);
    expect(error).toBeInstanceOf(Error);
    expect((error as MissingValueError).path).toBe('a.b[0]');
    expect((error as MissingValueError).name).toBe('MissingValueError');
    expect((error as MissingValueError).message).toBe('Missing value for "a.b[0]"');
  });
  it('allows defaults and null, rejects prototype names', () => {
    expect(render('{{ a | "d" }}{{ n }}', { n: null }, { strict: true })).toBe('d');
    expect(() => render('{{ constructor }}', {}, { strict: true })).toThrow(MissingValueError);
    expect(() => render('{{ s.length }}', { s: 'x' }, { strict: true })).toThrow(MissingValueError);
  });
  it('is off by default and with strict: false', () => {
    expect(render('{{ a }}', {}, { strict: false })).toBe('');
    expect(render('{{ a }}', {}, {})).toBe('');
  });
});

describe('own properties only', () => {
  it('ignores inherited properties', () => {
    const proto = { inherited: 'yes' };
    const obj = Object.create(proto) as Data;
    obj.own = 'ok';
    expect(render('{{ own }}{{ inherited }}', obj)).toBe('ok');
    expect(render('{{ o.inherited }}', { o: obj })).toBe('');
  });
  it('reads an own __proto__ key without touching prototypes', () => {
    const data = JSON.parse('{"__proto__": "own", "a": {"__proto__": {"x": 1}}}') as Data;
    expect(render('{{ __proto__ }}', data)).toBe('own');
    expect(render('{{ a.__proto__.x }}', data)).toBe('1');
    expect(({} as Data).x).toBeUndefined();
  });
  it('works with null-prototype objects', () => {
    const obj = Object.create(null) as Data;
    obj.k = 'v';
    expect(render('{{ k }}', obj)).toBe('v');
  });
  it('treats an own undefined value as missing', () => {
    expect(render('{{ a | "d" }}', { a: undefined })).toBe('d');
  });
  it('accepts arrays as data without reading keys', () => {
    expect(render('{{ length }}', [1, 2] as unknown as Data)).toBe('');
  });
});

describe('invalid values and arguments', () => {
  it.each([
    ['object', { o: {} }],
    ['array', { o: [1] }],
    ['function', { o: () => 1 }],
    ['symbol', { o: Symbol('s') }],
    ['bigint', { o: BigInt(1) }],
    ['date', { o: new Date(0) }],
  ])('rejects %s values', (_name, data) => {
    expect(() => render('{{ o }}', data)).toThrow(TypeError);
  });
  it('rejects bad arguments', () => {
    expect(() => render(1 as unknown as string, {})).toThrow(TypeError);
    expect(() => compile(null as unknown as string)).toThrow(TypeError);
    expect(() => render('x', null as unknown as object)).toThrow(TypeError);
    expect(() => render('x', 'str' as unknown as object)).toThrow(TypeError);
    expect(() => render('x', {}, null as unknown as object)).toThrow(TypeError);
    expect(() => render('x', {}, 'html' as unknown as object)).toThrow(TypeError);
    expect(() => render('x', {}, { strict: 1 as unknown as boolean })).toThrow(TypeError);
    expect(() => render('x', {}, { strict: null as unknown as boolean })).toThrow(TypeError);
    expect(() => render('x', {}, { escape: 1 as unknown as 'html' })).toThrow(TypeError);
    expect(() => render('x', {}, { escape: null as unknown as 'html' })).toThrow(TypeError);
    expect(() => render('x', {}, { escape: 'xml' as unknown as 'html' })).toThrow(RangeError);
    expect(() => render('x', {}, { escape: '' as unknown as 'html' })).toThrow(RangeError);
  });
  it('treats undefined options as not provided', () => {
    expect(render('x', {}, { strict: undefined, escape: undefined })).toBe('x');
  });
});

describe('compile', () => {
  it('returns a reusable function', () => {
    const fn = compile('{{ a }}-{{ b | "z" }}');
    expect(fn({ a: 1 })).toBe('1-z');
    expect(fn({ a: 2, b: 'y' })).toBe('2-y');
    expect(() => fn(null as unknown as object)).toThrow(TypeError);
  });
});

describe('hostile input (linear time)', () => {
  const N = 200_000;
  const timed = (fn: () => void): void => {
    const t0 = Date.now();
    try {
      fn();
    } catch {
      // errors are fine; only time matters
    }
    expect(Date.now() - t0).toBeLessThan(3000);
  };
  it('handles huge texts and tag floods', () => {
    expect(render('{{ x }}'.repeat(N / 7), { x: 'a' })).toBe('a'.repeat(N / 7));
    expect(render('\\{{'.repeat(N / 3), {})).toBe('{{'.repeat(N / 3));
    expect(render('a{'.repeat(N), {})).toBe('a{'.repeat(N));
    expect(render('x'.repeat(N), {})).toHaveLength(N);
  });
  it('fails fast on unclosed and malformed input', () => {
    timed(() => render(`{{ a | "${'x'.repeat(N)}`, {}));
    timed(() => render(`{{${' '.repeat(N)}`, {}));
    timed(() => render('{{ x'.repeat(N / 4), {}));
    timed(() => render('{{{{'.repeat(N / 4), {}));
    timed(() => render(`{{ a${'.b'.repeat(N / 2)}`, {}));
    timed(() => render(`{{ a[${'1'.repeat(N)}`, {}));
    expect(() => render(`{{ a | "${'x'.repeat(N)}`, {})).toThrow(/Unterminated/);
  });
  it('handles long paths and defaults', () => {
    const path = `a${'.b'.repeat(N / 2)}`;
    expect(render(`{{ ${path} }}`, { a: {} })).toBe('');
    expect(render(`{{ x | "${'d'.repeat(N)}" }}`, {})).toHaveLength(N);
    expect(render(`{{ a[${'9'.repeat(N)}] }}`, { a: [1] })).toBe('');
  });
});
