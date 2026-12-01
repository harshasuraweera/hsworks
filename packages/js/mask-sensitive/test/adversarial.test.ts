// Adversarial tests: parity vectors, privacy leaks, Unicode, hostile input and wrong types.
// Vectors and the fuzz hash are shared with packages/py/mask-sensitive/tests/test_adversarial.py.
// Expected values were reviewed by hand; both suites must produce the same strings.
import { describe, expect, it } from 'vitest';
import { maskCard, maskEmail, maskString, maskText } from '../src/index';
import type { MaskTextOptions } from '../src/index';

const TEXT_VECTORS: Array<[string, MaskTextOptions, string]> = [
  [
    'Mail jane@example.com, card 4242 4242 4242 4242, from 10.1.2.3',
    {},
    'Mail j***@example.com, card **** **** **** 4242, from 10.1.*.*',
  ],
  ['jane@example.com 10.1.2.3', { types: ['email'], maskChar: '#' }, 'j###@example.com 10.1.2.3'],
  ['Call +14155552671', { keepLast: 2 }, 'Call +*********71'],
  ['', {}, ''],
  [' \n\t', {}, ' \n\t'],
  [
    '2024-01-15 10:20:30 v1.2.3 price 1,234,567.89 call 555-1234',
    {},
    '2024-01-15 10:20:30 v1.2.3 price 1,234,567.89 call 555-1234',
  ],
  [
    'id f47ac10b-58cc-4372-a567-0e02b2c3d479 sha 4b825dc642cb6eb9a060e54bf8d69288fbee4904',
    {},
    'id f47ac10b-58cc-4372-a567-0e02b2c3d479 sha 4b825dc642cb6eb9a060e54bf8d69288fbee4904',
  ],
  ['4242424242424242', {}, '************4242'],
  ['4242-4242-4242-4242', {}, '****-****-****-4242'],
  ['4242 4242 4242 4242', { keepLast: 0 }, '**** **** **** ****'],
  [
    '378282246310005 6011111111111117 4222222222222',
    {},
    '***********0005 ************1117 *********2222',
  ],
  ['4242 4242 4242 4241', {}, '4242 4242 4242 4241'],
  ['x4242424242424242y card:4242424242424242.', {}, 'x************4242y card:************4242.'],
  ['order 12345 4242 4242 4242 4242', {}, 'order 12345 **** **** **** 4242'],
  ['4242 4242 4242 4242 4111 1111 1111 1111', {}, '**** **** **** 4242 **** **** **** 1111'],
  ['4242 4242 4242 4242 4242', {}, '**** **** **** **** 4242'],
  ['4242 4242 4242 4242', { keepLast: 100 }, '**** **** **** ****'],
  ['4242 4242 4242 4242', { keepLast: 9007199254740991 }, '**** **** **** ****'],
  [
    '+14155552671 (415) 555-2671 415-555-2671 415 555 2671',
    {},
    '+*******2671 (***) ***-2671 ***-***-2671 *** *** 2671',
  ],
  ['+44 20 7946 0958 +1 (415) 555-2671', {}, '+** ** **** 0958 +* (***) ***-2671'],
  ['+123456 +12345678901234567', {}, '+123456 +12345678901234567'],
  [
    '192.168.1.1 256.1.1.1 1.2.3 1.2.3.4.5 01.2.3.4 255.255.255.255 0.0.0.0',
    {},
    '192.168.*.* 256.1.1.1 1.2.3 1.2.3.4.5 01.2.3.* ***.***.***.*** 0.0.*.*',
  ],
  [
    'see eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJhZGEifQ.sig_nature-1 end',
    {},
    'see eyJ*****************.******************.************ end',
  ],
  ['eyJ eyJabc.def eyJabc..def.', {}, 'eyJ eyJabc.def eyJabc..def.'],
  [
    'sk_live_abcdefgh sk_live_abc ghp_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa AKIAIOSFODNN7EXAMPLE xAKIAIOSFODNN7EXAMPLEx',
    {},
    'sk_live_******** sk_live_abc ghp_************************************ AKIA**************** xAKIAIOSFODNN7EXAMPLEx',
  ],
  [
    'github_pat_11ABCDEFG0abcdefgh_xyz xoxb-1234567890-abcdef',
    {},
    'github_pat_********************** xoxb-*****************',
  ],
  [
    'Authorization: Bearer abcdefgh.ijkl... Bearer abc',
    {},
    'Authorization: Bearer *************... Bearer abc',
  ],
  [
    'Authorization: Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJhZGEifQ.sig_nature-1',
    {},
    'Authorization: Bearer ****************************************************',
  ],
  [
    'a@b.co first.last+tag@sub.example.co.uk @x.com a@b x@y.com@z.com JOHN@EXAMPLE.COM',
    {},
    '*@b.co f*************@sub.example.co.uk @x.com a@b *@y.com@z.com J***@EXAMPLE.COM',
  ],
  ['email: j@x.com.', { maskChar: '\u2022' }, 'email: \u2022@x.com.'],
  [
    '\ud83d\ude00 jane@example.com \ud83d\ude00',
    { maskChar: '\ud83d\ude00' },
    '\ud83d\ude00 j\ud83d\ude00\ud83d\ude00\ud83d\ude00@example.com \ud83d\ude00',
  ],
  [
    'e\u0301lise@example.com \u05e9 jane@example.com \u05dd',
    {},
    'e\u0301l***@example.com \u05e9 j***@example.com \u05dd',
  ],
  [
    '\u0664\u0662\u0664\u0662 \u0664\u0662\u0664\u0662 \u0664\u0662\u0664\u0662 \u0664\u0662\u0664\u0662',
    {},
    '\u0664\u0662\u0664\u0662 \u0664\u0662\u0664\u0662 \u0664\u0662\u0664\u0662 \u0664\u0662\u0664\u0662',
  ],
  [
    '\uff14\uff12\uff14\uff12 4242 4242 4242 4242',
    {},
    '\uff14\uff12\uff14\uff12 **** **** **** 4242',
  ],
  ['a@b.com\r\n4242 4242 4242 4242\r\n10.1.2.3', {}, '*@b.com\r\n**** **** **** 4242\r\n10.1.*.*'],
  [
    'jane@example.com 10.1.2.3 4242 4242 4242 4242',
    { types: ['ipv4'] },
    'jane@example.com 10.1.*.* 4242 4242 4242 4242',
  ],
  [
    'jane@example.com 10.1.2.3 4242 4242 4242 4242',
    { types: ['card', 'email'] },
    'j***@example.com 10.1.2.3 **** **** **** 4242',
  ],
  [
    'jane@example.com 10.1.2.3 4242 4242 4242 4242',
    { types: [] },
    'jane@example.com 10.1.2.3 4242 4242 4242 4242',
  ],
  [
    'Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJhZGEifQ.sig_nature-1 a@1.2.3.4.com',
    {},
    'Bearer **************************************************** *@1.2.*.*.com',
  ],
  ['415-555-2671 415-555-2672', {}, '***-***-2671 ***-***-2672'],
];
const STRING_VECTORS: Array<[string, number, number, string | null, string]> = [
  ['secret-value', 2, 2, null, 'se********ue'],
  ['', 0, 0, null, ''],
  ['a', 0, 0, null, '*'],
  ['ab', 1, 1, null, '**'],
  ['abc', 1, 1, null, 'a*c'],
  ['abc', 0, 0, '#', '###'],
  ['e\u0301xyz', 1, 0, null, 'e\u0301***'],
  ['e\u0301xyz', 0, 1, null, '***z'],
  ['\ud83d\ude00\ud83d\ude01\ud83d\ude02', 1, 1, null, '\ud83d\ude00*\ud83d\ude02'],
  ['\ud83d\udc68\u200d\ud83d\udc69\u200d\ud83d\udc67', 0, 0, null, '*****'],
  ['\ud83d\udc68\u200d\ud83d\udc69\u200d\ud83d\udc67x', 0, 1, null, '*****x'],
  ['\u05e9\u05dc\u05d5\u05dd', 1, 1, null, '\u05e9**\u05dd'],
  ['abc', 9007199254740991, 0, null, '***'],
  ['abc', 9007199254740991, 9007199254740991, null, '***'],
  ['\u0301abc', 1, 0, null, '\u0301***'],
  ['a\ufe0fb\u20ddc', 1, 1, null, 'a\ufe0f*c'],
  ['abc', 0, 0, '\u2022', '\u2022\u2022\u2022'],
];
const EMAIL_VECTORS: Array<[string, string | null, string]> = [
  ['jane@example.com', null, 'j***@example.com'],
  ['a@b.com', null, '*@b.com'],
  ['@x.com', null, '******'],
  ['nope', null, '****'],
  ['a@@b.com', null, 'a*@b.com'],
  ['j@x.com', '#', '#@x.com'],
  ['e\u0301lise@x.com', null, 'e\u0301****@x.com'],
  ['\ud83d\ude00smile@x.com', null, '\ud83d\ude00*****@x.com'],
  ['', null, ''],
];
const CARD_VECTORS: Array<[string, number | null, string | null, string]> = [
  ['4242 4242 4242 4242', null, null, '**** **** **** 4242'],
  ['4242-4242-4242-4242', 6, null, '****-****-**42-4242'],
  ['4242', 4, null, '****'],
  ['4242', 3, null, '*242'],
  ['', 4, null, ''],
  ['abc 12 def', 1, '#', 'abc #2 def'],
  ['4242 4242', 0, null, '**** ****'],
  ['\u0664\u0662 12', 1, null, '\u0664\u0662 *2'],
  ['1234', 9007199254740991, null, '****'],
];

