// Spec (same vectors as packages/py/mask-sensitive/tests/test_mask_sensitive.py):
//   maskText(text, { types?, maskChar='*', keepLast=4 }): string
//   maskEmail(email, maskChar='*'): string
//   maskCard(number, keepLast=4, maskChar='*'): string
//   maskString(value, { keepStart=0, keepEnd=0, maskChar='*' }): string
// types: 'email' | 'card' | 'phone' | 'ipv4' | 'jwt' | 'token' (default all).
// Errors: TypeError for non-string input or wrong option types; RangeError for unknown type
// names, a maskChar that is not one character, or a count that is not an integer in
// [0, 2**53 - 1]. Overlaps: earlier match wins, then longer. Linear time on hostile input.
import { describe, expect, it } from 'vitest';
import { maskCard, maskEmail, maskString, maskText } from '../src/index';

const star = (n: number): string => '*'.repeat(n);
const JWT = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.abc123';
const JWT_MASKED = `eyJ${star(17)}.${star(15)}.${star(6)}`;

const textVectors: Array<[string, string]> = [
  ['', ''],
  ['nothing to see here', 'nothing to see here'],
  ['Contact john@example.com now', 'Contact j***@example.com now'],
  ['a.b+c@sub.example.co.uk.', 'a****@sub.example.co.uk.'],
  ['j@x.com', '*@x.com'],
  ['a@b.c, d@e.f', '*@b.c, *@e.f'],
  ['+14155552671@example.com', `+${star(11)}@example.com`],
  ['Card 4242 4242 4242 4242 ok', 'Card **** **** **** 4242 ok'],
  ['Card 4242-4242-4242-4242', 'Card ****-****-****-4242'],
  ['Card 4242424242424242', `Card ${star(12)}4242`],
  ['Amex 3782 822463 10005', 'Amex **** ****** *0005'],
  ['n 4000000000000000006', `n ${star(15)}0006`],
  ['n 4000000000006', `n ${star(9)}0006`],
  ['n 4-0-0-0-0-0-0-0-0-0-0-0-0-0-0-0-0-0-6', 'n *-*-*-*-*-*-*-*-*-*-*-*-*-*-*-0-0-0-6'],
  ['order 12345 4242 4242 4242 4242', 'order 12345 **** **** **** 4242'],
  ['4242 4242 4242 4242 4111 1111 1111 1111', '**** **** **** 4242 **** **** **** 1111'],
  ['n 1234 5678 9012 3456 7890 1234 5678', 'n 1234 5678 9012 3456 7890 1234 5678'],
  ['ref 4242-4242-4242-4242-99', 'ref ****-****-****-4242-99'],
  ['id 4242424242424242424242', 'id 4242424242424242424242'],
  ['415-555-2671 4111-1111-1111-1111', '***-***-**** ****-****-****-1111'],
  ['from 10.0.0.18 4242 4242 4242 4242', 'from 10.0.*.** **** **** **** 4242'],
  ['(415) 555-2671 192.168.1.1', '(***) ***-***1 192.168.*.*'],
  ['4242 4242 4242 4242-jane@example.com', '**** **** **** 4********@example.com'],
  ['order 10009 4242 4242 4242 4242', 'order ***** **** **** **** 4242'],
  ['(415) 555-2671 415-555-2672', '(***) ***-2671 ***-***-2672'],
  ['+1 415 555 2671 415 555 2672', '+* *** *** ***1 *** *** 2672'],
  ["o'brien@example.com", 'o******@example.com'],
  ['eyJhbGciOiJub25lIn0.eyJzdWIiOiJhZGEifQ.', 'eyJ****************.******************.'],
  ['4242.4242.4242.4242', '****.****.****.4242'],
  ['4242  4242 4242 4242', '****  **** **** 4242'],
  ['1.2.3.4 4242 4242 4242 4242 ok', '1.2.*.* **** **** **** 4242 ok'],
  ['call 415.555.2671', 'call ***.***.2671'],
  ['call 1-415-555-2671', 'call *-***-***-2671'],
  ['ghs_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', 'ghs_************************************'],
  ['ghu_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', 'ghu_************************************'],
  ['ghr_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', 'ghr_************************************'],
  ['BEARER abcdefghijkl', 'BEARER ************'],
  ['user@münchen.de', 'u***@münchen.de'],
  ['jane@例え.jp', 'j***@例え.jp'],
  ['user@exa mple.de', 'user@exa mple.de'],
  ['a@😀.com', 'a@😀.com'],
  ['Bad 4242 4242 4242 4243', 'Bad 4242 4242 4242 4243'],
  ['Too short 4242 4242', 'Too short 4242 4242'],
  ['call +14155552671 please', 'call +*******2671 please'],
  ['call +1 (415) 555-2671.', 'call +* (***) ***-2671.'],
  ['call +1(415)555-2671', 'call +*(***)***-2671'],
  ['call (415) 555-2671', 'call (***) ***-2671'],
  ['call 415-555-2671', 'call ***-***-2671'],
  ['call 415 555 2671', 'call *** *** 2671'],
  ['+44 20 7946 0958', '+** ** **** 0958'],
  ['date 2024-01-15 10:30', 'date 2024-01-15 10:30'],
  ['order 12345 qty 7', 'order 12345 qty 7'],
  ['ip 192.168.1.25 ok', 'ip 192.168.*.** ok'],
  ['ip 10.0.0.1', 'ip 10.0.*.*'],
  ['version 1.2.3.4.5', 'version 1.2.3.4.5'],
  ['bad 256.1.1.1 and 01.2.3.4', 'bad 256.1.1.1 and 01.2.3.4'],
  [`token ${JWT} end`, `token ${JWT_MASKED} end`],
  ['eyJ.eyJ.eyJ', 'eyJ.eyJ.eyJ'],
  ['key sk_live_abcdefgh12345678', `key sk_live_${star(16)}`],
  ['key sk_test_abcdefgh', `key sk_test_${star(8)}`],
  ['sk_live_short', 'sk_live_short'],
  [`ghp_${'a'.repeat(36)}`, `ghp_${star(36)}`],
  [`gho_${'b'.repeat(36)}!`, `gho_${star(36)}!`],
  ['github_pat_11ABCDEFG_xyz', `github_pat_${star(13)}`],
  ['xoxb-123-456-abcdef and xoxp-1234-abcd', `xoxb-${star(14)} and xoxp-${star(9)}`],
  ['id AKIAIOSFODNN7EXAMPLE.', `id AKIA${star(16)}.`],
  ['AKIAIOSFODNN7EXAMPLE1 AKIAshort', 'AKIAIOSFODNN7EXAMPLE1 AKIAshort'],
  ['Authorization: Bearer abc.def-123_xyz.', `Authorization: Bearer ${star(15)}.`],
  ['Bearer short', 'Bearer short'],
  [`Bearer ${JWT}`, `Bearer ${star(JWT.length)}`],
  ['bearer abcdefghijkl', 'bearer ************'],
  ['café 日本 john@example.com 🎉', 'café 日本 j***@example.com 🎉'],
];

