/**
 * Normalize http and https URLs into one canonical string for comparison.
 */

/** Options controlling how {@link normalizeUrl} and {@link isSameUrl} canonicalize URLs. */
export interface NormalizeUrlOptions {
  /** Scheme applied when input has no scheme or starts with `//`. Default `'https'`. `null` rejects scheme-less input. */
  defaultScheme?: 'http' | 'https' | null;
  /** Upgrade `http` URLs to `https`. Default `false`. */
  forceHttps?: boolean;
  /** Strip a leading `www.` label when the host has at least three labels. Default `false`. */
  stripWww?: boolean;
  /** Drop `user:password@` userinfo from the authority. Default `false`. */
  stripAuth?: boolean;
  /** Drop the `#fragment` portion. Default `true`. */
  stripHash?: boolean;
  /** Stable-sort query parameters by normalized key in ASCII byte order. Default `true`. */
  sortQuery?: boolean;
  /** Query parameter names to remove (`'utm_*'` is a case-insensitive prefix match; others match whole keys). Default `[]`. */
  removeQueryParams?: string[];
  /** Collapse consecutive `/` characters in the path to a single `/`. Default `true`. */
  collapseSlashes?: boolean;
  /** Remove a final `/` from the path (leaving root empty) or keep it (turning empty path into `/`). Default `'remove'`. */
  trailingSlash?: 'remove' | 'keep';
}

interface ParsedOptions {
  defaultScheme: 'http' | 'https' | null;
  forceHttps: boolean;
  stripWww: boolean;
  stripAuth: boolean;
  stripHash: boolean;
  sortQuery: boolean;
  removeQueryParams: readonly string[];
  collapseSlashes: boolean;
  trailingSlash: 'remove' | 'keep';
}

interface QueryPair {
  key: string;
  value: string;
  hasEq: boolean;
}

const HEX_DIGITS = '0123456789ABCDEF';

const PUNYCODE_BASE = 36;
const PUNYCODE_TMIN = 1;
const PUNYCODE_TMAX = 26;
const PUNYCODE_SKEW = 38;
const PUNYCODE_DAMP = 700;
const PUNYCODE_INITIAL_BIAS = 72;
const PUNYCODE_INITIAL_N = 128;

function isAsciiWhitespace(code: number): boolean {
  return code === 0x20 || code === 0x09 || code === 0x0a || code === 0x0d || code === 0x0c;
}

function isHexDigit(code: number): boolean {
  return (
    (code >= 0x30 && code <= 0x39) ||
    (code >= 0x41 && code <= 0x46) ||
    (code >= 0x61 && code <= 0x66)
  );
}

function hexValue(code: number): number {
  if (code >= 0x30 && code <= 0x39) return code - 0x30;
  if (code >= 0x41 && code <= 0x46) return code - 0x41 + 10;
  return code - 0x61 + 10;
}

function toHexByte(byteVal: number): string {
  return `%${HEX_DIGITS.charAt(byteVal >> 4)}${HEX_DIGITS.charAt(byteVal & 0x0f)}`;
}

function isUnreservedByte(b: number): boolean {
  return (
    (b >= 0x41 && b <= 0x5a) ||
    (b >= 0x61 && b <= 0x7a) ||
    (b >= 0x30 && b <= 0x39) ||
    b === 0x2d ||
    b === 0x2e ||
    b === 0x5f ||
    b === 0x7e
  );
}

function isAllowedAscii(code: number, allowQuestion: boolean): boolean {
  if (isUnreservedByte(code)) return true;
  if (allowQuestion && code === 0x3f) return true;
  switch (code) {
    case 0x21: // !
    case 0x24: // $
    case 0x25: // %
    case 0x26: // &
    case 0x27: // '
    case 0x28: // (
    case 0x29: // )
    case 0x2a: // *
    case 0x2b: // +
    case 0x2c: // ,
    case 0x2f: // /
    case 0x3a: // :
    case 0x3b: // ;
    case 0x3d: // =
    case 0x40: // @
      return true;
    default:
      return false;
  }
}

function asciiLower(text: string): string {
  let out = '';
  let last = 0;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code >= 0x41 && code <= 0x5a) {
      if (i > last) out += text.slice(last, i);
      out += String.fromCharCode(code + 32);
      last = i + 1;
    }
  }
  if (last === 0) return text;
  if (last < text.length) out += text.slice(last);
  return out;
}