const FRAGS = [
  '4242 4242 4242 4242',
  '4111-1111-1111-1111',
  '378282246310005',
  '+14155552671',
  '(415) 555-2671',
  '415-555-2671',
  'jane@example.com',
  "o'b@x.com",
  '10.1.2.3',
  '192.168.1.1',
  'sk_live_abcdefgh1234',
  'ghp_abcdefghijklmnopqrstuvwxyz0123456789',
  'AKIAIOSFODNN7EXAMPLE',
  'Bearer abcdefgh.ijkl',
  'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJhZGEifQ.sigx',
  'order',
  '12345',
  'x',
  '\u{1F600}',
  'é',
  '\r\n',
  'a',
  '-',
  '1',
  ' ',
  '2024-01-15',
  '‮',
  '́',
];
const SEPS = ['', '', ' ', ' ', '-', ', ', '\n', ':', '/'];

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

function hash(s: string): number {
  let h = 7;
  for (const ch of s) h = (h * 31 + (ch.codePointAt(0) as number)) % 4294967296;
  return h;
}

function fuzzText(r: Rng): string {
  const sep = SEPS[r.below(SEPS.length)] as string;
  const n = 1 + r.below(7);
  const parts: string[] = [];
  for (let i = 0; i < n; i++) parts.push(FRAGS[r.below(FRAGS.length)] as string);
  return parts.join(sep);
}