describe('maskText', () => {
  it.each(textVectors)('%j -> %j', (input, expected) => {
    expect(maskText(input)).toBe(expected);
  });

  it('keepLast 0 leaks no card digits even next to other numbers', () => {
    expect(maskText('order 10009 4242 4242 4242 4242', { keepLast: 0 })).toBe(
      'order ***** **** **** **** ****',
    );
  });

  it('honours types', () => {
    const s = 'john@example.com ip 192.168.1.25 card 4242 4242 4242 4242';
    expect(maskText(s, { types: ['email'] })).toBe(
      'j***@example.com ip 192.168.1.25 card 4242 4242 4242 4242',
    );
    expect(maskText(s, { types: ['card', 'ipv4'] })).toBe(
      'john@example.com ip 192.168.*.** card **** **** **** 4242',
    );
    expect(maskText(s, { types: [] })).toBe(s);
    expect(maskText(s, { types: ['email', 'email'] })).toBe(maskText(s, { types: ['email'] }));
    expect(maskText(JWT, { types: ['jwt'] })).toBe(JWT_MASKED);
    expect(maskText(`Bearer ${JWT}`, { types: ['jwt'] })).toBe(`Bearer ${JWT_MASKED}`);
    expect(maskText(`Bearer ${JWT}`, { types: ['token', 'jwt'] })).toBe(
      `Bearer ${star(JWT.length)}`,
    );
    expect(maskText('+14155552671', { types: ['card'] })).toBe('+14155552671');
    expect(maskText('+14155552671', { types: ['phone'] })).toBe('+*******2671');
    expect(maskText('key sk_live_abcdefgh', { types: ['token'] })).toBe(`key sk_live_${star(8)}`);
  });

  it('honours maskChar and keepLast', () => {
    expect(maskText('john@example.com', { maskChar: '#' })).toBe('j###@example.com');
    expect(maskText('4242 4242 4242 4242', { keepLast: 0 })).toBe('**** **** **** ****');
    expect(maskText('4242 4242 4242 4242', { keepLast: 6 })).toBe('**** **** **42 4242');
    expect(maskText('4242 4242 4242 4242', { keepLast: 99 })).toBe('**** **** **** ****');
    expect(maskText('+14155552671', { keepLast: 2, maskChar: 'x' })).toBe('+xxxxxxxxx71');
    expect(maskText('192.168.1.25', { maskChar: '$' })).toBe('192.168.$.$$');
    expect(maskText(JWT, { maskChar: '$' })).toBe(
      `eyJ${'$'.repeat(17)}.${'$'.repeat(15)}.${'$'.repeat(6)}`,
    );
    expect(maskText('4242 4242 4242 4242', { maskChar: '😀' })).toBe(
      '😀😀😀😀 😀😀😀😀 😀😀😀😀 4242',
    );
    expect(maskText('x', { maskChar: undefined, keepLast: undefined, types: undefined })).toBe('x');
  });

  it('README example', () => {
    expect(maskText('Mail jane@example.com, card 4242 4242 4242 4242, from 10.1.2.3')).toBe(
      'Mail j***@example.com, card **** **** **** 4242, from 10.1.*.*',
    );
    expect(maskText('jane@example.com 10.1.2.3', { types: ['email'], maskChar: '#' })).toBe(
      'j###@example.com 10.1.2.3',
    );
    expect(maskText('Call +14155552671', { keepLast: 2 })).toBe('Call +*********71');
    expect(maskEmail('jane@example.com')).toBe('j***@example.com');
    expect(maskCard('4242 4242 4242 4242')).toBe('**** **** **** 4242');
    expect(maskString('secret-value', { keepStart: 2, keepEnd: 2 })).toBe('se********ue');
  });

  it('prefers the earlier, then the longer match, and never alters other text', () => {
    expect(maskText('a@b.c 4242 4242 4242 4242')).toBe('*@b.c **** **** **** 4242');
    const plain = 'Line one.\n\tTab, "quotes" (parens) [brackets] — dash ünïcode 日本語 🎉';
    expect(maskText(plain)).toBe(plain);
  });

  it('throws on invalid input', () => {
    for (const bad of [123, null, undefined, {}, ['a']]) {
      expect(() => maskText(bad as never)).toThrow(TypeError);
    }
    expect(() => maskText('x', { types: ['nope'] as never })).toThrow(RangeError);
    expect(() => maskText('x', { types: ['nope'] as never })).toThrow(/Unknown type: nope/);
    expect(() => maskText('x', { types: 'email' as never })).toThrow(TypeError);
    expect(() => maskText('x', { types: [1] as never })).toThrow(TypeError);
    expect(() => maskText('x', { types: null as never })).toThrow(TypeError);
    expect(() => maskText('x', null as never)).toThrow(TypeError);
    expect(() => maskText('x', [] as never)).toThrow(TypeError);
    expect(() => maskText('x', 'a' as never)).toThrow(TypeError);
    for (const c of ['', 'ab']) {
      expect(() => maskText('x', { maskChar: c })).toThrow(RangeError);
    }
    expect(() => maskText('x', { maskChar: 5 as never })).toThrow(TypeError);
    expect(() => maskText('x', { maskChar: null as never })).toThrow(TypeError);
    for (const n of [-1, 1.5, Number.NaN, 2 ** 53, Number.POSITIVE_INFINITY]) {
      expect(() => maskText('x', { keepLast: n })).toThrow(RangeError);
    }
    expect(() => maskText('x', { keepLast: '4' as never })).toThrow(TypeError);
    expect(() => maskText('x', { keepLast: null as never })).toThrow(TypeError);
    expect(maskText('4242 4242 4242 4242', { keepLast: 2 ** 53 - 1 })).toBe('**** **** **** ****');
  });
});

