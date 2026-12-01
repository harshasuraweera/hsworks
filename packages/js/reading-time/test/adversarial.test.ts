// Adversarial tests for reading-time. Parity vectors are mirrored in
// packages/py/reading-time/tests/test_adversarial.py and must stay identical.
import { describe, expect, it } from 'vitest';
import { readingTime, wordCount } from '../src/index';

// biome-ignore lint/suspicious/noExplicitAny: deliberately invalid arguments
type Loose = any;

// [text, words, minutes, ms, text] with the default speeds
const VECTORS: [string, number, number, number, string][] = [
  ['', 0, 0, 0, '0 min read'],
  ['   ', 0, 0, 0, '0 min read'],
  ['!?.,', 0, 0, 0, '0 min read'],
  ['word', 1, 0.005, 300, '1 min read'],
  ['one two  three\tfour\nfive', 5, 0.025, 1500, '1 min read'],
  ["Don't panic: well-known fact", 4, 0.02, 1200, '1 min read'],
  ["don’t well‐known a--b -a a- 'tis", 7, 0.035, 2100, '1 min read'],
  ["rock'n'roll co-op", 2, 0.01, 600, '1 min read'],
  ['1,000 3.14 $5.99 R2-D2 3D C++', 9, 0.045, 2700, '1 min read'],
  ['x_y a_b', 4, 0.02, 1200, '1 min read'],
  ['naïve café', 2, 0.01, 600, '1 min read'],
  ['café é́', 2, 0.01, 600, '1 min read'],
  ['́abc', 1, 0.005, 300, '1 min read'],
  ['👨‍👩‍👧 😀😀', 0, 0, 0, '0 min read'],
  ['日本語', 3, 0.006, 360, '1 min read'],
  ['日本語 text mixed日本text', 8, 0.025, 1500, '1 min read'],
  ['ひらがな カタカナ ｶﾀｶﾅ', 12, 0.024, 1440, '1 min read'],
  ['한국어 텍스트', 6, 0.012, 720, '1 min read'],
  ['𠀀𠀁 𪛟 𱍐', 4, 0.008, 480, '1 min read'],
  ['كتاب جميل ١٢٣', 3, 0.015, 900, '1 min read'],
  ['שלום עולם', 2, 0.01, 600, '1 min read'],
  ['สวัสดีครับ', 1, 0.005, 300, '1 min read'],
  ['ＡＢＣ Ⅷ ǅ', 3, 0.015, 900, '1 min read'],
  ['İstanbul straße', 2, 0.01, 600, '1 min read'],
  ['<p>one</p> <b>two</b>', 2, 0.01, 600, '1 min read'],
  ['<!-- hidden --> shown', 1, 0.005, 300, '1 min read'],
  ['<!-- unterminated three four', 3, 0.015, 900, '1 min read'],
  ['a < b and 3 <4', 5, 0.025, 1500, '1 min read'],
  ['<a href="x y">link</a>', 1, 0.005, 300, '1 min read'],
  ['http://example.com/a?b=1&c=2 end', 2, 0.01, 600, '1 min read'],
  ['visit www.example.com/path, now', 3, 0.015, 900, '1 min read'],
  ['HTTPS://EXAMPLE.COM/X', 1, 0.005, 300, '1 min read'],
  ['https://a.b/c<d>e', 2, 0.01, 600, '1 min read'],
  ['a b c　d', 4, 0.02, 1200, '1 min read'],
  ['a​b', 2, 0.01, 600, '1 min read'],
  ['# Title\n\n* item\n```\ncode here\n```', 4, 0.02, 1200, '1 min read'],
  ['x@y.com', 3, 0.015, 900, '1 min read'],
  ['\u0000a\u0000b', 2, 0.01, 600, '1 min read'],
  ['\ud800 lone \udfff', 1, 0.005, 300, '1 min read'],
];

function time(fn: () => unknown): number {
  const t = performance.now();
  fn();
  return performance.now() - t;
}

