/**
 * Practical email address syntax validation and normalization.
 */

/** Options for {@link isEmail}, {@link checkEmail}, and {@link normalizeEmail}. */
export interface EmailOptions {
  /** Allow non-ASCII characters (excluding spaces, controls, and invisibles) in the local part. Default `false`. */
  allowUnicodeLocal?: boolean;
  /** Allow IPv4 address literals (`[192.168.0.1]`) as the domain. Default `false`. */
  allowIpLiteral?: boolean;
  /** Require at least two domain labels and a non-numeric TLD. Default `true`. */
  requireTld?: boolean;
  /** Lowercase ASCII `A-Z` characters in the local part (normalization only). Default `false`. */
  lowercaseLocal?: boolean;
  /** Remove the first `+` and everything after it from the local part (normalization only). Default `false`. */
  stripPlusTag?: boolean;
}

/** Reason an email address failed validation. */
export type EmailReason =
  | 'empty'
  | 'too-long'
  | 'no-at'
  | 'multiple-at'
  | 'local-empty'
  | 'local-invalid'
  | 'local-too-long'
  | 'domain-empty'
  | 'domain-invalid'
  | 'domain-too-long'
  | 'domain-no-tld'
  | 'ip-literal-not-allowed';

/** Detailed result returned by {@link checkEmail}. */
export interface EmailCheck {
  /** Whether the email address is valid under the given options. */
  valid: boolean;
  /** Failure reason when `valid` is `false`, otherwise `null`. */
  reason: EmailReason | null;
  /** Normalized local part when valid, otherwise `null`. */
  local: string | null;
  /** Normalized ASCII domain when valid, otherwise `null`. */
  domain: string | null;
  /** Normalized `local@domain` string when valid, otherwise `null`. */
  normalized: string | null;
}

interface ResolvedOptions {
  allowUnicodeLocal: boolean;
  allowIpLiteral: boolean;
  requireTld: boolean;
  lowercaseLocal: boolean;
  stripPlusTag: boolean;
}

const ASCII_ATOM_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!#$%&'*+/=?^_`{|}~-";
const ASCII_ATOM_TABLE = new Uint8Array(128);
for (let i = 0; i < ASCII_ATOM_CHARS.length; i++) {
  ASCII_ATOM_TABLE[ASCII_ATOM_CHARS.charCodeAt(i)] = 1;
}

const PUNY_BASE = 36;
const PUNY_TMIN = 1;
const PUNY_TMAX = 26;
const PUNY_SKEW = 38;
const PUNY_DAMP = 700;
const PUNY_INITIAL_BIAS = 72;
const PUNY_INITIAL_N = 128;
const PUNY_MAX_INT = 0x7fffffff;

function fail(reason: EmailReason): EmailCheck {
  return { valid: false, reason, local: null, domain: null, normalized: null };
}

function readBoolOption(value: unknown, name: string, fallback: boolean): boolean {
  if (value === undefined) return fallback;
  if (typeof value !== 'boolean') {
    throw new TypeError(`email-check: option "${name}" must be a boolean`);
  }
  return value;
}

function resolveOptions(options: EmailOptions | undefined): ResolvedOptions {
  if (options === undefined) {
    return {
      allowUnicodeLocal: false,
      allowIpLiteral: false,
      requireTld: true,
      lowercaseLocal: false,
      stripPlusTag: false,
    };
  }
  if (typeof options !== 'object' || options === null || Array.isArray(options)) {
    throw new TypeError('email-check: options must be an object');
  }
  return {
    allowUnicodeLocal: readBoolOption(options.allowUnicodeLocal, 'allowUnicodeLocal', false),
    allowIpLiteral: readBoolOption(options.allowIpLiteral, 'allowIpLiteral', false),
    requireTld: readBoolOption(options.requireTld, 'requireTld', true),
    lowercaseLocal: readBoolOption(options.lowercaseLocal, 'lowercaseLocal', false),
    stripPlusTag: readBoolOption(options.stripPlusTag, 'stripPlusTag', false),
  };
}

