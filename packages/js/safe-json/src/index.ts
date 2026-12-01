/**
 * Structured error returned when JSON parsing or stringification fails on bad data.
 */
export interface JsonError {
  /** Machine-readable error code (`syntax`, `unsafe_integer`, `number_range`, `depth`, `unsupported`, `circular`, `bigint`, `non_finite`). */
  code: string;
  /** Human-readable description of the failure. */
  message: string;
  /** Character offset (UTF-16 code units) where a parse error occurred. */
  index?: number;
}

/**
 * Discriminated union representing either a successful result or a {@link JsonError}.
 */
export type Result<T> = { ok: true; value: T } | { ok: false; error: JsonError };

/**
 * Options controlling how {@link safeParse} and {@link parseOr} handle unsafe integers.
 */
export interface ParseOptions {
  /**
   * How to handle integer literals whose absolute value exceeds `Number.MAX_SAFE_INTEGER` (`2**53 - 1`).
   * Defaults to `'error'`.
   */
  unsafeIntegers?: 'error' | 'number' | 'bigint' | 'string';
}

/**
 * Options controlling how {@link safeStringify} serializes values.
 */
export interface StringifyOptions {
  /** Number of spaces per indentation level (`0` to `10` integer). Defaults to `0` (compact). */
  space?: number;
  /** How to handle circular references (`'placeholder'`, `'omit'`, or `'error'`). Defaults to `'placeholder'`. */
  circular?: 'placeholder' | 'omit' | 'error';
  /** How to handle `bigint` values outside the safe integer range (`'string'`, `'number'`, or `'error'`). Defaults to `'string'`. */
  bigint?: 'string' | 'number' | 'error';
  /** How to handle `NaN` and `±Infinity` (`'null'` or `'error'`). Defaults to `'null'`. */
  nonFinite?: 'null' | 'error';
  /** Whether to sort object keys in Unicode code point order. Defaults to `false`. */
  sortKeys?: boolean;
}

type UnsafeIntegerMode = 'error' | 'number' | 'bigint' | 'string';
type CircularMode = 'placeholder' | 'omit' | 'error';
type BigIntMode = 'string' | 'number' | 'error';
type NonFiniteMode = 'null' | 'error';

const MAX_DEPTH = 128;
const MAX_SAFE_INT_BIG = 9007199254740991n;
const MAX_SAFE_DIGITS = '9007199254740991';

const UNSAFE_INTEGER_MODES = new Set<UnsafeIntegerMode>(['error', 'number', 'bigint', 'string']);
const CIRCULAR_MODES = new Set<CircularMode>(['placeholder', 'omit', 'error']);
const BIGINT_MODES = new Set<BigIntMode>(['string', 'number', 'error']);
const NON_FINITE_MODES = new Set<NonFiniteMode>(['null', 'error']);

function describeType(value: unknown): string {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  return typeof value;
}

function validateParseOptions(options: ParseOptions | undefined): UnsafeIntegerMode {
  if (options === undefined) {
    return 'error';
  }
  if (options === null || typeof options !== 'object' || Array.isArray(options)) {
    throw new TypeError(`Expected options to be an object, got ${describeType(options)}`);
  }
  const { unsafeIntegers } = options;
  if (unsafeIntegers === undefined) {
    return 'error';
  }
  if (typeof unsafeIntegers !== 'string') {
    throw new TypeError(
      `Expected options.unsafeIntegers to be a string, got ${describeType(unsafeIntegers)}`,
    );
  }
  if (!UNSAFE_INTEGER_MODES.has(unsafeIntegers as UnsafeIntegerMode)) {
    throw new RangeError(
      `Invalid options.unsafeIntegers: ${unsafeIntegers} (expected 'error', 'number', 'bigint', or 'string')`,
    );
  }
  return unsafeIntegers as UnsafeIntegerMode;
}

interface ValidatedStringifyOptions {
  space: number;
  circular: CircularMode;
  bigint: BigIntMode;
  nonFinite: NonFiniteMode;
  sortKeys: boolean;
}

function validateEnumOption<T extends string>(
  value: unknown,
  name: string,
  allowed: Set<T>,
  fallback: T,
  allowedDesc: string,
): T {
  if (value === undefined) {
    return fallback;
  }
  if (typeof value !== 'string') {
    throw new TypeError(`Expected options.${name} to be a string, got ${describeType(value)}`);
  }
  if (!allowed.has(value as T)) {
    throw new RangeError(`Invalid options.${name}: ${value} (expected ${allowedDesc})`);
  }
  return value as T;
}

