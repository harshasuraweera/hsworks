import { describe, expect, it } from 'vitest';
import { scorePassword } from '../src/index';

describe('password-score adversarial', () => {
  it('rejects 100k+ character inputs quickly', () => {
    const start = performance.now();
    expect(() => scorePassword('a'.repeat(200_000))).toThrow(RangeError);
    expect(() => scorePassword('🎉'.repeat(150_000))).toThrow(RangeError);
    const elapsedMs = performance.now() - start;
    expect(elapsedMs).toBeLessThan(500);
  });

  it('handles worst-case 1024-char password with 100 64-char userInputs quickly', () => {
    const userInputs = Array.from(
      { length: 100 },
      (_, i) => `prefix${String(i).padStart(2, '0')}${'z'.repeat(56)}`,
    );
    const password = `${'A1!'.repeat(341)}x`;
    expect(Array.from(password).length).toBe(1024);

    const start = performance.now();
    const res = scorePassword(password, { userInputs });
    const elapsedMs = performance.now() - start;

    expect(res.score).toBe(4);
    expect(res.suggestions).toEqual([]);
    expect(elapsedMs).toBeLessThan(500);
  });

  it('counts lone surrogates as one other code point each', () => {
    // '\ud800' is 1 code point of class `other` (100 -> bpc = 7)
    expect(scorePassword('\ud800')).toEqual({
      score: 0,
      bits: 7,
      warning: '',
      suggestions: ['Use at least 12 characters.', 'Mix uppercase, lowercase, digits and symbols.'],
    });
    expect(scorePassword('\ud800'.repeat(3))).toEqual({
      score: 0,
      bits: 9, // bpc(7) + bitLength(3)=2
      warning: 'Repeated characters are easy to guess.',
      suggestions: [
        'Use at least 12 characters.',
        'Mix uppercase, lowercase, digits and symbols.',
        'Avoid repeated characters.',
      ],
    });
    expect(scorePassword('\ud800'.repeat(1024)).bits).toBe(18); // 7 + bitLength(1024)=11
    expect(() => scorePassword('\ud800'.repeat(1025))).toThrow(RangeError);
  });

  it('handles astral emoji repeats and userInputs code-point bounds', () => {
    // '😀😀😀' -> repeat of length 3, other (bpc=7) -> 7 + 2 = 9
    expect(scorePassword('😀😀😀')).toEqual({
      score: 0,
      bits: 9,
      warning: 'Repeated characters are easy to guess.',
      suggestions: [
        'Use at least 12 characters.',
        'Mix uppercase, lowercase, digits and symbols.',
        'Avoid repeated characters.',
      ],
    });

    const sixtyFour = '😀'.repeat(64);
    const sixtyFive = '😀'.repeat(65);
    expect(scorePassword(sixtyFour, { userInputs: [sixtyFour] })).toEqual({
      score: 0,
      bits: 5,
      warning: 'This password is based on personal information.',
      suggestions: [
        'Mix uppercase, lowercase, digits and symbols.',
        'Avoid common words and personal information.',
      ],
    });
    expect(scorePassword(sixtyFive, { userInputs: [sixtyFive] })).toEqual({
      score: 0,
      bits: 14, // ignored userInput (>64), repeat of 65 -> 7 + bitLength(65)=7
      warning: 'Repeated characters are easy to guess.',
      suggestions: ['Mix uppercase, lowercase, digits and symbols.', 'Avoid repeated characters.'],
    });
  });

  it('uses ASCII-only lowercasing and ignores non-ASCII case folding', () => {
    // 'PASSWORD' -> matches 'password'
    expect(scorePassword('PASSWORD').bits).toBe(7);
    // 'İ' (U+0130), 'ſ' (U+017F), 'K' (U+212A), 'É' (U+00C9) are not ASCII-folded
    expect(scorePassword('PÄSSWORD')).toEqual({
      score: 3,
      bits: 56, // lower(0)? no, upper(26) + other(100) = 126 -> bpc=7, 8*7=56
      warning: '',
      suggestions: ['Use at least 12 characters.', 'Mix uppercase, lowercase, digits and symbols.'],
    });
    expect(scorePassword('İſK').bits).toBe(21); // 3 * bpc(99)=7
    // Combining mark counts as separate `other` code point
    expect(scorePassword('e\u0301')).toEqual({
      score: 0,
      bits: 14, // lower(26)+other(100)=126 -> bpc=7, 2*7=14
      warning: '',
      suggestions: ['Use at least 12 characters.', 'Mix uppercase, lowercase, digits and symbols.'],
    });
  });

  it('classifies ASCII control chars as other and space as symbol', () => {
    // '\t\n\x7f' -> 3 other chars -> bpc = 7, bits = 21
    expect(scorePassword('\t\n\x7f').bits).toBe(21);
    // ' a' -> lower(26) + symbol(33) = 59 -> bpc = bitLength(58) = 6 -> 2*6 = 12
    expect(scorePassword(' a').bits).toBe(12);
  });

  it('applies all 9 leet mappings identically', () => {
    // '@', '4', '3', '1', '!', '0', '$', '5', '7'
    // 'p4$$w0rd' -> 'password'
    expect(scorePassword('p4$$w0rd')).toEqual({
      score: 0,
      bits: 7,
      warning: 'This is a very common password.',
      suggestions: ['Use at least 12 characters.', 'Avoid common words and personal information.'],
    });
    // 'l37m3!n' -> 'letmein'
    expect(scorePassword('l37m3!n').bits).toBe(7);
    // '53cr37' -> 'secret'
    expect(scorePassword('53cr37').bits).toBe(7);
    // 'adm1n' -> 'admin'
    expect(scorePassword('adm1n').bits).toBe(7);
  });

  it('enforces sequence boundaries and mixed case', () => {
    // Non-wrap boundaries: '`ab', 'yz{', '/01', '89:' must NOT become sequences
    expect(scorePassword('`ab').bits).toBe(18); // lower(26)+symbol(33)=59 -> bpc=6, 3*6=18
    expect(scorePassword('yz{').bits).toBe(18);
    expect(scorePassword('/01').bits).toBe(18); // digit(10)+symbol(33)=43 -> bpc=6, 3*6=18
    expect(scorePassword('89:').bits).toBe(18);

    // Descending and mixed-case sequences
    // 'cba' -> lower(26) -> bpc=5, 5 + bitLength(3)=2 + 1 = 8
    expect(scorePassword('cba')).toEqual({
      score: 0,
      bits: 8,
      warning: 'Sequences like abc or 6543 are easy to guess.',
      suggestions: [
        'Use at least 12 characters.',
        'Mix uppercase, lowercase, digits and symbols.',
        'Avoid sequences like abc or 123.',
      ],
    });
    // 'aBcDe' -> lower+upper(52) -> bpc=6, 6 + bitLength(5)=3 + 1 = 10
    expect(scorePassword('aBcDe').bits).toBe(10);
    // '9876' -> digit(10) -> bpc=4, 4 + bitLength(4)=3 + 1 = 8
    expect(scorePassword('9876').bits).toBe(8);
  });

  it('resolves candidate length and priority ties correctly', () => {
    // Dictionary (prio 3) beats sequence (prio 2) on equal length
    expect(scorePassword('1234')).toEqual({
      score: 0,
      bits: 7,
      warning: 'This is a very common password.',
      suggestions: [
        'Use at least 12 characters.',
        'Mix uppercase, lowercase, digits and symbols.',
        'Avoid common words and personal information.',
      ],
    });
    expect(scorePassword('abc', { userInputs: ['abc'] })).toEqual({
      score: 0,
      bits: 5,
      warning: 'This password is based on personal information.',
      suggestions: [
        'Use at least 12 characters.',
        'Mix uppercase, lowercase, digits and symbols.',
        'Avoid common words and personal information.',
      ],
    });

    // Dictionary (prio 3) beats repeat (prio 1) on equal length
    expect(scorePassword('111111').warning).toBe('This is a very common password.');
    expect(scorePassword('aaa', { userInputs: ['aaa'] })).toEqual({
      score: 0,
      bits: 5,
      warning: 'This password is based on personal information.',
      suggestions: [
        'Use at least 12 characters.',
        'Mix uppercase, lowercase, digits and symbols.',
        'Avoid common words and personal information.',
      ],
    });

    // Longer sequence beats shorter dictionary
    expect(scorePassword('abcdef', { userInputs: ['abcd'] })).toEqual({
      score: 0,
      bits: 9,
      warning: 'Sequences like abc or 6543 are easy to guess.',
      suggestions: [
        'Use at least 12 characters.',
        'Mix uppercase, lowercase, digits and symbols.',
        'Avoid sequences like abc or 123.',
      ],
    });

    // User input (cost 5) beats common dictionary (cost 7) on equal length
    expect(scorePassword('password', { userInputs: ['password'] })).toEqual({
      score: 0,
      bits: 5,
      warning: 'This password is based on personal information.',
      suggestions: [
        'Use at least 12 characters.',
        'Mix uppercase, lowercase, digits and symbols.',
        'Avoid common words and personal information.',
      ],
    });
  });

  it('hits exact score thresholds (19/20, 31/32, 43/44, 59/60)', () => {
    // 'a' repeated? No, single chars:
    // Lower+upper -> bpc=6; lower only -> bpc=5; digit only -> bpc=4
    // 19 bits: 'pass' (not dict) no, '111' -> bpc=4 + 2 = 6; 'a1' = 12
    // Wait: 'test' (dict 7) + 'x' (6) + 'y' (6) = 19? 'testxy' -> lower only bpc=5 -> 7+5+5=17.
    // With upper 'T': 'testXy' -> lower+upper bpc=6 -> 7 + 6 + 6 = 19!
    expect(scorePassword('testXy')).toMatchObject({ bits: 19, score: 0 });
    // 'testXyz' -> 7 + 6*3 = 25? Wait: 'X' + 'y' + 'z' -> 'xyz' is NOT sequence because 't' precedes? No, at pos 4 'xyz' IS sequence!
    // Use non-seq: 'testXyZ' -> wait 'xyz'! Use 'testXaB' -> 7 + 6*3 = 25.
    // For 20: lower only (bpc=5) * 4 chars 'azby' -> 20 bits!
    expect(scorePassword('azby')).toMatchObject({ bits: 20, score: 1 });
    // 31 bits: 'testXabQ' -> 7 + 6*4 = 31!
    expect(scorePassword('testXabQ')).toMatchObject({ bits: 31, score: 1 });
    // 32 bits: 8 digits? '19283746' -> bpc=4 * 8 = 32!
    expect(scorePassword('19283746')).toMatchObject({ bits: 32, score: 2 });
    // 43 bits: 'testXabQcd' -> 7 + 6*6 = 43!
    expect(scorePassword('testXabQcd')).toMatchObject({ bits: 43, score: 2 });
    // 44 bits: 11 digits '19283746501' -> bpc=4 * 11 = 44!
    expect(scorePassword('19283746501')).toMatchObject({ bits: 44, score: 3 });
    // 59 bits: 'test' (7) + 'X1!' -> lower+upper+digit+symbol bpc=7 -> 7 + 7*7? 56!
    // Try lower+upper (bpc=6): 'test' (7) + 8 chars? 55. 'john' (user 5) + 9 chars * 6 = 59!
    expect(scorePassword('johnXaQbRcSdE', { userInputs: ['john'] })).toMatchObject({
      bits: 59,
      score: 3,
    });
    // 60 bits: 12 lower chars 'azbycxdwevfu' -> 12 * 5 = 60!
    expect(scorePassword('azbycxdwevfu')).toMatchObject({
      bits: 60,
      score: 4,
      suggestions: [],
    });
  });

  it('is safe against Object.prototype keys in passwords and userInputs', () => {
    const protoKeys = ['__proto__', 'constructor', 'prototype', 'toString', 'valueOf'];
    const before = Object.keys(Object.prototype);
    const res = scorePassword('__proto__constructor', { userInputs: protoKeys });
    expect(res.bits).toBe(10); // '__proto__' (5) + 'constructor' (5)
    expect(res.warning).toBe('');
    expect(Object.keys(Object.prototype)).toEqual(before);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it('returns a fresh suggestions array on each call', () => {
    const first = scorePassword('weak');
    first.suggestions.push('mutated');
    const second = scorePassword('weak');
    expect(second.suggestions).not.toContain('mutated');
  });
});