function isSchemeChar(code: number, first: boolean): boolean {
  if ((code >= 0x41 && code <= 0x5a) || (code >= 0x61 && code <= 0x7a)) {
    return true;
  }
  if (first) return false;
  return (code >= 0x30 && code <= 0x39) || code === 0x2b || code === 0x2d || code === 0x2e;
}

function isHostAsciiChar(code: number): boolean {
  return (
    (code >= 0x61 && code <= 0x7a) ||
    (code >= 0x30 && code <= 0x39) ||
    code === 0x5f ||
    code === 0x2d
  );
}

function isIpv6Char(code: number): boolean {
  return (
    (code >= 0x30 && code <= 0x39) ||
    (code >= 0x41 && code <= 0x46) ||
    (code >= 0x61 && code <= 0x66) ||
    code === 0x3a ||
    code === 0x2e
  );
}

function validateBooleanOption(value: unknown, name: string, fallback: boolean): boolean {
  if (value === undefined) return fallback;
  if (typeof value !== 'boolean') {
    throw new TypeError(`normalizeUrl: option "${name}" must be a boolean`);
  }
  return value;
}

function parseOptions(options: NormalizeUrlOptions | undefined): ParsedOptions {
  if (options === undefined) {
    return {
      defaultScheme: 'https',
      forceHttps: false,
      stripWww: false,
      stripAuth: false,
      stripHash: true,
      sortQuery: true,
      removeQueryParams: [],
      collapseSlashes: true,
      trailingSlash: 'remove',
    };
  }
  if (options === null || typeof options !== 'object' || Array.isArray(options)) {
    throw new TypeError('normalizeUrl: options must be an object');
  }

  let defaultScheme: 'http' | 'https' | null = 'https';
  if (options.defaultScheme !== undefined) {
    if (options.defaultScheme === null) {
      defaultScheme = null;
    } else if (typeof options.defaultScheme !== 'string') {
      throw new TypeError('normalizeUrl: option "defaultScheme" must be "http", "https", or null');
    } else if (options.defaultScheme !== 'http' && options.defaultScheme !== 'https') {
      throw new RangeError('normalizeUrl: option "defaultScheme" must be "http", "https", or null');
    } else {
      defaultScheme = options.defaultScheme;
    }
  }

  let removeQueryParams: readonly string[] = [];
  if (options.removeQueryParams !== undefined) {
    if (!Array.isArray(options.removeQueryParams)) {
      throw new TypeError('normalizeUrl: option "removeQueryParams" must be an array of strings');
    }
    for (let i = 0; i < options.removeQueryParams.length; i++) {
      if (typeof options.removeQueryParams[i] !== 'string') {
        throw new TypeError('normalizeUrl: option "removeQueryParams" must contain only strings');
      }
    }
    removeQueryParams = options.removeQueryParams;
  }

  let trailingSlash: 'remove' | 'keep' = 'remove';
  if (options.trailingSlash !== undefined) {
    if (typeof options.trailingSlash !== 'string') {
      throw new TypeError('normalizeUrl: option "trailingSlash" must be "remove" or "keep"');
    }
    if (options.trailingSlash !== 'remove' && options.trailingSlash !== 'keep') {
      throw new RangeError('normalizeUrl: option "trailingSlash" must be "remove" or "keep"');
    }
    trailingSlash = options.trailingSlash;
  }

  return {
    defaultScheme,
    forceHttps: validateBooleanOption(options.forceHttps, 'forceHttps', false),
    stripWww: validateBooleanOption(options.stripWww, 'stripWww', false),
    stripAuth: validateBooleanOption(options.stripAuth, 'stripAuth', false),
    stripHash: validateBooleanOption(options.stripHash, 'stripHash', true),
    sortQuery: validateBooleanOption(options.sortQuery, 'sortQuery', true),
    removeQueryParams,
    collapseSlashes: validateBooleanOption(options.collapseSlashes, 'collapseSlashes', true),
    trailingSlash,
  };
}

