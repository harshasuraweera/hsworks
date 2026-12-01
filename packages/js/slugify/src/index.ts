/**
 * Convert any string into a URL-safe slug with Unicode transliteration.
 */

export interface SlugifyOptions {
  /** String placed between words. Default `'-'`. May be empty. */
  separator?: string;
  /** Lowercase the result. Default `true`. */
  lowercase?: boolean;
  /** Maximum length. Whole words are kept while they fit; an overlong first word is cut. */
  maxLength?: number;
  /** Extra `[from, to]` replacements applied before anything else, in order. */
  replacements?: ReadonlyArray<readonly [string, string]>;
}

// Characters that NFKD normalization does not reduce to ASCII.
const CHAR_MAP: Readonly<Record<string, string>> = {
  ß: 'ss',
  ẞ: 'SS',
  æ: 'ae',
  Æ: 'AE',
  œ: 'oe',
  Œ: 'OE',
  ø: 'o',
  Ø: 'O',
  đ: 'd',
  Đ: 'D',
  ð: 'd',
  Ð: 'D',
  þ: 'th',
  Þ: 'TH',
  ł: 'l',
  Ł: 'L',
  ı: 'i',
  ħ: 'h',
  Ħ: 'H',
  ŋ: 'n',
  Ŋ: 'N',
  '&': ' and ',
  '@': ' at ',
};

/**
 * Convert `input` into a URL-safe slug.
 *
 * Accented Latin letters are transliterated (`é` -> `e`, `ß` -> `ss`); any other
 * character that is not an ASCII letter or digit becomes a word break. Characters
 * from other scripts are removed unless mapped with `replacements`.
 *
 * @throws {TypeError} If `input` is not a string, or `separator` is not a string.
 * @throws {RangeError} If `maxLength` is not a positive integer.
 */
export function slugify(input: string, options: SlugifyOptions = {}): string {
  if (typeof input !== 'string') {
    throw new TypeError(
      `slugify: expected a string, got ${input === null ? 'null' : typeof input}`,
    );
  }
  const { separator = '-', lowercase = true, maxLength, replacements = [] } = options;
  if (typeof separator !== 'string') {
    throw new TypeError('slugify: separator must be a string');
  }
  if (maxLength !== undefined && (!Number.isInteger(maxLength) || maxLength < 1)) {
    throw new RangeError('slugify: maxLength must be a positive integer');
  }

  let text = input;
  for (const [from, to] of replacements) {
    if (from) text = text.split(from).join(to);
  }
  text = text.normalize('NFKD').replace(/\p{M}/gu, '');
  text = Array.from(text, (ch) => CHAR_MAP[ch] ?? ch).join('');

  const words = text
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
    .map((w) => (lowercase ? w.toLowerCase() : w));
  if (maxLength === undefined) return words.join(separator);

  // Keep whole words while they fit; a single overlong first word is hard-cut.
  let slug = '';
  for (const word of words) {
    const next = slug ? slug + separator + word : word;
    if (next.length > maxLength) break;
    slug = next;
  }
  return slug || (words[0] ?? '').slice(0, maxLength);
}