function fuzzHash(seed: number, cases: number): number {
  const r = new Rng(seed);
  let h = 0;
  for (let i = 0; i < cases; i++) {
    const t = fuzzText(r);
    const outs = [
      maskText(t),
      maskText(t, { keepLast: 0, maskChar: '#' }),
      maskText(t, { types: ['card', 'phone'] }),
    ];
    h = (h * 31 + hash(outs.join('\u0002'))) % 4294967296;
  }
  return h;
}

const hasDigit = (s: string): boolean => /[0-9]/.test(s);
const digitsOutside = (text: string, out: string, sensitive: string): boolean =>
  hasDigit(out.replace(text.replace(sensitive, ''), ''));

describe('parity vectors', () => {
  it('lists are non-empty', () => {
    expect(TEXT_VECTORS.length).toBeGreaterThan(35);
    expect(STRING_VECTORS.length).toBeGreaterThan(15);
    expect(EMAIL_VECTORS.length).toBeGreaterThan(8);
    expect(CARD_VECTORS.length).toBeGreaterThan(8);
  });
  TEXT_VECTORS.forEach(([text, opts, expected], idx) => {
    it(`text vector ${idx}`, () => {
      expect(maskText(text, opts)).toBe(expected);
    });
  });
  STRING_VECTORS.forEach(([value, keepStart, keepEnd, ch, expected], idx) => {
    it(`string vector ${idx}`, () => {
      expect(maskString(value, { keepStart, keepEnd, maskChar: ch ?? undefined })).toBe(expected);
    });
  });
  EMAIL_VECTORS.forEach(([email, ch, expected], idx) => {
    it(`email vector ${idx}`, () => {
      expect(maskEmail(email, ch ?? undefined)).toBe(expected);
    });
  });
  CARD_VECTORS.forEach(([number, keep, ch, expected], idx) => {
    it(`card vector ${idx}`, () => {
      expect(maskCard(number, keep ?? undefined, ch ?? undefined)).toBe(expected);
    });
  });
  it('fuzz with a fixed seed matches Python', () => {
    expect(fuzzHash(2024, 600)).toBe(2942110595);
  });
  it('fuzz output keeps its structure', () => {
    const r = new Rng(11);
    for (let i = 0; i < 500; i++) {
      const t = fuzzText(r);
      const out = maskText(t, { maskChar: '#' });
      const a = Array.from(t);
      const b = Array.from(out);
      expect(b.length).toBe(a.length);
      a.forEach((c, k) => {
        expect(c === b[k] || b[k] === '#').toBe(true);
      });
    }
  });
});