function validateStringifyOptions(
  options: StringifyOptions | undefined,
): ValidatedStringifyOptions {
  if (options === undefined) {
    return {
      space: 0,
      circular: 'placeholder',
      bigint: 'string',
      nonFinite: 'null',
      sortKeys: false,
    };
  }
  if (options === null || typeof options !== 'object' || Array.isArray(options)) {
    throw new TypeError(`Expected options to be an object, got ${describeType(options)}`);
  }

  let space = 0;
  if (options.space !== undefined) {
    if (typeof options.space !== 'number') {
      throw new TypeError(
        `Expected options.space to be a number, got ${describeType(options.space)}`,
      );
    }
    if (!Number.isInteger(options.space) || options.space < 0 || options.space > 10) {
      throw new RangeError(
        `Invalid options.space: ${options.space} (expected an integer between 0 and 10)`,
      );
    }
    space = options.space === 0 ? 0 : options.space;
  }

  const circular = validateEnumOption(
    options.circular,
    'circular',
    CIRCULAR_MODES,
    'placeholder',
    "'placeholder', 'omit', or 'error'",
  );
  const bigint = validateEnumOption(
    options.bigint,
    'bigint',
    BIGINT_MODES,
    'string',
    "'string', 'number', or 'error'",
  );
  const nonFinite = validateEnumOption(
    options.nonFinite,
    'nonFinite',
    NON_FINITE_MODES,
    'null',
    "'null' or 'error'",
  );

  let sortKeys = false;
  if (options.sortKeys !== undefined) {
    if (typeof options.sortKeys !== 'boolean') {
      throw new TypeError(
        `Expected options.sortKeys to be a boolean, got ${describeType(options.sortKeys)}`,
      );
    }
    sortKeys = options.sortKeys;
  }

  return { space, circular, bigint, nonFinite, sortKeys };
}

function isWhitespace(code: number): boolean {
  return code === 0x20 || code === 0x09 || code === 0x0a || code === 0x0d;
}

function isAsciiDigit(code: number): boolean {
  return code >= 0x30 && code <= 0x39;
}

function hexValue(code: number): number {
  if (code >= 0x30 && code <= 0x39) return code - 0x30;
  if (code >= 0x41 && code <= 0x46) return code - 0x37;
  if (code >= 0x61 && code <= 0x66) return code - 0x57;
  return -1;
}

function isSafeIntegerDigits(digits: string): boolean {
  return digits.length < 16 || (digits.length === 16 && digits <= MAX_SAFE_DIGITS);
}

function setOwnProperty(obj: Record<string, unknown>, key: string, value: unknown): void {
  if (key === '__proto__') {
    Object.defineProperty(obj, key, {
      value,
      enumerable: true,
      writable: true,
      configurable: true,
    });
  } else {
    obj[key] = value;
  }
}

type ParserFrame =
  | { kind: 'array'; value: unknown[]; state: 'first' | 'after_value' | 'after_comma' }
  | {
      kind: 'object';
      value: Record<string, unknown>;
      state: 'first' | 'after_key' | 'after_colon' | 'after_value' | 'after_comma';
      key: string;
    };

function parseFail(code: string, message: string, index: number): Result<unknown> {
  return { ok: false, error: { code, message, index } };
}

/**
 * Safely parse a strict RFC 8259 JSON string without throwing on malformed input.
 *
 * @param text - The JSON string to parse.
 * @param options - Optional parsing settings (such as `unsafeIntegers`).
 * @returns A {@link Result} containing either the parsed value or a structured {@link JsonError}.
 * @throws {TypeError} If `text` is not a string, or `options` / `options.unsafeIntegers` has an invalid type.
 * @throws {RangeError} If `options.unsafeIntegers` is not one of `'error'`, `'number'`, `'bigint'`, `'string'`.
 */
