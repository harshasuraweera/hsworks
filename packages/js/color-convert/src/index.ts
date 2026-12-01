/**
 * Convert sRGB colours between hex strings, RGB, HSL and HSV with fully
 * specified formulas and rounding. All results are integers.
 *
 * @packageDocumentation
 */

/** An sRGB colour. Every channel is an integer from 0 to 255. */
export interface Rgb {
  r: number;
  g: number;
  b: number;
}

/** An HSL colour. `h` is in degrees (0..359), `s` and `l` are percentages (0..100). */
export interface Hsl {
  h: number;
  s: number;
  l: number;
}

/** An HSV colour. `h` is in degrees (0..359), `s` and `v` are percentages (0..100). */
export interface Hsv {
  h: number;
  s: number;
  v: number;
}

/** Options for {@link rgbToHex}. */
export interface RgbToHexOptions {
  /** Use uppercase hex digits. Defaults to `false`. */
  uppercase?: boolean;
  /** Prefix the result with `#`. Defaults to `true`. */
  hash?: boolean;
}

const HEX_RE = /^#?([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;
const MAX_HUE = 1_000_000;
const hasOwn = Object.prototype.hasOwnProperty;

/** Round half up. Inputs are never negative. */
function round(x: number): number {
  return Math.floor(x + 0.5);
}

/** Shorten hostile input for error messages, by code points. */
function preview(text: string): string {
  let out = '';
  let count = 0;
  for (const ch of text) {
    if (count === 32) return `${out}...`;
    out += ch;
    count += 1;
  }
  return out;
}

/** Read three own numeric fields in order, throwing TypeError for anything else. */
function readFields(
  fn: string,
  input: unknown,
  keys: readonly [string, string, string],
): [number, number, number] {
  if (typeof input !== 'object' || input === null) {
    throw new TypeError(`${fn}: expected an object with ${keys.join(', ')} fields`);
  }
  const out: number[] = [];
  for (const key of keys) {
    if (!hasOwn.call(input, key)) {
      throw new TypeError(`${fn}: missing own property "${key}"`);
    }
    const value = (input as Record<string, unknown>)[key];
    if (typeof value !== 'number') {
      throw new TypeError(`${fn}: "${key}" must be a number`);
    }
    out.push(value);
  }
  return out as [number, number, number];
}

function checkChannel(fn: string, key: string, value: number): number {
  if (!Number.isInteger(value) || value < 0 || value > 255) {
    throw new RangeError(`${fn}: "${key}" must be an integer from 0 to 255, got ${String(value)}`);
  }
  return value + 0;
}

function checkPercent(fn: string, key: string, value: number): number {
  if (!Number.isFinite(value) || value < 0 || value > 100) {
    throw new RangeError(`${fn}: "${key}" must be a number from 0 to 100, got ${String(value)}`);
  }
  return value + 0;
}

function checkHue(fn: string, value: number): number {
  if (!Number.isFinite(value) || Math.abs(value) > MAX_HUE) {
    throw new RangeError(
      `${fn}: "h" must be a finite number with absolute value at most ${MAX_HUE}, got ${String(value)}`,
    );
  }
  return value + 0;
}

function readRgb(fn: string, rgb: unknown): [number, number, number] {
  const [r, g, b] = readFields(fn, rgb, ['r', 'g', 'b']);
  return [checkChannel(fn, 'r', r), checkChannel(fn, 'g', g), checkChannel(fn, 'b', b)];
}

interface Analysis {
  h: number;
  max: number;
  min: number;
  d: number;
}

function analyse(fn: string, rgb: unknown): Analysis {
  const [r8, g8, b8] = readRgb(fn, rgb);
  const r = r8 / 255;
  const g = g8 / 255;
  const b = b8 / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  let h = 0;
  if (d !== 0) {
    if (max === r) h = (g - b) / d;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h = h * 60;
    if (h < 0) h = h + 360;
  }
  return { h: (round(h) % 360) + 0, max, min, d };
}

/** Compute the unshifted rgb triple for a hue and chroma, using the stated sector table. */
function sector(h: number, c: number): [number, number, number] {
  const hn = h - 360 * Math.floor(h / 360);
  const hp = hn / 60;
  const x = c * (1 - Math.abs(hp - 2 * Math.floor(hp / 2) - 1));
  switch (Math.min(Math.floor(hp), 5)) {
    case 0:
      return [c, x, 0];
    case 1:
      return [x, c, 0];
    case 2:
      return [0, c, x];
    case 3:
      return [0, x, c];
    case 4:
      return [x, 0, c];
    default:
      return [c, 0, x];
  }
}

function toRgb(parts: [number, number, number], m: number): Rgb {
  const channel = (v: number): number => Math.min(255, Math.max(0, round((v + m) * 255)));
  return { r: channel(parts[0]), g: channel(parts[1]), b: channel(parts[2]) };
}

/**
 * Parse a hex colour into RGB.
 *
 * @param hex A string of 3 or 6 hex digits, with an optional leading `#`.
 * @returns The colour as integer channels.
 * @throws {TypeError} If `hex` is not a string.
 * @throws {SyntaxError} If `hex` is not a valid 3 or 6 digit hex colour.
 * @example
 * hexToRgb('#ff8000'); // { r: 255, g: 128, b: 0 }
 */
