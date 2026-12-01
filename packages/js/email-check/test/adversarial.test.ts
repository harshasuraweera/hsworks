// Adversarial and cross-language parity tests for email-check.
// Parity vectors are mirrored in packages/py/email-check/tests/test_adversarial.py.
import { describe, expect, it } from 'vitest';
import {
  type EmailOptions,
  type EmailReason,
  checkEmail,
  isEmail,
  normalizeEmail,
} from '../src/index';

interface ParityVector {
  input: string;
  options?: EmailOptions;
  valid: boolean;
  reason: EmailReason | null;
  normalized?: string | null;
}

const d189 = `${'b'.repeat(63)}.${'c'.repeat(63)}.${'d'.repeat(57)}.com`;
const d190 = `${'b'.repeat(63)}.${'c'.repeat(63)}.${'d'.repeat(58)}.com`;
const d253 = `${'a'.repeat(63)}.${'b'.repeat(63)}.${'c'.repeat(63)}.${'d'.repeat(57)}.com`;
const d254 = `${'a'.repeat(63)}.${'b'.repeat(63)}.${'c'.repeat(63)}.${'d'.repeat(58)}.com`;
const idnExpandOver253 = `${`${'ü'.repeat(15)}.`.repeat(14)}com`;

const PARITY_VECTORS: ParityVector[] = [
  // Rule precedence & basic structural failures
  { input: '', valid: false, reason: 'empty' },
  { input: '   ', valid: false, reason: 'no-at' },
  { input: '@', valid: false, reason: 'local-empty' },
  { input: '@example.com', valid: false, reason: 'local-empty' },
  { input: 'user@', valid: false, reason: 'domain-empty' },
  { input: 'a@b@c.com', valid: false, reason: 'multiple-at' },
  { input: '@@', valid: false, reason: 'multiple-at' },
  { input: '\x00', valid: false, reason: 'no-at' },
  { input: '\x00@example.com', valid: false, reason: 'local-invalid' },
  { input: 'user@\x00.com', valid: false, reason: 'domain-invalid' },
  { input: 'user\t@example.com', valid: false, reason: 'local-invalid' },
  { input: 'user\n@example.com', valid: false, reason: 'local-invalid' },
  { input: 'user\x7f@example.com', valid: false, reason: 'local-invalid' },
  { input: 'user@example.com ', valid: false, reason: 'domain-invalid' },

  // Local dot-atom & special ASCII characters
  { input: '.@example.com', valid: false, reason: 'local-invalid' },
  { input: '..@example.com', valid: false, reason: 'local-invalid' },
  { input: 'a.b.c@example.com', valid: true, reason: null, normalized: 'a.b.c@example.com' },
  {
    input: "!#$%&'*+/=?^_`{|}~-@example.com",
    valid: true,
    reason: null,
    normalized: "!#$%&'*+/=?^_`{|}~-@example.com",
  },
  { input: 'a(b)@example.com', valid: false, reason: 'local-invalid' },
  { input: 'a,b@example.com', valid: false, reason: 'local-invalid' },
  { input: 'a:b@example.com', valid: false, reason: 'local-invalid' },
  { input: 'a;b@example.com', valid: false, reason: 'local-invalid' },
  { input: 'a<b@example.com', valid: false, reason: 'local-invalid' },
  { input: 'a>b@example.com', valid: false, reason: 'local-invalid' },
  { input: 'a[b@example.com', valid: false, reason: 'local-invalid' },
  { input: 'a\\b@example.com', valid: false, reason: 'local-invalid' },
  { input: 'a]b@example.com', valid: false, reason: 'local-invalid' },

  // Rule 5 checked after Rule 4 (invalid chars beat local-too-long)
  { input: `${'a '.repeat(40)}@example.com`, valid: false, reason: 'local-invalid' },
  { input: `${'\ud800'.repeat(70)}@example.com`, valid: false, reason: 'local-invalid' },
  {
    input: `${'\ud800'.repeat(70)}@example.com`,
    options: { allowUnicodeLocal: true },
    valid: false,
    reason: 'local-invalid',
  },

  // Unicode local rules & exclusions
  { input: '😀@example.com', valid: false, reason: 'local-invalid' },
  {
    input: '😀@example.com',
    options: { allowUnicodeLocal: true },
    valid: true,
    reason: null,
    normalized: '😀@example.com',
  },
  {
    input: `${'😀'.repeat(16)}@example.com`,
    options: { allowUnicodeLocal: true },
    valid: true,
    reason: null,
    normalized: `${'😀'.repeat(16)}@example.com`,
  },
  {
    input: `${'😀'.repeat(17)}@example.com`,
    options: { allowUnicodeLocal: true },
    valid: false,
    reason: 'local-too-long',
  },
  {
    input: `${'ü'.repeat(32)}@example.com`,
    options: { allowUnicodeLocal: true },
    valid: true,
    reason: null,
    normalized: `${'ü'.repeat(32)}@example.com`,
  },
  {
    input: `${'ü'.repeat(33)}@example.com`,
    options: { allowUnicodeLocal: true },
    valid: false,
    reason: 'local-too-long',
  },
  {
    input: 'a\u0080b@example.com',
    options: { allowUnicodeLocal: true },
    valid: false,
    reason: 'local-invalid',
  },
  {
    input: 'a\u009fb@example.com',
    options: { allowUnicodeLocal: true },
    valid: false,
    reason: 'local-invalid',
  },
  {
    input: 'a\u00a0b@example.com',
    options: { allowUnicodeLocal: true },
    valid: false,
    reason: 'local-invalid',
  },
  {
    input: 'a\u1680b@example.com',
    options: { allowUnicodeLocal: true },
    valid: false,
    reason: 'local-invalid',
  },
  {
    input: 'a\u2000b@example.com',
    options: { allowUnicodeLocal: true },
    valid: false,
    reason: 'local-invalid',
  },
  {
    input: 'a\u200bb@example.com',
    options: { allowUnicodeLocal: true },
    valid: false,
    reason: 'local-invalid',
  },
  {
    input: 'a\u200fb@example.com',
    options: { allowUnicodeLocal: true },
    valid: false,
    reason: 'local-invalid',
  },
  {
    input: 'a\u2028b@example.com',
    options: { allowUnicodeLocal: true },
    valid: false,
    reason: 'local-invalid',
  },
  {
    input: 'a\u202fb@example.com',
    options: { allowUnicodeLocal: true },
    valid: false,
    reason: 'local-invalid',
  },
  {
    input: 'a\u205fb@example.com',
    options: { allowUnicodeLocal: true },
    valid: false,
    reason: 'local-invalid',
  },
  {
    input: 'a\u206fb@example.com',
    options: { allowUnicodeLocal: true },
    valid: false,
    reason: 'local-invalid',
  },
  {
    input: 'a\u3000b@example.com',
    options: { allowUnicodeLocal: true },
    valid: false,
    reason: 'local-invalid',
  },
  {
    input: 'a\ufeffb@example.com',
    options: { allowUnicodeLocal: true },
    valid: false,
    reason: 'local-invalid',
  },
  {
    input: 'a\ufffeb@example.com',
    options: { allowUnicodeLocal: true },
    valid: false,
    reason: 'local-invalid',
  },
  {
    input: 'a\uffffb@example.com',
    options: { allowUnicodeLocal: true },
    valid: false,
    reason: 'local-invalid',
  },
  {
    input: 'a\ud800b@example.com',
    options: { allowUnicodeLocal: true },
    valid: false,
    reason: 'local-invalid',
  },
  {
    input: 'a\udfffb@example.com',
    options: { allowUnicodeLocal: true },
    valid: false,
    reason: 'local-invalid',
  },
  {
    input: '¡ß\u0301@example.com',
    options: { allowUnicodeLocal: true },
    valid: true,
    reason: null,
    normalized: '¡ß\u0301@example.com',
  },

  // IP literals
  {
    input: 'user@[0.0.0.0]',
    options: { allowIpLiteral: true },
    valid: true,
    reason: null,
    normalized: 'user@[0.0.0.0]',
  },
  {
    input: 'user@[255.255.255.255]',
    options: { allowIpLiteral: true },
    valid: true,
    reason: null,
    normalized: 'user@[255.255.255.255]',
  },
  {
    input: 'user@[192.168.0.01]',
    options: { allowIpLiteral: true },
    valid: false,
    reason: 'domain-invalid',
  },
  {
    input: 'user@[00.0.0.0]',
    options: { allowIpLiteral: true },
    valid: false,
    reason: 'domain-invalid',
  },
  {
    input: 'user@[1.2.3]',
    options: { allowIpLiteral: true },
    valid: false,
    reason: 'domain-invalid',
  },
  {
    input: 'user@[1.2.3.4.5]',
    options: { allowIpLiteral: true },
    valid: false,
    reason: 'domain-invalid',
  },
  {
    input: 'user@[1.2.3.4]x',
    options: { allowIpLiteral: true },
    valid: false,
    reason: 'domain-invalid',
  },
  {
    input: 'user@[1.2.3.4',
    options: { allowIpLiteral: true },
    valid: false,
    reason: 'domain-invalid',
  },
  {
    input: 'user@[1.2.3.4',
    options: { allowIpLiteral: false },
    valid: false,
    reason: 'ip-literal-not-allowed',
  },
  {
    input: 'user@[IPv6:2001:db8::1]',
    options: { allowIpLiteral: true },
    valid: false,
    reason: 'domain-invalid',
  },
  {
    input: 'user@[::1]',
    options: { allowIpLiteral: true },
    valid: false,
    reason: 'domain-invalid',
  },
  {
    input: 'user@[١.٢.٣.٤]',
    options: { allowIpLiteral: true },
    valid: false,
    reason: 'domain-invalid',
  },
  {
    input: 'user@192.168.0.1',
    options: { allowIpLiteral: true },
    valid: false,
    reason: 'domain-invalid',
  },
  {
    input: 'user@192.168.0.1',
    options: { requireTld: false },
    valid: true,
    reason: null,
    normalized: 'user@192.168.0.1',
  },

  // Domain label & length boundaries
  {
    input: `a@${'a'.repeat(63)}.com`,
    valid: true,
    reason: null,
    normalized: `a@${'a'.repeat(63)}.com`,
  },
  { input: `a@${'a'.repeat(64)}.com`, valid: false, reason: 'domain-invalid' },
  {
    input: `${'a'.repeat(64)}@${d189}`,
    valid: true,
    reason: null,
    normalized: `${'a'.repeat(64)}@${d189}`,
  },
  { input: `${'a'.repeat(64)}@${d190}`, valid: false, reason: 'too-long' },
  { input: `a@${d253}`, valid: false, reason: 'too-long' },
  { input: `a@${d254}`, valid: false, reason: 'domain-too-long' },
  { input: 'a@.example.com', valid: false, reason: 'domain-invalid' },
  { input: 'a@example..com', valid: false, reason: 'domain-invalid' },
  { input: 'a@example-.com', valid: false, reason: 'domain-invalid' },
  { input: 'a@sub_domain.example.com', valid: false, reason: 'domain-invalid' },
  { input: 'a@localhost', options: { requireTld: true }, valid: false, reason: 'domain-no-tld' },
  {
    input: 'a@LOCALHOST',
    options: { requireTld: false },
    valid: true,
    reason: null,
    normalized: 'a@localhost',
  },

  // IDN / Punycode edge cases
  {
    input: 'a@XN--BCHER-KVA.DE',
    valid: true,
    reason: null,
    normalized: 'a@xn--bcher-kva.de',
  },
  { input: 'a@xn--.de', valid: false, reason: 'domain-invalid' },
  { input: 'a@xn---.de', valid: false, reason: 'domain-invalid' },
  { input: 'a@xn--a.de', valid: true, reason: null, normalized: 'a@xn--a.de' },
  { input: 'a@-bücher.de', valid: false, reason: 'domain-invalid' },
  { input: 'a@bücher-.de', valid: false, reason: 'domain-invalid' },
  { input: 'a@bücher!.de', valid: false, reason: 'domain-invalid' },
  { input: 'a@bücher_1.de', valid: false, reason: 'domain-invalid' },
  { input: 'a@bücher test.de', valid: false, reason: 'domain-invalid' },
  { input: 'a@BÜCHER.DE', valid: true, reason: null, normalized: 'a@xn--bcher-kva.de' },
  { input: 'a@e\u0301.de', valid: true, reason: null, normalized: 'a@xn--9ca.de' },
  { input: 'a@ß.de', valid: true, reason: null, normalized: 'a@xn--zca.de' },
  { input: 'a@K.com', valid: true, reason: null, normalized: 'a@k.com' },
  { input: 'a@😀.com', valid: true, reason: null, normalized: 'a@xn--e28h.com' },
  { input: 'a@日本語.jp', valid: true, reason: null, normalized: 'a@xn--wgv71a119e.jp' },
  { input: 'a@🎉.example', valid: true, reason: null, normalized: 'a@xn--dk8h.example' },
  { input: 'a@a-🎉b.example', valid: true, reason: null, normalized: 'a@xn--a-b-of13b.example' },
  { input: 'a@straße.de', valid: true, reason: null, normalized: 'a@xn--strae-oqa.de' },
  { input: 'a@bücher', valid: false, reason: 'domain-no-tld' },
  {
    input: 'a@bücher',
    options: { requireTld: false },
    valid: true,
    reason: null,
    normalized: 'a@xn--bcher-kva',
  },
  { input: 'a@\ud800.com', valid: false, reason: 'domain-invalid' },
  { input: `a@${'ü'.repeat(60)}.com`, valid: false, reason: 'domain-invalid' },
  { input: `a@${idnExpandOver253}`, valid: false, reason: 'domain-too-long' },
  { input: `a@${'ü'.repeat(254)}`, valid: false, reason: 'domain-too-long' },

  // lowercaseLocal & stripPlusTag edge cases
  {
    input: '+tag@example.com',
    options: { stripPlusTag: true },
    valid: false,
    reason: 'local-empty',
  },
  {
    input: '+tag@example.com',
    options: { stripPlusTag: false },
    valid: true,
    reason: null,
    normalized: '+tag@example.com',
  },
  {
    input: 'a+b+c@example.com',
    options: { stripPlusTag: true },
    valid: true,
    reason: null,
    normalized: 'a@example.com',
  },
  {
    input: 'Üser+Tag@Example.COM',
    options: { allowUnicodeLocal: true, lowercaseLocal: true, stripPlusTag: true },
    valid: true,
    reason: null,
    normalized: 'Üser@example.com',
  },
  {
    input: 'a+..b@example.com',
    options: { stripPlusTag: true },
    valid: false,
    reason: 'local-invalid',
  },
  {
    input: `${'a'.repeat(65)}+b@example.com`,
    options: { stripPlusTag: true },
    valid: false,
    reason: 'local-too-long',
  },
  {
    input: `a+b@${d253}`,
    options: { stripPlusTag: true },
    valid: false,
    reason: 'too-long',
  },
];