describe('no leaks for well-formed values', () => {
  const cards = [
    '4242424242424242',
    '4242 4242 4242 4242',
    '4242-4242-4242-4242',
    '378282246310005',
    '3782 822463 10005',
    '6011111111111117',
    '4222222222222',
    '4000056655665556',
    '5555555555554444',
    '2223003122003222',
    '4111111111111111',
  ];
  for (const card of cards) {
    it(`card ${card} leaves no digits with keepLast 0`, () => {
      for (const text of [card, `pay ${card} now`, `[${card}]`, `x:${card}.`, `${card}\n`]) {
        const out = maskText(text, { keepLast: 0 });
        expect(digitsOutside(text, out, card)).toBe(false);
      }
    });
  }
  it('keepLast never reveals more digits than requested', () => {
    for (const keep of [0, 1, 4, 6, 100]) {
      const out = maskText('card 4242 4242 4242 4242 end', { keepLast: keep });
      const visible = Array.from(out.slice(5, 24)).filter((c) => /[0-9]/.test(c));
      expect(visible.length).toBe(keep < 16 ? keep : 0);
    }
  });
  for (const phone of [
    '+14155552671',
    '(415) 555-2671',
    '415-555-2671',
    '415 555 2671',
    '+44 20 7946 0958',
  ]) {
    it(`phone ${phone} leaves no digits with keepLast 0`, () => {
      for (const text of [phone, `call ${phone} now`, `(${phone})`, `tel:${phone}`]) {
        const out = maskText(text, { keepLast: 0 });
        expect(digitsOutside(text, out, phone)).toBe(false);
      }
    });
  }
  it('leaves non-sensitive text untouched', () => {
    for (const text of [
      '2024-01-15T10:20:30Z',
      'version 1.2.3 build 4567',
      '1,234,567.89 USD',
      'call 555-1234',
      'id f47ac10b-58cc-4372-a567-0e02b2c3d479',
      'x'.repeat(100),
      'é‍\u{1F468}‍\u{1F469}',
      '٤٢٤٢ ٤٢٤٢ ٤٢٤٢ ٤٢',
      'user at example dot com',
    ]) {
      expect(maskText(text)).toBe(text);
    }
    // Intentional over-masking, documented in the README.
    expect(maskText('Bearer authentication')).toBe(`Bearer ${'*'.repeat(14)}`);
  });
});

