import { describe, expect, it } from 'vitest';
import {
  type Hsl,
  type Hsv,
  type Rgb,
  hexToRgb,
  hslToRgb,
  hsvToRgb,
  rgbToHex,
  rgbToHsl,
  rgbToHsv,
} from '../src/index';

// Must equal PARITY_DIGEST in packages/py/color-convert/tests/test_adversarial.py.
const PARITY_DIGEST = 456168832;

function digest(): number {
  let acc = 2166136261;
  const feed = (values: number[]): void => {
    for (const v of values) acc = Math.imul(acc ^ v, 16777619) >>> 0;
  };
  for (let r = 0; r < 256; r += 15) {
    for (let g = 0; g < 256; g += 15) {
      for (let b = 0; b < 256; b += 15) {
        const c = { r, g, b };
        const hsl = rgbToHsl(c);
        const hsv = rgbToHsv(c);
        feed([hsl.h, hsl.s, hsl.l, hsv.h, hsv.s, hsv.v]);
        feed([...rgbToHex(c, { hash: false })].map((ch) => Number.parseInt(ch, 16)));
      }
    }
  }
  for (let r = 0; r < 256; r++) {
    const hsl = rgbToHsl({ r, g: 255 - r, b: (r * 7) % 256 });
    feed([hsl.h, hsl.s, hsl.l]);
  }
  for (let h = -720; h < 1081; h += 37) {
    for (const s of [0, 10, 33.3, 50, 99.5, 100]) {
      for (const v of [0, 12.5, 25, 66.6, 100]) {
        for (const hue of [h, h + 0.37]) {
          const a = hslToRgb({ h: hue, s, l: v });
          const b = hsvToRgb({ h: hue, s, v });
          feed([a.r, a.g, a.b, b.r, b.g, b.b]);
        }
      }
    }
  }
  return acc;
}

const bad = (v: unknown): never => v as never;

