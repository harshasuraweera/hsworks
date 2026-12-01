// Spec: specs/password-score.md
// Same shared vectors as packages/py/password-score/tests/test_password_score.py.
import { describe, expect, it } from 'vitest';
import { COMMON_PASSWORDS, scorePassword } from '../src/index';

const SUGGEST_LENGTH = 'Use at least 12 characters.';
const SUGGEST_MIX = 'Mix uppercase, lowercase, digits and symbols.';
const SUGGEST_REPEAT = 'Avoid repeated characters.';
const SUGGEST_SEQUENCE = 'Avoid sequences like abc or 123.';
const SUGGEST_COMMON = 'Avoid common words and personal information.';

const WARNING_COMMON = 'This is a very common password.';
const WARNING_USER = 'This password is based on personal information.';
const WARNING_REPEAT = 'Repeated characters are easy to guess.';
const WARNING_SEQUENCE = 'Sequences like abc or 6543 are easy to guess.';

interface Vector {
  password: string;
  userInputs?: string[];
  score: 0 | 1 | 2 | 3 | 4;
  bits: number;
  warning: string;
  suggestions: string[];
}

const vectors: Vector[] = [
  {
    password: '',
    score: 0,
    bits: 0,
    warning: '',
    suggestions: [SUGGEST_LENGTH, SUGGEST_MIX],
  },
  {
    password: 'password',
    score: 0,
    bits: 7,
    warning: WARNING_COMMON,
    suggestions: [SUGGEST_LENGTH, SUGGEST_MIX, SUGGEST_COMMON],
  },
  {
    password: 'P@ssw0rd!',
    score: 0,
    bits: 14,
    warning: '',
    suggestions: [SUGGEST_LENGTH, SUGGEST_COMMON],
  },
  {
    password: 'aaaaaa',
    score: 0,
    bits: 8,
    warning: WARNING_REPEAT,
    suggestions: [SUGGEST_LENGTH, SUGGEST_MIX, SUGGEST_REPEAT],
  },
  {
    password: 'abcdef',
    score: 0,
    bits: 9,
    warning: WARNING_SEQUENCE,
    suggestions: [SUGGEST_LENGTH, SUGGEST_MIX, SUGGEST_SEQUENCE],
  },
  {
    password: '12345',
    score: 0,
    bits: 7,
    warning: WARNING_COMMON,
    suggestions: [SUGGEST_LENGTH, SUGGEST_MIX, SUGGEST_COMMON],
  },
  {
    password: 'john',
    userInputs: ['John'],
    score: 0,
    bits: 5,
    warning: WARNING_USER,
    suggestions: [SUGGEST_LENGTH, SUGGEST_MIX, SUGGEST_COMMON],
  },
  {
    password: 'john1985',
    userInputs: ['John'],
    score: 1,
    bits: 29,
    warning: '',
    suggestions: [SUGGEST_LENGTH, SUGGEST_MIX, SUGGEST_COMMON],
  },
  {
    password: 'Zebra',
    score: 1,
    bits: 30,
    warning: '',
    suggestions: [SUGGEST_LENGTH, SUGGEST_MIX],
  },
  {
    password: 'qwerty123456',
    score: 0,
    bits: 16,
    warning: '',
    suggestions: [SUGGEST_MIX, SUGGEST_SEQUENCE, SUGGEST_COMMON],
  },
  {
    password: 'Tr0ub4dor&3',
    score: 4,
    bits: 77,
    warning: '',
    suggestions: [],
  },
  {
    password: 'X7#kLm9$Qp2z',
    score: 4,
    bits: 73,
    warning: '',
    suggestions: [],
  },
  {
    password: 'Zx9!Zx9!Zx9!',
    score: 4,
    bits: 84,
    warning: '',
    suggestions: [],
  },
  {
    password: 'correcthorsebatterystaple',
    score: 4,
    bits: 125,
    warning: '',
    suggestions: [],
  },
  {
    password: 'héllo wörld ünï',
    score: 4,
    bits: 120,
    warning: '',
    suggestions: [],
  },
];