describe('maskEmail', () => {
  const vectors: Array<[string, string]> = [
    ['john@example.com', 'j***@example.com'],
    ['j@x.com', '*@x.com'],
    ['ab@x.com', 'a*@x.com'],
    ['a@b@c.com', 'a**@c.com'],
    ['nope', '****'],
    ['@x.com', '******'],
    ['', ''],
    ['émile@exämple.fr', 'é****@exämple.fr'],
    ['émile@x.fr', 'é****@x.fr'],
  ];
  it.each(vectors)('%j -> %j', (input, expected) => {
    expect(maskEmail(input)).toBe(expected);
  });
  it('supports maskChar and validates input', () => {
    expect(maskEmail('john@example.com', '#')).toBe('j###@example.com');
    expect(() => maskEmail(1 as never)).toThrow(TypeError);
    expect(() => maskEmail('a@b.c', 1 as never)).toThrow(TypeError);
    expect(() => maskEmail('a@b.c', 'ab')).toThrow(RangeError);
  });
});

describe('maskCard', () => {
  const vectors: Array<[string, number | undefined, string]> = [
    ['4242 4242 4242 4242', undefined, '**** **** **** 4242'],
    ['4242-4242-4242-4242', 4, '****-****-****-4242'],
    ['4242424242424242', 6, `${star(10)}424242`],
    ['4242 4242 4242 4242', 0, '**** **** **** ****'],
    ['4242', 4, '****'],
    ['4242', 10, '****'],
    ['abc', 4, 'abc'],
    ['', 4, ''],
    ['not 1234 card', 2, 'not **34 card'],
  ];
  it.each(vectors)('%j keepLast=%j -> %j', (input, keep, expected) => {
    expect(maskCard(input, keep)).toBe(expected);
  });
  it('supports maskChar and validates input', () => {
    expect(maskCard('4242 4242 4242 4242', 4, 'x')).toBe('xxxx xxxx xxxx 4242');
    expect(() => maskCard(4242 as never)).toThrow(TypeError);
    expect(() => maskCard('4242', -1)).toThrow(RangeError);
    expect(() => maskCard('4242', 1.5)).toThrow(RangeError);
    expect(() => maskCard('4242', '1' as never)).toThrow(TypeError);
    expect(() => maskCard('4242', 1, '')).toThrow(RangeError);
  });
});