describe('email-check adversarial', () => {
  it.each(PARITY_VECTORS)('parity: $input ($options)', (vec) => {
    const res = checkEmail(vec.input, vec.options);
    expect(res.valid).toBe(vec.valid);
    expect(res.reason).toBe(vec.reason);
    expect(isEmail(vec.input, vec.options)).toBe(vec.valid);

    if (vec.valid) {
      expect(res.normalized).toBe(vec.normalized);
      expect(normalizeEmail(vec.input, vec.options)).toBe(vec.normalized);
    } else {
      expect(res.local).toBeNull();
      expect(res.domain).toBeNull();
      expect(res.normalized).toBeNull();
      expect(() => normalizeEmail(vec.input, vec.options)).toThrow(RangeError);
    }
  });

  it('handles hostile 100k+ character inputs in linear time', () => {
    const start = performance.now();
    expect(checkEmail(`${'a'.repeat(100_000)}@example.com`).reason).toBe('local-too-long');
    expect(checkEmail(`${'a.'.repeat(50_000)}@example.com`).reason).toBe('local-invalid');
    expect(checkEmail(`a@${'b'.repeat(100_000)}.com`).reason).toBe('domain-too-long');
    expect(checkEmail(`a@${'ü'.repeat(100_000)}.com`).reason).toBe('domain-too-long');
    expect(checkEmail('a'.repeat(100_000)).reason).toBe('no-at');
    expect(checkEmail('a@'.repeat(50_000)).reason).toBe('multiple-at');
    const elapsedMs = performance.now() - start;
    expect(elapsedMs).toBeLessThan(30_000);
  });

  it('does not allow prototype pollution from inputs or options', () => {
    const res = checkEmail('__proto__@constructor.prototype');
    expect(res.valid).toBe(true);
    expect(res.local).toBe('__proto__');
    expect(res.domain).toBe('constructor.prototype');
    expect(Object.prototype).not.toHaveProperty('polluted');

    const opts = Object.create(null) as EmailOptions;
    opts.lowercaseLocal = true;
    expect(normalizeEmail('User@Example.COM', opts)).toBe('user@example.com');

    const evilOpts = JSON.parse('{"__proto__": {"polluted": true}, "lowercaseLocal": true}');
    expect(normalizeEmail('User@Example.COM', evilOpts)).toBe('user@example.com');
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });
});
