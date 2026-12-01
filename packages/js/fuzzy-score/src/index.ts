/**
 * Score and rank fuzzy (subsequence) matches of a query against candidate strings.
 */

/** Result of a successful match. */
export interface Match {
  /** Integer score; higher is better. May be negative. */
  score: number;
  /** Code point indices of the matched characters in the candidate, ascending. */
  positions: number[];
}

/** Options for {@link score}. */
export interface ScoreOptions {
  /**
   * `true` for case-sensitive, `false` for case-insensitive. When omitted (smart case),
   * matching is case-sensitive only if the query contains an uppercase letter.
   */
  caseSensitive?: boolean;
}

/** Options for {@link rank}. */
export interface RankOptions<T = unknown> extends ScoreOptions {
  /** Maximum number of results (a non-negative safe integer). */
  limit?: number;
  /** For non-string items: a function returning the text to match, or an own property name. */
  key?: ((item: T) => string) | string;
}

/** One entry returned by {@link rank}. */
export interface Ranked<T = string> extends Match {
  /** The original item. */
  item: T;
  /** Index of the item in the input array. */
  index: number;
}

// Scoring constants (integers). See the README for the exact formula.
const MATCH = 16;
const BONUS_CONSECUTIVE = 8;
const BONUS_START = 16;
const BONUS_SEPARATOR = 12;
const BONUS_CAMEL = 10;
const PENALTY_LEADING = 3;
const PENALTY_LEADING_CAP = 15;
const PENALTY_GAP_START = 5;
const PENALTY_GAP_EXTEND = 1;

const MAX_QUERY_LENGTH = 256;
const SEPARATORS = new Set([' ', '-', '_', '/', '.', ':']);
const NEG = Number.NEGATIVE_INFINITY;

const isUpper = (c: string): boolean => c.toLowerCase() !== c;
const isLower = (c: string): boolean => c.toUpperCase() !== c && c.toLowerCase() === c;

function describe(value: unknown): string {
  return value === null ? 'null' : typeof value;
}

function checkCaseSensitive(value: unknown, fn: string): void {
  if (value !== undefined && typeof value !== 'boolean') {
    throw new TypeError(`${fn}: caseSensitive must be a boolean, got ${describe(value)}`);
  }
}

function checkQueryLength(query: string, fn: string): void {
  // Cheap bound first: a string of up to 256 UTF-16 units can never exceed 256 code points.
  if (query.length > MAX_QUERY_LENGTH && Array.from(query).length > MAX_QUERY_LENGTH) {
    throw new RangeError(`${fn}: query must be at most ${MAX_QUERY_LENGTH} code points`);
  }
}

function align(query: string, candidate: string, caseSensitive: boolean | undefined): Match | null {
  const q = Array.from(query);
  const c = Array.from(candidate);
  const n = q.length;
  const m = c.length;
  if (n === 0) return { score: 0, positions: [] };
  if (n > m) return null;

  const sensitive = caseSensitive ?? q.some(isUpper);
  const qf = sensitive ? q : q.map((ch) => ch.toLowerCase());
  const cf = sensitive ? c : c.map((ch) => ch.toLowerCase());

  // Linear subsequence pre-check, so the quadratic DP only runs for real matches.
  let qi = 0;
  for (let j = 0; j < m && qi < n; j++) {
    if (cf[j] === qf[qi]) qi++;
  }
  if (qi < n) return null;

  const gain = new Array<number>(m);
  for (let j = 0; j < m; j++) {
    const ch = c[j] as string;
    let bonus = 0;
    if (j === 0) bonus = BONUS_START;
    else if (SEPARATORS.has(c[j - 1] as string)) bonus = BONUS_SEPARATOR;
    else if (isUpper(ch) && isLower(c[j - 1] as string)) bonus = BONUS_CAMEL;
    gain[j] = MATCH + bonus;
  }

  // prev[j] / cur[j]: best score with query[i-1] / query[i] matched at candidate[j].
  let prev = new Array<number>(m).fill(NEG);
  let cur = new Array<number>(m).fill(NEG);
  const from = new Int32Array(n * m).fill(-1);

  for (let j = 0; j < m; j++) {
    if (cf[j] === qf[0]) {
      prev[j] = (gain[j] as number) - Math.min(j * PENALTY_LEADING, PENALTY_LEADING_CAP);
    }
  }
  for (let i = 1; i < n; i++) {
    cur.fill(NEG);
    let gapVal = NEG;
    let gapK = -1;
    for (let j = 0; j < m; j++) {
      if (gapK >= 0) gapVal -= PENALTY_GAP_EXTEND;
      if (j >= 2) {
        const p = prev[j - 2] as number;
        if (p !== NEG && p - PENALTY_GAP_START >= gapVal) {
          gapVal = p - PENALTY_GAP_START;
          gapK = j - 2;
        }
      }
      if (cf[j] !== qf[i]) continue;
      const adj = j >= 1 ? (prev[j - 1] as number) : NEG;
      const consecutive = adj === NEG ? NEG : adj + BONUS_CONSECUTIVE;
      if (consecutive !== NEG && (gapK < 0 || consecutive >= gapVal)) {
        cur[j] = consecutive + (gain[j] as number);
        from[i * m + j] = j - 1;
      } else if (gapK >= 0) {
        cur[j] = gapVal + (gain[j] as number);
        from[i * m + j] = gapK;
      }
    }
    [prev, cur] = [cur, prev];
  }

  let best = NEG;
  let end = -1;
  for (let j = 0; j < m; j++) {
    if ((prev[j] as number) > best) {
      best = prev[j] as number;
      end = j;
    }
  }

  const positions = new Array<number>(n);
  let j = end;
  for (let i = n - 1; i >= 0; i--) {
    positions[i] = j;
    j = from[i * m + j] as number;
  }
  return { score: best, positions };
}