function isExcludedUnicodeLocal(cp: number): boolean {
  return (
    (cp >= 0x0080 && cp <= 0x009f) ||
    cp === 0x00a0 ||
    cp === 0x1680 ||
    (cp >= 0x2000 && cp <= 0x200f) ||
    (cp >= 0x2028 && cp <= 0x202f) ||
    (cp >= 0x205f && cp <= 0x206f) ||
    cp === 0x3000 ||
    cp === 0xfeff ||
    (cp >= 0xd800 && cp <= 0xdfff) ||
    cp === 0xfffe ||
    cp === 0xffff
  );
}

function validateLocal(
  local: string,
  allowUnicodeLocal: boolean,
): { ok: true; utf8Bytes: number } | { ok: false; reason: 'local-invalid' | 'local-too-long' } {
  let atomLen = 0;
  let utf8Bytes = 0;

  for (let i = 0; i < local.length; ) {
    const cp = local.codePointAt(i) as number;
    i += cp > 0xffff ? 2 : 1;

    if (cp === 0x2e) {
      if (atomLen === 0) return { ok: false, reason: 'local-invalid' };
      atomLen = 0;
      utf8Bytes += 1;
    } else if (cp < 0x80) {
      if (ASCII_ATOM_TABLE[cp] !== 1) return { ok: false, reason: 'local-invalid' };
      atomLen += 1;
      utf8Bytes += 1;
    } else {
      if (!allowUnicodeLocal || isExcludedUnicodeLocal(cp)) {
        return { ok: false, reason: 'local-invalid' };
      }
      atomLen += 1;
      utf8Bytes += cp <= 0x7ff ? 2 : cp <= 0xffff ? 3 : 4;
    }
  }

  if (atomLen === 0) return { ok: false, reason: 'local-invalid' };
  if (utf8Bytes > 64) return { ok: false, reason: 'local-too-long' };
  return { ok: true, utf8Bytes };
}

function isAsciiLabelChar(code: number): boolean {
  return (
    (code >= 0x61 && code <= 0x7a) ||
    (code >= 0x41 && code <= 0x5a) ||
    (code >= 0x30 && code <= 0x39) ||
    code === 0x2d
  );
}

function asciiLower(s: string): string {
  let out = '';
  let lastFlush = 0;
  for (let i = 0; i < s.length; i++) {
    const code = s.charCodeAt(i);
    if (code >= 0x41 && code <= 0x5a) {
      if (i > lastFlush) out += s.slice(lastFlush, i);
      out += String.fromCharCode(code + 32);
      lastFlush = i + 1;
    }
  }
  if (lastFlush === 0) return s;
  if (lastFlush < s.length) out += s.slice(lastFlush);
  return out;
}

function codePointCount(s: string): number {
  let count = 0;
  for (let i = 0; i < s.length; ) {
    const cp = s.codePointAt(i) as number;
    i += cp > 0xffff ? 2 : 1;
    count += 1;
  }
  return count;
}

function isValidIpv4Literal(domain: string): boolean {
  if (!domain.startsWith('[') || !domain.endsWith(']')) return false;
  const parts = domain.slice(1, -1).split('.');
  if (parts.length !== 4) return false;
  for (const part of parts) {
    if (part.length === 0 || part.length > 3) return false;
    if (part.length > 1 && part[0] === '0') return false;
    for (let i = 0; i < part.length; i++) {
      const c = part.charCodeAt(i);
      if (c < 0x30 || c > 0x39) return false;
    }
    if (Number(part) > 255) return false;
  }
  return true;
}

function punycodeDigit(d: number): string {
  return String.fromCharCode(d < 26 ? 97 + d : 48 + (d - 26));
}

function punycodeAdapt(delta: number, numPoints: number, firstTime: boolean): number {
  let d = firstTime ? Math.floor(delta / PUNY_DAMP) : delta >> 1;
  d += Math.floor(d / numPoints);
  let k = 0;
  while (d > (((PUNY_BASE - PUNY_TMIN) * PUNY_TMAX) >> 1)) {
    d = Math.floor(d / (PUNY_BASE - PUNY_TMIN));
    k += PUNY_BASE;
  }
  return k + Math.floor(((PUNY_BASE - PUNY_TMIN + 1) * d) / (d + PUNY_SKEW));
}

