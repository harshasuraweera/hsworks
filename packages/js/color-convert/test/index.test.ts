import { describe, expect, it } from 'vitest';
import { hexToRgb, hslToRgb, hsvToRgb, rgbToHex, rgbToHsl, rgbToHsv } from '../src/index';

const bad = (v: unknown): never => v as never;

// Shared with packages/py/color-convert/tests/test_color_convert.py.
const FORWARD: Array<[number, number, number, [number, number, number], [number, number, number]]> =
  [
    [255, 0, 0, [0, 100, 50], [0, 100, 100]],
    [0, 255, 0, [120, 100, 50], [120, 100, 100]],
    [0, 0, 255, [240, 100, 50], [240, 100, 100]],
    [255, 255, 255, [0, 0, 100], [0, 0, 100]],
    [0, 0, 0, [0, 0, 0], [0, 0, 0]],
    [128, 128, 128, [0, 0, 50], [0, 0, 50]],
    [255, 128, 0, [30, 100, 50], [30, 100, 100]],
    [18, 52, 86, [210, 65, 20], [210, 79, 34]],
    [250, 128, 114, [6, 93, 71], [6, 54, 98]],
    [10, 200, 100, [148, 90, 41], [148, 95, 78]],
    [254, 254, 255, [240, 100, 100], [240, 0, 100]],
  ];

const HSL_TO_RGB: Array<[number, number, number, [number, number, number]]> = [
  [0, 100, 50, [255, 0, 0]],
  [210, 100, 50, [0, 128, 255]],
  [360, 100, 50, [255, 0, 0]],
  [-120, 100, 50, [0, 0, 255]],
  [210, 65, 20, [18, 51, 84]],
  [300, 100, 25, [128, 0, 128]],
  [0, 0, 100, [255, 255, 255]],
];

const HSV_TO_RGB: Array<[number, number, number, [number, number, number]]> = [
  [0, 100, 100, [255, 0, 0]],
  [210, 100, 50, [0, 64, 128]],
  [120, 50, 50, [64, 128, 64]],
  [359, 100, 100, [255, 0, 4]],
  [60, 100, 100, [255, 255, 0]],
];

describe('rgbToHsl and rgbToHsv', () => {
  it.each(FORWARD)('converts %i,%i,%i', (r, g, b, hsl, hsv) => {
    expect(rgbToHsl({ r, g, b })).toEqual({ h: hsl[0], s: hsl[1], l: hsl[2] });
    expect(rgbToHsv({ r, g, b })).toEqual({ h: hsv[0], s: hsv[1], v: hsv[2] });
  });

  it('resolves hue ties and wraps negative hues', () => {
    expect(rgbToHsl({ r: 255, g: 255, b: 0 }).h).toBe(60);
    expect(rgbToHsl({ r: 0, g: 255, b: 255 }).h).toBe(180);
    expect(rgbToHsl({ r: 255, g: 0, b: 255 }).h).toBe(300);
    expect(rgbToHsv({ r: 255, g: 0, b: 1 }).h).toBe(0);
    expect(rgbToHsv({ r: 255, g: 0, b: 128 }).h).toBe(330);
  });

  it('wraps a rounded hue of 360 to 0', () => {
    expect(rgbToHsl({ r: 255, g: 0, b: 0 }).h).toBe(0);
    expect(rgbToHsl({ r: 255, g: 0, b: 1 }).h).toBe(0);
    expect(rgbToHsl({ r: 255, g: 0, b: 6 }).h).toBe(359);
    expect(rgbToHsl({ r: 255, g: 1, b: 0 }).h).toBe(0);
  });

  it('ignores extra properties', () => {
    expect(rgbToHsl({ r: 1, g: 2, b: 3, extra: 'x' } as never)).toEqual(
      rgbToHsl({ r: 1, g: 2, b: 3 }),
    );
  });

  it('validates input', () => {
    expect(() => rgbToHsl(bad(null))).toThrow(TypeError);
    expect(() => rgbToHsl(bad({ r: 1, g: 2 }))).toThrow(/missing own property "b"/);
    expect(() => rgbToHsv(bad({ r: '1', g: 2, b: 3 }))).toThrow(TypeError);
    expect(() => rgbToHsl({ r: 1.5, g: 0, b: 0 })).toThrow(RangeError);
    expect(() => rgbToHsl({ r: 256, g: 0, b: 0 })).toThrow(RangeError);
    expect(() => rgbToHsv({ r: 0, g: -1, b: 0 })).toThrow(/^rgbToHsv: "g"/);
  });
});