/**
 * Score `query` as a fuzzy (subsequence) match of `candidate`.
 *
 * Returns the best-scoring alignment, or `null` if the query is not a subsequence of
 * the candidate. An empty query matches everything with score 0 and no positions.
 * Positions are code point indices into `candidate`.
 *
 * @throws {TypeError} If `query` or `candidate` is not a string, or `caseSensitive` is
 * neither `undefined` nor a boolean.
 * @throws {RangeError} If `query` is longer than 256 code points.
 */
export function score(query: string, candidate: string, options: ScoreOptions = {}): Match | null {
  if (typeof query !== 'string') {
    throw new TypeError(`score: query must be a string, got ${describe(query)}`);
  }
  if (typeof candidate !== 'string') {
    throw new TypeError(`score: candidate must be a string, got ${describe(candidate)}`);
  }
  if (options === null || typeof options !== 'object') {
    throw new TypeError(`score: options must be an object, got ${describe(options)}`);
  }
  checkCaseSensitive(options.caseSensitive, 'score');
  checkQueryLength(query, 'score');
  return align(query, candidate, options.caseSensitive);
}

function textOf<T>(item: T, index: number, key: RankOptions<T>['key']): string {
  if (key === undefined) {
    if (typeof item !== 'string') {
      throw new TypeError(
        `rank: candidates[${index}] must be a string (or pass \`key\`), got ${describe(item)}`,
      );
    }
    return item;
  }
  let text: unknown;
  if (typeof key === 'function') {
    text = key(item);
  } else if (
    typeof item === 'object' &&
    item !== null &&
    Object.prototype.hasOwnProperty.call(item, key)
  ) {
    text = (item as Record<string, unknown>)[key];
  }
  if (typeof text !== 'string') {
    throw new TypeError(
      `rank: key must yield a string for candidates[${index}], got ${describe(text)}`,
    );
  }
  return text;
}

/**
 * Rank `candidates` by how well they fuzzy-match `query`.
 *
 * Non-matching candidates are dropped. Results are sorted by score descending, then by
 * original index ascending, and cut to `limit` if given.
 *
 * @throws {TypeError} If `query` is not a string, `candidates` is not an array, an item
 * (or its `key` value) is not a string, `key` is neither a function nor a string, or
 * `caseSensitive` is neither `undefined` nor a boolean.
 * @throws {RangeError} If `limit` is not a non-negative safe integer, or `query` is longer
 * than 256 code points.
 */
export function rank<T = string>(
  query: string,
  candidates: readonly T[],
  options: RankOptions<T> = {},
): Ranked<T>[] {
  if (typeof query !== 'string') {
    throw new TypeError(`rank: query must be a string, got ${describe(query)}`);
  }
  if (!Array.isArray(candidates)) {
    throw new TypeError(`rank: candidates must be an array, got ${describe(candidates)}`);
  }
  if (options === null || typeof options !== 'object') {
    throw new TypeError(`rank: options must be an object, got ${describe(options)}`);
  }
  const { caseSensitive, limit, key } = options;
  checkCaseSensitive(caseSensitive, 'rank');
  checkQueryLength(query, 'rank');
  if (limit !== undefined && (!Number.isSafeInteger(limit) || limit < 0)) {
    throw new RangeError('rank: limit must be a non-negative safe integer');
  }
  if (key !== undefined && typeof key !== 'function' && typeof key !== 'string') {
    throw new TypeError(`rank: key must be a function or a property name, got ${describe(key)}`);
  }

  const results: Ranked<T>[] = [];
  for (let index = 0; index < candidates.length; index++) {
    const item = candidates[index] as T;
    const match = align(query, textOf(item, index, key), caseSensitive);
    if (match) results.push({ item, score: match.score, positions: match.positions, index });
  }
  results.sort((a, b) => b.score - a.score || a.index - b.index);
  return limit === undefined ? results : results.slice(0, limit);
}