function punycodeEncode(codePoints: readonly number[]): string | null {
  const output: string[] = [];
  for (const cp of codePoints) {
    if (cp < 0x80) output.push(String.fromCharCode(cp));
  }

  const basicLen = output.length;
  let handled = basicLen;
  if (basicLen > 0) output.push('-');

  let n = PUNY_INITIAL_N;
  let delta = 0;
  let bias = PUNY_INITIAL_BIAS;

  while (handled < codePoints.length) {
    let m = PUNY_MAX_INT;
    for (const cp of codePoints) {
      if (cp >= n && cp < m) m = cp;
    }

    if (m - n > Math.floor((PUNY_MAX_INT - delta) / (handled + 1))) return null;
    delta += (m - n) * (handled + 1);
    n = m;

    for (const cp of codePoints) {
      if (cp < n) {
        if (delta === PUNY_MAX_INT) return null;
        delta += 1;
      } else if (cp === n) {
        let q = delta;
        for (let k = PUNY_BASE; ; k += PUNY_BASE) {
          const t =
            k <= bias ? PUNY_TMIN : k >= bias + PUNY_TMAX ? PUNY_TMAX : k - bias;
          if (q < t) break;
          const digit = t + ((q - t) % (PUNY_BASE - t));
          output.push(punycodeDigit(digit));
          q = Math.floor((q - t) / (PUNY_BASE - t));
        }
        output.push(punycodeDigit(q));
        bias = punycodeAdapt(delta, handled + 1, handled === basicLen);
        delta = 0;
        handled += 1;
      }
    }

    delta += 1;
    n += 1;
  }

  return output.join('');
}

function isAllAsciiDigits(label: string): boolean {
  for (let i = 0; i < label.length; i++) {
    const c = label.charCodeAt(i);
    if (c < 0x30 || c > 0x39) return false;
  }
  return label.length > 0;
}

function isValidAsciiHostnameLabel(label: string): boolean {
  if (label.length === 0 || label.length > 63) return false;
  if (label.charCodeAt(0) === 0x2d || label.charCodeAt(label.length - 1) === 0x2d) {
    return false;
  }
  for (let i = 0; i < label.length; i++) {
    if (!isAsciiLabelChar(label.charCodeAt(i))) return false;
  }
  return true;
}

function normalizeLabel(label: string): string | null {
  if (label.length === 0) return null;

  let hasNonAscii = false;
  for (let i = 0; i < label.length; ) {
    const cp = label.codePointAt(i) as number;
    i += cp > 0xffff ? 2 : 1;
    if (cp >= 0xd800 && cp <= 0xdfff) return null;
    if (cp >= 0x80) hasNonAscii = true;
  }

  if (!hasNonAscii) {
    if (!isValidAsciiHostnameLabel(label)) return null;
    return asciiLower(label);
  }

  const norm = label.normalize('NFC').toLowerCase().normalize('NFC');
  if (norm.length === 0) return null;
  if (norm.charCodeAt(0) === 0x2d || norm.charCodeAt(norm.length - 1) === 0x2d) {
    return null;
  }

  const codePoints: number[] = [];
  let normHasNonAscii = false;
  for (let i = 0; i < norm.length; ) {
    const cp = norm.codePointAt(i) as number;
    i += cp > 0xffff ? 2 : 1;
    if (cp >= 0xd800 && cp <= 0xdfff) return null;
    if (cp < 0x80) {
      if (!isAsciiLabelChar(cp)) return null;
    } else {
      normHasNonAscii = true;
    }
    codePoints.push(cp);
  }

  let ascii: string;
  if (normHasNonAscii) {
    const encoded = punycodeEncode(codePoints);
    if (encoded === null) return null;
    ascii = `xn--${encoded}`;
  } else {
    ascii = asciiLower(norm);
  }

  if (!isValidAsciiHostnameLabel(ascii)) return null;
  return ascii;
}

