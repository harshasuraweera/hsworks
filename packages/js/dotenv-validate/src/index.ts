/**
 * Parse `.env` text and validate environment maps against a small schema.
 */

/** Supported coercion types for environment variables. */
export type EnvType = 'string' | 'integer' | 'number' | 'boolean';

/** Validation and coercion rule for a single environment key. */
export interface EnvRule {
  /** Target type after coercion. Default `'string'`. */
  type?: EnvType;
  /** Whether the key must be present when no default is given. Default `true`. */
  required?: boolean;
  /** Fallback raw string used when the key is absent, then validated as normal. */
  default?: string;
  /** Whether `""` counts as present instead of absent. Default `false`. */
  allowEmpty?: boolean;
  /** Inclusive lower bound (`'integer'` and `'number'` only). */
  min?: number;
  /** Inclusive upper bound (`'integer'` and `'number'` only). */
  max?: number;
  /** Allowed raw values (`'string'` only, case-sensitive). */
  oneOf?: readonly string[];
}

/** Single validation problem collected by {@link validateEnv}. */
export interface EnvIssue {
  /** Schema key that failed validation. */
  key: string;
  /** Machine-readable failure category. */
  code: 'missing' | 'invalid_type' | 'out_of_range' | 'not_allowed';
  /** Human-readable error message. */
  message: string;
}

/** Aggregated validation result returned by {@link validateEnv}. */
export interface EnvResult {
  /** `true` when `errors` is empty. */
  ok: boolean;
  /** Null-prototype map of keys that passed validation, with coerced values. */
  values: Record<string, string | number | boolean>;
  /** Validation issues collected in schema key order. */
  errors: EnvIssue[];
}

const KEY_RE = /^[A-Za-z_][A-Za-z0-9_]*$/;
const INT_RE = /^[+-]?[0-9]+$/;
const NUMBER_RE = /^[+-]?([0-9]+(\.[0-9]*)?|\.[0-9]+)([eE][+-]?[0-9]+)?$/;
const MAX_SAFE_INT_DIGITS = 16; // 9007199254740991 has 16 digits
const VALID_TYPES: ReadonlySet<string> = new Set(['string', 'integer', 'number', 'boolean']);
const TRUE_BOOLEANS: ReadonlySet<string> = new Set(['true', '1', 'yes', 'on']);
const FALSE_BOOLEANS: ReadonlySet<string> = new Set(['false', '0', 'no', 'off']);

function isHorizSpace(code: number): boolean {
  return code === 32 || code === 9;
}

function skipHorizSpace(text: string, index: number): number {
  const len = text.length;
  let i = index;
  while (i < len && isHorizSpace(text.charCodeAt(i))) {
    i++;
  }
  return i;
}

function skipToLineEnd(text: string, index: number): number {
  const len = text.length;
  let i = index;
  while (i < len) {
    const code = text.charCodeAt(i);
    if (code === 13 || code === 10) break;
    i++;
  }
  return i;
}

function setOwnDataProperty<T>(target: Record<string, T>, key: string, value: T): void {
  Object.defineProperty(target, key, {
    value,
    enumerable: true,
    writable: true,
    configurable: true,
  });
}