describe('maskString', () => {
  it('keeps the requested ends', () => {
    expect(maskString('secret-value')).toBe(star(12));
    expect(maskString('secret-value', { keepStart: 2, keepEnd: 2 })).toBe('se********ue');
    expect(maskString('secret-value', { keepStart: 3 })).toBe(`sec${star(9)}`);
    expect(maskString('secret-value', { keepEnd: 3 })).toBe(`${star(9)}lue`);
    expect(maskString('abc', { keepStart: 2, keepEnd: 2 })).toBe('***');
    expect(maskString('abc', { keepStart: 3 })).toBe('***');
    expect(maskString('abc', { keepStart: 2, keepEnd: 1 })).toBe('***');
    expect(maskString('abcd', { keepStart: 1, keepEnd: 1, maskChar: '#' })).toBe('a##d');
    expect(maskString('')).toBe('');
    expect(maskString('abc', { keepStart: 2 ** 53 - 1, keepEnd: 2 ** 53 - 1 })).toBe('***');
  });
  it('counts code points and combining marks', () => {
    expect(maskString('😀😀😀', { keepEnd: 1 })).toBe('**😀');
    expect(maskString('éxyz', { keepStart: 1 })).toBe('é***');
    expect(maskString('xyzé', { keepEnd: 1 })).toBe('***é');
    expect(maskString('́a', { keepEnd: 1 })).toBe('*a');
    expect(maskString('日本語', { keepStart: 1 })).toBe('日**');
  });
  it('validates input', () => {
    expect(() => maskString(1 as never)).toThrow(TypeError);
    expect(() => maskString('a', null as never)).toThrow(TypeError);
    expect(() => maskString('a', { keepStart: '1' as never })).toThrow(TypeError);
    expect(() => maskString('a', { keepStart: -1 })).toThrow(RangeError);
    expect(() => maskString('a', { keepEnd: 1.5 })).toThrow(RangeError);
    expect(() => maskString('a', { keepEnd: 2 ** 53 })).toThrow(RangeError);
    expect(() => maskString('a', { maskChar: '' })).toThrow(RangeError);
    expect(() => maskString('a', { maskChar: 1 as never })).toThrow(TypeError);
  });
});

