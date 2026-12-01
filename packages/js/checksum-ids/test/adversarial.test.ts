import { describe, expect, it } from 'vitest';
import { isIban, isIsbn, isIsbn10, isIsbn13, isLuhn, luhnCheckDigit } from '../src/index';

const IBAN_COUNTRIES: Array<[string, number]> = [
  ['AD', 24],
  ['AE', 23],
  ['AL', 28],
  ['AT', 20],
  ['AZ', 28],
  ['BA', 20],
  ['BE', 16],
  ['BG', 22],
  ['BH', 22],
  ['BI', 27],
  ['BR', 29],
  ['BY', 28],
  ['CH', 21],
  ['CR', 22],
  ['CY', 28],
  ['CZ', 24],
  ['DE', 22],
  ['DJ', 27],
  ['DK', 18],
  ['DO', 28],
  ['EE', 20],
  ['EG', 29],
  ['ES', 24],
  ['FI', 18],
  ['FK', 18],
  ['FO', 18],
  ['FR', 27],
  ['GB', 22],
  ['GE', 22],
  ['GI', 23],
  ['GL', 18],
  ['GR', 27],
  ['GT', 28],
  ['HN', 28],
  ['HR', 21],
  ['HU', 28],
  ['IE', 22],
  ['IL', 23],
  ['IQ', 23],
  ['IS', 26],
  ['IT', 27],
  ['JO', 30],
  ['KW', 30],
  ['KZ', 20],
  ['LB', 28],
  ['LC', 32],
  ['LI', 21],
  ['LT', 20],
  ['LU', 20],
  ['LV', 21],
  ['LY', 25],
  ['MC', 27],
  ['MD', 24],
  ['ME', 22],
  ['MK', 19],
  ['MN', 20],
  ['MR', 27],
  ['MT', 31],
  ['MU', 30],
  ['NL', 18],
  ['NO', 15],
  ['OM', 23],
  ['PK', 24],
  ['PL', 28],
  ['PS', 29],
  ['PT', 25],
  ['QA', 29],
  ['RO', 24],
  ['RS', 22],
  ['RU', 33],
  ['SA', 24],
  ['SC', 31],
  ['SD', 18],
  ['SE', 24],
  ['SI', 19],
  ['SK', 24],
  ['SM', 27],
  ['SO', 23],
  ['ST', 25],
  ['SV', 28],
  ['TL', 23],
  ['TN', 24],
  ['TR', 26],
  ['UA', 29],
  ['VA', 22],
  ['VG', 24],
  ['XK', 20],
  ['YE', 30],
];

function makeIban(country: string, length: number): string {
  const bban = '0'.repeat(length - 4);
  const rotated = `${bban}${country}00`;
  let rem = 0;
  for (let i = 0; i < rotated.length; i++) {
    const code = rotated.charCodeAt(i);
    if (code >= 48 && code <= 57) {
      rem = (rem * 10 + (code - 48)) % 97;
    } else {
      rem = (rem * 100 + (code - 55)) % 97;
    }
  }
  const checkDigits = String(98 - rem).padStart(2, '0');
  return `${country}${checkDigits}${bban}`;
}