export function hexToRgb(hex: string): Rgb {
  if (typeof hex !== 'string') {
    throw new TypeError('hexToRgb: hex must be a string');
  }
  const match = HEX_RE.exec(hex);
  if (match === null) {
    throw new SyntaxError(`hexToRgb: invalid hex colour "${preview(hex)}"`);
  }
  let digits = match[1] as string;
  if (digits.length === 3) {
    digits = `${digits[0]}${digits[0]}${digits[1]}${digits[1]}${digits[2]}${digits[2]}`;
  }
  return {
    r: Number.parseInt(digits.slice(0, 2), 16),
    g: Number.parseInt(digits.slice(2, 4), 16),
    b: Number.parseInt(digits.slice(4, 6), 16),
  };
}

function readFlag(options: object, key: 'uppercase' | 'hash', fallback: boolean): boolean {
  if (!hasOwn.call(options, key)) return fallback;
  const value = (options as Record<string, unknown>)[key];
  if (value === undefined) return fallback;
  if (typeof value !== 'boolean') {
    throw new TypeError(`rgbToHex: options.${key} must be a boolean`);
  }
  return value;
}

/**
 * Format RGB as a 6 digit hex string.
 *
 * @param rgb Integer channels from 0 to 255. Extra properties are ignored.
 * @param options `uppercase` (default `false`) and `hash` (default `true`).
 * @returns For example `#ff8000`.
 * @throws {TypeError} If `rgb` is not an object with own numeric `r`, `g`, `b`, or if `options` is invalid.
 * @throws {RangeError} If a channel is not an integer from 0 to 255.
 * @example
 * rgbToHex({ r: 255, g: 128, b: 0 }); // '#ff8000'
 */
export function rgbToHex(rgb: Rgb, options?: RgbToHexOptions): string {
  let uppercase = false;
  let hash = true;
  if (options !== undefined) {
    if (typeof options !== 'object' || options === null) {
      throw new TypeError('rgbToHex: options must be an object');
    }
    uppercase = readFlag(options, 'uppercase', false);
    hash = readFlag(options, 'hash', true);
  }
  const [r, g, b] = readRgb('rgbToHex', rgb);
  let out = [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('');
  if (uppercase) out = out.toUpperCase();
  return hash ? `#${out}` : out;
}

/**
 * Convert RGB to HSL.
 *
 * @param rgb Integer channels from 0 to 255.
 * @returns Hue in degrees (0..359), saturation and lightness in percent, all integers.
 * @throws {TypeError} If `rgb` is not an object with own numeric `r`, `g`, `b`.
 * @throws {RangeError} If a channel is not an integer from 0 to 255.
 * @example
 * rgbToHsl({ r: 18, g: 52, b: 86 }); // { h: 210, s: 65, l: 20 }
 */
export function rgbToHsl(rgb: Rgb): Hsl {
  const { h, max, min, d } = analyse('rgbToHsl', rgb);
  const l = (max + min) / 2;
  let s = 0;
  if (d !== 0) s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  return { h, s: round(s * 100), l: round(l * 100) };
}

/**
 * Convert HSL to RGB.
 *
 * @param hsl `h` finite with absolute value at most 1,000,000 (wrapped into 0..360); `s` and `l` finite, 0..100.
 * @returns Integer channels from 0 to 255.
 * @throws {TypeError} If `hsl` is not an object with own numeric `h`, `s`, `l`.
 * @throws {RangeError} If a field is NaN, infinite or out of range.
 * @example
 * hslToRgb({ h: 210, s: 100, l: 50 }); // { r: 0, g: 128, b: 255 }
 */
export function hslToRgb(hsl: Hsl): Rgb {
  const [h0, s0, l0] = readFields('hslToRgb', hsl, ['h', 's', 'l']);
  const h = checkHue('hslToRgb', h0);
  const s = checkPercent('hslToRgb', 's', s0) / 100;
  const l = checkPercent('hslToRgb', 'l', l0) / 100;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  return toRgb(sector(h, c), l - c / 2);
}

/**
 * Convert RGB to HSV.
 *
 * @param rgb Integer channels from 0 to 255.
 * @returns Hue in degrees (0..359), saturation and value in percent, all integers.
 * @throws {TypeError} If `rgb` is not an object with own numeric `r`, `g`, `b`.
 * @throws {RangeError} If a channel is not an integer from 0 to 255.
 * @example
 * rgbToHsv({ r: 18, g: 52, b: 86 }); // { h: 210, s: 79, v: 34 }
 */
export function rgbToHsv(rgb: Rgb): Hsv {
  const { h, max, d } = analyse('rgbToHsv', rgb);
  const s = max === 0 ? 0 : d / max;
  return { h, s: round(s * 100), v: round(max * 100) };
}

/**
 * Convert HSV to RGB.
 *
 * @param hsv `h` finite with absolute value at most 1,000,000 (wrapped into 0..360); `s` and `v` finite, 0..100.
 * @returns Integer channels from 0 to 255.
 * @throws {TypeError} If `hsv` is not an object with own numeric `h`, `s`, `v`.
 * @throws {RangeError} If a field is NaN, infinite or out of range.
 * @example
 * hsvToRgb({ h: 120, s: 50, v: 50 }); // { r: 64, g: 128, b: 64 }
 */
export function hsvToRgb(hsv: Hsv): Rgb {
  const [h0, s0, v0] = readFields('hsvToRgb', hsv, ['h', 's', 'v']);
  const h = checkHue('hsvToRgb', h0);
  const s = checkPercent('hsvToRgb', 's', s0) / 100;
  const v = checkPercent('hsvToRgb', 'v', v0) / 100;
  const c = v * s;
  return toRgb(sector(h, c), v - c);
}
