/**
 * Format and parse byte sizes in SI and IEC units.
 */

/** Unit system: `'si'` (base 1000, `kB`) or `'iec'` (base 1024, `KiB`). */
export type Standard = 'si' | 'iec';

/** Options for {@link formatSize}. */
export interface FormatOptions {
  /** Unit system. Default `'si'`. */
  standard?: Standard;
  /** Decimal places, an integer from 0 to 6. Default `1`. */
  digits?: number;
  /** String between the number and the unit. Default `' '`. */
  separator?: string;
}

/** Options for {@link parseSize}. */
export interface ParseOptions {
  /** Meaning of ambiguous units such as `k` and `KB`. Default `'si'`. */
  standard?: Standard;
}

const MAX_SAFE = 9007199254740991n;
const MAX_TEXT = 100;
const SI_UNITS = ['B', 'kB', 'MB', 'GB', 'TB', 'PB'];
const IEC_UNITS = ['B', 'KiB', 'MiB', 'GiB', 'TiB', 'PiB'];

// Unit table: name -> [base kind, exponent]. A Map keeps hostile keys such as
// "__proto__" and "constructor" from ever reaching a prototype.
const FIXED_1000 = 0;
const FIXED_1024 = 1;
const AMBIGUOUS = 2;
const UNITS = new Map<string, [number, number]>([
  ['', [FIXED_1000, 0]],
  ['b', [FIXED_1000, 0]],
  ['kib', [FIXED_1024, 1]],
  ['mib', [FIXED_1024, 2]],
  ['gib', [FIXED_1024, 3]],
  ['tib', [FIXED_1024, 4]],
  ['pib', [FIXED_1024, 5]],
  ['k', [AMBIGUOUS, 1]],
  ['m', [AMBIGUOUS, 2]],
  ['g', [AMBIGUOUS, 3]],
  ['t', [AMBIGUOUS, 4]],
  ['p', [AMBIGUOUS, 5]],
  ['kb', [AMBIGUOUS, 1]],
  ['mb', [AMBIGUOUS, 2]],
  ['gb', [AMBIGUOUS, 3]],
  ['tb', [AMBIGUOUS, 4]],
  ['pb', [AMBIGUOUS, 5]],
]);

function checkOptions(options: unknown, fn: string): Record<string, unknown> | undefined {
  if (options === undefined) return undefined;
  if (typeof options !== 'object' || options === null || Array.isArray(options)) {
    throw new TypeError(`${fn}: options must be an object`);
  }
  return options as Record<string, unknown>;
}

function readStandard(opts: Record<string, unknown> | undefined, fn: string): Standard {
  const value = opts === undefined ? undefined : opts.standard;
  if (value === undefined) return 'si';
  if (typeof value !== 'string') throw new TypeError(`${fn}: standard must be a string`);
  if (value !== 'si' && value !== 'iec') {
    throw new RangeError(`${fn}: unknown standard "${value}", expected "si" or "iec"`);
  }
  return value;
}

/**
 * Format a byte count as a human readable string, using exact integer
 * arithmetic with round-half-away-from-zero and carry (`999999` gives `1.0 MB`).
 *
 * @param bytes A safe integer (absolute value at most 9007199254740991).
 * @param options `standard` (`'si'` or `'iec'`, default `'si'`), `digits` (integer 0 to 6, default 1), `separator` (default `' '`).
 * @returns For example `'1.5 kB'` or `'1.0 MiB'`.
 * @throws {TypeError} If `bytes` is not a number, `options` is not an object, or an option has the wrong type.
 * @throws {RangeError} If `bytes` is not a safe integer, `digits` is outside 0..6 or not an integer, or `standard` is unknown.
 */
export function formatSize(bytes: number, options?: FormatOptions): string {
  if (typeof bytes !== 'number') throw new TypeError('formatSize: bytes must be a number');
  if (!Number.isSafeInteger(bytes)) {
    throw new RangeError('formatSize: bytes must be a safe integer');
  }
  const opts = checkOptions(options, 'formatSize');
  const standard = readStandard(opts, 'formatSize');
  const rawDigits = opts === undefined ? undefined : opts.digits;
  let digits = 1;
  if (rawDigits !== undefined) {
    if (typeof rawDigits !== 'number') throw new TypeError('formatSize: digits must be a number');
    if (!Number.isInteger(rawDigits) || rawDigits < 0 || rawDigits > 6) {
      throw new RangeError('formatSize: digits must be an integer from 0 to 6');
    }
    digits = rawDigits;
  }
  const rawSep = opts === undefined ? undefined : opts.separator;
  if (rawSep !== undefined && typeof rawSep !== 'string') {
    throw new TypeError('formatSize: separator must be a string');
  }
  const separator = rawSep === undefined ? ' ' : rawSep;

  const units = standard === 'iec' ? IEC_UNITS : SI_UNITS;
  const base = standard === 'iec' ? 1024n : 1000n;
  const a = BigInt(Math.abs(bytes));
  const sign = bytes < 0 ? '-' : '';
  if (a < base) return `${sign}${a}${separator}B`;

  let k = 1;
  let power = base;
  while (k < 5 && a >= power * base) {
    power *= base;
    k++;
  }
  const scale = 10n ** BigInt(digits);
  let q = (2n * a * scale + power) / (2n * power);
  if (q >= base * scale && k < 5) {
    k++;
    power *= base;
    q = (2n * a * scale + power) / (2n * power);
  }
  let out = (q / scale).toString();
  if (digits > 0) out += `.${(q % scale).toString().padStart(digits, '0')}`;
  return `${sign}${out}${separator}${units[k]}`;
}

