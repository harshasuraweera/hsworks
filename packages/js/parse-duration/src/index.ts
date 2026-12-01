/**
 * Parse human duration strings ("1h30m", "2 days", "PT1H30M") into milliseconds.
 *
 * The inverse of `@hsworks/humanize-duration`, with the same unit sizes.
 */

/** A duration unit name. */
export type DurationUnit = 'y' | 'mo' | 'w' | 'd' | 'h' | 'm' | 's' | 'ms';

/** Options for {@link parseDuration}. */
export interface ParseDurationOptions {
  /** Unit of the returned number. Defaults to `'ms'`. */
  unit?: DurationUnit;
}

const MS: Record<DurationUnit, number> = {
  ms: 1,
  s: 1000,
  m: 60000,
  h: 3600000,
  d: 86400000,
  w: 604800000,
  mo: 2592000000,
  y: 31536000000,
};

const ALIASES: Record<string, DurationUnit> = {
  ms: 'ms',
  msec: 'ms',
  msecs: 'ms',
  millisecond: 'ms',
  milliseconds: 'ms',
  s: 's',
  sec: 's',
  secs: 's',
  second: 's',
  seconds: 's',
  m: 'm',
  min: 'm',
  mins: 'm',
  minute: 'm',
  minutes: 'm',
  h: 'h',
  hr: 'h',
  hrs: 'h',
  hour: 'h',
  hours: 'h',
  d: 'd',
  day: 'd',
  days: 'd',
  w: 'w',
  wk: 'w',
  wks: 'w',
  week: 'w',
  weeks: 'w',
  mo: 'mo',
  mos: 'mo',
  month: 'mo',
  months: 'mo',
  y: 'y',
  yr: 'y',
  yrs: 'y',
  year: 'y',
  years: 'y',
};

const MAX_FRACTION_DIGITS = 12;
const MAX_INT_DIGITS = 16; // 10^16 > Number.MAX_SAFE_INTEGER
const ISO_ORDER = ['Y', 'M', 'W', 'D', 'H', 'M', 'S'] as const;
const ISO_UNITS: Record<string, bigint> = {
  Y: BigInt(MS.y),
  W: BigInt(MS.w),
  D: BigInt(MS.d),
  H: BigInt(MS.h),
  S: BigInt(MS.s),
};

interface Term {
  /** Digits of the number with the decimal point removed. */
  n: bigint;
  /** Count of fraction digits in `n`. */
  k: number;
  /** Unit size in milliseconds. */
  unit: bigint;
}

class Scanner {
  pos = 0;
  tooBig = false;
  constructor(readonly s: string) {}

  /** The whole code point at the current position (not a lone surrogate). */
  cp(): string {
    return String.fromCodePoint(this.s.codePointAt(this.pos) ?? 0);
  }

  fail(message: string, at = this.pos): never {
    let shown = '';
    let count = 0;
    for (const ch of this.s) {
      if (count === 40) {
        shown += '...';
        break;
      }
      shown += ch;
      count++;
    }
    throw new SyntaxError(`parseDuration: ${message} at index ${at} in ${JSON.stringify(shown)}`);
  }

  isDigit(i: number): boolean {
    const c = this.s.charCodeAt(i);
    return c >= 48 && c <= 57;
  }

  isSpace(i: number): boolean {
    const c = this.s.charCodeAt(i);
    return c === 32 || (c >= 9 && c <= 13);
  }

  skipSpace(): void {
    while (this.pos < this.s.length && this.isSpace(this.pos)) this.pos++;
  }