function hasOwn(obj: object, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

interface QuotedParseResult {
  value: string;
  nextIndex: number;
  nextLine: number;
  closeLine: number;
}

function parseDoubleQuoted(text: string, startIndex: number, startLine: number): QuotedParseResult {
  const len = text.length;
  const openLine = startLine;
  let i = startIndex + 1;
  let line = startLine;
  const parts: string[] = [];
  let chunkStart = i;

  while (i < len) {
    const code = text.charCodeAt(i);
    if (code === 34) {
      // '"'
      if (i > chunkStart) parts.push(text.slice(chunkStart, i));
      return { value: parts.join(''), nextIndex: i + 1, nextLine: line, closeLine: line };
    }
    if (code === 92) {
      // '\\'
      if (i > chunkStart) parts.push(text.slice(chunkStart, i));
      i++;
      if (i >= len) {
        throw new SyntaxError(`parseDotenv: unterminated quote at line ${openLine}`);
      }
      const esc = text.charCodeAt(i);
      if (esc === 110) {
        // 'n'
        parts.push('\n');
        i++;
      } else if (esc === 114) {
        // 'r'
        parts.push('\r');
        i++;
      } else if (esc === 116) {
        // 't'
        parts.push('\t');
        i++;
      } else if (esc === 34) {
        // '"'
        parts.push('"');
        i++;
      } else if (esc === 92) {
        // '\\'
        parts.push('\\');
        i++;
      } else if (esc === 13) {
        // '\r' or '\r\n' inside quotes after unknown backslash
        line++;
        i += text.charCodeAt(i + 1) === 10 ? 2 : 1;
        parts.push('\\\n');
      } else if (esc === 10) {
        line++;
        i++;
        parts.push('\\\n');
      } else {
        parts.push(`\\${text[i]}`);
        i++;
      }
      chunkStart = i;
    } else if (code === 13) {
      if (i > chunkStart) parts.push(text.slice(chunkStart, i));
      line++;
      i += text.charCodeAt(i + 1) === 10 ? 2 : 1;
      parts.push('\n');
      chunkStart = i;
    } else if (code === 10) {
      if (i > chunkStart) parts.push(text.slice(chunkStart, i));
      line++;
      i++;
      parts.push('\n');
      chunkStart = i;
    } else {
      i++;
    }
  }

  throw new SyntaxError(`parseDotenv: unterminated quote at line ${openLine}`);
}

function parseSingleQuoted(text: string, startIndex: number, startLine: number): QuotedParseResult {
  const len = text.length;
  const openLine = startLine;
  let i = startIndex + 1;
  let line = startLine;
  const parts: string[] = [];
  let chunkStart = i;

  while (i < len) {
    const code = text.charCodeAt(i);
    if (code === 39) {
      // "'"
      if (i > chunkStart) parts.push(text.slice(chunkStart, i));
      return { value: parts.join(''), nextIndex: i + 1, nextLine: line, closeLine: line };
    }
    if (code === 13) {
      if (i > chunkStart) parts.push(text.slice(chunkStart, i));
      line++;
      i += text.charCodeAt(i + 1) === 10 ? 2 : 1;
      parts.push('\n');
      chunkStart = i;
    } else if (code === 10) {
      if (i > chunkStart) parts.push(text.slice(chunkStart, i));
      line++;
      i++;
      parts.push('\n');
      chunkStart = i;
    } else {
      i++;
    }
  }

  throw new SyntaxError(`parseDotenv: unterminated quote at line ${openLine}`);
}

function skipAfterQuotedValue(text: string, index: number, closeLine: number): number {
  const i = skipHorizSpace(text, index);
  if (i >= text.length) return i;
  const code = text.charCodeAt(i);
  if (code === 13 || code === 10) return i;
  if (code === 35) return skipToLineEnd(text, i);
  throw new SyntaxError(
    `parseDotenv: unexpected characters after quoted value at line ${closeLine}`,
  );
}

function parseUnquotedValue(
  text: string,
  startIndex: number,
): { value: string; nextIndex: number } {
  const len = text.length;
  let i = startIndex;
  let end = startIndex;

  while (i < len) {
    const code = text.charCodeAt(i);
    if (code === 13 || code === 10) break;
    if (code === 35 && (i === startIndex || isHorizSpace(text.charCodeAt(i - 1)))) {
      i = skipToLineEnd(text, i);
      break;
    }
    if (!isHorizSpace(code)) {
      end = i + 1;
    }
    i++;
  }

  return { value: text.slice(startIndex, end), nextIndex: i };
}

/**
 * Parse `.env` formatted text into a null-prototype key-value map.
 *
 * Supports comments (`#`), optional `export ` prefix, single- and double-quoted
 * multiline values, and unquoted values with inline `#` comments. Does not
 * perform variable expansion or command substitution.
 *
 * @throws {TypeError} If `text` is not a string.
 * @throws {SyntaxError} If `text` violates the `.env` grammar.
 */
export function parseDotenv(text: string): Record<string, string> {
  if (typeof text !== 'string') {
    throw new TypeError(
      `parseDotenv: expected a string, got ${text === null ? 'null' : typeof text}`,
    );
  }

  const result: Record<string, string> = Object.create(null) as Record<string, string>;
  const len = text.length;
  let i = len > 0 && text.charCodeAt(0) === 0xfeff ? 1 : 0;
  let line = 1;

  while (i < len) {
    const code = text.charCodeAt(i);
    if (isHorizSpace(code)) {
      i++;
      continue;
    }
    if (code === 13) {
      line++;
      i += text.charCodeAt(i + 1) === 10 ? 2 : 1;
      continue;
    }
    if (code === 10) {
      line++;
      i++;
      continue;
    }
    if (code === 35) {
      i = skipToLineEnd(text, i);
      continue;
    }

    if (text.startsWith('export', i) && i + 6 < len && isHorizSpace(text.charCodeAt(i + 6))) {
      i = skipHorizSpace(text, i + 6);
    }

    const keyLine = line;
    const keyStart = i;
    while (i < len) {
      const ch = text.charCodeAt(i);
      if (isHorizSpace(ch) || ch === 61 || ch === 13 || ch === 10) break;
      i++;
    }
    const key = text.slice(keyStart, i);
    if (!KEY_RE.test(key)) {
      throw new SyntaxError(`parseDotenv: invalid key at line ${keyLine}`);
    }

    i = skipHorizSpace(text, i);
    if (i >= len || text.charCodeAt(i) !== 61) {
      throw new SyntaxError(`parseDotenv: missing '=' at line ${keyLine}`);
    }

    i = skipHorizSpace(text, i + 1);
    const valChar = i < len ? text.charCodeAt(i) : -1;
    if (valChar === 34) {
      const parsed = parseDoubleQuoted(text, i, line);
      i = skipAfterQuotedValue(text, parsed.nextIndex, parsed.closeLine);
      line = parsed.nextLine;
      setOwnDataProperty(result, key, parsed.value);
    } else if (valChar === 39) {
      const parsed = parseSingleQuoted(text, i, line);
      i = skipAfterQuotedValue(text, parsed.nextIndex, parsed.closeLine);
      line = parsed.nextLine;
      setOwnDataProperty(result, key, parsed.value);
    } else {
      const parsed = parseUnquotedValue(text, i);
      i = parsed.nextIndex;
      setOwnDataProperty(result, key, parsed.value);
    }
  }

  return result;
}

interface NormalizedRule {
  type: EnvType;
  required: boolean;
  defaultValue: string | undefined;
  allowEmpty: boolean;
  min: number | undefined;
  max: number | undefined;
  oneOf: readonly string[] | undefined;
}

function normalizeRule(key: string, rawRule: unknown): NormalizedRule {
  if (!KEY_RE.test(key)) {
    throw new RangeError(`validateEnv: invalid schema key "${key}"`);
  }
  if (!isPlainObject(rawRule)) {
    throw new TypeError(`validateEnv: rule for "${key}" must be an object`);
  }

  const rawType = rawRule.type;
  let type: EnvType = 'string';
  if (rawType !== undefined) {
    if (typeof rawType !== 'string') {
      throw new TypeError(`validateEnv: rule.type for "${key}" must be a string`);
    }
    if (!VALID_TYPES.has(rawType)) {
      throw new RangeError(`validateEnv: unknown type "${rawType}" for "${key}"`);
    }
    type = rawType as EnvType;
  }

  const rawRequired = rawRule.required;
  let required = true;
  if (rawRequired !== undefined) {
    if (typeof rawRequired !== 'boolean') {
      throw new TypeError(`validateEnv: rule.required for "${key}" must be a boolean`);
    }
    required = rawRequired;
  }

  const rawAllowEmpty = rawRule.allowEmpty;
  let allowEmpty = false;
  if (rawAllowEmpty !== undefined) {
    if (typeof rawAllowEmpty !== 'boolean') {
      throw new TypeError(`validateEnv: rule.allowEmpty for "${key}" must be a boolean`);
    }
    allowEmpty = rawAllowEmpty;
  }

  const rawDefault = rawRule.default;
  if (rawDefault !== undefined && typeof rawDefault !== 'string') {
    throw new TypeError(`validateEnv: rule.default for "${key}" must be a string`);
  }

  const isNumeric = type === 'integer' || type === 'number';
  const rawMin = rawRule.min;
  if (rawMin !== undefined) {
    if (typeof rawMin !== 'number') {
      throw new TypeError(`validateEnv: rule.min for "${key}" must be a number`);
    }
    if (!Number.isFinite(rawMin)) {
      throw new RangeError(`validateEnv: rule.min for "${key}" must be finite`);
    }
    if (!isNumeric) {
      throw new RangeError(`validateEnv: rule.min is only valid on numeric types for "${key}"`);
    }
  }

  const rawMax = rawRule.max;
  if (rawMax !== undefined) {
    if (typeof rawMax !== 'number') {
      throw new TypeError(`validateEnv: rule.max for "${key}" must be a number`);
    }
    if (!Number.isFinite(rawMax)) {
      throw new RangeError(`validateEnv: rule.max for "${key}" must be finite`);
    }
    if (!isNumeric) {
      throw new RangeError(`validateEnv: rule.max is only valid on numeric types for "${key}"`);
    }
  }

  if (rawMin !== undefined && rawMax !== undefined && rawMin > rawMax) {
    throw new RangeError(`validateEnv: rule.min cannot exceed rule.max for "${key}"`);
  }

  const rawOneOf = rawRule.oneOf;
  if (rawOneOf !== undefined) {
    if (!Array.isArray(rawOneOf)) {
      throw new TypeError(`validateEnv: rule.oneOf for "${key}" must be an array of strings`);
    }
    for (const item of rawOneOf) {
      if (typeof item !== 'string') {
        throw new TypeError(`validateEnv: rule.oneOf for "${key}" must contain only strings`);
      }
    }
    if (type !== 'string') {
      throw new RangeError(`validateEnv: rule.oneOf is only valid on string type for "${key}"`);
    }
  }

  return {
    type,
    required,
    defaultValue: rawDefault,
    allowEmpty,
    min: rawMin,
    max: rawMax,
    oneOf: rawOneOf,
  };
}

function parseIntegerValue(raw: string): number | undefined {
  if (!INT_RE.test(raw)) return undefined;
  let pos = 0;
  const first = raw.charCodeAt(0);
  if (first === 43 || first === 45) pos = 1;
  while (pos < raw.length && raw.charCodeAt(pos) === 48) pos++;
  if (pos === raw.length) return 0;
  if (raw.length - pos > MAX_SAFE_INT_DIGITS) return undefined;
  const parsed = Number(raw);
  if (!Number.isSafeInteger(parsed)) return undefined;
  return parsed === 0 ? 0 : parsed;
}

function parseNumberValue(raw: string): number | undefined {
  if (!NUMBER_RE.test(raw)) return undefined;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) return undefined;
  return parsed === 0 ? 0 : parsed;
}