describe('hostile input (1 MB)', () => {
  const MB = 1_000_000;
  const cases: Array<[string, string]> = [
    ['digit run', '1'.repeat(MB)],
    ['spaced digits', '1 '.repeat(MB / 2)],
    ['dashed digits', '1-'.repeat(MB / 2)],
    ['at signs', '@'.repeat(MB)],
    ['a@ pairs', 'a@'.repeat(MB / 2)],
    ['letters', 'a'.repeat(MB)],
    ['long local part', `${'a.'.repeat(MB / 2 - 1)}a@`],
    ['long domain', `a@${'b'.repeat(MB)}`],
    ['dotted domain', `a@${'b.'.repeat(MB / 2)}`],
    ['eyJ dots', 'eyJ.'.repeat(MB / 4)],
    ['eyJ run', 'eyJ'.repeat(MB / 3)],
    ['eyJa dots', 'eyJa.'.repeat(MB / 5)],
    ['jwt no tail', `eyJ${'a'.repeat(MB)}.${'b'.repeat(10)}`],
    ['dots', '.'.repeat(MB)],
    ['ip dots', '1.'.repeat(MB / 2)],
    ['plus groups', '+1 '.repeat(MB / 3)],
    ['paren groups', '(1) '.repeat(MB / 4)],
    ['plus digits', `+${'1'.repeat(MB)}`],
    ['token prefix', 'ghp_'.repeat(MB / 4)],
    ['short tokens', 'sk_live_a '.repeat(MB / 10)],
    ['bearer', 'Bearer '.repeat(MB / 7)],
    ['bearer dots', `Bearer ${'.'.repeat(MB)}`],
    ['akia', 'AKIA'.repeat(MB / 4)],
    ['atext run', '!'.repeat(MB)],
    ['idn domain', `a@${'é'.repeat(MB / 2)}`],
    ['dotted digits', '123.'.repeat(MB / 4)],
    ['double spaces', '1  '.repeat(MB / 3)],
    ['phone chain', '(415) 555-2671 '.repeat(MB / 15)],
    ['lowercase bearer', 'bearer '.repeat(MB / 7)],
    ['unsigned jwts', 'eyJa.b.'.repeat(MB / 7)],
  ];
  it.each(cases)('%s', (_name, input) => {
    const t = Date.now();
    const out = maskText(input);
    expect(typeof out).toBe('string');
    expect(Date.now() - t).toBeLessThan(30_000);
  });
  it('masks a valid card inside a huge text', () => {
    const big = `${'x '.repeat(MB / 4)}4242 4242 4242 4242 ${'y '.repeat(MB / 4)}`;
    const out = maskText(big);
    expect(out.length).toBe(big.length);
    expect(out).toContain('**** **** **** 4242');
  });
});