  /** Reads `digits[.digits]` (or `.digits`). Returns undefined when no number starts here. */
  number(decimalMarks: string): { n: bigint; k: number } | undefined {
    const s = this.s;
    const start = this.pos;
    let i = start;
    while (i < s.length && this.isDigit(i)) i++;
    const intEnd = i;
    let fracStart = i;
    let fracEnd = i;
    if (i < s.length && decimalMarks.includes(s.charAt(i))) {
      fracStart = i + 1;
      fracEnd = fracStart;
      while (fracEnd < s.length && this.isDigit(fracEnd)) fracEnd++;
      if (fracEnd === fracStart) {
        this.fail('expected digits after decimal point', fracStart);
      }
      i = fracEnd;
    }
    if (intEnd === start && fracEnd === fracStart) return undefined;
    let intPart = s.slice(start, intEnd);
    let z = 0;
    while (z < intPart.length && intPart.charCodeAt(z) === 48) z++;
    intPart = intPart.slice(z);
    if (intPart.length > MAX_INT_DIGITS) {
      this.tooBig = true;
      intPart = '0';
    }
    const frac = s.slice(fracStart, Math.min(fracEnd, fracStart + MAX_FRACTION_DIGITS));
    this.pos = i;
    return { n: BigInt(`${intPart}${frac}` || '0'), k: frac.length };
  }
}

function sign(sc: Scanner): boolean {
  const c = sc.s.charAt(sc.pos);
  if (c === '-' || c === '+') {
    sc.pos++;
    return c === '-';
  }
  return false;
}

function parseIso(sc: Scanner, terms: Term[]): void {
  const s = sc.s;
  sc.pos++; // P
  let stage = 0; // index into ISO_ORDER
  let inTime = false;
  let timeItems = 0;
  let items = 0;
  while (sc.pos < s.length) {
    const c = s.charAt(sc.pos);
    if ((c === 'T' || c === 't') && !inTime) {
      inTime = true;
      sc.pos++;
      stage = 4;
      continue;
    }
    const num = sc.number('.,');
    if (!num) sc.fail(`unexpected character ${JSON.stringify(sc.cp())}`);
    const at = sc.pos;
    const ch = s.charAt(sc.pos);
    const d = ch < '' ? ch.toUpperCase() : '';
    let idx = -1;
    for (let j = stage; j < ISO_ORDER.length; j++) {
      if (ISO_ORDER[j] === d && j >= 4 === inTime) {
        idx = j;
        break;
      }
    }
    if (idx < 0) {
      sc.fail(
        sc.pos >= s.length
          ? 'missing designator'
          : `unexpected or out-of-order designator ${JSON.stringify(sc.cp())}`,
        at,
      );
    }
    sc.pos++;
    stage = idx + 1;
    const unit = idx === 1 ? BigInt(MS.mo) : idx === 5 ? BigInt(MS.m) : ISO_UNITS[d];
    terms.push({ ...num, unit: unit as bigint });
    items++;
    if (inTime) timeItems++;
  }
  if (inTime && timeItems === 0) sc.fail('expected a value after "T"', s.length);
  if (items === 0) sc.fail('expected at least one component', s.length);
}

function parseText(sc: Scanner, terms: Term[]): void {
  const s = sc.s;
  const seen = new Set<DurationUnit>();
  for (;;) {
    sc.skipSpace();
    const num = sc.number('.');
    if (!num) {
      sc.fail(
        sc.pos >= s.length
          ? 'expected a number'
          : `unexpected character ${JSON.stringify(sc.cp())}`,
      );
    }
    const afterNum = sc.pos;
    sc.skipSpace();
    const uStart = sc.pos;
    while (sc.pos < s.length) {
      const c = s.charCodeAt(sc.pos) | 32;
      if (c < 97 || c > 122) break;
      sc.pos++;
    }
    const word = s.slice(uStart, sc.pos).toLowerCase();
    if (word === '') {
      if (terms.length > 0) sc.fail('missing unit', afterNum);
      terms.push({ ...num, unit: 1n });
      sc.skipSpace();
      if (sc.pos < s.length) {
        sc.fail(`unexpected character ${JSON.stringify(sc.cp())}`);
      }
      return;
    }
    const unit = Object.hasOwn(ALIASES, word) ? ALIASES[word] : undefined;
    if (!unit) sc.fail(`unknown unit ${JSON.stringify(word)}`, uStart);
    if (seen.has(unit)) sc.fail(`duplicate unit ${JSON.stringify(word)}`, uStart);
    seen.add(unit);
    terms.push({ ...num, unit: BigInt(MS[unit]) });
    sc.skipSpace();
    if (sc.pos < s.length && s.charAt(sc.pos) === ',') {
      sc.pos++;
      sc.skipSpace();
      if (sc.pos >= s.length) sc.fail('trailing comma');
    }
    if (sc.pos >= s.length) return;
  }
}

