/**
 * Tiny, safe string templating. Templates are parsed by a hand-written scanner
 * and never evaluated: there is no code execution, no prototype access and no
 * backtracking regex, so parsing and rendering are linear in input size.
 */

/** Options accepted by {@link compile} and {@link render}. */
export interface TemplateOptions {
  /** Throw {@link MissingValueError} for missing values that have no default. Default `false`. */
  strict?: boolean;
  /** `'html'` escapes `& < > " '` in substituted values. Default `'none'`. */
  escape?: 'html' | 'none';
}

/** Thrown in strict mode when a path cannot be resolved and has no default. */
export class MissingValueError extends Error {
  /** The path as written in the template, for example `user.items[0]`. */
  readonly path: string;

  constructor(path: string) {
    super(`Missing value for "${path}"`);
    this.name = 'MissingValueError';
    this.path = path;
  }
}

type Segment = string | number;
interface Tag {
  path: string;
  segments: Segment[];
  fallback: string | undefined;
}
type Token = string | Tag;

const isWs = (c: string | undefined): boolean =>
  c === ' ' || c === '\t' || c === '\n' || c === '\r';
const isIdStart = (c: string | undefined): boolean =>
  c !== undefined && ((c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || c === '_');
const isDigit = (c: string | undefined): boolean => c !== undefined && c >= '0' && c <= '9';
const isIdPart = (c: string | undefined): boolean => isIdStart(c) || isDigit(c);

function fail(template: string, index: number, message: string): never {
  // Report positions in Unicode code points so JS and Python agree.
  let position = 0;
  for (let i = 0; i < index; i++) {
    const code = template.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff && i + 1 < index) i++;
    position++;
  }
  throw new SyntaxError(`${message} at position ${position}`);
}

function parseTag(t: string, start: number): [Tag, number] {
  const n = t.length;
  let i = start + 2;
  const err = (at: number, message: string): never =>
    at >= n ? fail(t, start, 'Unclosed tag') : fail(t, at, message);
  const skipWs = (): void => {
    while (isWs(t[i])) i++;
  };
  const ident = (): string => {
    const from = i;
    if (!isIdStart(t[i])) return err(i, 'Expected a name');
    while (isIdPart(t[i])) i++;
    return t.slice(from, i);
  };

  skipWs();
  const pathStart = i;
  const segments: Segment[] = [ident()];
  for (;;) {
    const c = t[i];
    if (c === '.') {
      i++;
      segments.push(ident());
    } else if (c === '[') {
      i++;
      const from = i;
      while (isDigit(t[i])) i++;
      if (i === from) return err(i, 'Expected an index');
      segments.push(Number(t.slice(from, i)));
      if (t[i] !== ']') return err(i, 'Expected "]"');
      i++;
    } else break;
  }
  const path = t.slice(pathStart, i);
  skipWs();
  let fallback: string | undefined;
  if (t[i] === '|') {
    i++;
    skipWs();
    const quote = t[i];
    if (quote !== '"' && quote !== "'") return err(i, 'Expected a quoted default string');
    const end = t.indexOf(quote, i + 1);
    if (end < 0) return fail(t, i, 'Unterminated string literal');
    fallback = t.slice(i + 1, end);
    i = end + 1;
    skipWs();
  }
  if (t[i] !== '}' || t[i + 1] !== '}') return err(i, 'Unexpected character in tag');
  return [{ path, segments, fallback }, i + 2];
}

function parse(t: string): Token[] {
  const out: Token[] = [];
  const n = t.length;
  let run = 0;
  let i = 0;
  while (i < n) {
    const c = t[i];
    if (c === '\\' && t[i + 1] === '{' && t[i + 2] === '{') {
      out.push(t.slice(run, i), '{{');
      i += 3;
      run = i;
    } else if (c === '{' && t[i + 1] === '{') {
      out.push(t.slice(run, i));
      const [tag, next] = parseTag(t, i);
      out.push(tag);
      i = next;
      run = i;
    } else {
      i++;
    }
  }
  out.push(t.slice(run));
  return out.filter((x) => x !== '');
}

const hasOwn = (o: object, k: string): boolean => Object.prototype.hasOwnProperty.call(o, k);

function lookup(data: object, segments: Segment[]): unknown {
  let cur: unknown = data;
  for (const seg of segments) {
    if (typeof cur !== 'object' || cur === null) return undefined;
    if (typeof seg === 'number') {
      if (!Array.isArray(cur) || seg >= cur.length) return undefined;
      cur = cur[seg];
    } else {
      if (Array.isArray(cur) || !hasOwn(cur, seg)) return undefined;
      cur = (cur as Record<string, unknown>)[seg];
    }
  }
  return cur;
}

function format(value: unknown, path: string): string {
  switch (typeof value) {
    case 'string':
      return value;
    case 'number':
      return String(value);
    case 'boolean':
      return value ? 'true' : 'false';
    default:
      if (value === null) return '';
      throw new TypeError(`Cannot render value of type ${typeof value} for "${path}"`);
  }
}

const HTML: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};
const escapeHtml = (s: string): string => s.replace(/[&<>"']/g, (c) => HTML[c] as string);

/**
 * Compile a template into a reusable function.
 *
 * @param template Template source.
 * @param options See {@link TemplateOptions}.
 * @returns A function that renders the template for a data object.
 * @throws {TypeError} If `template` is not a string or an option has the wrong type.
 * @throws {RangeError} If `options.escape` is not `'html'` or `'none'`.
 * @throws {SyntaxError} If a tag is unclosed or malformed (message includes the position).
 * The returned function throws `TypeError` for non-object data or for object/array
 * values, and {@link MissingValueError} in strict mode.
 */
export function compile(template: string, options?: TemplateOptions): (data: object) => string {
  if (typeof template !== 'string') throw new TypeError('template must be a string');
  if (options !== undefined && (typeof options !== 'object' || options === null)) {
    throw new TypeError('options must be an object');
  }
  const strict = options?.strict;
  const esc = options?.escape;
  if (strict !== undefined && typeof strict !== 'boolean') {
    throw new TypeError('strict must be a boolean');
  }
  if (esc !== undefined && typeof esc !== 'string') throw new TypeError('escape must be a string');
  if (esc !== undefined && esc !== 'html' && esc !== 'none') {
    throw new RangeError('escape must be "html" or "none"');
  }
  const tokens = parse(template);
  const html = esc === 'html';

  return (data: object): string => {
    if (typeof data !== 'object' || data === null) throw new TypeError('data must be an object');
    let out = '';
    for (const token of tokens) {
      if (typeof token === 'string') {
        out += token;
        continue;
      }
      const value = lookup(data, token.segments);
      if (value === undefined) {
        if (token.fallback !== undefined) out += token.fallback;
        else if (strict === true) throw new MissingValueError(token.path);
        continue;
      }
      const text = format(value, token.path);
      out += html ? escapeHtml(text) : text;
    }
    return out;
  };
}

/**
 * Render a template with data. Equivalent to `compile(template, options)(data)`.
 *
 * @param template Template source.
 * @param data Object to read values from (own properties only).
 * @param options See {@link TemplateOptions}.
 * @returns The rendered string.
 * @throws {TypeError} Invalid argument types, or a value that is an object, array, bigint, symbol or function.
 * @throws {RangeError} If `options.escape` is not `'html'` or `'none'`.
 * @throws {SyntaxError} If a tag is unclosed or malformed.
 * @throws {MissingValueError} In strict mode, for a missing value without a default.
 */
export function render(template: string, data: object, options?: TemplateOptions): string {
  return compile(template, options)(data);
}
