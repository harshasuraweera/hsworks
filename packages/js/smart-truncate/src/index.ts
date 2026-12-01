/**
 * Truncate text at word boundaries with a configurable ellipsis.
 */

export interface TruncateOptions {
  /** Marker inserted where text was removed. Default `'…'`. */
  ellipsis?: string;
  /** Where to remove text from: `'end'` (default), `'start'` or `'middle'`. */
  position?: 'end' | 'start' | 'middle';
  /** Cut at whitespace instead of mid-word when possible. Default `true`. */
  wordBoundary?: boolean;
}

const WHITESPACE =
  ' \t\n\v\f\r\u0085\u00a0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200a\u2028\u2029\u202f\u205f\u3000';
const PUNCTUATION = ',.;:!?-–—…/\\()[]{}"\'«»“”‘’、。，！？';

const isSpace = (ch: string): boolean => WHITESPACE.includes(ch);
const isTrim = (ch: string): boolean => WHITESPACE.includes(ch) || PUNCTUATION.includes(ch);

function stripEnd(chars: string[]): string[] {
  let end = chars.length;
  while (end > 0 && isTrim(chars[end - 1] as string)) end--;
  return chars.slice(0, end);
}

function stripStart(chars: string[]): string[] {
  let start = 0;
  while (start < chars.length && isTrim(chars[start] as string)) start++;
  return chars.slice(start);
}

// First `n` code points of `chars` (n < chars.length), cut at a word boundary when asked.
function takeHead(chars: string[], n: number, wordBoundary: boolean): string[] {
  const hard = chars.slice(0, n);
  if (!wordBoundary) return hard;
  let cut = n;
  if (!isSpace(chars[n] as string)) {
    cut = -1;
    for (let i = n - 1; i >= 0; i--) {
      if (isSpace(chars[i] as string)) {
        cut = i;
        break;
      }
    }
  }
  const candidate = cut >= 0 ? stripEnd(chars.slice(0, cut)) : [];
  return candidate.length > 0 ? candidate : stripEnd(hard);
}

// Last `n` code points of `chars` (n < chars.length), cut at a word boundary when asked.
function takeTail(chars: string[], n: number, wordBoundary: boolean): string[] {
  const start = chars.length - n;
  const hard = chars.slice(start);
  if (!wordBoundary) return hard;
  let cut = 0;
  if (!isSpace(chars[start - 1] as string)) {
    cut = -1;
    for (let i = 0; i < hard.length; i++) {
      if (isSpace(hard[i] as string)) {
        cut = i + 1;
        break;
      }
    }
  }
  const candidate = cut >= 0 ? stripStart(hard.slice(cut)) : [];
  return candidate.length > 0 ? candidate : stripStart(hard);
}

/**
 * Shorten `text` to at most `maxLength` Unicode code points, ellipsis included.
 *
 * Text that already fits is returned unchanged. With `wordBoundary` the cut falls on the last
 * whitespace that fits and trailing whitespace and punctuation are dropped before the ellipsis;
 * if no boundary fits, the text is cut mid-word. If the ellipsis alone is longer than
 * `maxLength`, the ellipsis truncated to `maxLength` is returned.
 *
 * @param text The text to shorten.
 * @param maxLength Maximum result length in code points. A non-negative integer.
 * @param options Optional `ellipsis`, `position` and `wordBoundary` settings.
 * @returns The truncated text.
 * @throws {TypeError} If `text` or `ellipsis` is not a string.
 * @throws {RangeError} If `maxLength` is not a non-negative integer or `position` is invalid.
 */
export function truncate(text: string, maxLength: number, options: TruncateOptions = {}): string {
  if (typeof text !== 'string') {
    throw new TypeError(`text must be a string, got ${text === null ? 'null' : typeof text}`);
  }
  if (typeof maxLength !== 'number' || !Number.isInteger(maxLength) || maxLength < 0) {
    throw new RangeError(`maxLength must be a non-negative integer, got ${String(maxLength)}`);
  }
  const { ellipsis = '…', position = 'end', wordBoundary = true } = options;
  if (typeof ellipsis !== 'string') {
    throw new TypeError(`ellipsis must be a string, got ${typeof ellipsis}`);
  }
  if (position !== 'end' && position !== 'start' && position !== 'middle') {
    throw new RangeError(`position must be 'end', 'start' or 'middle', got ${String(position)}`);
  }

  const chars = Array.from(text);
  if (chars.length <= maxLength) return text;

  const ell = Array.from(ellipsis);
  if (ell.length >= maxLength) return ell.slice(0, maxLength).join('');

  const budget = maxLength - ell.length;
  if (position === 'end') {
    return takeHead(chars, budget, wordBoundary).join('') + ellipsis;
  }
  if (position === 'start') {
    return ellipsis + takeTail(chars, budget, wordBoundary).join('');
  }
  const headBudget = Math.ceil(budget / 2);
  const tailBudget = budget - headBudget;
  const head = headBudget > 0 ? takeHead(chars, headBudget, wordBoundary) : [];
  const tail = tailBudget > 0 ? takeTail(chars, tailBudget, wordBoundary) : [];
  return head.join('') + ellipsis + tail.join('');
}
