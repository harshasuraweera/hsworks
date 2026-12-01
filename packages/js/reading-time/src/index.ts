/**
 * Estimate word count and reading time for text.
 */

export interface ReadingTimeOptions {
  /** Reading speed for non-CJK words. Default `200`. Must be a positive finite number. */
  wordsPerMinute?: number;
  /** Reading speed for CJK characters. Default `500`. Must be a positive finite number. */
  cjkCharsPerMinute?: number;
}

export interface ReadingTimeResult {
  /** Total words: space-delimited words plus one per CJK character. */
  words: number;
  /** Estimated reading time in minutes, as an unrounded float. */
  minutes: number;
  /** Estimated reading time in milliseconds, rounded half up to an integer. */
  ms: number;
  /** Human-readable summary such as `"3 min read"`. */
  text: string;
}

// Ideographs, kana and hangul syllables, as inclusive code point ranges.
// The Python port uses exactly the same table.
const CJK_RANGES: ReadonlyArray<readonly [number, number]> = [
  [0x3041, 0x3096], // Hiragana
  [0x309d, 0x309f], // Hiragana iteration marks, digraph
  [0x30a1, 0x30fa], // Katakana
  [0x30fc, 0x30ff], // Katakana prolonged sound mark, iteration marks, digraph
  [0x31f0, 0x31ff], // Katakana phonetic extensions
  [0x3400, 0x4dbf], // CJK extension A
  [0x4e00, 0x9fff], // CJK unified ideographs
  [0xac00, 0xd7a3], // Hangul syllables
  [0xf900, 0xfaff], // CJK compatibility ideographs
  [0xff66, 0xff9d], // Halfwidth katakana
  [0x20000, 0x323af], // CJK extensions B to H
];

const JOINERS = new Set(["'", '’', '-', '‐']);
const LETTER_OR_NUMBER = /^[\p{L}\p{N}]$/u;
const LETTER_NUMBER_OR_MARK = /^[\p{L}\p{N}\p{M}]$/u;
const URL = /(?:[Hh][Tt][Tt][Pp][Ss]?:\/\/|[Ww][Ww][Ww]\.)[^ \t\r\n<>\u00a0\u3000]+/g;

function isCjk(cp: number): boolean {
  for (const [lo, hi] of CJK_RANGES) {
    if (cp >= lo && cp <= hi) return true;
  }
  return false;
}

function isAsciiLetter(code: number): boolean {
  return (code >= 65 && code <= 90) || (code >= 97 && code <= 122);
}

/**
 * Replace HTML comments and tags with a space in linear time. Once no closing `-->`
 * exists after a position, later comment openers cannot close either.
 */
function stripHtml(text: string): string {
  const parts: string[] = [];
  let last = 0;
  let commentsPossible = true;
  let i = text.indexOf('<');
  while (i !== -1) {
    let end = -1;
    if (text.startsWith('<!--', i)) {
      if (commentsPossible) {
        const close = text.indexOf('-->', i + 4);
        if (close === -1) commentsPossible = false;
        else end = close + 3;
      }
    } else {
      let j = i + 1;
      if (text[j] === '/') j += 1;
      if (isAsciiLetter(text.charCodeAt(j))) {
        j += 1;
        while (j < text.length && text[j] !== '<' && text[j] !== '>') j += 1;
        if (text[j] === '>') end = j + 1;
      }
    }
    if (end === -1) {
      i = text.indexOf('<', i + 1);
    } else {
      parts.push(text.slice(last, i), ' ');
      last = end;
      i = text.indexOf('<', end);
    }
  }
  parts.push(text.slice(last));
  return parts.join('');
}

/** Plain (non-CJK) words start with a letter or number. Halfwidth voiced marks attach to the previous kana. */
function startsWord(ch: string): boolean {
  const cp = ch.codePointAt(0) as number;
  return LETTER_OR_NUMBER.test(ch) && !isCjk(cp) && cp !== 0xff9e && cp !== 0xff9f;
}

function continuesWord(ch: string): boolean {
  return LETTER_NUMBER_OR_MARK.test(ch) && !isCjk(ch.codePointAt(0) as number);
}

function checkText(fn: string, text: unknown): asserts text is string {
  if (typeof text !== 'string') {
    throw new TypeError(`${fn}: expected a string, got ${text === null ? 'null' : typeof text}`);
  }
}

function checkSpeed(name: string, value: unknown): asserts value is number {
  if (typeof value !== 'number') {
    throw new TypeError(`readingTime: ${name} must be a number, got ${typeof value}`);
  }
  if (!Number.isFinite(value) || value <= 0) {
    throw new RangeError(`readingTime: ${name} must be a positive finite number`);
  }
}

function count(text: string): { latin: number; cjk: number } {
  let latin = 0;
  let cjk = 0;
  const stripped = stripHtml(text).replace(URL, () => {
    latin += 1;
    return ' ';
  });
  const chars = Array.from(stripped);
  const n = chars.length;
  let i = 0;
  while (i < n) {
    const ch = chars[i] as string;
    if (isCjk(ch.codePointAt(0) as number)) {
      cjk += 1;
      i += 1;
    } else if (startsWord(ch)) {
      latin += 1;
      i += 1;
      while (i < n) {
        const c = chars[i] as string;
        if (continuesWord(c)) {
          i += 1;
        } else if (JOINERS.has(c) && i + 1 < n && startsWord(chars[i + 1] as string)) {
          i += 2;
        } else {
          break;
        }
      }
    } else {
      i += 1;
    }
  }
  return { latin, cjk };
}

/**
 * Count the words in `text`.
 *
 * A word is a run of Unicode letters and numbers, optionally joined by inner
 * apostrophes or hyphens. Each CJK ideograph, kana or hangul syllable counts as one
 * word. HTML tags and comments are ignored and each URL counts as one word.
 *
 * @throws {TypeError} If `text` is not a string.
 */
export function wordCount(text: string): number {
  checkText('wordCount', text);
  const { latin, cjk } = count(text);
  return latin + cjk;
}

/**
 * Estimate how long `text` takes to read.
 *
 * Non-CJK words are timed at `wordsPerMinute` and CJK characters at
 * `cjkCharsPerMinute`. `text` in the result is `"N min read"` with N rounded up,
 * at least 1 when the text contains any word, and `"0 min read"` otherwise.
 *
 * @throws {TypeError} If `text` is not a string, or a speed is not a number.
 * @throws {RangeError} If a speed is not a positive finite number.
 */
export function readingTime(text: string, options: ReadingTimeOptions = {}): ReadingTimeResult {
  checkText('readingTime', text);
  const { wordsPerMinute = 200, cjkCharsPerMinute = 500 } = options;
  checkSpeed('wordsPerMinute', wordsPerMinute);
  checkSpeed('cjkCharsPerMinute', cjkCharsPerMinute);

  const { latin, cjk } = count(text);
  const words = latin + cjk;
  const minutes = latin / wordsPerMinute + cjk / cjkCharsPerMinute;
  const ms = Math.floor(minutes * 60000 + 0.5);
  if (!Number.isFinite(ms)) {
    throw new RangeError('readingTime: speed is too small, the estimate is not finite');
  }
  const rounded = words === 0 ? 0 : Math.max(1, Math.ceil(minutes));
  return { words, minutes, ms, text: `${rounded} min read` };
}
