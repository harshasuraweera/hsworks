/**
 * Mask emails, card numbers, phone numbers and tokens in text.
 */

/** Names of the sensitive value types `maskText` can detect. */
export type MaskType = 'email' | 'card' | 'phone' | 'ipv4' | 'jwt' | 'token';

export interface MaskTextOptions {
  /** Types to detect. Default: all of them. An empty array masks nothing. */
  types?: readonly MaskType[];
  /** Single character used for masking. Default `'*'`. */
  maskChar?: string;
  /** Digits kept visible at the end of cards and phone numbers. Default `4`. */
  keepLast?: number;
}

export interface MaskStringOptions {
  /** Characters kept visible at the start. Default `0`. */
  keepStart?: number;
  /** Characters kept visible at the end. Default `0`. */
  keepEnd?: number;
  /** Single character used for masking. Default `'*'`. */
  maskChar?: string;
}

const ALL_TYPES: readonly MaskType[] = ['jwt', 'token', 'email', 'card', 'phone', 'ipv4'];

// Patterns use explicit ASCII classes (plus a non-ASCII range for IDN domains) and no
// case-insensitive flag. Lookbehinds stop a match from starting inside a run it cannot
// match, which keeps scanning linear.
const ATEXT = "-A-Za-z0-9!#$%&'*+/=?^_`{|}~";
const LABEL = 'A-Za-z0-9_\\u0080-\\u{10FFFF}-';
const OCTET = '(?:25[0-5]|2[0-4][0-9]|1[0-9]{2}|[1-9]?[0-9])';
const PHONE_SOURCE = [
  String.raw`(?<![A-Za-z0-9])\+[0-9]{7,15}(?![0-9])`,
  String.raw`(?<![A-Za-z0-9])\+[0-9]{1,3}(?:[ -]?\([0-9]{1,5}\)[ -]?[0-9]{1,6}(?:[ -][0-9]{1,6}){0,4}|(?:[ -][0-9]{1,6}){1,5})(?![0-9])`,
  String.raw`(?<![A-Za-z0-9])\([0-9]{2,5}\)[ -]?[0-9]{2,6}(?:[ -][0-9]{1,6}){0,3}(?![0-9])`,
  String.raw`(?<![0-9A-Za-z+-])1(?:-[0-9]{3}-[0-9]{3}-|\.[0-9]{3}\.[0-9]{3}\.| [0-9]{3} [0-9]{3} )[0-9]{4}(?![0-9])`,
  String.raw`(?<![0-9A-Za-z+-])[0-9]{3}(?:-[0-9]{3}-|\.[0-9]{3}\.| [0-9]{3} )[0-9]{4}(?![0-9])`,
].join('|');
const EMAIL_RE = new RegExp(
  `(?<![${ATEXT}.])[${ATEXT}]+(?:\\.[${ATEXT}]+)*@[${LABEL}]+(?:\\.[${LABEL}]+)+`,
  'gu',
);
const CARD_RE = /(?<![0-9])[0-9]+(?:(?:-|(?<=[0-9]{3})\.(?=[0-9]{3})| {1,2})[0-9]+)*/g;
const PHONE_RE = new RegExp(PHONE_SOURCE, 'g');
const PHONE_FULL_RE = new RegExp(`^(?:${PHONE_SOURCE})$`);
const IPV4_RE = new RegExp(
  String.raw`(?<![0-9])(?<![0-9]\.)${OCTET}(?:\.${OCTET}){3}(?![0-9]|\.[0-9])`,
  'g',
);
const JWT_RE = /(?<![A-Za-z0-9_-])eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]*/g;
const TOKEN_PREFIXES = [
  'sk_live_',
  'sk_test_',
  'ghp_',
  'gho_',
  'ghs_',
  'ghu_',
  'ghr_',
  'github_pat_',
  'xoxb-',
  'xoxp-',
];
const TOKEN_RE =
  /(?:sk_live_|sk_test_|ghp_|gho_|ghs_|ghu_|ghr_|github_pat_|xoxb-|xoxp-)[A-Za-z0-9_-]{8,}/g;
const AKIA_RE = /(?<![A-Za-z0-9])AKIA[A-Z0-9]{16}(?![A-Za-z0-9])/g;
const BEARER_RE = /(?<![A-Za-z0-9])[Bb][Ee][Aa][Rr][Ee][Rr] [A-Za-z0-9._~+\/=-]{8,}/g;
const BEARER_PREFIX = 7;
const MAX_COUNT = Number.MAX_SAFE_INTEGER;

function checkMaskChar(value: unknown): string {
  if (value === undefined) return '*';
  if (typeof value !== 'string') throw new TypeError('maskChar must be a string');
  if (Array.from(value).length !== 1) {
    throw new RangeError('maskChar must be exactly one character');
  }
  return value;
}