describe('hslToRgb', () => {
  it.each(HSL_TO_RGB)('converts %f,%f,%f', (h, s, l, rgb) => {
    expect(hslToRgb({ h, s, l })).toEqual({ r: rgb[0], g: rgb[1], b: rgb[2] });
  });

  it('collapses at the extremes', () => {
    expect(hslToRgb({ h: 123, s: 50, l: 0 })).toEqual({ r: 0, g: 0, b: 0 });
    expect(hslToRgb({ h: 123, s: 50, l: 100 })).toEqual({ r: 255, g: 255, b: 255 });
    expect(hslToRgb({ h: 123, s: 0, l: 50 })).toEqual({ r: 128, g: 128, b: 128 });
  });

  it('covers all six sectors', () => {
    const out = [0, 60, 120, 180, 240, 300].map((h) => hslToRgb({ h, s: 100, l: 50 }));
    expect(out).toEqual([
      { r: 255, g: 0, b: 0 },
      { r: 255, g: 255, b: 0 },
      { r: 0, g: 255, b: 0 },
      { r: 0, g: 255, b: 255 },
      { r: 0, g: 0, b: 255 },
      { r: 255, g: 0, b: 255 },
    ]);
  });

  it('accepts fractions and large hues', () => {
    expect(hslToRgb({ h: 0.5, s: 99.5, l: 49.5 })).toEqual(
      hslToRgb({ h: 360.5, s: 99.5, l: 49.5 }),
    );
    expect(hslToRgb({ h: 1_000_000, s: 100, l: 50 })).toEqual(
      hslToRgb({ h: 1_000_000 - 360 * 2777, s: 100, l: 50 }),
    );
  });

  it('validates input', () => {
    expect(() => hslToRgb({ h: 0, s: 101, l: 50 })).toThrow(RangeError);
    expect(() => hslToRgb({ h: 0, s: 50, l: -1 })).toThrow(RangeError);
    expect(() => hslToRgb({ h: Number.NaN, s: 50, l: 50 })).toThrow(/^hslToRgb: "h"/);
    expect(() => hslToRgb(bad('x'))).toThrow(TypeError);
    expect(() => hslToRgb(bad({ h: 0, s: 0 }))).toThrow(TypeError);
  });
});

describe('hsvToRgb', () => {
  it.each(HSV_TO_RGB)('converts %f,%f,%f', (h, s, v, rgb) => {
    expect(hsvToRgb({ h, s, v })).toEqual({ r: rgb[0], g: rgb[1], b: rgb[2] });
  });

  it('collapses at the extremes', () => {
    expect(hsvToRgb({ h: 200, s: 100, v: 0 })).toEqual({ r: 0, g: 0, b: 0 });
    expect(hsvToRgb({ h: 200, s: 0, v: 100 })).toEqual({ r: 255, g: 255, b: 255 });
  });

  it('covers the remaining sectors', () => {
    expect(hsvToRgb({ h: 180, s: 100, v: 100 })).toEqual({ r: 0, g: 255, b: 255 });
    expect(hsvToRgb({ h: 240, s: 100, v: 100 })).toEqual({ r: 0, g: 0, b: 255 });
    expect(hsvToRgb({ h: 300, s: 100, v: 100 })).toEqual({ r: 255, g: 0, b: 255 });
    expect(hsvToRgb({ h: -60, s: 100, v: 100 })).toEqual({ r: 255, g: 0, b: 255 });
  });

  it('validates input', () => {
    expect(() => hsvToRgb({ h: 0, s: 0, v: 101 })).toThrow(RangeError);
    expect(() => hsvToRgb({ h: Number.POSITIVE_INFINITY, s: 0, v: 0 })).toThrow(RangeError);
    expect(() => hsvToRgb({ h: 1_000_001, s: 0, v: 0 })).toThrow(RangeError);
    expect(() => hsvToRgb(bad(undefined))).toThrow(TypeError);
  });
});

