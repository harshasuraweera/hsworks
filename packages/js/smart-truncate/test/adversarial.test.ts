// Adversarial tests for smart-truncate. Parity vectors are mirrored in
// packages/py/smart-truncate/tests/test_adversarial.py and must stay identical.
import { describe, expect, it } from 'vitest';
import { truncate } from '../src/index';

type Pos = 'end' | 'start' | 'middle';
const len = (s: string): number => Array.from(s).length;

describe('README examples', () => {
  it('produces the documented output', () => {
    expect(truncate('The quick brown fox jumps', 15)).toBe('The quick…');
    expect(truncate('The quick brown fox', 12, { ellipsis: '...' })).toBe('The quick...');
    expect(truncate('The quick brown fox', 9, { position: 'start' })).toBe('…fox');
    expect(truncate('The quick brown fox jumps over', 20, { position: 'middle' })).toBe(
      'The quick…over',
    );
    expect(truncate('The quick brown', 12, { wordBoundary: false })).toBe('The quick b…');
  });
});

describe('boundaries', () => {
  it('handles maxLength 0 and 1', () => {
    expect(truncate('abc', 0)).toBe('');
    expect(truncate('', 0)).toBe('');
    expect(truncate('abc', 1)).toBe('…');
    expect(truncate('abc', 1, { ellipsis: '...' })).toBe('.');
    expect(truncate('abc', 0, { ellipsis: '' })).toBe('');
    expect(truncate('abc', 1, { ellipsis: '' })).toBe('a');
  });

  it('returns text unchanged when it fits exactly', () => {
    expect(truncate('abc', 3)).toBe('abc');
    expect(truncate('abc', 4)).toBe('abc');
    expect(truncate('abc', 2, { wordBoundary: false })).toBe('a…');
  });

  it('returns a truncated ellipsis when it exceeds the limit', () => {
    expect(truncate('abcdef', 2, { ellipsis: '....' })).toBe('..');
    expect(truncate('abcdef', 3, { ellipsis: '...' })).toBe('...');
    expect(truncate('abcdef', 2, { ellipsis: '😀😀😀' })).toBe('😀😀');
  });

  it('works with an empty ellipsis in every position', () => {
    expect(truncate('hello world', 8, { ellipsis: '' })).toBe('hello');
    expect(truncate('hello world', 8, { ellipsis: '', position: 'start' })).toBe('world');
    expect(truncate('hello world', 6, { ellipsis: '', position: 'middle' })).toBe('helrld');
  });

  it('drops trailing punctuation and whitespace before the ellipsis', () => {
    expect(truncate('Hello, world foo', 9)).toBe('Hello…');
    expect(truncate('Hello...   world foo', 12)).toBe('Hello…');
    expect(truncate('...... foo', 4)).toBe('…');
  });

  it('hard-cuts when no boundary fits', () => {
    expect(truncate('supercalifragilistic', 8)).toBe('superca…');
    expect(truncate('   hello world', 8)).toBe('   hell…');
  });

  it('keeps every invariant for all short strings', () => {
    const alphabet = ['a', ' ', '.', '😀'];
    const strings: string[] = [''];
    let frontier = [''];
    for (let k = 0; k < 4; k++) {
      frontier = frontier.flatMap((p) => alphabet.map((c) => p + c));
      strings.push(...frontier);
    }
    for (const s of strings) {
      for (let max = 0; max <= 5; max++) {
        for (const position of ['end', 'start', 'middle'] as Pos[]) {
          for (const wordBoundary of [true, false]) {
            for (const ellipsis of ['…', '', '..']) {
              const out = truncate(s, max, { position, wordBoundary, ellipsis });
              expect(len(out)).toBeLessThanOrEqual(max);
              if (len(s) <= max) expect(out).toBe(s);
              if (len(s) > max && len(ellipsis) < max) {
                if (position === 'end') {
                  expect(out.endsWith(ellipsis)).toBe(true);
                  expect(s.startsWith(out.slice(0, out.length - ellipsis.length))).toBe(true);
                } else if (position === 'start') {
                  expect(out.startsWith(ellipsis)).toBe(true);
                  expect(s.endsWith(out.slice(ellipsis.length))).toBe(true);
                }
              }
            }
          }
        }
      }
    }
  });
});