function checkCount(name: string, value: unknown, fallback: number): number {
  if (value === undefined) return fallback;
  if (typeof value !== 'number') throw new TypeError(`${name} must be a number`);
  if (!Number.isInteger(value) || value < 0 || value > MAX_COUNT) {
    throw new RangeError(`${name} must be an integer between 0 and ${MAX_COUNT}`);
  }
  return value;
}

function checkOptions(options: unknown): Record<string, unknown> {
  if (options === undefined) return {};
  if (typeof options !== 'object' || options === null || Array.isArray(options)) {
    throw new TypeError('options must be an object');
  }
  return options as Record<string, unknown>;
}

function checkTypes(value: unknown): ReadonlySet<MaskType> {
  if (value === undefined) return new Set(ALL_TYPES);
  if (!Array.isArray(value)) throw new TypeError('types must be an array of strings');
  const known = new Set<string>(ALL_TYPES);
  const out = new Set<MaskType>();
  for (const name of value as unknown[]) {
    if (typeof name !== 'string') throw new TypeError('types must be an array of strings');
    if (!known.has(name)) throw new RangeError(`Unknown type: ${name}`);
    out.add(name as MaskType);
  }
  return out;
}

function isCombining(code: number): boolean {
  return (
    (code >= 0x300 && code <= 0x36f) ||
    (code >= 0x1ab0 && code <= 0x1aff) ||
    (code >= 0x1dc0 && code <= 0x1dff) ||
    (code >= 0x20d0 && code <= 0x20ff) ||
    (code >= 0xfe00 && code <= 0xfe0f) ||
    (code >= 0xfe20 && code <= 0xfe2f)
  );
}

/** Split into code points, attaching combining marks to the preceding one. */
function clusters(value: string): string[] {
  const out: string[] = [];
  for (const ch of value) {
    if (out.length > 0 && isCombining(ch.codePointAt(0) as number)) {
      out[out.length - 1] += ch;
    } else {
      out.push(ch);
    }
  }
  return out;
}

function maskClusters(
  parts: readonly string[],
  keepStart: number,
  keepEnd: number,
  ch: string,
): string {
  const n = parts.length;
  if (keepStart + keepEnd >= n) return ch.repeat(n);
  return (
    parts.slice(0, keepStart).join('') +
    ch.repeat(n - keepStart - keepEnd) +
    parts.slice(n - keepEnd).join('')
  );
}

function isDigit(c: number): boolean {
  return c >= 48 && c <= 57;
}

function maskDigits(value: string, keepLast: number, ch: string): string {
  let digits = 0;
  for (let i = 0; i < value.length; i++) if (isDigit(value.charCodeAt(i))) digits++;
  const masked = keepLast >= digits ? digits : digits - keepLast;
  let seen = 0;
  let out = '';
  for (let i = 0; i < value.length; i++) {
    if (isDigit(value.charCodeAt(i))) {
      out += seen < masked ? ch : value[i];
      seen++;
    } else {
      out += value[i];
    }
  }
  return out;
}

function maskEmailWith(email: string, ch: string): string {
  const at = email.lastIndexOf('@');
  if (at <= 0) return maskClusters(clusters(email), 0, 0, ch);
  return maskClusters(clusters(email.slice(0, at)), 1, 0, ch) + email.slice(at);
}

const DOMAIN_CHAR = /^[\p{L}\p{N}\p{M}]$/u;

/** Characters to mask: `all` marks every character, `dig` marks ASCII digits only. */
class Marks {
  readonly all: Uint8Array;
  readonly dig: Int32Array;
  any = false;
  constructor(n: number) {
    this.all = new Uint8Array(n);
    this.dig = new Int32Array(n + 1);
  }
  range(a: number, b: number): void {
    for (let i = a; i < b; i++) this.all[i] = 1;
    if (b > a) this.any = true;
  }
  digits(a: number, b: number): void {
    if (b > a) {
      this.dig[a] = (this.dig[a] as number) + 1;
      this.dig[b] = (this.dig[b] as number) - 1;
      this.any = true;
    }
  }
}

function countDigits(text: string, a: number, b: number): number {
  let n = 0;
  for (let i = a; i < b; i++) if (isDigit(text.charCodeAt(i))) n++;
  return n;
}

/** Mark every digit in `[a, b)` except the last `keep`. */
function markKeepLast(marks: Marks, text: string, a: number, b: number, keep: number): void {
  const n = countDigits(text, a, b);
  if (n <= keep) {
    marks.digits(a, b);
    return;
  }
  let toMask = n - keep;
  let i = a;
  while (toMask > 0) {
    if (isDigit(text.charCodeAt(i))) toMask--;
    i++;
  }
  marks.digits(a, i);
}