function asciiLower(text: string): string {
  let out = '';
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    out += code >= 65 && code <= 90 ? String.fromCharCode(code + 32) : text[i];
  }
  return out;
}

function parseBooleanValue(raw: string): boolean | undefined {
  if (raw.length === 0 || raw.length > 5) return undefined;
  const lower = asciiLower(raw);
  if (TRUE_BOOLEANS.has(lower)) return true;
  if (FALSE_BOOLEANS.has(lower)) return false;
  return undefined;
}

function coerceAndValidateValue(
  key: string,
  raw: string,
  rule: NormalizedRule,
): { value: string | number | boolean } | { issue: EnvIssue } {
  let coerced: string | number | boolean;

  if (rule.type === 'integer') {
    const num = parseIntegerValue(raw);
    if (num === undefined) {
      return { issue: { key, code: 'invalid_type', message: `${key} must be an integer` } };
    }
    coerced = num;
  } else if (rule.type === 'number') {
    const num = parseNumberValue(raw);
    if (num === undefined) {
      return { issue: { key, code: 'invalid_type', message: `${key} must be a number` } };
    }
    coerced = num;
  } else if (rule.type === 'boolean') {
    const bool = parseBooleanValue(raw);
    if (bool === undefined) {
      return { issue: { key, code: 'invalid_type', message: `${key} must be a boolean` } };
    }
    coerced = bool;
  } else {
    coerced = raw;
  }

  if (typeof coerced === 'number') {
    if (
      (rule.min !== undefined && coerced < rule.min) ||
      (rule.max !== undefined && coerced > rule.max)
    ) {
      return { issue: { key, code: 'out_of_range', message: `${key} is out of range` } };
    }
  }

  if (rule.oneOf !== undefined && typeof coerced === 'string') {
    if (!rule.oneOf.includes(coerced)) {
      return {
        issue: {
          key,
          code: 'not_allowed',
          message: `${key} must be one of: ${rule.oneOf.join(', ')}`,
        },
      };
    }
  }

  return { value: coerced };
}