describe('README examples', () => {
  it('produces the documented output', () => {
    expect(readingTime('word '.repeat(500))).toEqual({
      words: 500,
      minutes: 2.5,
      ms: 150000,
      text: '3 min read',
    });
    expect(readingTime('word '.repeat(150), { wordsPerMinute: 100 }).text).toBe('2 min read');
    expect(readingTime('日本語'.repeat(250))).toEqual({
      words: 750,
      minutes: 1.5,
      ms: 90000,
      text: '2 min read',
    });
    expect(readingTime('')).toEqual({ words: 0, minutes: 0, ms: 0, text: '0 min read' });
    expect(wordCount("Don't panic: well-known fact")).toBe(4);
  });
});

describe('boundaries', () => {
  it('rounds the label up at exact multiples of the speed', () => {
    expect(readingTime('a '.repeat(200)).text).toBe('1 min read');
    expect(readingTime('a '.repeat(201)).text).toBe('2 min read');
    expect(readingTime('日'.repeat(500)).text).toBe('1 min read');
    expect(readingTime('日'.repeat(501)).text).toBe('2 min read');
  });

  it('shows at least 1 minute for any word and 0 for none', () => {
    expect(readingTime('a').text).toBe('1 min read');
    expect(readingTime('!!! --- ...').text).toBe('0 min read');
    expect(readingTime('😀').words).toBe(0);
  });

  it('accepts extreme but valid speeds', () => {
    expect(readingTime('a b', { wordsPerMinute: 1e9 }).text).toBe('1 min read');
    expect(readingTime('a b c', { wordsPerMinute: 0.1 })).toEqual({
      words: 3,
      minutes: 30,
      ms: 1800000,
      text: '30 min read',
    });
    expect(readingTime('a', { wordsPerMinute: undefined }).words).toBe(1);
  });
});

describe('wrong types and bad options', () => {
  it('throws TypeError for non-string text', () => {
    for (const v of [null, undefined, 1, true, {}, [], ['a'], Symbol('x'), 1n, new String('a')]) {
      expect(() => wordCount(v as Loose)).toThrow(TypeError);
      expect(() => readingTime(v as Loose)).toThrow(TypeError);
    }
  });

  it('throws TypeError for non-number speeds', () => {
    for (const v of ['200', null, true, {}, [], 1n]) {
      expect(() => readingTime('a', { wordsPerMinute: v as Loose })).toThrow(TypeError);
      expect(() => readingTime('a', { cjkCharsPerMinute: v as Loose })).toThrow(TypeError);
    }
    expect(() => readingTime('a', null as Loose)).toThrow(TypeError);
  });

  it('throws RangeError for zero, negative, NaN and infinite speeds', () => {
    for (const v of [
      0,
      -0,
      -1,
      Number.NaN,
      Number.POSITIVE_INFINITY,
      Number.NEGATIVE_INFINITY,
      Number('1e400'),
    ]) {
      expect(() => readingTime('a', { wordsPerMinute: v })).toThrow(RangeError);
      expect(() => readingTime('a', { cjkCharsPerMinute: v })).toThrow(RangeError);
    }
  });

  it('validates speeds even for empty text', () => {
    expect(() => readingTime('', { wordsPerMinute: 0 })).toThrow(RangeError);
  });

  it('throws RangeError when a tiny speed makes the estimate overflow', () => {
    expect(() => readingTime('a b c', { wordsPerMinute: 1e-320 })).toThrow(RangeError);
    expect(() => readingTime('日本', { cjkCharsPerMinute: 1e-320 })).toThrow(RangeError);
  });
});