/** True when the domain stays a valid dotted name after cutting at the first bad character. */
function domainOk(domain: string): boolean {
  let cut = domain;
  let i = 0;
  while (i < domain.length) {
    const ch = String.fromCodePoint(domain.codePointAt(i) as number);
    if (ch.charCodeAt(0) >= 0x80 && !DOMAIN_CHAR.test(ch)) {
      cut = domain.slice(0, i);
      break;
    }
    i += ch.length;
  }
  const parts = cut.replace(/\.+$/, '').split('.');
  return parts.length >= 2 && parts.every((p) => p.length > 0);
}

function markEmails(text: string, marks: Marks): void {
  for (const m of text.matchAll(EMAIL_RE)) {
    const s = m.index as number;
    const at = m[0].indexOf('@');
    if (!domainOk(m[0].slice(at + 1))) continue;
    marks.range(at === 1 ? s : s + 1, s + at);
  }
}

/** Mask every window of whole digit groups with 13-19 digits that passes Luhn. */
function markCardRun(run: string, base: number, keepLast: number, marks: Marks): void {
  const gStart: number[] = [];
  const cum: number[] = [];
  const dpos: number[] = [];
  const sumA: number[] = [0];
  const sumB: number[] = [0];
  let digits = 0;
  let inGroup = false;
  for (let i = 0; i < run.length; i++) {
    const c = run.charCodeAt(i);
    if (isDigit(c)) {
      if (!inGroup) {
        inGroup = true;
        gStart.push(i);
        cum.push(digits);
      }
      const d = c - 48;
      const dbl = d * 2 > 9 ? d * 2 - 9 : d * 2;
      const even = digits % 2 === 0;
      sumA.push((sumA[digits] as number) + (even ? dbl : d));
      sumB.push((sumB[digits] as number) + (even ? d : dbl));
      dpos.push(i);
      digits++;
    } else {
      inGroup = false;
    }
  }
  if (digits < 13) return;
  cum.push(digits);
  const m = gStart.length;
  let hi = 0;
  let lo = 0;
  for (let i = 0; i < m; i++) {
    const b = cum[i] as number;
    if (digits - b < 13) break;
    if (hi < i) hi = i;
    while (hi + 1 < m && (cum[hi + 2] as number) - b <= 19) hi++;
    if (lo < i) lo = i;
    while (lo <= hi && (cum[lo + 1] as number) - b < 13) lo++;
    for (let j = lo; j <= hi; j++) {
      const e = cum[j + 1] as number;
      const total = e - b;
      if (total > 19) continue;
      const table = e % 2 === 0 ? sumA : sumB;
      if (((table[e] as number) - (table[b] as number)) % 10 !== 0) continue;
      const masked = keepLast >= total ? total : total - keepLast;
      marks.digits(base + (gStart[i] as number), base + (dpos[b + masked - 1] as number) + 1);
    }
  }
}

function markCards(text: string, keepLast: number, marks: Marks): void {
  for (const m of text.matchAll(CARD_RE)) {
    if (m[0].length >= 13) markCardRun(m[0], m.index as number, keepLast, marks);
  }
}

function markPhones(text: string, keepLast: number, marks: Marks): void {
  let pos = 0;
  while (pos <= text.length) {
    PHONE_RE.lastIndex = pos;
    const m = PHONE_RE.exec(text);
    if (m === null) break;
    const s = m.index;
    const found = m[0];
    const n = countDigits(found, 0, found.length);
    pos = s + found.length;
    if (n >= 7 && n <= 15) {
      markKeepLast(marks, text, s, pos, keepLast);
    } else if (n > 15) {
      // Too many digits: mask the longest whitespace-bounded prefix that is a phone on its own,
      // then rescan from the next token so a following phone is found too.
      const firstSpace = found.indexOf(' ');
      const next = firstSpace > 0 ? s + firstSpace + 1 : pos;
      for (let c = found.lastIndexOf(' '); c > 0; c = found.lastIndexOf(' ', c - 1)) {
        const cand = found.slice(0, c);
        const d = countDigits(cand, 0, cand.length);
        if (d >= 7 && d <= 15 && PHONE_FULL_RE.test(cand)) {
          markKeepLast(marks, text, s, s + c, keepLast);
          break;
        }
      }
      pos = next;
    }
  }
}

function markIpv4(text: string, marks: Marks): void {
  for (const m of text.matchAll(IPV4_RE)) {
    const s = m.index as number;
    const second = m[0].indexOf('.', m[0].indexOf('.') + 1);
    marks.digits(s + second + 1, s + m[0].length);
  }
}

function markJwts(text: string, marks: Marks): void {
  for (const m of text.matchAll(JWT_RE)) {
    const s = m.index as number;
    for (let i = 3; i < m[0].length; i++) {
      if (m[0].charCodeAt(i) !== 46) marks.range(s + i, s + i + 1);
    }
  }
}