/**
 * Validate and coerce an environment map against `schema`, collecting every issue.
 *
 * Extra keys in `env` not present in `schema` are ignored. `values` is a
 * null-prototype object containing only keys that passed validation.
 *
 * @throws {TypeError} If `env` or `schema` is not an object, a rule has invalid property types, or an env value is not a string or `undefined`.
 * @throws {RangeError} If a schema key is invalid, a rule uses an unknown `type`, `min`/`max` on a non-numeric type, `oneOf` on a non-string type, non-finite bounds, or `min > max`.
 */
export function validateEnv(
  env: Readonly<Record<string, string | undefined>>,
  schema: Readonly<Record<string, EnvRule>>,
): EnvResult {
  if (!isPlainObject(env)) {
    throw new TypeError(
      `validateEnv: env must be an object, got ${env === null ? 'null' : typeof env}`,
    );
  }
  if (!isPlainObject(schema)) {
    throw new TypeError(
      `validateEnv: schema must be an object, got ${schema === null ? 'null' : typeof schema}`,
    );
  }

  const schemaKeys = Object.keys(schema);
  const rules: Array<[string, NormalizedRule]> = [];
  for (const key of schemaKeys) {
    rules.push([key, normalizeRule(key, schema[key])]);
  }

  const values: Record<string, string | number | boolean> = Object.create(null) as Record<
    string,
    string | number | boolean
  >;
  const errors: EnvIssue[] = [];

  for (const [key, rule] of rules) {
    let raw: string | undefined;
    if (hasOwn(env, key)) {
      const candidate = env[key];
      if (candidate !== undefined && typeof candidate !== 'string') {
        throw new TypeError(`validateEnv: env["${key}"] must be a string or undefined`);
      }
      raw = candidate;
    }

    const isAbsent = raw === undefined || (raw === '' && !rule.allowEmpty);
    let effectiveRaw: string;
    if (isAbsent) {
      if (rule.defaultValue !== undefined) {
        effectiveRaw = rule.defaultValue;
      } else if (rule.required) {
        errors.push({ key, code: 'missing', message: `${key} is required` });
        continue;
      } else {
        continue;
      }
    } else {
      effectiveRaw = raw as string;
    }

    const outcome = coerceAndValidateValue(key, effectiveRaw, rule);
    if ('issue' in outcome) {
      errors.push(outcome.issue);
    } else {
      setOwnDataProperty(values, key, outcome.value);
    }
  }

  return { ok: errors.length === 0, values, errors };
}
