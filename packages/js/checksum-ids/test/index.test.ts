// Spec: specs/checksum-ids.md
// Same vectors as packages/py/checksum-ids/tests/test_checksum_ids.py.
import { describe, expect, it } from 'vitest';
import { isIban, isIsbn, isIsbn10, isIsbn13, isLuhn, luhnCheckDigit } from '../src/index';

const luhnVectors: Array<[string, boolean]> = [
  ['79927398713', true],
  ['79927398710', false],
  ['4539 5787 6362 1486', true],
  ['4111-1111-1111-1111', true],
  ['1234567812345670', true],
  ['1234567812345671', false],
  ['00', true],
  ['7', false],
];

const luhnCheckDigitVectors: Array<[string, string]> = [
  ['7992739871', '3'],
  ['411111111111111', '1'],
];

const ibanVectors: Array<[string, boolean]> = [
  ['GB82WEST12345698765432', true],
  ['gb82 west 1234 5698 7654 32', true],
  ['GB82WEST12345698765433', false],
  ['DE89370400440532013000', true],
  ['FR1420041010050500013M02606', true],
  ['NL91ABNA0417164300', true],
  ['NO9386011117947', true],
  ['DE8937040044053201300', false],
  ['XX82WEST12345698765432', false],
];

const isbn10Vectors: Array<[string, boolean]> = [
  ['0306406152', true],
  ['080442957X', true],
  ['080442957x', true],
  ['0306406153', false],
  ['0-19-852663-6', true],
];

const isbn13Vectors: Array<[string, boolean]> = [
  ['9780306406157', true],
  ['978-0-306-40615-7', true],
  ['9780306406158', false],
  ['9791090636071', true],
];

const isbnVectors: Array<[string, boolean]> = [
  ['9783161484100', true],
  ['030640615', false],
  ['080442957X', true],
];

describe('checksum-ids shared vectors', () => {
  it.each(luhnVectors)('isLuhn(%j) -> %s', (input, expected) => {
    expect(isLuhn(input)).toBe(expected);
  });

  it.each(luhnCheckDigitVectors)('luhnCheckDigit(%j) -> %j', (payload, expected) => {
    expect(luhnCheckDigit(payload)).toBe(expected);
  });

  it.each(ibanVectors)('isIban(%j) -> %s', (input, expected) => {
    expect(isIban(input)).toBe(expected);
  });

  it.each(isbn10Vectors)('isIsbn10(%j) -> %s', (input, expected) => {
    expect(isIsbn10(input)).toBe(expected);
  });

  it.each(isbn13Vectors)('isIsbn13(%j) -> %s', (input, expected) => {
    expect(isIsbn13(input)).toBe(expected);
  });

  it.each(isbnVectors)('isIsbn(%j) -> %s', (input, expected) => {
    expect(isIsbn(input)).toBe(expected);
  });

  it('README examples', () => {
    expect(isLuhn('4539 5787 6362 1486')).toBe(true);
    expect(luhnCheckDigit('7992739871')).toBe('3');
    expect(isIban('GB82 WEST 1234 5698 7654 32')).toBe(true);
    expect(isIsbn10('0-306-40615-2')).toBe(true);
    expect(isIsbn13('978-0-306-40615-7')).toBe(true);
    expect(isIsbn('080442957X')).toBe(true);
  });

  it('rejects non-string arguments with TypeError', () => {
    const validators = [isLuhn, isIban, isIsbn10, isIsbn13, isIsbn];
    for (const fn of validators) {
      expect(() => fn(null as unknown as string)).toThrow(TypeError);
      expect(() => fn(undefined as unknown as string)).toThrow(TypeError);
      expect(() => fn(123 as unknown as string)).toThrow(TypeError);
    }
    expect(() => luhnCheckDigit(null as unknown as string)).toThrow(TypeError);
    expect(() => luhnCheckDigit(undefined as unknown as string)).toThrow(TypeError);
    expect(() => luhnCheckDigit(123 as unknown as string)).toThrow(TypeError);
  });

  it('rejects invalid luhnCheckDigit payloads with RangeError', () => {
    expect(() => luhnCheckDigit('')).toThrow(RangeError);
    expect(() => luhnCheckDigit(' - ')).toThrow(RangeError);
    expect(() => luhnCheckDigit('123a')).toThrow(RangeError);
    expect(() => luhnCheckDigit('0'.repeat(64))).toThrow(RangeError);
  });
});
