/**
 * Parse, compare and sort Semantic Versioning 2.0.0 strings.
 *
 * Validity follows the official semver.org regular expression. On top of the
 * spec, one optional leading `v` and surrounding ASCII whitespace are accepted.
 * Ranges are not supported.
 */

/** A parsed semantic version. */
export interface Version {
  /** Major number. A `bigint` only when the value exceeds `Number.MAX_SAFE_INTEGER`. */
  major: number | bigint;
  /** Minor number. A `bigint` only when the value exceeds `Number.MAX_SAFE_INTEGER`. */
  minor: number | bigint;
  /** Patch number. A `bigint` only when the value exceeds `Number.MAX_SAFE_INTEGER`. */
  patch: number | bigint;
  /** Prerelease identifiers. Numeric identifiers are numbers (`bigint` when unsafe), others are strings. */
  prerelease: Array<string | number | bigint>;
  /** Build metadata identifiers. Always strings. */
  build: string[];
  /** The normalized version string: no leading `v`, no whitespace. */
  version: string;
}

/** The part of a version that {@link increment} bumps. */
export type IncrementPart = 'major' | 'minor' | 'patch' | 'prerelease';

interface Raw {
  major: string;
  minor: string;
  patch: string;
  pre: string[];
  build: string[];
  text: string;
}

// The official regular expression from https://semver.org
const SEMVER_RE =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*)(?:\.(?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*))*))?(?:\+([0-9a-zA-Z-]+(?:\.[0-9a-zA-Z-]+)*))?$/;

const NUMERIC_RE = /^[0-9]+$/;

function isSpace(ch: string): boolean {
  return ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r' || ch === '\f' || ch === '\v';
}

function strip(input: string): string {
  let start = 0;
  let end = input.length;
  while (start < end && isSpace(input[start] as string)) start++;
  while (end > start && isSpace(input[end - 1] as string)) end--;
  return input.slice(start, end);
}

function tryRaw(input: string): Raw | null {
  let text = strip(input);
  if (text.startsWith('v')) text = text.slice(1);
  const m = SEMVER_RE.exec(text);
  if (m === null) return null;
  return {
    major: m[1] as string,
    minor: m[2] as string,
    patch: m[3] as string,
    pre: m[4] === undefined ? [] : m[4].split('.'),
    build: m[5] === undefined ? [] : m[5].split('.'),
    text,
  };
}

function describe(value: unknown): string {
  return value === null ? 'null' : typeof value;
}

function raw(input: unknown): Raw {
  if (typeof input !== 'string') {
    throw new TypeError(`Expected a version string, got ${describe(input)}`);
  }
  const r = tryRaw(input);
  if (r === null) throw new RangeError(`Invalid semantic version: ${JSON.stringify(input)}`);
  return r;
}

function num(digits: string): number | bigint {
  const n = Number(digits);
  return Number.isSafeInteger(n) ? n : BigInt(digits);
}