describe('Unicode', () => {
  it('counts combining marks inside words, not as words', () => {
    expect(wordCount('café')).toBe(1);
    expect(wordCount('é́')).toBe(1);
    expect(wordCount('́abc')).toBe(1);
    expect(wordCount('́')).toBe(0);
  });

  it('ignores emoji, ZWJ sequences and symbols', () => {
    expect(wordCount('👨‍👩‍👧 😀😀')).toBe(0);
    expect(wordCount('a😀b')).toBe(2);
    expect(wordCount('a​b')).toBe(2);
  });

  it('counts RTL scripts and Arabic-Indic digits as words', () => {
    expect(wordCount('كتاب جميل ١٢٣')).toBe(3);
    expect(wordCount('שלום עולם')).toBe(2);
    expect(wordCount('a ‏ שלום ‏ b')).toBe(3);
  });

  it('counts each CJK character, including non-BMP ideographs, once', () => {
    expect(wordCount('𠀀𠀁')).toBe(2);
    expect(wordCount('日本語 text mixed日本text')).toBe(8);
    expect(wordCount('한국어 텍스트')).toBe(6);
    expect(wordCount('が')).toBe(1);
  });

  it('joins words across apostrophes and hyphens only when a word follows', () => {
    expect(wordCount("don't well-known rock'n'roll")).toBe(3);
    expect(wordCount('don’t well‐known')).toBe(2);
    expect(wordCount("a-- b- -c 'd e'")).toBe(5);
    expect(wordCount('a--b')).toBe(2);
  });

  it('survives lone surrogates and NUL', () => {
    expect(wordCount('\ud800 lone \udfff')).toBe(1);
    expect(wordCount('\u0000a\u0000b')).toBe(2);
  });

  it('does not count halfwidth voiced sound marks as words', () => {
    expect(wordCount('ｶﾞｷﾞｸﾞ')).toBe(3);
    expect(wordCount('ﾊﾟ')).toBe(1);
  });
});

describe('HTML and URLs', () => {
  it('strips tags and comments', () => {
    expect(wordCount('<p>one</p><b>two</b>')).toBe(2);
    expect(wordCount('<!-- hidden --> shown')).toBe(1);
    expect(wordCount('<a href="x>y">z</a>')).toBe(2);
    expect(wordCount('<!-- unterminated three four')).toBe(3);
  });

  it('keeps a lone < and counts URLs as one word', () => {
    expect(wordCount('a < b and 3 <4')).toBe(5);
    expect(wordCount('http://example.com/a?b=1&c=2 end')).toBe(2);
    expect(wordCount('HTTPS://EXAMPLE.COM/X')).toBe(1);
    expect(wordCount('https://a.b/c<d>e')).toBe(2);
    expect(wordCount('httpſ://x.y')).toBe(3);
    expect(wordCount('visit www.example.com/path, now')).toBe(3);
  });
});

describe('very large and hostile inputs', () => {
  it('counts a million words', () => {
    expect(wordCount('word '.repeat(1_000_000))).toBe(1_000_000);
  });

  it('counts a million CJK characters and a million-mark word', () => {
    expect(wordCount('日'.repeat(1_000_000))).toBe(1_000_000);
    expect(wordCount(`a${'́'.repeat(1_000_000)}`)).toBe(1);
  });

  it('counts 400k words well within a generous time bound', () => {
    expect(time(() => wordCount('word '.repeat(400_000)))).toBeLessThan(5000);
  });

  it('handles many unclosed tags', () => {
    expect(wordCount('<a '.repeat(100_000))).toBe(100_000);
    expect(wordCount('<a b'.repeat(100_000))).toBe(200_000);
  });

  it('stays fast for repeated unterminated comment openers', () => {
    expect(wordCount('<!--'.repeat(50_000))).toBe(0);
    expect(time(() => wordCount('<!--'.repeat(50_000)))).toBeLessThan(2000);
  });
});

describe('cross-language parity vectors', () => {
  it('matches the expected outputs shared with Python', () => {
    for (const [text, words, minutes, ms, label] of VECTORS) {
      const r = readingTime(text);
      expect([r.words, r.minutes, r.ms, r.text, wordCount(text)]).toEqual([
        words,
        minutes,
        ms,
        label,
        words,
      ]);
    }
  });

  it('matches shared vectors for custom speeds', () => {
    const o = { wordsPerMinute: 137, cjkCharsPerMinute: 333 };
    expect(readingTime('a b c d e', o)).toEqual({
      words: 5,
      minutes: 0.0364963503649635,
      ms: 2190,
      text: '1 min read',
    });
    expect(readingTime('日本 a', o)).toEqual({
      words: 3,
      minutes: 0.013305276078998706,
      ms: 798,
      text: '1 min read',
    });
    expect(
      readingTime(`${'日本語 '.repeat(7)}x y`, { wordsPerMinute: 7.5, cjkCharsPerMinute: 12.25 }),
    ).toEqual({ words: 23, minutes: 1.9809523809523808, ms: 118857, text: '2 min read' });
  });
});
