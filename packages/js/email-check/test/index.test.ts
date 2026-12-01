// Shared spec test vectors and README examples.
// Mirrored in packages/py/email-check/tests/test_email_check.py.
import { describe, expect, it } from 'vitest';
import {
  type EmailOptions,
  type EmailReason,
  checkEmail,
  isEmail,
  normalizeEmail,
} from '../src/index';

interface Vector {
  input: string;
  options?: EmailOptions;
  valid: boolean;
  reason: EmailReason | null;
  local?: string | null;
  domain?: string | null;
  normalized?: string | null;
}

const VECTORS: Vector[] = [
  {
    input: 'user@example.com',
    valid: true,
    reason: null,
    local: 'user',
    domain: 'example.com',
    normalized: 'user@example.com',
  },
  {
    input: 'User.Name+tag@Example.COM',
    valid: true,
    reason: null,
    local: 'User.Name+tag',
    domain: 'example.com',
    normalized: 'User.Name+tag@example.com',
  },
  {
    input: 'User.Name+tag@Example.COM',
    options: { lowercaseLocal: true, stripPlusTag: true },
    valid: true,
    reason: null,
    local: 'user.name',
    domain: 'example.com',
    normalized: 'user.name@example.com',
  },
  { input: 'a..b@example.com', valid: false, reason: 'local-invalid' },
  { input: '.a@example.com', valid: false, reason: 'local-invalid' },
  { input: 'a.@example.com', valid: false, reason: 'local-invalid' },
  { input: '"quoted"@example.com', valid: false, reason: 'local-invalid' },
  { input: 'a@b@c.com', valid: false, reason: 'multiple-at' },
  { input: 'plainaddress', valid: false, reason: 'no-at' },
  { input: 'user@localhost', valid: false, reason: 'domain-no-tld' },
  {
    input: 'user@localhost',
    options: { requireTld: false },
    valid: true,
    reason: null,
    local: 'user',
    domain: 'localhost',
    normalized: 'user@localhost',
  },
  {
    input: 'user@example.c0m',
    valid: true,
    reason: null,
    local: 'user',
    domain: 'example.c0m',
    normalized: 'user@example.c0m',
  },
  { input: 'user@example.123', valid: false, reason: 'domain-invalid' },
  { input: 'user@-example.com', valid: false, reason: 'domain-invalid' },
  { input: 'user@example.com.', valid: false, reason: 'domain-invalid' },
  { input: 'user@[192.168.0.1]', valid: false, reason: 'ip-literal-not-allowed' },
  {
    input: 'user@[192.168.0.1]',
    options: { allowIpLiteral: true },
    valid: true,
    reason: null,
    local: 'user',
    domain: '[192.168.0.1]',
    normalized: 'user@[192.168.0.1]',
  },
  {
    input: 'user@[192.168.0.256]',
    options: { allowIpLiteral: true },
    valid: false,
    reason: 'domain-invalid',
  },
  {
    input: 'Jo@Bücher.de',
    valid: true,
    reason: null,
    local: 'Jo',
    domain: 'xn--bcher-kva.de',
    normalized: 'Jo@xn--bcher-kva.de',
  },
  {
    input: 'x@münchen.de',
    valid: true,
    reason: null,
    local: 'x',
    domain: 'xn--mnchen-3ya.de',
    normalized: 'x@xn--mnchen-3ya.de',
  },
  { input: 'ü@example.com', valid: false, reason: 'local-invalid' },
  {
    input: 'ü@example.com',
    options: { allowUnicodeLocal: true },
    valid: true,
    reason: null,
    local: 'ü',
    domain: 'example.com',
    normalized: 'ü@example.com',
  },
  { input: `${'a'.repeat(65)}@example.com`, valid: false, reason: 'local-too-long' },
  {
    input: `${'a'.repeat(64)}@example.com`,
    valid: true,
    reason: null,
    local: 'a'.repeat(64),
    domain: 'example.com',
    normalized: `${'a'.repeat(64)}@example.com`,
  },
  { input: ' user@example.com', valid: false, reason: 'local-invalid' },
];

describe('email-check spec vectors', () => {
  it.each(VECTORS)('checkEmail($input, $options)', (vec) => {
    const res = checkEmail(vec.input, vec.options);
    expect(res.valid).toBe(vec.valid);
    expect(res.reason).toBe(vec.reason);
    expect(isEmail(vec.input, vec.options)).toBe(vec.valid);

    if (vec.valid) {
      expect(res.local).toBe(vec.local);
      expect(res.domain).toBe(vec.domain);
      expect(res.normalized).toBe(vec.normalized);
      expect(normalizeEmail(vec.input, vec.options)).toBe(vec.normalized);
    } else {
      expect(res.local).toBeNull();
      expect(res.domain).toBeNull();
      expect(res.normalized).toBeNull();
      expect(() => normalizeEmail(vec.input, vec.options)).toThrow(RangeError);
      expect(() => normalizeEmail(vec.input, vec.options)).toThrow(vec.reason as string);
    }
  });

  it('README examples', () => {
    expect(isEmail('user@example.com')).toBe(true);
    expect(isEmail('user@localhost')).toBe(false);
    expect(isEmail('user@localhost', { requireTld: false })).toBe(true);
    expect(isEmail('user@[192.168.0.1]', { allowIpLiteral: true })).toBe(true);
    expect(checkEmail('a..b@example.com')).toEqual({
      valid: false,
      reason: 'local-invalid',
      local: null,
      domain: null,
      normalized: null,
    });
    expect(checkEmail('Jo@Bücher.de').normalized).toBe('Jo@xn--bcher-kva.de');
    expect(
      normalizeEmail('User+news@Example.COM', { lowercaseLocal: true, stripPlusTag: true }),
    ).toBe('user@example.com');
  });

  it('throws TypeError on invalid input or options', () => {
    expect(() => isEmail(null as unknown as string)).toThrow(TypeError);
    expect(() => checkEmail(123 as unknown as string)).toThrow(TypeError);
    expect(() => normalizeEmail(undefined as unknown as string)).toThrow(TypeError);
    expect(() => checkEmail('a@b.com', null as unknown as EmailOptions)).toThrow(TypeError);
    expect(() => checkEmail('a@b.com', [] as unknown as EmailOptions)).toThrow(TypeError);
    expect(() => checkEmail('a@b.com', 'bad' as unknown as EmailOptions)).toThrow(TypeError);
    expect(() => checkEmail('a@b.com', { allowUnicodeLocal: null as unknown as boolean })).toThrow(
      TypeError,
    );
    expect(() => checkEmail('a@b.com', { requireTld: 1 as unknown as boolean })).toThrow(TypeError);
  });
});