describe('scorePassword', () => {
  it.each(vectors)('vector %j', ({ password, userInputs, score, bits, warning, suggestions }) => {
    const result = userInputs ? scorePassword(password, { userInputs }) : scorePassword(password);
    expect(result).toEqual({ score, bits, warning, suggestions });
  });

  it('README examples', () => {
    expect(scorePassword('password')).toEqual({
      score: 0,
      bits: 7,
      warning: 'This is a very common password.',
      suggestions: [
        'Use at least 12 characters.',
        'Mix uppercase, lowercase, digits and symbols.',
        'Avoid common words and personal information.',
      ],
    });
    expect(scorePassword('Tr0ub4dor&3').score).toBe(4);
    expect(scorePassword('john1985', { userInputs: ['John'] }).score).toBe(1);
  });

  it('exposes 100 distinct frozen lowercase ASCII common passwords', () => {
    expect(COMMON_PASSWORDS).toHaveLength(100);
    expect(new Set(COMMON_PASSWORDS).size).toBe(100);
    expect(Object.isFrozen(COMMON_PASSWORDS)).toBe(true);
    for (const word of COMMON_PASSWORDS) {
      expect(word).toMatch(/^[a-z0-9]{4,}$/);
    }
    expect(() => {
      (COMMON_PASSWORDS as string[]).push('extra');
    }).toThrow(TypeError);
  });

  it('handles edge cases from spec', () => {
    // Whitespace-only counts as symbol (0x20, size 33 -> bpc = 6)
    expect(scorePassword('   ')).toEqual({
      score: 0,
      bits: 8,
      warning: WARNING_REPEAT,
      suggestions: [SUGGEST_LENGTH, SUGGEST_MIX, SUGGEST_REPEAT],
    });

    // Emoji counts as 1 code point of class `other` (size 100 -> bpc = 7)
    expect(scorePassword('🎉')).toEqual({
      score: 0,
      bits: 7,
      warning: '',
      suggestions: [SUGGEST_LENGTH, SUGGEST_MIX],
    });

    // Exactly 1024 code points succeeds; 1025 throws RangeError
    expect(scorePassword('a'.repeat(1024)).score).toBe(0);
    expect(() => scorePassword('a'.repeat(1025))).toThrow(RangeError);
    expect(scorePassword('🎉'.repeat(1024)).score).toBe(0);
    expect(() => scorePassword('🎉'.repeat(1025))).toThrow(RangeError);

    // userInputs length filters: empty, 2-char, and >64-char are ignored
    expect(scorePassword('ab', { userInputs: ['', 'ab', 'x'.repeat(65)] })).toEqual(
      scorePassword('ab'),
    );
    expect(scorePassword('x'.repeat(64), { userInputs: ['X'.repeat(64)] })).toEqual({
      score: 0,
      bits: 5,
      warning: WARNING_USER,
      suggestions: [SUGGEST_MIX, SUGGEST_COMMON],
    });
  });

  it('rejects invalid input types and bounds', () => {
    expect(() => scorePassword(42 as unknown as string)).toThrow(TypeError);
    expect(() => scorePassword(null as unknown as string)).toThrow(TypeError);
    expect(() => scorePassword(undefined as unknown as string)).toThrow(TypeError);

    expect(() => scorePassword('abc', null as unknown as { userInputs: string[] })).toThrow(
      TypeError,
    );
    expect(() => scorePassword('abc', [] as unknown as { userInputs: string[] })).toThrow(
      TypeError,
    );
    expect(() => scorePassword('abc', 'bad' as unknown as { userInputs: string[] })).toThrow(
      TypeError,
    );
    expect(() => scorePassword('abc', { userInputs: 'john' as unknown as string[] })).toThrow(
      TypeError,
    );
    expect(() => scorePassword('abc', { userInputs: null as unknown as string[] })).toThrow(
      TypeError,
    );
    expect(() => scorePassword('abc', { userInputs: [123 as unknown as string] })).toThrow(
      TypeError,
    );
    expect(() => scorePassword('abc', { userInputs: [null as unknown as string] })).toThrow(
      TypeError,
    );

    const hundred = Array.from({ length: 100 }, (_, i) => `user${i}`);
    expect(scorePassword('safePass!99', { userInputs: hundred }).bits).toBeGreaterThan(0);

    const hundredOne = Array.from({ length: 101 }, (_, i) => `user${i}`);
    expect(() => scorePassword('abc', { userInputs: hundredOne })).toThrow(RangeError);
  });
});