describe('privacy leak regressions', () => {
  it('masks a card that follows a phone number', () => {
    expect(maskText('415-555-2671 4111-1111-1111-1111')).not.toContain('4111-1111-1111-1111');
  });
  it('masks a card that follows an IPv4 address', () => {
    expect(maskText('from 10.0.0.18 4242 4242 4242 4242')).not.toContain('4242 4242 4242 4242');
  });
  it('masks an IPv4 address that follows a phone number', () => {
    expect(maskText('(415) 555-2671 192.168.1.1')).not.toContain('192.168.1.1');
  });
  it('masks an email that follows a card and a dash', () => {
    expect(maskText('4242 4242 4242 4242-jane@example.com')).not.toContain('jane@example.com');
  });
  it('does not leak extra digits when a Luhn-passing prefix shifts the card window', () => {
    expect(maskText('order 10009 4242 4242 4242 4242')).not.toContain('4242 4242');
  });
  it('masks two adjacent phone numbers', () => {
    const out = maskText('(415) 555-2671 415-555-2672');
    expect(out).not.toContain('555-2671');
    expect(out).not.toContain('555-2672');
  });
  it('masks two adjacent plus-prefixed phone numbers', () => {
    expect(maskText('+1 415 555 2671 415 555 2672')).not.toContain('555 2671');
  });
  it('masks the whole local part when it contains an apostrophe', () => {
    expect(maskText("o'brien@example.com")).toBe('o******@example.com');
  });
  it('masks an unsigned JWT', () => {
    expect(maskText('eyJhbGciOiJub25lIn0.eyJzdWIiOiJhZGEifQ.')).not.toContain('eyJzdWIiOiJhZGEifQ');
  });
  it('masks a dot-separated card number', () => {
    expect(maskText('4242.4242.4242.4242')).not.toContain('4242.4242.4242');
  });
  it('masks a card with double-space separators', () => {
    expect(maskText('4242  4242 4242 4242')).not.toContain('4242  4242');
  });
  it('masks a dot-separated phone number', () => {
    expect(maskText('call 415.555.2671')).not.toContain('415.555');
  });
  it('masks a US phone number with a leading 1-', () => {
    expect(maskText('call 1-415-555-2671')).not.toContain('415-555');
  });
  it('masks ghs_, ghu_ and ghr_ tokens', () => {
    for (const prefix of ['ghs_', 'ghu_', 'ghr_']) {
      const token = `${prefix}abcdefghijklmnopqrstuvwxyz0123456789`;
      expect(maskText(token)).not.toContain(token);
    }
  });
  it('masks a lowercase bearer token', () => {
    expect(maskText('authorization: bearer abcdefghijkl')).not.toContain('abcdefghijkl');
  });
  it('masks an email with a non-ASCII domain', () => {
    expect(maskText('user@münchen.de')).not.toContain('user@');
  });
});

describe('README examples', () => {
  it('run exactly as written', () => {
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
    expect(maskText('order 12345 4242 4242 4242 4242')).toBe('order 12345 **** **** **** 4242');
  });
});

describe('wrong types', () => {
  const text = maskText as unknown as (t: unknown, o?: unknown) => string;
  const email = maskEmail as unknown as (e: unknown, c?: unknown) => string;
  const card = maskCard as unknown as (n: unknown, k?: unknown, c?: unknown) => string;
  const str = maskString as unknown as (v: unknown, o?: unknown) => string;
  it('rejects non-string text', () => {
    for (const bad of [null, undefined, 1, 1.5, ['a'], {}, Symbol('s'), new String('a')]) {
      expect(() => text(bad)).toThrow(TypeError);
      expect(() => email(bad)).toThrow(TypeError);
      expect(() => card(bad)).toThrow(TypeError);
      expect(() => str(bad)).toThrow(TypeError);
    }
  });
  it('rejects bad options objects', () => {
    for (const bad of [null, 1, 'x', true, []]) {
      expect(() => text('x', bad)).toThrow(TypeError);
      expect(() => str('x', bad)).toThrow(TypeError);
    }
  });
  it('rejects wrong count types', () => {
    for (const bad of [null, true, '4', [4], 4n, {}]) {
      expect(() => text('x', { keepLast: bad })).toThrow(TypeError);
      expect(() => card('1234', bad)).toThrow(TypeError);
      expect(() => str('x', { keepStart: bad })).toThrow(TypeError);
      expect(() => str('x', { keepEnd: bad })).toThrow(TypeError);
    }
  });
  it('rejects bad count values', () => {
    for (const bad of [-1, 1.5, 2 ** 53, 1e300, Number.NaN, Number.POSITIVE_INFINITY, -0.5]) {
      expect(() => text('x', { keepLast: bad })).toThrow(RangeError);
      expect(() => card('1234', bad)).toThrow(RangeError);
      expect(() => str('x', { keepStart: bad })).toThrow(RangeError);
      expect(() => str('x', { keepEnd: bad })).toThrow(RangeError);
    }
  });
  it('accepts count boundaries', () => {
    expect(maskText('1234 5678 9012 3452', { keepLast: 0 })).toBe('**** **** **** ****');
    expect(maskText('x', { keepLast: Number.MAX_SAFE_INTEGER })).toBe('x');
    expect(maskCard('1234', Number.MAX_SAFE_INTEGER)).toBe('****');
    expect(maskCard('1234', -0)).toBe('****');
    expect(
      maskString('abc', { keepStart: Number.MAX_SAFE_INTEGER, keepEnd: Number.MAX_SAFE_INTEGER }),
    ).toBe('***');
    expect(
      maskText('a@b.com', { keepLast: undefined, maskChar: undefined, types: undefined }),
    ).toBe('*@b.com');
  });
  it('rejects bad mask characters', () => {
    for (const bad of [null, 1, ['*'], {}]) {
      expect(() => text('x', { maskChar: bad })).toThrow(TypeError);
      expect(() => email('a@b.com', bad)).toThrow(TypeError);
      expect(() => card('1234', 4, bad)).toThrow(TypeError);
      expect(() => str('x', { maskChar: bad })).toThrow(TypeError);
    }
    for (const bad of ['', '**', 'ab', '\u{1F468}‍\u{1F469}', 'é']) {
      expect(() => text('x', { maskChar: bad })).toThrow(RangeError);
      expect(() => email('a@b.com', bad)).toThrow(RangeError);
      expect(() => card('1234', 4, bad)).toThrow(RangeError);
      expect(() => str('x', { maskChar: bad })).toThrow(RangeError);
    }
    expect(maskString('ab', { maskChar: '\u{1F600}' })).toBe('\u{1F600}\u{1F600}');
  });
  it('validates the types option', () => {
    for (const bad of [null, 'email', 5, { email: 1 }, new Set(['email'])]) {
      expect(() => text('x', { types: bad })).toThrow(TypeError);
    }
    for (const bad of [[1], [null], [['email']]]) {
      expect(() => text('x', { types: bad })).toThrow(TypeError);
    }
    for (const bad of [['EMAIL'], ['phone ', 'email'], ['ssn'], ['']]) {
      expect(() => text('x', { types: bad })).toThrow(RangeError);
    }
    expect(maskText('a@b.com', { types: ['email', 'email'] })).toBe('*@b.com');
    expect(maskText('a@b.com', { types: [] })).toBe('a@b.com');
  });
});