export function safeParse(text: string, options?: ParseOptions): Result<unknown> {
  if (typeof text !== 'string') {
    throw new TypeError(`Expected text to be a string, got ${describeType(text)}`);
  }
  const unsafeMode = validateParseOptions(options);
  const len = text.length;
  let pos = 0;

  function skipWs(): void {
    while (pos < len && isWhitespace(text.charCodeAt(pos))) {
      pos++;
    }
  }

  function parseString(): { ok: true; value: string } | { ok: false; error: JsonError } {
    // Caller ensures text.charCodeAt(pos) === 0x22 ('"')
    pos++;
    const parts: string[] = [];
    let chunkStart = pos;

    while (pos < len) {
      const code = text.charCodeAt(pos);
      if (code === 0x22) {
        const result =
          parts.length === 0
            ? text.slice(chunkStart, pos)
            : parts.join('') + text.slice(chunkStart, pos);
        pos++;
        return { ok: true, value: result };
      }
      if (code < 0x20) {
        return {
          ok: false,
          error: {
            code: 'syntax',
            message: `Unescaped control character U+${code.toString(16).padStart(4, '0').toUpperCase()} in string`,
            index: pos,
          },
        };
      }
      if (code === 0x5c) {
        if (pos > chunkStart) {
          parts.push(text.slice(chunkStart, pos));
        }
        pos++;
        if (pos >= len) {
          return {
            ok: false,
            error: {
              code: 'syntax',
              message: 'Unterminated escape sequence in string',
              index: len,
            },
          };
        }
        const esc = text.charCodeAt(pos);
        switch (esc) {
          case 0x22:
            parts.push('"');
            pos++;
            break;
          case 0x5c:
            parts.push('\\');
            pos++;
            break;
          case 0x2f:
            parts.push('/');
            pos++;
            break;
          case 0x62:
            parts.push('\b');
            pos++;
            break;
          case 0x66:
            parts.push('\f');
            pos++;
            break;
          case 0x6e:
            parts.push('\n');
            pos++;
            break;
          case 0x72:
            parts.push('\r');
            pos++;
            break;
          case 0x74:
            parts.push('\t');
            pos++;
            break;
          case 0x75: {
            pos++;
            let codeUnit = 0;
            for (let k = 0; k < 4; k++) {
              if (pos >= len) {
                return {
                  ok: false,
                  error: {
                    code: 'syntax',
                    message: 'Incomplete Unicode escape sequence in string',
                    index: len,
                  },
                };
              }
              const hv = hexValue(text.charCodeAt(pos));
              if (hv < 0) {
                return {
                  ok: false,
                  error: {
                    code: 'syntax',
                    message: 'Invalid hexadecimal digit in Unicode escape',
                    index: pos,
                  },
                };
              }
              codeUnit = (codeUnit << 4) | hv;
              pos++;
            }
            parts.push(String.fromCharCode(codeUnit));
            break;
          }
          default:
            return {
              ok: false,
              error: {
                code: 'syntax',
                message: `Invalid escape sequence '\\${text.charAt(pos)}'`,
                index: pos,
              },
            };
        }
        chunkStart = pos;
      } else {
        pos++;
      }
    }

    return {
      ok: false,
      error: { code: 'syntax', message: 'Unterminated string literal', index: len },
    };
  }

  function parseLiteral(expected: string, literalValue: unknown): Result<unknown> | null {
    for (let i = 0; i < expected.length; i++) {
      if (pos >= len) {
        return parseFail('syntax', `Unexpected end of input in '${expected}'`, len);
      }
      if (text.charCodeAt(pos) !== expected.charCodeAt(i)) {
        return parseFail('syntax', `Unexpected character while reading '${expected}'`, pos);
      }
      pos++;
    }
    return { ok: true, value: literalValue };
  }

  function parseNumber(): Result<unknown> {
    const start = pos;
    let negative = false;
    if (text.charCodeAt(pos) === 0x2d) {
      negative = true;
      pos++;
      if (pos >= len) {
        return parseFail('syntax', 'Expected digit after minus sign', pos);
      }
    }

    const first = text.charCodeAt(pos);
    if (first === 0x30) {
      pos++;
      if (pos < len && isAsciiDigit(text.charCodeAt(pos))) {
        return parseFail('syntax', 'Leading zeros are not allowed in JSON numbers', pos);
      }
    } else if (first >= 0x31 && first <= 0x39) {
      pos++;
      while (pos < len && isAsciiDigit(text.charCodeAt(pos))) {
        pos++;
      }
    } else {
      return parseFail('syntax', 'Invalid number literal', pos);
    }

    let isFloat = false;
    if (pos < len && text.charCodeAt(pos) === 0x2e) {
      isFloat = true;
      pos++;
      if (pos >= len || !isAsciiDigit(text.charCodeAt(pos))) {
        return parseFail('syntax', 'Expected digit after decimal point', pos);
      }
      while (pos < len && isAsciiDigit(text.charCodeAt(pos))) {
        pos++;
      }
    }

    if (pos < len) {
      const expChar = text.charCodeAt(pos);
      if (expChar === 0x65 || expChar === 0x45) {
        isFloat = true;
        pos++;
        if (pos < len) {
          const signChar = text.charCodeAt(pos);
          if (signChar === 0x2b || signChar === 0x2d) {
            pos++;
          }
        }
        if (pos >= len || !isAsciiDigit(text.charCodeAt(pos))) {
          return parseFail('syntax', 'Expected digit in exponent', pos);
        }
        while (pos < len && isAsciiDigit(text.charCodeAt(pos))) {
          pos++;
        }
      }
    }

    const slice = text.slice(start, pos);
    if (!isFloat) {
      if (slice === '-0') {
        return { ok: true, value: 0 };
      }
      const digits = negative ? slice.slice(1) : slice;
      if (isSafeIntegerDigits(digits)) {
        return { ok: true, value: Number(slice) };
      }
      switch (unsafeMode) {
        case 'error':
          return parseFail('unsafe_integer', `Integer literal exceeds safe range: ${slice}`, start);
        case 'string':
          return { ok: true, value: slice };
        case 'bigint':
          return { ok: true, value: BigInt(slice) };
        case 'number': {
          const num = Number(slice);
          if (!Number.isFinite(num)) {
            return parseFail('number_range', `Number literal out of finite range: ${slice}`, start);
          }
          return { ok: true, value: num };
        }
      }
    }

    const num = Number(slice);
    if (!Number.isFinite(num)) {
      return parseFail('number_range', `Number literal out of finite range: ${slice}`, start);
    }
    return { ok: true, value: num };
  }

  const stack: ParserFrame[] = [];
  let hasRoot = false;
  let root: unknown = undefined;

  function attachValue(val: unknown): void {
    const top = stack[stack.length - 1];
    if (top === undefined) {
      root = val;
      hasRoot = true;
    } else if (top.kind === 'array') {
      top.value.push(val);
      top.state = 'after_value';
    } else {
      setOwnProperty(top.value, top.key, val);
      top.state = 'after_value';
    }
  }

  while (true) {
    skipWs();

    if (stack.length === 0 && hasRoot) {
      if (pos < len) {
        return parseFail('syntax', 'Unexpected trailing content after JSON value', pos);
      }
      return { ok: true, value: root };
    }

    const top = stack[stack.length - 1];
    if (top !== undefined) {
      if (top.kind === 'array') {
        if (top.state === 'first') {
          if (pos >= len) {
            return parseFail('syntax', "Unexpected end of input, expected value or ']'", len);
          }
          if (text.charCodeAt(pos) === 0x5d) {
            pos++;
            stack.pop();
            continue;
          }
        } else if (top.state === 'after_value') {
          if (pos >= len) {
            return parseFail('syntax', "Unexpected end of input, expected ',' or ']'", len);
          }
          const ch = text.charCodeAt(pos);
          if (ch === 0x2c) {
            pos++;
            top.state = 'after_comma';
            continue;
          }
          if (ch === 0x5d) {
            pos++;
            stack.pop();
            continue;
          }
          return parseFail('syntax', "Expected ',' or ']' in array", pos);
        } else {
          // after_comma: must parse a value
          if (pos >= len) {
            return parseFail('syntax', 'Unexpected end of input after comma in array', len);
          }
        }
      } else {
        // object frame
        if (top.state === 'first') {
          if (pos >= len) {
            return parseFail('syntax', "Unexpected end of input, expected key or '}'", len);
          }
          const ch = text.charCodeAt(pos);
          if (ch === 0x7d) {
            pos++;
            stack.pop();
            continue;
          }
          if (ch !== 0x22) {
            return parseFail('syntax', 'Expected string key in object', pos);
          }
          const keyRes = parseString();
          if (!keyRes.ok) return keyRes;
          top.key = keyRes.value;
          top.state = 'after_key';
          continue;
        }
        if (top.state === 'after_key') {
          if (pos >= len) {
            return parseFail('syntax', "Unexpected end of input, expected ':'", len);
          }
          if (text.charCodeAt(pos) !== 0x3a) {
            return parseFail('syntax', "Expected ':' after object key", pos);
          }
          pos++;
          top.state = 'after_colon';
          continue;
        }
        if (top.state === 'after_value') {
          if (pos >= len) {
            return parseFail('syntax', "Unexpected end of input, expected ',' or '}'", len);
          }
          const ch = text.charCodeAt(pos);
          if (ch === 0x2c) {
            pos++;
            top.state = 'after_comma';
            continue;
          }
          if (ch === 0x7d) {
            pos++;
            stack.pop();
            continue;
          }
          return parseFail('syntax', "Expected ',' or '}' in object", pos);
        }
        if (top.state === 'after_comma') {
          if (pos >= len) {
            return parseFail('syntax', 'Unexpected end of input after comma in object', len);
          }
          if (text.charCodeAt(pos) !== 0x22) {
            return parseFail('syntax', 'Expected string key in object', pos);
          }
          const keyRes = parseString();
          if (!keyRes.ok) return keyRes;
          top.key = keyRes.value;
          top.state = 'after_key';
          continue;
        }
        // top.state === 'after_colon': fall through to parse a value
        if (pos >= len) {
          return parseFail('syntax', 'Unexpected end of input after colon in object', len);
        }
      }
    } else if (pos >= len) {
      return parseFail('syntax', 'Unexpected end of JSON input', len);
    }

    // Parse a JSON value at pos
    const ch = text.charCodeAt(pos);
    if (ch === 0x7b) {
      if (stack.length >= MAX_DEPTH) {
        return parseFail('depth', `Maximum nesting depth (${MAX_DEPTH}) exceeded`, pos);
      }
      pos++;
      const obj: Record<string, unknown> = {};
      attachValue(obj);
      stack.push({ kind: 'object', value: obj, state: 'first', key: '' });
      continue;
    }
    if (ch === 0x5b) {
      if (stack.length >= MAX_DEPTH) {
        return parseFail('depth', `Maximum nesting depth (${MAX_DEPTH}) exceeded`, pos);
      }
      pos++;
      const arr: unknown[] = [];
      attachValue(arr);
      stack.push({ kind: 'array', value: arr, state: 'first' });
      continue;
    }
    if (ch === 0x22) {
      const strRes = parseString();
      if (!strRes.ok) return strRes;
      attachValue(strRes.value);
      continue;
    }
    if (ch === 0x74) {
      const litRes = parseLiteral('true', true);
      if (litRes === null || !litRes.ok) return litRes as Result<unknown>;
      attachValue(litRes.value);
      continue;
    }
    if (ch === 0x66) {
      const litRes = parseLiteral('false', false);
      if (litRes === null || !litRes.ok) return litRes as Result<unknown>;
      attachValue(litRes.value);
      continue;
    }
    if (ch === 0x6e) {
      const litRes = parseLiteral('null', null);
      if (litRes === null || !litRes.ok) return litRes as Result<unknown>;
      attachValue(litRes.value);
      continue;
    }
    if (ch === 0x2d || isAsciiDigit(ch)) {
      const numRes = parseNumber();
      if (!numRes.ok) return numRes;
      attachValue(numRes.value);
      continue;
    }

    return parseFail('syntax', `Unexpected character '${text.charAt(pos)}'`, pos);
  }
}

