/**
 * Convert strings between camelCase, PascalCase, snake_case, kebab-case and more.
 */

const LETTER = /^\p{L}$/u;
const MARK = /^\p{M}$/u;
const DIGIT = /^\p{N}$/u;

const isUpper = (c: string): boolean => LETTER.test(c) && c.toLowerCase() !== c;
const isLower = (c: string): boolean => LETTER.test(c) && c.toUpperCase() !== c;

function assertString(fn: string, input: unknown): asserts input is string {
  if (typeof input !== 'string') {
    throw new TypeError(`${fn}: expected a string, got ${input === null ? 'null' : typeof input}`);
  }
}

function capitalize(word: string): string {
  const [first = '', ...rest] = Array.from(word);
  return first.toUpperCase() + rest.join('').toLowerCase();
}

/**
 * Split `input` into words, preserving their original casing.
 *
 * Any character that is not a Unicode letter, mark or number is a separator
 * (space, `-`, `_`, `.`, `/`, punctuation, emoji). Word breaks are also inserted
 * at camel humps (`fooBar`), after acronyms (`XMLHttp` -> `XML`, `Http`) and before an
 * uppercase letter that follows a digit (`version2Beta` -> `version2`, `Beta`).
 * Digits stay attached to the preceding word (`v1.2` -> `v1`, `2`).
 *
 * @throws {TypeError} If `input` is not a string.
 */
export function words(input: string): string[] {
  assertString('words', input);
  const chars = Array.from(input);
  const result: string[] = [];
  let current = '';
  let base = ''; // last non-mark character of `current`
  chars.forEach((ch, i) => {
    if (!LETTER.test(ch) && !MARK.test(ch) && !DIGIT.test(ch)) {
      if (current) result.push(current);
      current = '';
      base = '';
      return;
    }
    if (MARK.test(ch)) {
      current += ch;
      return;
    }
    // Combining marks belong to the character they follow, so look past them.
    const prev = base;
    let j = i + 1;
    while (j < chars.length && MARK.test(chars[j] as string)) j++;
    const next = chars[j] ?? '';
    if (
      prev &&
      isUpper(ch) &&
      (isLower(prev) || DIGIT.test(prev) || (isUpper(prev) && isLower(next)))
    ) {
      result.push(current);
      current = '';
    }
    current += ch;
    base = ch;
  });
  if (current) result.push(current);
  return result;
}

/** Convert to `camelCase`. @throws {TypeError} If `input` is not a string. */
export function camelCase(input: string): string {
  assertString('camelCase', input);
  return words(input)
    .map((w, i) => (i === 0 ? w.toLowerCase() : capitalize(w)))
    .join('');
}

/** Convert to `PascalCase`. @throws {TypeError} If `input` is not a string. */
export function pascalCase(input: string): string {
  assertString('pascalCase', input);
  return words(input).map(capitalize).join('');
}

/** Convert to `snake_case`. @throws {TypeError} If `input` is not a string. */
export function snakeCase(input: string): string {
  assertString('snakeCase', input);
  return words(input)
    .map((w) => w.toLowerCase())
    .join('_');
}

/** Convert to `kebab-case`. @throws {TypeError} If `input` is not a string. */
export function kebabCase(input: string): string {
  assertString('kebabCase', input);
  return words(input)
    .map((w) => w.toLowerCase())
    .join('-');
}

/** Convert to `CONSTANT_CASE`. @throws {TypeError} If `input` is not a string. */
export function constantCase(input: string): string {
  assertString('constantCase', input);
  return words(input)
    .map((w) => w.toUpperCase())
    .join('_');
}

/** Convert to `Title Case` (space separated, each word capitalized). @throws {TypeError} If `input` is not a string. */
export function titleCase(input: string): string {
  assertString('titleCase', input);
  return words(input).map(capitalize).join(' ');
}