function markTokens(text: string, marks: Marks): void {
  for (const m of text.matchAll(TOKEN_RE)) {
    const prefix = TOKEN_PREFIXES.find((p) => m[0].startsWith(p)) as string;
    marks.range((m.index as number) + prefix.length, (m.index as number) + m[0].length);
  }
  for (const m of text.matchAll(AKIA_RE)) {
    marks.range((m.index as number) + 4, (m.index as number) + m[0].length);
  }
  for (const m of text.matchAll(BEARER_RE)) {
    const found = m[0];
    let e = found.length;
    while (found.charCodeAt(e - 1) === 46) e--;
    if (e - BEARER_PREFIX < 8) continue;
    marks.range((m.index as number) + BEARER_PREFIX, (m.index as number) + e);
  }
}

/**
 * Detect and mask sensitive values in free text. Non-sensitive text is never changed.
 *
 * Detected types: `email`, `card` (13-19 digits passing the Luhn check), `phone`,
 * `ipv4`, `jwt` and `token`. Each detector scans the whole text on its own, and every
 * character that any detector would mask is masked, so overlapping values can only
 * increase masking.
 *
 * @param text The text to scan.
 * @param options `types`, `maskChar` (one character) and `keepLast` (digits kept visible).
 * @returns The text with every detected value masked.
 * @throws {TypeError} If `text` is not a string, or an option has the wrong type.
 * @throws {RangeError} If a type name is unknown, `maskChar` is not one character, or
 * `keepLast` is not an integer from 0 to `Number.MAX_SAFE_INTEGER`.
 */
export function maskText(text: string, options?: MaskTextOptions): string {
  if (typeof text !== 'string') throw new TypeError('text must be a string');
  const opts = checkOptions(options);
  const types = checkTypes(opts.types);
  const ch = checkMaskChar(opts.maskChar);
  const keepLast = checkCount('keepLast', opts.keepLast, 4);

  const marks = new Marks(text.length);
  if (types.has('jwt')) markJwts(text, marks);
  if (types.has('token')) markTokens(text, marks);
  if (types.has('email')) markEmails(text, marks);
  if (types.has('card')) markCards(text, keepLast, marks);
  if (types.has('phone')) markPhones(text, keepLast, marks);
  if (types.has('ipv4')) markIpv4(text, marks);
  if (!marks.any) return text;

  const out: string[] = [];
  let cover = 0;
  for (let i = 0; i < text.length; i++) {
    cover += marks.dig[i] as number;
    const hide = marks.all[i] === 1 || (cover > 0 && isDigit(text.charCodeAt(i)));
    out.push(hide ? ch : (text[i] as string));
  }
  return out.join('');
}

/**
 * Mask an email address, keeping the first character of the local part and the whole
 * domain: `john@example.com` becomes `j***@example.com`. A one-character local part is
 * fully masked. A string without a usable `@` is masked entirely.
 *
 * @throws {TypeError} If `email` or `maskChar` is not a string.
 * @throws {RangeError} If `maskChar` is not exactly one character.
 */
export function maskEmail(email: string, maskChar?: string): string {
  if (typeof email !== 'string') throw new TypeError('email must be a string');
  return maskEmailWith(email, checkMaskChar(maskChar));
}

/**
 * Mask a card number: every digit except the last `keepLast` (default 4) is replaced and
 * all other characters are kept, so `4242 4242 4242 4242` becomes `**** **** **** 4242`.
 * The Luhn check is not applied. If `keepLast` is not smaller than the digit count, all
 * digits are masked.
 *
 * @throws {TypeError} If an argument has the wrong type.
 * @throws {RangeError} If `keepLast` is not a non-negative safe integer or `maskChar` is
 * not exactly one character.
 */
export function maskCard(number: string, keepLast?: number, maskChar?: string): string {
  if (typeof number !== 'string') throw new TypeError('number must be a string');
  return maskDigits(number, checkCount('keepLast', keepLast, 4), checkMaskChar(maskChar));
}

/**
 * Mask a string, keeping the first `keepStart` and last `keepEnd` characters (code points,
 * with combining marks counted as part of the preceding character). If nothing would be
 * hidden because `keepStart + keepEnd` is not smaller than the length, everything is masked.
 *
 * @throws {TypeError} If `value` is not a string, `options` is not an object, or an option
 * has the wrong type.
 * @throws {RangeError} If a count is not a non-negative safe integer or `maskChar` is not
 * exactly one character.
 */
export function maskString(value: string, options?: MaskStringOptions): string {
  if (typeof value !== 'string') throw new TypeError('value must be a string');
  const opts = checkOptions(options);
  const keepStart = checkCount('keepStart', opts.keepStart, 0);
  const keepEnd = checkCount('keepEnd', opts.keepEnd, 0);
  const ch = checkMaskChar(opts.maskChar);
  return maskClusters(clusters(value), keepStart, keepEnd, ch);
}