describe('hostile and huge inputs', () => {
  it('runs in linear time on 1 MB hostile texts', () => {
    const cases = [
      'a'.repeat(300_000),
      'a@'.repeat(200_000),
      `a@${'b'.repeat(300_000)}`,
      `a@b${'.c'.repeat(400_000)}`,
      'a.'.repeat(200_000),
      '1 '.repeat(200_000),
      '1-'.repeat(200_000),
      '4'.repeat(300_000),
      '4242 '.repeat(200_000),
      `eyJ${'a'.repeat(300_000)}`,
      'eyJa.'.repeat(200_000),
      'Bearer '.repeat(100_000),
      `Bearer ${'.'.repeat(300_000)}`,
      'sk_live_'.repeat(100_000),
      `ghp_${'a'.repeat(300_000)}`,
      'AKIA'.repeat(200_000),
      '(1'.repeat(300_000),
      `+1${' 1'.repeat(400_000)}`,
      '1.1.'.repeat(250_000),
      `${'9'.repeat(7)}${'.0'.repeat(300_000)}`,
      '\u{1F600}'.repeat(300_000),
      'é'.repeat(300_000),
      '@'.repeat(300_000),
      '1\n'.repeat(200_000),
    ];
    const t = Date.now();
    for (const text of cases) maskText(text);
    expect(Date.now() - t).toBeLessThan(120_000);
    const t2 = Date.now();
    expect(
      Array.from(maskString('x'.repeat(2_000_000), { keepStart: 3, keepEnd: 3 })),
    ).toHaveLength(2_000_000);
    expect(Array.from(maskString('é'.repeat(200_000)))).toHaveLength(200_000);
    expect(maskCard('1'.repeat(300_000))).toHaveLength(300_000);
    expect(Date.now() - t2).toBeLessThan(30_000);
  });
  it('masks many sensitive values in one text', () => {
    const chunk =
      'jane@example.com 4242 4242 4242 4242 10.1.2.3 +14155552671 sk_live_abcdefgh1234\n';
    const out = maskText(chunk.repeat(20_000));
    const line = 'j***@example.com **** **** **** 4242 10.1.*.* +*******2671';
    expect(out.split(line).length - 1).toBe(20_000);
    expect(out).not.toContain('jane@example.com');
  });
});