/**
 * Parse a JSON string and return the parsed value on success, or `fallback` on bad JSON data.
 *
 * @param text - The JSON string to parse.
 * @param fallback - Value returned when `text` is invalid JSON or hits parse limits.
 * @param options - Optional parsing settings (such as `unsafeIntegers`).
 * @returns The parsed value or `fallback`.
 * @throws {TypeError} If `text` is not a string, or `options` / `options.unsafeIntegers` has an invalid type.
 * @throws {RangeError} If `options.unsafeIntegers` is invalid.
 */
export function parseOr<F>(text: string, fallback: F, options?: ParseOptions): unknown | F {
  const result = safeParse(text, options);
  return result.ok ? result.value : fallback;
}

function compareCodePoints(a: string, b: string): number {
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    const cpA = a.codePointAt(i) as number;
    const cpB = b.codePointAt(j) as number;
    if (cpA !== cpB) {
      return cpA - cpB;
    }
    i += cpA > 0xffff ? 2 : 1;
    j += cpB > 0xffff ? 2 : 1;
  }
  return (i < a.length ? 1 : 0) - (j < b.length ? 1 : 0);
}

function escapeJsonString(str: string): string {
  const len = str.length;
  const parts: string[] = ['"'];
  let chunkStart = 0;

  for (let i = 0; i < len; i++) {
    const code = str.charCodeAt(i);
    if (code === 0x22) {
      if (i > chunkStart) parts.push(str.slice(chunkStart, i));
      parts.push('\\"');
      chunkStart = i + 1;
    } else if (code === 0x5c) {
      if (i > chunkStart) parts.push(str.slice(chunkStart, i));
      parts.push('\\\\');
      chunkStart = i + 1;
    } else if (code < 0x20) {
      if (i > chunkStart) parts.push(str.slice(chunkStart, i));
      switch (code) {
        case 0x08:
          parts.push('\\b');
          break;
        case 0x09:
          parts.push('\\t');
          break;
        case 0x0a:
          parts.push('\\n');
          break;
        case 0x0c:
          parts.push('\\f');
          break;
        case 0x0d:
          parts.push('\\r');
          break;
        default:
          parts.push(`\\u00${code.toString(16).padStart(2, '0')}`);
          break;
      }
      chunkStart = i + 1;
    } else if (code >= 0xd800 && code <= 0xdbff) {
      if (i + 1 < len) {
        const next = str.charCodeAt(i + 1);
        if (next >= 0xdc00 && next <= 0xdfff) {
          // Valid surrogate pair: emit both code units as-is
          i++;
          continue;
        }
      }
      if (i > chunkStart) parts.push(str.slice(chunkStart, i));
      parts.push(`\\u${code.toString(16)}`);
      chunkStart = i + 1;
    } else if (code >= 0xdc00 && code <= 0xdfff) {
      if (i > chunkStart) parts.push(str.slice(chunkStart, i));
      parts.push(`\\u${code.toString(16)}`);
      chunkStart = i + 1;
    }
  }

  if (chunkStart < len) {
    parts.push(str.slice(chunkStart));
  }
  parts.push('"');
  return parts.join('');
}