// Digit strings without leading zeros: a longer string is a larger number.
function cmpNumeric(a: string, b: string): number {
  if (a.length !== b.length) return a.length < b.length ? -1 : 1;
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

function cmpRaw(a: Raw, b: Raw): -1 | 0 | 1 {
  const core =
    cmpNumeric(a.major, b.major) || cmpNumeric(a.minor, b.minor) || cmpNumeric(a.patch, b.patch);
  if (core !== 0) return core < 0 ? -1 : 1;
  if (a.pre.length === 0 || b.pre.length === 0) {
    if (a.pre.length === b.pre.length) return 0;
    return a.pre.length === 0 ? 1 : -1;
  }
  const shared = Math.min(a.pre.length, b.pre.length);
  for (let i = 0; i < shared; i++) {
    const x = a.pre[i] as string;
    const y = b.pre[i] as string;
    if (x === y) continue;
    const xNum = NUMERIC_RE.test(x);
    const yNum = NUMERIC_RE.test(y);
    if (xNum && yNum) return cmpNumeric(x, y) < 0 ? -1 : 1;
    if (xNum) return -1;
    if (yNum) return 1;
    return x < y ? -1 : 1;
  }
  if (a.pre.length === b.pre.length) return 0;
  return a.pre.length < b.pre.length ? -1 : 1;
}

/**
 * Parse a semantic version string.
 *
 * Accepts one optional leading `v` and surrounding whitespace. Returns `null`
 * for anything invalid, including non-string input. Never throws.
 *
 * @param version The version string, such as `"1.2.3-beta.1+build.5"`.
 * @returns The parsed version, or `null` if invalid.
 */
export function parse(version: string): Version | null {
  if (typeof version !== 'string') return null;
  const r = tryRaw(version);
  if (r === null) return null;
  return {
    major: num(r.major),
    minor: num(r.minor),
    patch: num(r.patch),
    prerelease: r.pre.map((id) => (NUMERIC_RE.test(id) ? num(id) : id)),
    build: r.build,
    version: r.text,
  };
}

/**
 * Check whether a value is a valid semantic version string.
 *
 * @param version The value to check. Non-strings are simply invalid.
 * @returns `true` if the value parses.
 */
export function isValid(version: string): boolean {
  return parse(version) !== null;
}

/**
 * Compare two versions by SemVer 2.0.0 precedence. Build metadata is ignored.
 *
 * @param a The first version.
 * @param b The second version.
 * @returns `-1` if `a < b`, `0` if equal in precedence, `1` if `a > b`.
 * @throws {TypeError} If either argument is not a string.
 * @throws {RangeError} If either argument is not a valid version.
 */
export function compare(a: string, b: string): -1 | 0 | 1 {
  return cmpRaw(raw(a), raw(b));
}

/**
 * Whether `a` has higher precedence than `b`.
 * @throws {TypeError} If an argument is not a string.
 * @throws {RangeError} If an argument is not a valid version.
 */
export function gt(a: string, b: string): boolean {
  return compare(a, b) > 0;
}

/**
 * Whether `a` has higher or equal precedence to `b`.
 * @throws {TypeError} If an argument is not a string.
 * @throws {RangeError} If an argument is not a valid version.
 */
export function gte(a: string, b: string): boolean {
  return compare(a, b) >= 0;
}

/**
 * Whether `a` has lower precedence than `b`.
 * @throws {TypeError} If an argument is not a string.
 * @throws {RangeError} If an argument is not a valid version.
 */
export function lt(a: string, b: string): boolean {
  return compare(a, b) < 0;
}

/**
 * Whether `a` has lower or equal precedence to `b`.
 * @throws {TypeError} If an argument is not a string.
 * @throws {RangeError} If an argument is not a valid version.
 */
export function lte(a: string, b: string): boolean {
  return compare(a, b) <= 0;
}

/**
 * Whether `a` and `b` have equal precedence (build metadata is ignored).
 * @throws {TypeError} If an argument is not a string.
 * @throws {RangeError} If an argument is not a valid version.
 */
export function eq(a: string, b: string): boolean {
  return compare(a, b) === 0;
}

function sorted(versions: readonly string[], sign: 1 | -1): string[] {
  if (!Array.isArray(versions)) {
    throw new TypeError(`Expected an array of version strings, got ${describe(versions)}`);
  }
  // Array.from turns holes in sparse arrays into undefined, which raw() rejects.
  const items = Array.from(versions, (v) => ({ v, r: raw(v) }));
  // Array.prototype.sort is stable, so equal versions keep their input order.
  items.sort((x, y) => sign * cmpRaw(x.r, y.r));
  return items.map((item) => item.v);
}

/**
 * Sort versions in ascending precedence. Returns a new array and leaves the
 * input untouched. Equal versions keep their input order. Strings are returned
 * exactly as given.
 *
 * @throws {TypeError} If `versions` is not an array or contains a non-string.
 * @throws {RangeError} If any entry is not a valid version.
 */
export function sort(versions: readonly string[]): string[] {
  return sorted(versions, 1);
}

/**
 * Sort versions in descending precedence. Returns a new array.
 *
 * @throws {TypeError} If `versions` is not an array or contains a non-string.
 * @throws {RangeError} If any entry is not a valid version.
 */
export function rsort(versions: readonly string[]): string[] {
  return sorted(versions, -1);
}

function bump(digits: string): string {
  return (BigInt(digits) + 1n).toString();
}

/**
 * Return a version string bumped by the given part. Build metadata is dropped
 * and a leading `v` is not kept.
 *
 * - `major`, `minor`, `patch`: bump and clear lower parts and the prerelease.
 *   A prerelease of the target is released instead of skipped, so
 *   `1.0.0-beta` bumped by `major` is `1.0.0`.
 * - `prerelease`: `1.2.3` becomes `1.2.4-0`, `1.2.4-0` becomes `1.2.4-1`, and
 *   `1.2.4-beta` becomes `1.2.4-beta.0`. The rightmost numeric identifier is
 *   incremented when there is one.
 *
 * @param version The version to bump.
 * @param part The part to bump.
 * @throws {TypeError} If `version` or `part` is not a string.
 * @throws {RangeError} If `version` is invalid or `part` is not a known part.
 */
export function increment(version: string, part: IncrementPart): string {
  const r = raw(version);
  if (typeof part !== 'string') {
    throw new TypeError(`Expected a part string, got ${describe(part)}`);
  }
  const { major, minor, patch, pre } = r;
  const zero = (s: string) => s === '0';
  switch (part) {
    case 'major':
      if (pre.length > 0 && zero(minor) && zero(patch)) return `${major}.0.0`;
      return `${bump(major)}.0.0`;
    case 'minor':
      if (pre.length > 0 && zero(patch)) return `${major}.${minor}.0`;
      return `${major}.${bump(minor)}.0`;
    case 'patch':
      if (pre.length > 0) return `${major}.${minor}.${patch}`;
      return `${major}.${minor}.${bump(patch)}`;
    case 'prerelease': {
      if (pre.length === 0) return `${major}.${minor}.${bump(patch)}-0`;
      const next = pre.slice();
      let i = next.length - 1;
      while (i >= 0 && !NUMERIC_RE.test(next[i] as string)) i--;
      if (i >= 0) next[i] = bump(next[i] as string);
      else next.push('0');
      return `${major}.${minor}.${patch}-${next.join('.')}`;
    }
    default:
      throw new RangeError(
        `Unknown part ${JSON.stringify(part)}; expected "major", "minor", "patch" or "prerelease"`,
      );
  }
}
