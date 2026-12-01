/**
 * Pluralize and singularize English words, with irregulars.
 */
import { COMPOUND_TAILS, ES_O, IRREGULAR, MEN_SINGULARS, REGULAR_TAILS, UNCOUNTABLE } from './data';

const TO_PLURAL: ReadonlyMap<string, string> = new Map(IRREGULAR);
const TO_SINGULAR: ReadonlyMap<string, string> = new Map(IRREGULAR.map(([s, p]) => [p, s]));

function check(fn: string, word: unknown): asserts word is string {
  if (typeof word !== 'string') {
    throw new TypeError(`${fn}: expected a string, got ${word === null ? 'null' : typeof word}`);
  }
}

function checkCount(fn: string, count: unknown): asserts count is number {
  if (typeof count !== 'number' || !Number.isSafeInteger(count)) {
    throw new TypeError(`${fn}: count must be a safe integer`);
  }
}

const capitalize = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

/** Re-apply the casing pattern of `token` to `result` (which is lowercase). */
function matchCase(token: string, result: string): string {
  const lower = token.toLowerCase();
  if (token.length > 1 && token === token.toUpperCase() && token !== lower) {
    return result.toUpperCase();
  }
  if (token === capitalize(lower)) return capitalize(result);
  // Mixed case (`iPhone`): keep the original letters for the unchanged stem.
  let n = 0;
  while (n < lower.length && n < result.length && lower[n] === result[n]) n++;
  if (n === 0 && token.charAt(0) !== token.charAt(0).toLowerCase()) return capitalize(result);
  return token.slice(0, n) + result.slice(n);
}

// Unicode White_Space, spelled out so JS and Python agree (JS `\s` and Python `\s` differ).
const WHITESPACE: ReadonlySet<string> = new Set(
  '\u0009\u000a\u000b\u000c\u000d\u0020\u0085\u00a0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200a\u2028\u2029\u202f\u205f\u3000',
);

/** Split into `[head, lastWord, trailingWhitespace]` with a single scan from the end. */
function splitLast(text: string): [string, string, string] | undefined {
  let end = text.length;
  while (end > 0 && WHITESPACE.has(text.charAt(end - 1))) end--;
  if (end === 0) return undefined;
  let start = end;
  while (start > 0 && !WHITESPACE.has(text.charAt(start - 1))) start--;
  return [text.slice(0, start), text.slice(start, end), text.slice(end)];
}

/** Apply `rule` to the last whitespace-delimited word of `word`, preserving case. */
function onLastWord(word: string, rule: (lower: string) => string): string {
  const parts = splitLast(word);
  if (!parts) return word;
  const [head, token, tail] = parts;
  return head + matchCase(token, rule(token.toLowerCase())) + tail;
}

const isRegularTail = (w: string): boolean => REGULAR_TAILS.some((t) => w.endsWith(t));

/** Find the compound tail pair `[singularTail, pluralTail]` that `w` ends with, if any. */
function compound(w: string, plural: boolean): readonly [string, string] | undefined {
  return COMPOUND_TAILS.find(([s, p]) => {
    const tail = plural ? p : s;
    if (w.length <= tail.length || !w.endsWith(tail)) return false;
    return plural ? !MEN_SINGULARS.has(w) : !isRegularTail(w);
  });
}

function pluralRule(w: string): string {
  if (UNCOUNTABLE.has(w)) return w;
  const irregular = TO_PLURAL.get(w);
  if (irregular !== undefined) return irregular;
  if (TO_SINGULAR.has(w)) return w;
  if (compound(w, true)) return w;
  const tail = compound(w, false);
  if (tail) return w.slice(0, -tail[0].length) + tail[1];
  if (/(?:ss|us|is|x|z|ch|sh)$/.test(w)) return `${w}es`;
  if (/[b-df-hj-np-tv-xz]y$/.test(w)) return `${w.slice(0, -1)}ies`;
  if (w.endsWith('s')) return w;
  if (w.endsWith('o') && ES_O.has(w)) return `${w}es`;
  return `${w}s`;
}

function singularRule(w: string): string {
  if (UNCOUNTABLE.has(w)) return w;
  const irregular = TO_SINGULAR.get(w);
  if (irregular !== undefined) return irregular;
  if (TO_PLURAL.has(w)) return w;
  const tail = compound(w, true);
  if (tail) return w.slice(0, -tail[1].length) + tail[0];
  if (compound(w, false)) return w;
  if (/[b-df-hj-np-tv-xz]ies$/.test(w)) return `${w.slice(0, -3)}y`;
  if (/(?:ss|zz|x|ch|sh)es$/.test(w)) return w.slice(0, -2);
  if (w.endsWith('oes')) return ES_O.has(w.slice(0, -2)) ? w.slice(0, -2) : w.slice(0, -1);
  if (w.length > 1 && w.endsWith('s') && !/(?:ss|us|is)$/.test(w)) return w.slice(0, -1);
  return w;
}

/**
 * Return the plural form of `word`. Only the last whitespace-delimited word is changed,
 * and its casing (`person`, `Person`, `PERSON`) is preserved.
 *
 * If `count` is given and is `1` or `-1`, the singular form is returned instead.
 *
 * @throws {TypeError} If `word` is not a string, or `count` is given and is not a safe integer.
 */
export function plural(word: string, count?: number): string {
  check('plural', word);
  if (count !== undefined) {
    checkCount('plural', count);
    if (count === 1 || count === -1) return singular(word);
  }
  return onLastWord(word, pluralRule);
}

/**
 * Return the singular form of `word`, changing only its last whitespace-delimited word
 * and preserving casing. Words that are already singular are returned unchanged.
 *
 * @throws {TypeError} If `word` is not a string.
 */
export function singular(word: string): string {
  check('singular', word);
  return onLastWord(word, singularRule);
}

const lastWord = (word: string): string => splitLast(word)?.[1].toLowerCase() ?? '';

/**
 * Whether `word` is plural. Uncountable words (`sheep`, `news`) are both plural and
 * singular. Empty or blank input is neither.
 *
 * @throws {TypeError} If `word` is not a string.
 */
export function isPlural(word: string): boolean {
  check('isPlural', word);
  const w = lastWord(word);
  return w !== '' && (UNCOUNTABLE.has(w) || singularRule(w) !== w);
}

/**
 * Whether `word` is singular. Uncountable words (`sheep`, `news`) are both plural and
 * singular. Empty or blank input is neither.
 *
 * @throws {TypeError} If `word` is not a string.
 */
export function isSingular(word: string): boolean {
  check('isSingular', word);
  const w = lastWord(word);
  return w !== '' && (UNCOUNTABLE.has(w) || singularRule(w) === w);
}

/**
 * Pluralize `word` according to `count`: singular for `1` and `-1`, plural otherwise
 * (including `0`). With `inclusive`, the count is prefixed: `pluralize('apple', 3, true)`
 * is `'3 apples'`.
 *
 * @throws {TypeError} If `word` is not a string, or `count` is not a safe integer.
 */
export function pluralize(word: string, count: number, inclusive = false): string {
  check('pluralize', word);
  checkCount('pluralize', count);
  const form = count === 1 || count === -1 ? singular(word) : plural(word);
  return inclusive ? `${count} ${form}` : form;
}