describe('unicode', () => {
  it('counts code points and never splits surrogate pairs', () => {
    expect(truncate('😀😀😀😀', 3, { ellipsis: '', wordBoundary: false })).toBe('😀😀😀');
    expect(truncate('😀😀😀😀', 3, { wordBoundary: false })).toBe('😀😀…');
    expect(truncate('😀😀😀😀', 3, { wordBoundary: false, position: 'start' })).toBe('…😀😀');
    expect(truncate('abcdef', 3, { ellipsis: '😀' })).toBe('ab😀');
    expect(truncate('😀😀😀', 3)).toBe('😀😀😀');
  });

  it('counts combining marks and ZWJ as separate code points (documented)', () => {
    expect(truncate('ééé', 3, { wordBoundary: false, ellipsis: '' })).toBe('ée');
    expect(truncate('👨‍👩‍👧', 4, { wordBoundary: false, ellipsis: '' })).toBe('👨‍👩‍');
  });

  it('handles RTL and exotic whitespace', () => {
    expect(truncate('שלום עולם טוב', 10)).toBe('שלום עולם…');
    expect(truncate('日本　語テスト', 5)).toBe('日本…');
    expect(truncate('aaa bbbb cc', 7)).toBe('aaa…');
    expect(truncate('a​b cde', 3, { wordBoundary: false })).toBe('a​…');
  });

  it('treats CJK punctuation as trailing punctuation', () => {
    expect(truncate('你好。 世界和平', 5)).toBe('你好…');
  });
});

describe('large input', () => {
  it('truncates a million characters quickly', () => {
    const text = 'word '.repeat(200_000);
    const out = truncate(text, 100);
    expect(len(out)).toBeLessThanOrEqual(100);
    expect(out.endsWith('…')).toBe(true);
    expect(truncate(text, 2 ** 53)).toBe(text);
    const mid = truncate(text, 1000, { position: 'middle' });
    expect(len(mid)).toBeLessThanOrEqual(1000);
  });

  it('handles one huge unbroken word', () => {
    const out = truncate('x'.repeat(1_000_000), 10);
    expect(out).toBe('xxxxxxxxx…');
  });
});

describe('wrong types and invalid values', () => {
  it('throws TypeError for non-string text and ellipsis', () => {
    for (const v of [null, undefined, 123, ['a'], {}]) {
      expect(() => truncate(v as unknown as string, 5)).toThrow(TypeError);
    }
    for (const v of [null, 1, ['x'], {}]) {
      expect(() => truncate('abc', 1, { ellipsis: v as unknown as string })).toThrow(TypeError);
    }
  });

  it('throws RangeError for invalid maxLength', () => {
    for (const v of [
      -1,
      1.5,
      Number.NaN,
      Number.POSITIVE_INFINITY,
      Number.NEGATIVE_INFINITY,
      '5',
      null,
      undefined,
      true,
      {},
      -0.5,
    ]) {
      expect(() => truncate('abc', v as unknown as number)).toThrow(RangeError);
    }
  });

  it('throws RangeError for an invalid position', () => {
    for (const v of ['END', 'center', '', null, 1]) {
      expect(() => truncate('abc', 1, { position: v as unknown as Pos })).toThrow(RangeError);
    }
  });

  it('accepts -0 and rejects a null options object with a TypeError', () => {
    expect(truncate('abc', -0)).toBe('');
    expect(() => truncate('abc', 1, null as unknown as undefined)).toThrow(TypeError);
  });
});

describe('cross-language parity vectors', () => {
  const vectors: [string, number, Pos, boolean, string, string][] = [
    ['The quick brown fox', 10, 'middle', true, '…', 'The…fox'],
    ['The quick brown fox', 10, 'start', true, '...', '...fox'],
    ['a b c d e f g', 6, 'end', true, '…', 'a b c…'],
    ['a b c d e f g', 6, 'middle', false, '--', 'a -- g'],
    ['😀 😀 😀 😀', 5, 'middle', true, '…', '😀…😀'],
    ['  lead and trail  ', 9, 'end', true, '…', '  lead…'],
    ['one,two;three', 8, 'end', false, '…', 'one,two…'],
    ['שלום עולם טוב', 8, 'start', true, '…', '…טוב'],
    ['x\ty\nz w', 4, 'end', true, '', 'x\ty'],
  ];
  it.each(vectors)(
    'truncate(%j, %j, %s, %s, %j)',
    (text, max, position, wb, ellipsis, expected) => {
      expect(truncate(text, max, { position, wordBoundary: wb, ellipsis })).toBe(expected);
    },
  );
});