function preprocessInput(url: string): string {
  let start = 0;
  let end = url.length;
  while (start < end && isAsciiWhitespace(url.charCodeAt(start))) {
    start++;
  }
  while (end > start && isAsciiWhitespace(url.charCodeAt(end - 1))) {
    end--;
  }
  if (start >= end) {
    throw new RangeError('normalizeUrl: empty input');
  }

  let firstQueryOrHash = -1;
  let hasBackslashBeforeQueryOrHash = false;

  for (let i = start; i < end; i++) {
    const code = url.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff) {
      if (i + 1 >= end) {
        throw new RangeError('normalizeUrl: unpaired surrogate in input');
      }
      const next = url.charCodeAt(i + 1);
      if (next < 0xdc00 || next > 0xdfff) {
        throw new RangeError('normalizeUrl: unpaired surrogate in input');
      }
      i++;
      continue;
    }
    if (code >= 0xdc00 && code <= 0xdfff) {
      throw new RangeError('normalizeUrl: unpaired surrogate in input');
    }
    if (code <= 0x20 || code === 0x7f) {
      throw new RangeError('normalizeUrl: forbidden character in input');
    }
    if (firstQueryOrHash === -1) {
      if (code === 0x3f || code === 0x23) {
        firstQueryOrHash = i;
      } else if (code === 0x5c) {
        hasBackslashBeforeQueryOrHash = true;
      }
    }
  }

  if (!hasBackslashBeforeQueryOrHash) {
    return url.slice(start, end);
  }

  const splitAt = firstQueryOrHash === -1 ? end : firstQueryOrHash;
  const prefix = url.slice(start, splitAt).replace(/\\/g, '/');
  return splitAt < end ? prefix + url.slice(splitAt, end) : prefix;
}

function parseScheme(
  input: string,
  defaultScheme: 'http' | 'https' | null,
  forceHttps: boolean,
): { scheme: 'http' | 'https'; rest: string } {
  if (input.startsWith('//')) {
    if (defaultScheme === null) {
      throw new RangeError('normalizeUrl: scheme-less input requires defaultScheme');
    }
    return { scheme: forceHttps ? 'https' : defaultScheme, rest: input.slice(2) };
  }

  if (input.length > 0 && isSchemeChar(input.charCodeAt(0), true)) {
    let i = 1;
    while (i < input.length && isSchemeChar(input.charCodeAt(i), false)) {
      i++;
    }
    if (input.startsWith('://', i)) {
      const scheme = asciiLower(input.slice(0, i));
      if (scheme !== 'http' && scheme !== 'https') {
        throw new RangeError(`normalizeUrl: unsupported scheme "${scheme}"`);
      }
      return { scheme: forceHttps ? 'https' : scheme, rest: input.slice(i + 3) };
    }
  }

  if (defaultScheme === null) {
    throw new RangeError('normalizeUrl: scheme-less input requires defaultScheme');
  }
  return { scheme: forceHttps ? 'https' : defaultScheme, rest: input };
}

function parsePort(portStr: string, scheme: 'http' | 'https'): string {
  if (portStr === '') return '';
  let firstNonZero = -1;
  for (let i = 0; i < portStr.length; i++) {
    const code = portStr.charCodeAt(i);
    if (code < 0x30 || code > 0x39) {
      throw new RangeError('normalizeUrl: bad port');
    }
    if (firstNonZero === -1 && code !== 0x30) {
      firstNonZero = i;
    }
  }
  const stripped = firstNonZero === -1 ? '0' : portStr.slice(firstNonZero);
  if (stripped.length > 5) {
    throw new RangeError('normalizeUrl: bad port (out of range)');
  }
  const portNum = Number(stripped);
  if (portNum > 65535) {
    throw new RangeError('normalizeUrl: bad port (out of range)');
  }
  if ((scheme === 'http' && portNum === 80) || (scheme === 'https' && portNum === 443)) {
    return '';
  }
  return stripped;
}

function encodeDigit(d: number): string {
  return String.fromCharCode(d < 26 ? d + 97 : d - 26 + 48);
}

function punycodeAdapt(delta: number, numPoints: number, firstTime: boolean): number {
  let d = firstTime ? Math.floor(delta / PUNYCODE_DAMP) : delta >> 1;
  d += Math.floor(d / numPoints);
  let k = 0;
  const limit = ((PUNYCODE_BASE - PUNYCODE_TMIN) * PUNYCODE_TMAX) >> 1;
  while (d > limit) {
    d = Math.floor(d / (PUNYCODE_BASE - PUNYCODE_TMIN));
    k += PUNYCODE_BASE;
  }
  return k + Math.floor(((PUNYCODE_BASE - PUNYCODE_TMIN + 1) * d) / (d + PUNYCODE_SKEW));
}