describe('hexToRgb', () => {
  it.each([
    ['#ff8000', { r: 255, g: 128, b: 0 }],
    ['FFF', { r: 255, g: 255, b: 255 }],
    ['#abc', { r: 170, g: 187, b: 204 }],
    ['#AbCdEf', { r: 171, g: 205, b: 239 }],
    ['000000', { r: 0, g: 0, b: 0 }],
  ])('parses %s', (hex, rgb) => {
    expect(hexToRgb(hex)).toEqual(rgb);
  });

  it.each([
    '#ggg',
    '#ff',
    '#ff80000',
    '',
    '#12345',
    ' #fff',
    '#fff ',
    '##fff',
    '#ffff',
    '#ffffffff',
    '１２３',
  ])('rejects %j', (hex) => {
    expect(() => hexToRgb(hex)).toThrow(SyntaxError);
  });

  it('uses the function name and the input in the message', () => {
    expect(() => hexToRgb('#ggg')).toThrow('hexToRgb: invalid hex colour "#ggg"');
    expect(() => hexToRgb('g'.repeat(40))).toThrow(
      `hexToRgb: invalid hex colour "${'g'.repeat(32)}..."`,
    );
  });

  it('rejects non-strings', () => {
    for (const value of [null, undefined, 123, {}, ['#fff']]) {
      expect(() => hexToRgb(bad(value))).toThrow(TypeError);
    }
  });
});

describe('rgbToHex', () => {
  it('formats with defaults and options', () => {
    expect(rgbToHex({ r: 255, g: 128, b: 0 })).toBe('#ff8000');
    expect(rgbToHex({ r: 255, g: 128, b: 0 }, { uppercase: true })).toBe('#FF8000');
    expect(rgbToHex({ r: 255, g: 128, b: 0 }, { hash: false })).toBe('ff8000');
    expect(rgbToHex({ r: 171, g: 205, b: 239 }, { hash: false, uppercase: true })).toBe('ABCDEF');
    expect(rgbToHex({ r: 0, g: 0, b: 0 })).toBe('#000000');
    expect(rgbToHex({ r: 17, g: 17, b: 17 }, {})).toBe('#111111');
    expect(rgbToHex({ r: 1, g: 2, b: 3 }, { uppercase: undefined, hash: undefined })).toBe(
      '#010203',
    );
  });

  it('round trips through hexToRgb', () => {
    for (const rgb of [
      { r: 1, g: 2, b: 3 },
      { r: 255, g: 254, b: 253 },
    ]) {
      expect(hexToRgb(rgbToHex(rgb))).toEqual(rgb);
    }
  });

  it('validates input', () => {
    expect(() => rgbToHex({ r: 256, g: 0, b: 0 })).toThrow(RangeError);
    expect(() => rgbToHex({ r: 1.5, g: 0, b: 0 })).toThrow(RangeError);
    expect(() => rgbToHex(bad({ r: 0, g: 0 }))).toThrow(TypeError);
    expect(() => rgbToHex({ r: 0, g: 0, b: 0 }, bad(null))).toThrow(TypeError);
    expect(() => rgbToHex({ r: 0, g: 0, b: 0 }, bad('x'))).toThrow(TypeError);
    expect(() => rgbToHex({ r: 0, g: 0, b: 0 }, bad({ uppercase: 1 }))).toThrow(
      /options.uppercase/,
    );
    expect(() => rgbToHex({ r: 0, g: 0, b: 0 }, bad({ hash: null }))).toThrow(/options.hash/);
  });
});

describe('README examples', () => {
  it('matches the usage block', () => {
    expect(hexToRgb('#ff8000')).toEqual({ r: 255, g: 128, b: 0 });
    expect(rgbToHex({ r: 255, g: 128, b: 0 })).toBe('#ff8000');
    expect(rgbToHsl({ r: 18, g: 52, b: 86 })).toEqual({ h: 210, s: 65, l: 20 });
    expect(hslToRgb({ h: 210, s: 100, l: 50 })).toEqual({ r: 0, g: 128, b: 255 });
    expect(rgbToHsv({ r: 18, g: 52, b: 86 })).toEqual({ h: 210, s: 79, v: 34 });
    expect(hsvToRgb({ h: 120, s: 50, v: 50 })).toEqual({ r: 64, g: 128, b: 64 });
  });

  it('matches the error and lossy round trip examples', () => {
    expect(() => hexToRgb('#ggg')).toThrow(SyntaxError);
    expect(hslToRgb(rgbToHsl({ r: 18, g: 52, b: 86 }))).toEqual({ r: 18, g: 51, b: 84 });
    expect(hslToRgb({ h: -120, s: 100, l: 50 })).toEqual({ r: 0, g: 0, b: 255 });
  });
});