function normalizeDomain(
  rawDomain: string,
  allowIpLiteral: boolean,
  requireTld: boolean,
): { ok: true; domain: string } | { ok: false; reason: EmailReason } {
  if (rawDomain.startsWith('[')) {
    if (!allowIpLiteral) return { ok: false, reason: 'ip-literal-not-allowed' };
    if (!isValidIpv4Literal(rawDomain)) return { ok: false, reason: 'domain-invalid' };
    return { ok: true, domain: rawDomain };
  }

  if (codePointCount(rawDomain) > 253) {
    return { ok: false, reason: 'domain-too-long' };
  }

  const rawLabels = rawDomain.split('.');
  const asciiLabels: string[] = [];
  for (const rawLabel of rawLabels) {
    const normLabel = normalizeLabel(rawLabel);
    if (normLabel === null) return { ok: false, reason: 'domain-invalid' };
    asciiLabels.push(normLabel);
  }

  const domain = asciiLabels.join('.');
  if (domain.length > 253) {
    return { ok: false, reason: 'domain-too-long' };
  }

  if (requireTld) {
    if (asciiLabels.length < 2) return { ok: false, reason: 'domain-no-tld' };
    const tld = asciiLabels[asciiLabels.length - 1] as string;
    if (isAllAsciiDigits(tld)) return { ok: false, reason: 'domain-invalid' };
  }

  return { ok: true, domain };
}

/**
 * Validate and normalize an email address, returning a structured {@link EmailCheck} result.
 *
 * @throws {TypeError} If `input` is not a string, or `options` / any option has an invalid type.
 */
export function checkEmail(input: string, options?: EmailOptions): EmailCheck {
  if (typeof input !== 'string') {
    throw new TypeError(
      `email-check: expected a string, got ${input === null ? 'null' : typeof input}`,
    );
  }
  const opts = resolveOptions(options);

  if (input.length === 0) return fail('empty');

  const atIdx = input.indexOf('@');
  if (atIdx === -1) return fail('no-at');
  if (input.indexOf('@', atIdx + 1) !== -1) return fail('multiple-at');

  const rawLocal = input.slice(0, atIdx);
  const rawDomain = input.slice(atIdx + 1);

  if (rawLocal.length === 0) return fail('local-empty');
  if (rawDomain.length === 0) return fail('domain-empty');

  const localRes = validateLocal(rawLocal, opts.allowUnicodeLocal);
  if (!localRes.ok) return fail(localRes.reason);

  const domainRes = normalizeDomain(rawDomain, opts.allowIpLiteral, opts.requireTld);
  if (!domainRes.ok) return fail(domainRes.reason);

  if (localRes.utf8Bytes + 1 + domainRes.domain.length > 254) {
    return fail('too-long');
  }

  let local = rawLocal;
  if (opts.stripPlusTag) {
    const plusIdx = local.indexOf('+');
    if (plusIdx !== -1) local = local.slice(0, plusIdx);
    if (local.length === 0) return fail('local-empty');
  }
  if (opts.lowercaseLocal) {
    local = asciiLower(local);
  }

  return {
    valid: true,
    reason: null,
    local,
    domain: domainRes.domain,
    normalized: `${local}@${domainRes.domain}`,
  };
}

/**
 * Return `true` if `input` is a valid email address under `options`.
 *
 * @throws {TypeError} If `input` is not a string, or `options` / any option has an invalid type.
 */
export function isEmail(input: string, options?: EmailOptions): boolean {
  return checkEmail(input, options).valid;
}

/**
 * Validate and normalize an email address, returning the normalized string.
 *
 * @throws {TypeError} If `input` is not a string, or `options` / any option has an invalid type.
 * @throws {RangeError} If `input` is not a valid email address (message includes the failure reason).
 */
export function normalizeEmail(input: string, options?: EmailOptions): string {
  const result = checkEmail(input, options);
  if (!result.valid || result.normalized === null) {
    throw new RangeError(`email-check: invalid email address (${result.reason})`);
  }
  return result.normalized;
}