function encodePunycode(label: string): string {
  const codePoints: number[] = [];
  const basicChars: string[] = [];
  for (let i = 0; i < label.length; ) {
    const cp = label.codePointAt(i) as number;
    codePoints.push(cp);
    if (cp < 0x80) {
      basicChars.push(String.fromCharCode(cp));
    }
    i += cp > 0xffff ? 2 : 1;
  }

  const output = [...basicChars];
  const basicCount = basicChars.length;
  let handled = basicCount;
  if (basicCount > 0) {
    output.push('-');
  }

  let n = PUNYCODE_INITIAL_N;
  let delta = 0;
  let bias = PUNYCODE_INITIAL_BIAS;

  while (handled < codePoints.length) {
    let minCp = 0x110000;
    for (let i = 0; i < codePoints.length; i++) {
      const cp = codePoints[i] as number;
      if (cp >= n && cp < minCp) {
        minCp = cp;
      }
    }

    delta += (minCp - n) * (handled + 1);
    n = minCp;

    for (let i = 0; i < codePoints.length; i++) {
      const cp = codePoints[i] as number;
      if (cp < n) {
        delta++;
      } else if (cp === n) {
        let q = delta;
        for (let k = PUNYCODE_BASE; ; k += PUNYCODE_BASE) {
          const t =
            k <= bias ? PUNYCODE_TMIN : k >= bias + PUNYCODE_TMAX ? PUNYCODE_TMAX : k - bias;
          if (q < t) break;
          output.push(encodeDigit(t + ((q - t) % (PUNYCODE_BASE - t))));
          q = Math.floor((q - t) / (PUNYCODE_BASE - t));
        }
        output.push(encodeDigit(q));
        bias = punycodeAdapt(delta, handled + 1, handled === basicCount);
        delta = 0;
        handled++;
      }
    }

    delta++;
    n++;
  }

  return output.join('');
}

function countCodePoints(text: string): number {
  let count = 0;
  for (let i = 0; i < text.length; ) {
    const cp = text.codePointAt(i) as number;
    count++;
    i += cp > 0xffff ? 2 : 1;
  }
  return count;
}

function normalizeHost(rawHost: string, stripWww: boolean): string {
  if (rawHost === '') {
    throw new RangeError('normalizeUrl: bad host (empty)');
  }
  if (rawHost.includes('%')) {
    throw new RangeError('normalizeUrl: bad host (percent sign not allowed)');
  }

  const trimmedHost = rawHost.endsWith('.') ? rawHost.slice(0, -1) : rawHost;
  if (trimmedHost === '') {
    throw new RangeError('normalizeUrl: bad host (empty)');
  }
  if (trimmedHost.length > 506 || countCodePoints(trimmedHost) > 253) {
    throw new RangeError('normalizeUrl: bad host (exceeds 253 characters)');
  }

  const rawLabels = trimmedHost.split('.');
  const normalizedLabels: string[] = [];

  for (let i = 0; i < rawLabels.length; i++) {
    const rawLabel = rawLabels[i] as string;
    const label = rawLabel.normalize('NFC').toLowerCase().normalize('NFC');
    if (label.length === 0) {
      throw new RangeError('normalizeUrl: bad host (empty label)');
    }
    if (label.startsWith('-') || label.endsWith('-')) {
      throw new RangeError('normalizeUrl: bad host (label cannot start or end with "-")');
    }

    let hasNonAscii = false;
    for (let j = 0; j < label.length; ) {
      const cp = label.codePointAt(j) as number;
      if (cp < 0x80) {
        if (!isHostAsciiChar(cp)) {
          throw new RangeError('normalizeUrl: bad host (invalid character in label)');
        }
      } else {
        hasNonAscii = true;
      }
      j += cp > 0xffff ? 2 : 1;
    }

    const asciiLabel = hasNonAscii ? `xn--${encodePunycode(label)}` : label;
    if (asciiLabel.length < 1 || asciiLabel.length > 63) {
      throw new RangeError('normalizeUrl: bad host (label must be 1-63 characters)');
    }
    normalizedLabels.push(asciiLabel);
  }

  const joined = normalizedLabels.join('.');
  if (joined.length > 253) {
    throw new RangeError('normalizeUrl: bad host (exceeds 253 characters)');
  }

  if (stripWww && normalizedLabels.length >= 3 && normalizedLabels[0] === 'www') {
    normalizedLabels.shift();
    return normalizedLabels.join('.');
  }

  return joined;
}