describe('adversarial', () => {
  it('matches the Python digest', () => {
    expect(digest()).toBe(PARITY_DIGEST);
  });

  it('rejects hostile hex quickly with short messages', () => {
    const start = Date.now();
    const inputs = [
      'a'.repeat(200_000),
      '#'.repeat(200_000),
      `${'ab'.repeat(100_000)}g`,
      '\u00e9'.repeat(150_000),
      `ffffff${'\n'.repeat(100_000)}`,
      '\u{1F600}'.repeat(100_000),
    ];
    for (const text of inputs) {
      let message = '';
      try {
        hexToRgb(text);
      } catch (error) {
        expect(error).toBeInstanceOf(SyntaxError);
        message = (error as Error).message;
      }
      expect(message.length).toBeGreaterThan(0);
      expect(message.length).toBeLessThan(100);
    }
    expect(Date.now() - start).toBeLessThan(20_000);
  });

  it('rejects trailing newline, Unicode digits and case-folding lookalikes', () => {
    for (const text of [
      '#fff\n',
      '\uff11\uff12\uff13',
      '#\u0661\u0662\u0663',
      '\u212a\u212a\u212a',
      '\u017f\u017f\u017f',
    ]) {
      expect(() => hexToRgb(text)).toThrow(SyntaxError);
    }
  });

  it('keeps prototypes untouched and ignores inherited fields', () => {
    const polluted = JSON.parse(
      '{"__proto__":{"r":9},"constructor":{"prototype":{"g":9}},"r":1,"g":2,"b":3}',
    );
    expect(rgbToHsl(polluted)).toEqual(rgbToHsl({ r: 1, g: 2, b: 3 }));
    expect(({} as Record<string, unknown>).r).toBeUndefined();
    expect(({} as Record<string, unknown>).g).toBeUndefined();
    const inherited = Object.create({ r: 1, g: 2, b: 3 });
    expect(() => rgbToHsl(inherited)).toThrow(TypeError);
    expect(() => hslToRgb(Object.create({ h: 0, s: 0, l: 0 }))).toThrow(TypeError);
    const bare = Object.assign(Object.create(null), { r: 1, g: 2, b: 3 });
    expect(rgbToHex(bare)).toBe('#010203');
    const results = [rgbToHsl({ r: 1, g: 2, b: 3 }), hslToRgb({ h: 1, s: 2, l: 3 })];
    for (const out of results) {
      expect(Object.getPrototypeOf(out)).toBe(Object.prototype);
      expect(Object.keys(out)).toHaveLength(3);
    }
  });

  it('ignores inherited option flags', () => {
    const options = Object.create({ uppercase: true, hash: false });
    expect(rgbToHex({ r: 255, g: 128, b: 0 }, options)).toBe('#ff8000');
  });

  it('matches Python on safe-integer boundaries', () => {
    for (const big of [2 ** 53 - 1, 2 ** 53, 2 ** 53 + 1, 1e300, -(2 ** 53)]) {
      expect(() => rgbToHsl({ r: big, g: 0, b: 0 })).toThrow(RangeError);
      expect(() => rgbToHex({ r: 0, g: big, b: 0 })).toThrow(RangeError);
      expect(() => hslToRgb({ h: big, s: 50, l: 50 })).toThrow(RangeError);
      expect(() => hsvToRgb({ h: 0, s: big, v: 50 })).toThrow(RangeError);
    }
  });

  it('enforces the hue limit exactly', () => {
    expect(hslToRgb({ h: 1_000_000, s: 100, l: 50 })).toEqual(
      hslToRgb({ h: 1_000_000 % 360, s: 100, l: 50 }),
    );
    expect(() => hslToRgb({ h: 1_000_001, s: 100, l: 50 })).toThrow(RangeError);
    expect(() => hsvToRgb({ h: -1_000_001, s: 100, v: 50 })).toThrow(RangeError);
  });

  it('rejects NaN and infinities with RangeError', () => {
    for (const value of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      expect(() => rgbToHsl({ r: value, g: 0, b: 0 })).toThrow(RangeError);
      expect(() => hslToRgb({ h: value, s: 50, l: 50 })).toThrow(RangeError);
      expect(() => hslToRgb({ h: 0, s: value, l: 50 })).toThrow(RangeError);
      expect(() => hsvToRgb({ h: 0, s: 50, v: value })).toThrow(RangeError);
    }
  });

  it('rejects non-number fields and non-objects with TypeError', () => {
    for (const value of [true, null, undefined, '1', 1n, [1], {}, Symbol('x')]) {
      expect(() => rgbToHsl({ r: bad(value), g: 0, b: 0 })).toThrow(TypeError);
      expect(() => hsvToRgb({ h: bad(value), s: 50, v: 50 })).toThrow(TypeError);
    }
    for (const value of [null, undefined, 5, 'rgb', true]) {
      expect(() => rgbToHsl(bad(value))).toThrow(TypeError);
      expect(() => rgbToHex(bad(value))).toThrow(TypeError);
    }
    expect(() => rgbToHsl(bad([1, 2, 3]))).toThrow(TypeError);
  });

  it('normalises negative zero', () => {
    expect(Object.is(rgbToHsl({ r: -0, g: -0, b: -0 }).h, 0)).toBe(true);
    expect(Object.is(rgbToHsl({ r: 0, g: 0, b: 0 }).l, 0)).toBe(true);
    expect(hslToRgb({ h: -0, s: 100, l: 50 })).toEqual({ r: 255, g: 0, b: 0 });
    expect(hsvToRgb({ h: -1e-20, s: 100, v: 100 })).toEqual({ r: 255, g: 0, b: 0 });
    expect(rgbToHex({ r: -0, g: 0, b: 0 })).toBe('#000000');
  });

  it('keeps every output channel in range', () => {
    for (let h = -400; h < 800; h += 13) {
      for (let s = 0; s <= 100; s += 20) {
        for (let v = 0; v <= 100; v += 20) {
          const outs: Rgb[] = [hslToRgb({ h, s, l: v } as Hsl), hsvToRgb({ h, s, v } as Hsv)];
          for (const out of outs) {
            for (const ch of [out.r, out.g, out.b]) {
              expect(Number.isInteger(ch) && ch >= 0 && ch <= 255).toBe(true);
            }
          }
        }
      }
    }
  });
});
