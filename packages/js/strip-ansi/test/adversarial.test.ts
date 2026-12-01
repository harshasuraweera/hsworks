// Adversarial tests for strip-ansi. Parity vectors are mirrored in
// packages/py/strip-ansi/tests/test_adversarial.py and must stay identical.
import { describe, expect, it } from 'vitest';
import { hasAnsi, stripAnsi } from '../src/index';

const E = '\u001b';
const BEL = '\u0007';
const C1 = '\u009b';

describe('README examples', () => {
  it('produces the documented output', () => {
    expect(stripAnsi('\u001b[31mError\u001b[0m: failed')).toBe('Error: failed');
    expect(stripAnsi('\u001b]8;;https://example.com\u0007docs\u001b]8;;\u0007')).toBe('docs');
    expect(hasAnsi('\u001b[1mbold\u001b[22m')).toBe(true);
    expect(hasAnsi('plain')).toBe(false);
  });
});

describe('boundaries', () => {
  it('handles empty and one-character input', () => {
    expect(stripAnsi('')).toBe('');
    expect(stripAnsi(E)).toBe(E);
    expect(stripAnsi(C1)).toBe(C1);
    expect(hasAnsi('')).toBe(false);
    expect(hasAnsi(E)).toBe(false);
  });

  it('leaves incomplete and malformed sequences alone', () => {
    for (const s of [
      `${E}[`,
      `${E}[31`,
      `${E}[31é`,
      `${E}]0;title`,
      `a${E}`,
      `${E}€`,
      `${E}${E}`,
      `${E}[ 1m`,
      `${C1}31`,
    ]) {
      expect(stripAnsi(s)).toBe(s);
      expect(hasAnsi(s)).toBe(false);
    }
  });

  it('removes the shortest complete sequence only', () => {
    expect(stripAnsi(`${E}[${E}[31mX`)).toBe(`${E}[X`);
    expect(stripAnsi(`${E}[31m${E}[`)).toBe(`${E}[`);
    expect(stripAnsi(`${E}[m`)).toBe('');
    expect(stripAnsi(`${E}[3~`)).toBe('');
    expect(stripAnsi(`${E}[1 q`)).toBe('');
  });

  it('strips CSI variants, 8-bit CSI, simple escapes and OSC terminators', () => {
    expect(stripAnsi(`${E}[?25lx${E}[?25h`)).toBe('x');
    expect(stripAnsi(`${E}[38;2;1;2;3mX${E}[0m`)).toBe('X');
    expect(stripAnsi(`${C1}31mX`)).toBe('X');
    expect(stripAnsi(`${E}cX${E}7${E}(B`)).toBe('X');
    expect(stripAnsi(`${E} F`)).toBe('');
    expect(stripAnsi(`${E}]0;t${E}\\x`)).toBe('x');
    expect(stripAnsi(`${E}]0;t${BEL}x`)).toBe('x');
  });

  it('keeps an OSC with a lone ESC inside until a real terminator', () => {
    expect(stripAnsi(`${E}]0;a${E}b${BEL}x`)).toBe('x');
  });
});

describe('unicode', () => {
  it('leaves combining marks, emoji, ZWJ sequences, RTL and surrogate pairs untouched', () => {
    const text = 'é 😀 👨‍👩‍👧 שלום مرحبا 𝒳';
    expect(stripAnsi(text)).toBe(text);
    expect(stripAnsi(`${E}[1m${text}${E}[0m`)).toBe(text);
    expect(hasAnsi(text)).toBe(false);
  });

  it('does not eat text adjacent to a sequence', () => {
    expect(stripAnsi(`😀${E}[31m😀`)).toBe('😀😀');
    expect(stripAnsi(`e${E}[31ḿ`)).toBe('é');
  });
});

describe('large input', () => {
  it('handles a million plain characters', () => {
    const s = 'x'.repeat(1_000_000);
    expect(stripAnsi(s)).toBe(s);
  });

  it('strips 200k adjacent sequences', () => {
    expect(stripAnsi(`${E}[31m`.repeat(200_000))).toBe('');
  });

  it('stays fast on hostile unterminated input', () => {
    const start = Date.now();
    for (const s of [
      `${E}]`.repeat(100_000),
      `${E}[`.repeat(100_000),
      `${E}[${'0'.repeat(1_000_000)}`,
      `${E}]${'a'.repeat(1_000_000)}`,
      `${E} `.repeat(100_000),
      `${C1}`.repeat(100_000),
    ]) {
      expect(stripAnsi(s)).toBe(s);
    }
    expect(Date.now() - start).toBeLessThan(10000);
  });
});

describe('wrong types', () => {
  it('throws TypeError from both functions', () => {
    for (const v of [null, undefined, 123, Number.NaN, ['a'], {}, Symbol('x'), new String('a')]) {
      expect(() => stripAnsi(v as string)).toThrow(TypeError);
      expect(() => hasAnsi(v as string)).toThrow(TypeError);
    }
  });
});

describe('cross-language parity vectors', () => {
  const vectors: [string, string][] = [
    [`${E}[31mred${E}[0m`, 'red'],
    [`${E}]8;;http://x${BEL}link${E}]8;;${BEL}`, 'link'],
    [`${E}]0;title${E}\\body`, 'body'],
    [`${E}]0;unterminated ${E}[31mred`, `${E}]0;unterminated red`],
    [`${E}]0;t${BEL}${E}]unterminated`, `${E}]unterminated`],
    [`${E}[1;2;3;4;5;6;7;8;9mx`, 'x'],
    [`${E}[?1049h${E}[2J${E}[Hhi`, 'hi'],
    [`${C1}0m${E}[0m`, ''],
    [`${E}#8${E}=${E}>`, ''],
    [`${E}${E}[31mx`, `${E}x`],
    ['plain \u0000\u0007\u007f text', 'plain \u0000\u0007\u007f text'],
    [`${E}[31m😀${E}[0ḿ`, '😀́'],
  ];
  it.each(vectors)('stripAnsi(%j)', (input, expected) => {
    expect(stripAnsi(input)).toBe(expected);
    expect(hasAnsi(input)).toBe(expected !== input);
  });
});