function bitLength(n: bigint): number {
  return n.toString(2).length;
}

/** Correctly rounded (half to even) double nearest to the positive ratio n / d. */
function ratioToNumber(n: bigint, d: bigint): number {
  const s = 55 - (bitLength(n) - bitLength(d));
  let num = n;
  let den = d;
  if (s >= 0) num <<= BigInt(s);
  else den <<= BigInt(-s);
  let q = num / den;
  const sticky = num % den !== 0n;
  const extra = bitLength(q) - 53;
  const mask = (1n << BigInt(extra)) - 1n;
  const low = q & mask;
  q >>= BigInt(extra);
  const half = 1n << BigInt(extra - 1);
  if (low > half || (low === half && (sticky || (q & 1n) === 1n))) q += 1n;
  return Number(q) * 2 ** (extra - s);
}

/**
 * Parses a human duration string into a number of `unit` (milliseconds by default).
 *
 * Accepts compact and spaced forms (`"1h30m"`, `"1h 30m"`, `"3 hours, 15 minutes"`),
 * decimals (`"1.5h"`), an optional leading sign, and ISO 8601 durations
 * (`"PT1H30M"`, `"P1Y2M3DT4H5M6.5S"`). Units are `y` (365 days), `mo` (30 days), `w`, `d`,
 * `h`, `m`, `s` and `ms`, case-insensitive, with long, plural and common abbreviated names.
 * A bare number is milliseconds. A unit may appear only once per string.
 *
 * Fraction digits beyond the twelfth are ignored. Only ASCII digits, letters and whitespace
 * are recognised.
 *
 * @param input The string to parse.
 * @param options Optional settings; `unit` selects the unit of the result.
 * @returns The duration as a number, negative for a leading `-`.
 * @throws {TypeError} If `input` is not a string, `options` is not an object or `unit` is not a string.
 * @throws {SyntaxError} If `input` is empty or malformed, or has an unknown or duplicate unit.
 * @throws {RangeError} If the duration exceeds `Number.MAX_SAFE_INTEGER` milliseconds
 * in absolute value, or `options.unit` is not a known unit.
 */
export function parseDuration(input: string, options?: ParseDurationOptions): number {
  if (typeof input !== 'string') {
    throw new TypeError(
      `parseDuration: input must be a string, got ${input === null ? 'null' : typeof input}`,
    );
  }
  if (options !== undefined && (typeof options !== 'object' || options === null)) {
    throw new TypeError('parseDuration: options must be an object');
  }
  const outUnit = options === undefined || options.unit === undefined ? 'ms' : options.unit;
  if (typeof outUnit !== 'string') {
    throw new TypeError('parseDuration: unit must be a string');
  }
  if (!Object.hasOwn(MS, outUnit)) {
    throw new RangeError(`parseDuration: unknown unit ${JSON.stringify(outUnit)}`);
  }

  const sc = new Scanner(input);
  sc.skipSpace();
  const start = sc.pos;
  if (start >= input.length) sc.fail('empty input', 0);
  const negative = sign(sc);
  const terms: Term[] = [];
  const c = input.charAt(sc.pos);
  if (c === 'P' || c === 'p') parseIso(sc, terms);
  else parseText(sc, terms);
  if (sc.tooBig)
    throw new RangeError('parseDuration: duration exceeds Number.MAX_SAFE_INTEGER milliseconds');

  let digits = 0;
  for (const t of terms) digits = Math.max(digits, t.k);
  const scale = 10n ** BigInt(digits);
  let total = 0n;
  for (const t of terms) total += t.n * t.unit * 10n ** BigInt(digits - t.k);
  if (total > BigInt(Number.MAX_SAFE_INTEGER) * scale) {
    throw new RangeError('parseDuration: duration exceeds Number.MAX_SAFE_INTEGER milliseconds');
  }

  const den = scale * BigInt(MS[outUnit as DurationUnit]);
  const q = total / den;
  const r = total % den;
  const value = r === 0n ? Number(q) : ratioToNumber(total, den);
  return negative && value !== 0 ? -value : value;
}