function normalizePercent(input: string, allowQuestion: boolean): string {
  const parts: string[] = [];
  for (let i = 0; i < input.length; ) {
    const cp = input.codePointAt(i) as number;
    if (cp === 0x25) {
      if (
        i + 2 < input.length &&
        isHexDigit(input.charCodeAt(i + 1)) &&
        isHexDigit(input.charCodeAt(i + 2))
      ) {
        const byteVal =
          (hexValue(input.charCodeAt(i + 1)) << 4) | hexValue(input.charCodeAt(i + 2));
        if (isUnreservedByte(byteVal)) {
          parts.push(String.fromCharCode(byteVal));
        } else {
          parts.push(toHexByte(byteVal));
        }
        i += 3;
      } else {
        parts.push('%25');
        i += 1;
      }
    } else if (cp < 0x80) {
      if (isAllowedAscii(cp, allowQuestion)) {
        parts.push(input.charAt(i));
      } else {
        parts.push(toHexByte(cp));
      }
      i += 1;
    } else {
      if (cp <= 0x7ff) {
        parts.push(toHexByte(0xc0 | (cp >> 6)), toHexByte(0x80 | (cp & 0x3f)));
      } else if (cp <= 0xffff) {
        parts.push(
          toHexByte(0xe0 | (cp >> 12)),
          toHexByte(0x80 | ((cp >> 6) & 0x3f)),
          toHexByte(0x80 | (cp & 0x3f)),
        );
      } else {
        parts.push(
          toHexByte(0xf0 | (cp >> 18)),
          toHexByte(0x80 | ((cp >> 12) & 0x3f)),
          toHexByte(0x80 | ((cp >> 6) & 0x3f)),
          toHexByte(0x80 | (cp & 0x3f)),
        );
      }
      i += cp > 0xffff ? 2 : 1;
    }
  }
  return parts.join('');
}

function normalizePath(
  rawPath: string,
  collapseSlashes: boolean,
  trailingSlash: 'remove' | 'keep',
): string {
  let path = normalizePercent(rawPath, false);

  if (path !== '') {
    const segments = path.slice(1).split('/');
    const out: string[] = [];
    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i] as string;
      const isLast = i === segments.length - 1;
      if (seg === '.') {
        if (isLast) out.push('');
      } else if (seg === '..') {
        if (out.length > 0) out.pop();
        if (isLast) out.push('');
      } else {
        out.push(seg);
      }
    }
    path = `/${out.join('/')}`;
  }

  if (collapseSlashes && path !== '') {
    path = path.replace(/\/+/g, '/');
  }

  if (trailingSlash === 'remove') {
    if (path.endsWith('/')) {
      path = path.slice(0, -1);
    }
  } else if (path === '') {
    path = '/';
  }

  return path;
}

function normalizeQuery(
  rawQuery: string,
  sortQuery: boolean,
  removeQueryParams: readonly string[],
): string {
  if (rawQuery === '') return '';

  const exactRemove = new Set<string>();
  const prefixRemove: string[] = [];
  for (let i = 0; i < removeQueryParams.length; i++) {
    const pattern = asciiLower(removeQueryParams[i] as string);
    if (pattern.endsWith('*')) {
      prefixRemove.push(pattern.slice(0, -1));
    } else {
      exactRemove.add(pattern);
    }
  }

  const rawPairs = rawQuery.split('&');
  const pairs: QueryPair[] = [];

  for (let i = 0; i < rawPairs.length; i++) {
    const part = rawPairs[i] as string;
    if (part === '') continue;

    const eqIdx = part.indexOf('=');
    let key: string;
    let value: string;
    let hasEq: boolean;

    if (eqIdx === -1) {
      key = normalizePercent(part, true);
      value = '';
      hasEq = false;
    } else {
      key = normalizePercent(part.slice(0, eqIdx), true);
      value = normalizePercent(part.slice(eqIdx + 1), true);
      hasEq = true;
    }

    if (exactRemove.size > 0 || prefixRemove.length > 0) {
      const keyLower = asciiLower(key);
      if (exactRemove.has(keyLower)) continue;
      let matchedPrefix = false;
      for (let j = 0; j < prefixRemove.length; j++) {
        if (keyLower.startsWith(prefixRemove[j] as string)) {
          matchedPrefix = true;
          break;
        }
      }
      if (matchedPrefix) continue;
    }

    pairs.push({ key, value, hasEq });
  }

  if (pairs.length === 0) return '';

  if (sortQuery) {
    pairs.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
  }

  return pairs.map((p) => (p.hasEq ? `${p.key}=${p.value}` : p.key)).join('&');
}

