// Spec:
//   stripAnsi(text: string): string  - removes CSI (incl. private modes and 8-bit \u009b),
//     OSC (BEL or ESC \ terminated, OSC 8 keeps link text) and two-character escapes.
//     Incomplete/malformed sequences are left untouched.
//   hasAnsi(text: string): boolean   - true if stripAnsi would change the text.
//   Both throw TypeError for non-string input. Linear time on hostile input.
// Same vectors as packages/py/strip-ansi/tests/test_strip_ansi.py.
import { describe, expect, it } from 'vitest';
import { hasAnsi, stripAnsi } from '../src/index';

const E = '\u001b';

const vectors: Array<[string, string]> = [
  ['', ''],
  ['plain text', 'plain text'],
  [`${E}[31mred${E}[0m`, 'red'],
  [`${E}[1;38;5;196mbold${E}[m`, 'bold'],
  [`${E}[38;2;10;20;30mrgb${E}[39m`, 'rgb'],
  [`${E}[2K${E}[1Gline`, 'line'],
  [`${E}[?25lhidden${E}[?25h`, 'hidden'],
  [`${E}[?1049h${E}[H${E}[2Jscreen`, 'screen'],
  ['\u009b31mc1\u009b0m', 'c1'],
  [`${E}]0;window title\u0007text`, 'text'],
  [`${E}]0;window title${E}\\text`, 'text'],
  [`${E}]8;;https://example.com\u0007link${E}]8;;\u0007`, 'link'],
  [`${E}]8;;https://example.com${E}\\link${E}]8;;${E}\\`, 'link'],
  [`a${E}cb${E}7c${E}8d`, 'abcd'],
  [`${E}(Bcharset`, 'charset'],
  ['tab\there\nnewline\r\n', 'tab\there\nnewline\r\n'],
  ['café 日本語 🎉', 'café 日本語 🎉'],
  [`${E}[31m日本語${E}[0m 🎉`, '日本語 🎉'],
  [`${E}[`, `${E}[`],
  [`${E}[31`, `${E}[31`],
  [`${E}`, `${E}`],
  [`${E}]0;no terminator`, `${E}]0;no terminator`],
  [`${E}[1 qcursor`, 'cursor'],
  [`${E}[31\nx`, `${E}[31\nx`],
  [`x${E}`, `x${E}`],
];

describe('stripAnsi', () => {
  it.each(vectors)('%j -> %j', (input, expected) => {
    expect(stripAnsi(input)).toBe(expected);
  });

  it('README example', () => {
    expect(stripAnsi(`${E}[31mError${E}[0m: failed`)).toBe('Error: failed');
    expect(stripAnsi(`${E}]8;;https://example.com\u0007docs${E}]8;;\u0007`)).toBe('docs');
    expect(hasAnsi(`${E}[1mbold${E}[22m`)).toBe(true);
    expect(hasAnsi('plain')).toBe(false);
  });

  it('is idempotent', () => {
    for (const [input] of vectors) {
      expect(stripAnsi(stripAnsi(input))).toBe(stripAnsi(input));
    }
  });

  it('throws TypeError for non-strings', () => {
    for (const bad of [undefined, null, 1, {}, [], Buffer.from('x')]) {
      expect(() => stripAnsi(bad as unknown as string)).toThrow(TypeError);
      expect(() => hasAnsi(bad as unknown as string)).toThrow(TypeError);
    }
    expect(() => stripAnsi(null as unknown as string)).toThrow(/got null/);
  });

  it('handles large input in linear time', () => {
    const big = `${E}[31mred${E}[0m `.repeat(100_000);
    let t = Date.now();
    expect(stripAnsi(big)).toBe('red '.repeat(100_000));
    const hostile = [
      `${E}]`.repeat(100_000),
      `${E}[`.repeat(100_000),
      `${E}[${'1'.repeat(1_000_000)}`,
      `${E}]0;${'x'.repeat(1_000_000)}`,
      `${E}(`.repeat(100_000),
      '\u009b'.repeat(100_000),
    ];
    for (const h of hostile) stripAnsi(h);
    t = Date.now() - t;
    expect(t).toBeLessThan(20000);
  });
});

describe('hasAnsi', () => {
  it.each(vectors)('%j', (input, expected) => {
    expect(hasAnsi(input)).toBe(input !== expected);
  });
});