describe('checksum-ids adversarial', () => {
  it('handles empty and separator-only inputs', () => {
    for (const s of ['', ' ', '-', '   ---   ']) {
      expect(isLuhn(s)).toBe(false);
      expect(isIban(s)).toBe(false);
      expect(isIsbn10(s)).toBe(false);
      expect(isIsbn13(s)).toBe(false);
      expect(isIsbn(s)).toBe(false);
    }
  });

  it('rejects non-ASCII digits, Unicode whitespace, and combining marks', () => {
    // Full-width digits
    expect(isLuhn('７９９２７３９８７１３')).toBe(false);
    expect(isIsbn10('０３０６４０６１５２')).toBe(false);
    expect(isIsbn13('９７８０３０６４０６１５７')).toBe(false);
    expect(() => luhnCheckDigit('７９９２７３９８７１')).toThrow(RangeError);

    // Combining mark after a digit
    expect(isLuhn('7992739871\u03013')).toBe(false);
    expect(isIsbn10('030640615\u03012')).toBe(false);
    expect(isIsbn13('978030640615\u03017')).toBe(false);
    expect(isIban('GB82WEST1234569876543\u03012')).toBe(false);

    // Non-ASCII whitespace and non-space ASCII whitespace
    expect(isLuhn('7992\t7398713')).toBe(false);
    expect(isLuhn('7992\n7398713')).toBe(false);
    expect(isLuhn('7992\u00a07398713')).toBe(false);
    expect(isIban('GB82\tWEST12345698765432')).toBe(false);
    expect(isIban('GB82\u00a0WEST12345698765432')).toBe(false);
    expect(isIsbn10('0\u2013306\u201340615\u20132')).toBe(false);
  });

  it('rejects hyphens in IBAN and locale-dependent uppercasing traps', () => {
    expect(isIban('GB82-WEST-1234-5698-7654-32')).toBe(false);
    // Sharp S and Turkish dotless i must not fold to SS / I
    expect(isIban('de89370400440532013000')).toBe(true);
    expect(isIban('GB82WEßT12345698765432')).toBe(false);
    expect(isIban('GB82WEST1234569876543ı')).toBe(false);
    expect(isIban('DE893704004405320130000')).toBe(false);
    expect(isIban('1282WEST12345698765432')).toBe(false);
    expect(isIban('GBABWEST12345698765432')).toBe(false);
    expect(isIban('GB82')).toBe(false);
  });

  it('does not special-case IBAN check digits 00, 01, 99', () => {
    expect(isIban('GB00000000000000000033')).toBe(true);
    expect(isIban('GB01000000000000000015')).toBe(true);
    expect(isIban('GB99000000000000000094')).toBe(true);
  });

  it('validates all 88 registered IBAN countries and rejects +/-1 lengths', () => {
    for (const [country, length] of IBAN_COUNTRIES) {
      const valid = makeIban(country, length);
      expect(isIban(valid)).toBe(true);
      expect(isIban(valid.toLowerCase())).toBe(true);
      expect(isIban(`${valid}0`)).toBe(false);
      expect(isIban(valid.slice(0, -1))).toBe(false);
    }
  });

  it('checks Luhn length boundaries and check digit round-trip', () => {
    expect(isLuhn('0'.repeat(64))).toBe(true);
    expect(isLuhn('0'.repeat(65))).toBe(false);
    expect(luhnCheckDigit('0'.repeat(63))).toBe('0');
    expect(isLuhn(`${'0'.repeat(63)}0`)).toBe(true);
    expect(luhnCheckDigit('0')).toBe('0');
    expect(luhnCheckDigit('4539-5787 6362-148')).toBe('6');
    expect(isLuhn('4539-5787 6362-1486')).toBe(true);
    expect(() => luhnCheckDigit('1'.repeat(64))).toThrow(RangeError);
  });

  it('checks ISBN-10 X position and ISBN-13 prefix rules', () => {
    // X anywhere other than last position is invalid
    expect(isIsbn10('X306406152')).toBe(false);
    expect(isIsbn10('0306X06152')).toBe(false);
    expect(isIsbn10('03064061521')).toBe(false);
    expect(isIsbn('080442957x')).toBe(true);

    // 977 prefix passes mod-10 checksum (9*1 + 7*3 + 7*1 + 3*1 = 40) but must be false
    expect(isIsbn13('9770000000003')).toBe(false);
    expect(isIsbn('9770000000003')).toBe(false);
    expect(isIsbn13('978030640615X')).toBe(false);
    expect(isIsbn13('97803064061570')).toBe(false);
    expect(isIsbn13('8780306406157')).toBe(false);
    expect(isIsbn13('9680306406157')).toBe(false);
  });

  it('handles 256-char boundary and 100k+ hostile inputs in linear/constant time', () => {
    const padded256 = `${' '.repeat(245)}79927398713`;
    expect(padded256.length).toBe(256);
    expect(isLuhn(padded256)).toBe(true);

    const padded257 = `${' '.repeat(246)}79927398713`;
    expect(padded257.length).toBe(257);
    expect(isLuhn(padded257)).toBe(false);

    const hostileDigits = '1'.repeat(120_000);
    const hostileSpaces = `${' '.repeat(120_000)}79927398713`;
    const start = performance.now();
    for (const s of [hostileDigits, hostileSpaces]) {
      expect(isLuhn(s)).toBe(false);
      expect(isIban(s)).toBe(false);
      expect(isIsbn10(s)).toBe(false);
      expect(isIsbn13(s)).toBe(false);
      expect(isIsbn(s)).toBe(false);
    }
    expect(() => luhnCheckDigit(hostileDigits)).toThrow(RangeError);
    expect(() => luhnCheckDigit(' '.repeat(120_000))).toThrow(RangeError);
    const elapsedMs = performance.now() - start;
    expect(elapsedMs).toBeLessThan(1000);
  });

  it('rejects prototype-like strings safely without pollution', () => {
    for (const key of ['__proto__', 'constructor', 'prototype', 'toString']) {
      expect(isLuhn(key)).toBe(false);
      expect(isIban(key)).toBe(false);
      expect(isIsbn10(key)).toBe(false);
      expect(isIsbn13(key)).toBe(false);
      expect(isIsbn(key)).toBe(false);
      expect(() => luhnCheckDigit(key)).toThrow(RangeError);
    }
  });
});