function isPlainObject(value: object): value is Record<string, unknown> {
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

type StringifyFrame =
  | { kind: 'array'; value: unknown[]; index: number }
  | {
      kind: 'object';
      value: Record<string, unknown>;
      keys: string[];
      index: number;
      wroteOpen: boolean;
    };

function stringifyFail(code: string, message: string): Result<string> {
  return { ok: false, error: { code, message } };
}

/**
 * Safely serialize a value to JSON without throwing on circular references, `bigint`,
 * non-finite numbers, deep nesting, or unsupported types.
 *
 * @param value - The value to serialize.
 * @param options - Optional formatting and handling settings.
 * @returns A {@link Result} containing either the JSON string or a structured {@link JsonError}.
 * @throws {TypeError} If `options` or any option has an invalid type.
 * @throws {RangeError} If `space` is outside `0..10` or not an integer, or a string option has an invalid value.
 */
export function safeStringify(value: unknown, options?: StringifyOptions): Result<string> {
  const opts = validateStringifyOptions(options);
  const indentUnit = opts.space > 0 ? ' '.repeat(opts.space) : '';
  const ancestors = new Set<object>();
  const stack: StringifyFrame[] = [];
  const out: string[] = [];

  function formatScalar(
    val: unknown,
  ): { ok: true; text: string } | { ok: false; error: JsonError } {
    if (val === null) {
      return { ok: true, text: 'null' };
    }
    const kind = typeof val;
    if (kind === 'boolean') {
      return { ok: true, text: val ? 'true' : 'false' };
    }
    if (kind === 'number') {
      const num = val as number;
      if (!Number.isFinite(num)) {
        if (opts.nonFinite === 'error') {
          return {
            ok: false,
            error: { code: 'non_finite', message: `Cannot serialize non-finite number: ${num}` },
          };
        }
        return { ok: true, text: 'null' };
      }
      return { ok: true, text: num === 0 ? '0' : String(num) };
    }
    if (kind === 'bigint') {
      const bi = val as bigint;
      if (bi >= -MAX_SAFE_INT_BIG && bi <= MAX_SAFE_INT_BIG) {
        return { ok: true, text: bi.toString() };
      }
      switch (opts.bigint) {
        case 'string':
          return { ok: true, text: `"${bi.toString()}"` };
        case 'number':
          return { ok: true, text: bi.toString() };
        case 'error':
          return {
            ok: false,
            error: {
              code: 'bigint',
              message: `BigInt value outside safe integer range: ${bi.toString()}`,
            },
          };
      }
    }
    if (kind === 'string') {
      return { ok: true, text: escapeJsonString(val as string) };
    }
    return {
      ok: false,
      error: { code: 'unsupported', message: `Unsupported value of type ${describeType(val)}` },
    };
  }

  function isSupportedContainer(val: unknown): val is unknown[] | Record<string, unknown> {
    if (typeof val !== 'object' || val === null) return false;
    return Array.isArray(val) || isPlainObject(val);
  }

  function pushValue(val: unknown, prefix: string): Result<string> | null {
    if (!isSupportedContainer(val)) {
      const scalar = formatScalar(val);
      if (!scalar.ok) return scalar;
      if (prefix !== '') out.push(prefix);
      out.push(scalar.text);
      return null;
    }

    if (ancestors.has(val)) {
      if (opts.circular === 'error') {
        return stringifyFail('circular', 'Circular reference detected');
      }
      if (opts.circular === 'placeholder') {
        if (prefix !== '') out.push(prefix);
        out.push('"[Circular]"');
        return null;
      }
      // omit in array writes null; in object caller handles omit before calling pushValue
      if (prefix !== '') out.push(prefix);
      out.push('null');
      return null;
    }

    if (ancestors.size >= MAX_DEPTH) {
      return stringifyFail('depth', `Maximum nesting depth (${MAX_DEPTH}) exceeded`);
    }

    if (prefix !== '') out.push(prefix);

    if (Array.isArray(val)) {
      if (val.length === 0) {
        out.push('[]');
        return null;
      }
      ancestors.add(val);
      out.push('[');
      stack.push({ kind: 'array', value: val, index: 0 });
      return null;
    }

    const keys = Object.keys(val);
    if (keys.length === 0) {
      out.push('{}');
      return null;
    }
    if (opts.sortKeys) {
      keys.sort(compareCodePoints);
    }
    ancestors.add(val);
    stack.push({ kind: 'object', value: val, keys, index: 0, wroteOpen: false });
    return null;
  }

  const rootErr = pushValue(value, '');
  if (rootErr !== null) return rootErr;

  while (stack.length > 0) {
    const frame = stack[stack.length - 1] as StringifyFrame;
    const depth = stack.length;

    if (frame.kind === 'array') {
      if (frame.index >= frame.value.length) {
        if (opts.space > 0) {
          out.push(`\n${indentUnit.repeat(depth - 1)}`);
        }
        out.push(']');
        ancestors.delete(frame.value);
        stack.pop();
        continue;
      }
      const idx = frame.index;
      frame.index++;
      let prefix = idx > 0 ? ',' : '';
      if (opts.space > 0) {
        prefix += `\n${indentUnit.repeat(depth)}`;
      }
      const err = pushValue(frame.value[idx], prefix);
      if (err !== null) return err;
    } else {
      if (frame.index >= frame.keys.length) {
        if (!frame.wroteOpen) {
          out.push('{}');
        } else {
          if (opts.space > 0) {
            out.push(`\n${indentUnit.repeat(depth - 1)}`);
          }
          out.push('}');
        }
        ancestors.delete(frame.value);
        stack.pop();
        continue;
      }

      const key = frame.keys[frame.index] as string;
      frame.index++;
      const propVal = frame.value[key];

      if (
        opts.circular === 'omit' &&
        typeof propVal === 'object' &&
        propVal !== null &&
        isSupportedContainer(propVal) &&
        ancestors.has(propVal)
      ) {
        continue;
      }

      let prefix = '';
      if (!frame.wroteOpen) {
        prefix = '{';
        frame.wroteOpen = true;
      } else {
        prefix = ',';
      }
      if (opts.space > 0) {
        prefix += `\n${indentUnit.repeat(depth)}${escapeJsonString(key)}: `;
      } else {
        prefix += `${escapeJsonString(key)}:`;
      }

      const err = pushValue(propVal, prefix);
      if (err !== null) return err;
    }
  }

  return { ok: true, value: out.join('') };
}