function isDigit(code: number): boolean {
  return code >= 48 && code <= 57;
}

function isBlank(code: number): boolean {
  return code === 32 || code === 9;
}

function asciiLower(value: string): string {
  return value.replace(/[A-Z]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 32));
}

// Length in code points, matching Python's len(str). Exits early once over the limit.
function exceedsLimit(text: string): boolean {
  if (text.length <= MAX_TEXT) return false;
  if (text.length > MAX_TEXT * 2) return true;
  let count = 0;
  for (const _ of text) {
    count++;
    if (count > MAX_TEXT) return true;
  }
  return false;
}

/**
 * Parse a size string such as `'1.5 MB'` or `'1 KiB'` into an exact integer
 * number of bytes. Units are case-insensitive (ASCII only). `b`, `kib`, `mib`,
 * `gib`, `tib`, `pib` have a fixed meaning; `k m g t p kb mb gb tb pb` follow `standard`.
 * Results are rounded half away from zero.
 *
 * @param text Optional sign, digits with an optional fraction, optional spaces or tabs, optional unit. At most 100 characters.
 * @param options `standard` (`'si'` or `'iec'`, default `'si'`) sets the base of ambiguous units.
 * @returns The size in bytes as a safe integer.
 * @throws {TypeError} If `text` is not a string, `options` is not an object, or `standard` is not a string.
 * @throws {RangeError} If `text` is longer than 100 characters, the result is not a safe integer, or `standard` is unknown.
 * @throws {SyntaxError} If `text` is empty, malformed, or has an unknown unit.
 */
export function parseSize(text: string, options?: ParseOptions): number {
  if (typeof text !== 'string') throw new TypeError('parseSize: text must be a string');
  const opts = checkOptions(options, 'parseSize');
  const standard = readStandard(opts, 'parseSize');
  if (exceedsLimit(text)) {
    throw new RangeError(`parseSize: text is longer than ${MAX_TEXT} characters`);
  }

  let start = 0;
  let end = text.length;
  while (start < end && isBlank(text.charCodeAt(start))) start++;
  while (end > start && isBlank(text.charCodeAt(end - 1))) end--;
  if (start === end) throw new SyntaxError('parseSize: empty text');

  let i = start;
  const first = text.charAt(i);
  const negative = first === '-';
  if (negative || first === '+') i++;
  const intStart = i;
  while (i < end && isDigit(text.charCodeAt(i))) i++;
  if (i === intStart) throw new SyntaxError(`parseSize: expected a digit at index ${i}`);
  const intPart = text.slice(intStart, i);
  let fracPart = '';
  if (i < end && text.charAt(i) === '.') {
    i++;
    const fracStart = i;
    while (i < end && isDigit(text.charCodeAt(i))) i++;
    if (i === fracStart) throw new SyntaxError(`parseSize: expected a digit at index ${i}`);
    fracPart = text.slice(fracStart, i);
  }
  while (i < end && isBlank(text.charCodeAt(i))) i++;
  const unit = text.slice(i, end);
  const entry = UNITS.get(asciiLower(unit));
  if (entry === undefined) throw new SyntaxError(`parseSize: unknown unit "${unit}"`);

  const [kind, exp] = entry;
  const base = kind === FIXED_1024 || (kind === AMBIGUOUS && standard === 'iec') ? 1024n : 1000n;
  const den = 10n ** BigInt(fracPart.length);
  const num = BigInt(intPart + fracPart) * base ** BigInt(exp);
  const q = (2n * num + den) / (2n * den);
  if (q > MAX_SAFE) throw new RangeError('parseSize: result is not a safe integer');
  if (q === 0n) return 0;
  return negative ? -Number(q) : Number(q);
}