/**
 * Normalize an http or https URL into a canonical string.
 *
 * @throws {TypeError} If `url` is not a string, or `options` or any option has an invalid type.
 * @throws {RangeError} If `url` is empty, has a forbidden character, unsupported scheme, invalid host/port, or invalid option value.
 */
export function normalizeUrl(url: string, options?: NormalizeUrlOptions): string {
  if (typeof url !== 'string') {
    throw new TypeError(
      `normalizeUrl: expected a string, got ${url === null ? 'null' : typeof url}`,
    );
  }
  const opts = parseOptions(options);

  const preprocessed = preprocessInput(url);
  const { scheme, rest } = parseScheme(preprocessed, opts.defaultScheme, opts.forceHttps);

  const hashIdx = rest.indexOf('#');
  const beforeHash = hashIdx === -1 ? rest : rest.slice(0, hashIdx);
  const rawFragment = hashIdx === -1 ? '' : rest.slice(hashIdx + 1);

  const queryIdx = beforeHash.indexOf('?');
  const beforeQuery = queryIdx === -1 ? beforeHash : beforeHash.slice(0, queryIdx);
  const rawQuery = queryIdx === -1 ? '' : beforeHash.slice(queryIdx + 1);

  const slashIdx = beforeQuery.indexOf('/');
  const authority = slashIdx === -1 ? beforeQuery : beforeQuery.slice(0, slashIdx);
  const rawPath = slashIdx === -1 ? '' : beforeQuery.slice(slashIdx);

  const atIdx = authority.lastIndexOf('@');
  const rawUserinfo = atIdx === -1 ? '' : authority.slice(0, atIdx);
  const hostPort = atIdx === -1 ? authority : authority.slice(atIdx + 1);

  let host: string;
  let port = '';

  if (hostPort.startsWith('[')) {
    const closeIdx = hostPort.indexOf(']');
    if (closeIdx === -1) {
      throw new RangeError('normalizeUrl: bad host (unclosed IPv6 bracket)');
    }
    const inside = hostPort.slice(1, closeIdx);
    const after = hostPort.slice(closeIdx + 1);
    if (inside.length === 0) {
      throw new RangeError('normalizeUrl: bad host (empty IPv6 literal)');
    }
    for (let i = 0; i < inside.length; i++) {
      if (!isIpv6Char(inside.charCodeAt(i))) {
        throw new RangeError('normalizeUrl: bad host (invalid IPv6 literal)');
      }
    }
    host = `[${asciiLower(inside)}]`;
    if (after.length > 0) {
      if (!after.startsWith(':')) {
        throw new RangeError('normalizeUrl: bad host (unexpected characters after IPv6 literal)');
      }
      port = parsePort(after.slice(1), scheme);
    }
  } else {
    const colonIdx = hostPort.lastIndexOf(':');
    const rawHost = colonIdx === -1 ? hostPort : hostPort.slice(0, colonIdx);
    const rawPort = colonIdx === -1 ? '' : hostPort.slice(colonIdx + 1);
    if (colonIdx !== -1) {
      port = parsePort(rawPort, scheme);
    }
    host = normalizeHost(rawHost, opts.stripWww);
  }

  const userinfo = opts.stripAuth || rawUserinfo === '' ? '' : normalizePercent(rawUserinfo, false);
  const path = normalizePath(rawPath, opts.collapseSlashes, opts.trailingSlash);
  const query = normalizeQuery(rawQuery, opts.sortQuery, opts.removeQueryParams);
  const fragment = opts.stripHash || rawFragment === '' ? '' : normalizePercent(rawFragment, true);

  let result = `${scheme}://`;
  if (userinfo !== '') result += `${userinfo}@`;
  result += host;
  if (port !== '') result += `:${port}`;
  result += path;
  if (query !== '') result += `?${query}`;
  if (fragment !== '') result += `#${fragment}`;
  return result;
}

/**
 * Return `true` when two URLs normalize to the exact same canonical string under `options`.
 *
 * @throws {TypeError} If `a` or `b` is not a string, or `options` or any option has an invalid type.
 * @throws {RangeError} If either URL is invalid or an option value is invalid.
 */
export function isSameUrl(a: string, b: string, options?: NormalizeUrlOptions): boolean {
  return normalizeUrl(a, options) === normalizeUrl(b, options);
}
