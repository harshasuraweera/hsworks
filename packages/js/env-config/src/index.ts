/**
 * Load typed, validated configuration from environment variables and `.env` text.
 */

/** Supported configuration field value types. */
export type FieldType = 'string' | 'integer' | 'number' | 'boolean' | 'list';

/** Schema definition for a single configuration field. */
export interface Field {
  /** Target value type. Defaults to `'string'`. */
  type?: FieldType;
  /** Explicit environment variable name; ignores `prefix` when set. */
  env?: string;
  /** Fallback value used as-is when the variable is absent. */
  default?: string | number | boolean | readonly string[];
  /** Allow an absent variable without a `default`, yielding `undefined`. */
  optional?: boolean;
  /** Treat `""` as a present value instead of absent. */
  allowEmpty?: boolean;
  /** Inclusive minimum (numeric value or list item count). */
  min?: number;
  /** Inclusive maximum (numeric value or list item count). */
  max?: number;
  /** Allowed string values (for `'string'` or each item of `'list'`). */
  oneOf?: readonly string[];
}

/** Options controlling environment sources and variable name prefixing. */
export interface LoadOptions {
  /** Environment variable map. Defaults to `process.env` when available. */
  env?: Readonly<Record<string, string | undefined>>;
  /** Raw `.env` text overlaid with defined entries of `env`. */
  dotenv?: string;
  /** Verbatim prefix prepended to derived variable names. Defaults to `''`. */
  prefix?: string;
}

/** Validation issue reported for a single configuration field. */
export interface ConfigIssue {
  /** Resolved environment variable name for the field. */
  readonly env: string;
  /** Machine-readable issue category. */
  readonly code: 'missing' | 'invalid_type' | 'out_of_range' | 'not_allowed';
  /** Human-readable description of the problem. */
  readonly message: string;
}

/** Error thrown by {@link loadConfig} when one or more fields fail validation. */
export class ConfigError extends Error {
  /** Ordered list of validation issues, one per failing field. */
  readonly issues: readonly ConfigIssue[];

  /** Create a {@link ConfigError} with an aggregated message and issue list. */
  constructor(message: string, issues: readonly ConfigIssue[] = []) {
    super(message);
    this.name = 'ConfigError';
    this.issues = Object.freeze([...issues]);
    Object.setPrototypeOf(this, ConfigError.prototype);
  }
}

type FieldBaseValue<F extends Field> = 'type' extends keyof F
  ? F['type'] extends 'integer' | 'number'
    ? number
    : F['type'] extends 'boolean'
      ? boolean
      : F['type'] extends 'list'
        ? string[]
        : string
  : string;

type HasDefault<F extends Field> = 'default' extends keyof F
  ? undefined extends F['default']
    ? false
    : true
  : false;

type IsOptional<F extends Field> = 'optional' extends keyof F
  ? true extends F['optional']
    ? true
    : false
  : false;

/** Typed frozen configuration object inferred from schema `S`. */
export type Config<S extends Readonly<Record<string, Field>>> = {
  readonly [K in keyof S]: IsOptional<S[K]> extends true
    ? HasDefault<S[K]> extends true
      ? FieldBaseValue<S[K]>
      : FieldBaseValue<S[K]> | undefined
    : FieldBaseValue<S[K]>;
};

interface ValidatedField {
  key: string;
  envName: string;
  type: FieldType;
  hasDefault: boolean;
  defaultValue: unknown;
  optional: boolean;
  allowEmpty: boolean;
  min: number | undefined;
  max: number | undefined;
  oneOf: readonly string[] | undefined;
}

const VALID_TYPES = new Set<FieldType>(['string', 'integer', 'number', 'boolean', 'list']);
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const KEY_PATTERN = /^[A-Za-z_][A-Za-z0-9_]*$/;
const INT_PATTERN = /^[+-]?[0-9]+$/;
const NUMBER_PATTERN = /^[+-]?([0-9]+(\.[0-9]*)?|\.[0-9]+)([eE][+-]?[0-9]+)?$/;
const MAX_SAFE_INT = 9007199254740991;
const TRUE_VALUES = new Set(['true', '1', 'yes', 'on']);
const FALSE_VALUES = new Set(['false', '0', 'no', 'off']);

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function toEnvName(key: string): string {
  return key.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toUpperCase();
}

function asciiLower(text: string): string {
  let out = '';
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    out += code >= 65 && code <= 90 ? String.fromCharCode(code + 32) : text.charAt(i);
  }
  return out;
}

function trimAsciiSpaceTab(text: string): string {
  let start = 0;
  let end = text.length;
  while (start < end && (text[start] === ' ' || text[start] === '\t')) {
    start++;
  }
  while (end > start && (text[end - 1] === ' ' || text[end - 1] === '\t')) {
    end--;
  }
  return text.slice(start, end);
}

function parseDotenv(text: string): Record<string, string> {
  const result = Object.create(null) as Record<string, string>;
  const len = text.length;
  let i = len > 0 && text.charCodeAt(0) === 0xfeff ? 1 : 0;
  let line = 1;

  while (i < len) {
    // Skip spaces, tabs, and blank lines before the next entry.
    while (i < len) {
      const ch = text[i];
      if (ch === ' ' || ch === '\t') {
        i++;
      } else if (ch === '\r') {
        i += text[i + 1] === '\n' ? 2 : 1;
        line++;
      } else if (ch === '\n') {
        i++;
        line++;
      } else {
        break;
      }
    }
    if (i >= len) break;

    if (text[i] === '#') {
      while (i < len && text[i] !== '\r' && text[i] !== '\n') {
        i++;
      }
      continue;
    }

    // Optional `export` prefix only when followed by at least one space or tab.
    if (
      text.startsWith('export', i) &&
      i + 6 < len &&
      (text[i + 6] === ' ' || text[i + 6] === '\t')
    ) {
      i += 6;
      while (i < len && (text[i] === ' ' || text[i] === '\t')) {
        i++;
      }
    }

    const keyLine = line;
    const keyStart = i;
    while (i < len) {
      const ch = text[i];
      if (ch === ' ' || ch === '\t' || ch === '=' || ch === '\r' || ch === '\n') {
        break;
      }
      i++;
    }
    const key = text.slice(keyStart, i);
    if (!KEY_PATTERN.test(key)) {
      throw new SyntaxError(`parseDotenv: invalid key at line ${keyLine}`);
    }

    while (i < len && (text[i] === ' ' || text[i] === '\t')) {
      i++;
    }
    if (i >= len || text[i] !== '=') {
      throw new SyntaxError(`parseDotenv: missing '=' at line ${keyLine}`);
    }
    i++; // consume '='
    while (i < len && (text[i] === ' ' || text[i] === '\t')) {
      i++;
    }

    let value: string;
    const quote = i < len ? text[i] : undefined;
    if (quote === '"' || quote === "'") {
      const openLine = line;
      i++; // consume opening quote
      const chunks: string[] = [];
      let segStart = i;
      let closed = false;

      if (quote === '"') {
        while (i < len) {
          const ch = text[i];
          if (ch === '"') {
            chunks.push(text.slice(segStart, i));
            i++;
            closed = true;
            break;
          }
          if (ch === '\\') {
            chunks.push(text.slice(segStart, i));
            i++;
            if (i >= len) {
              chunks.push('\\');
              segStart = i;
              break;
            }
            const next = text[i];
            if (next === 'n') {
              chunks.push('\n');
              i++;
            } else if (next === 'r') {
              chunks.push('\r');
              i++;
            } else if (next === 't') {
              chunks.push('\t');
              i++;
            } else if (next === '"' || next === '\\') {
              chunks.push(next);
              i++;
            } else if (next === '\r') {
              chunks.push('\\\n');
              i += text[i + 1] === '\n' ? 2 : 1;
              line++;
            } else if (next === '\n') {
              chunks.push('\\\n');
              i++;
              line++;
            } else {
              chunks.push(`\\${next}`);
              i++;
            }
            segStart = i;
          } else if (ch === '\r') {
            chunks.push(text.slice(segStart, i));
            chunks.push('\n');
            i += text[i + 1] === '\n' ? 2 : 1;
            line++;
            segStart = i;
          } else if (ch === '\n') {
            chunks.push(text.slice(segStart, i));
            chunks.push('\n');
            i++;
            line++;
            segStart = i;
          } else {
            i++;
          }
        }
      } else {
        while (i < len) {
          const ch = text[i];
          if (ch === "'") {
            chunks.push(text.slice(segStart, i));
            i++;
            closed = true;
            break;
          }
          if (ch === '\r') {
            chunks.push(text.slice(segStart, i));
            chunks.push('\n');
            i += text[i + 1] === '\n' ? 2 : 1;
            line++;
            segStart = i;
          } else if (ch === '\n') {
            chunks.push(text.slice(segStart, i));
            chunks.push('\n');
            i++;
            line++;
            segStart = i;
          } else {
            i++;
          }
        }
      }

      if (!closed) {
        throw new SyntaxError(`parseDotenv: unterminated quote at line ${openLine}`);
      }
      value = chunks.join('');

      while (i < len && (text[i] === ' ' || text[i] === '\t')) {
        i++;
      }
      if (i < len && text[i] !== '\r' && text[i] !== '\n' && text[i] !== '#') {
        throw new SyntaxError(
          `parseDotenv: unexpected characters after quoted value at line ${line}`,
        );
      }
      if (i < len && text[i] === '#') {
        while (i < len && text[i] !== '\r' && text[i] !== '\n') {
          i++;
        }
      }
      if (i < len && text[i] === '\r') {
        i += text[i + 1] === '\n' ? 2 : 1;
        line++;
      } else if (i < len && text[i] === '\n') {
        i++;
        line++;
      }
    } else {
      const valStart = i;
      while (i < len) {
        const ch = text[i];
        if (ch === '\r' || ch === '\n') break;
        if (ch === '#' && (i === valStart || text[i - 1] === ' ' || text[i - 1] === '\t')) {
          break;
        }
        i++;
      }
      let valEnd = i;
      while (valEnd > valStart && (text[valEnd - 1] === ' ' || text[valEnd - 1] === '\t')) {
        valEnd--;
      }
      value = text.slice(valStart, valEnd);

      if (i < len && text[i] === '#') {
        while (i < len && text[i] !== '\r' && text[i] !== '\n') {
          i++;
        }
      }
      if (i < len && text[i] === '\r') {
        i += text[i + 1] === '\n' ? 2 : 1;
        line++;
      } else if (i < len && text[i] === '\n') {
        i++;
        line++;
      }
    }

    Object.defineProperty(result, key, {
      value,
      enumerable: true,
      writable: true,
      configurable: true,
    });
  }

  return result;
}

function validateDefault(key: string, type: FieldType, value: unknown): unknown {
  if (type === 'string') {
    if (typeof value !== 'string') {
      throw new TypeError(`loadConfig: default for "${key}" must be a string`);
    }
    return value;
  }
  if (type === 'integer') {
    if (typeof value !== 'number' || !Number.isSafeInteger(value)) {
      throw new TypeError(`loadConfig: default for "${key}" must be a safe integer`);
    }
    return value === 0 ? 0 : value;
  }
  if (type === 'number') {
    if (typeof value !== 'number') {
      throw new TypeError(`loadConfig: default for "${key}" must be a number`);
    }
    if (!Number.isFinite(value)) {
      throw new RangeError(`loadConfig: default for "${key}" must be finite`);
    }
    return value === 0 ? 0 : value;
  }
  if (type === 'boolean') {
    if (typeof value !== 'boolean') {
      throw new TypeError(`loadConfig: default for "${key}" must be a boolean`);
    }
    return value;
  }
  if (!Array.isArray(value) || !value.every((item) => typeof item === 'string')) {
    throw new TypeError(`loadConfig: default for "${key}" must be an array of strings`);
  }
  return [...value];
}

function validateField(key: string, rawField: unknown, prefix: string): ValidatedField {
  if (!isPlainRecord(rawField)) {
    throw new TypeError(`loadConfig: schema field "${key}" must be an object`);
  }

  let type: FieldType = 'string';
  if (rawField.type !== undefined) {
    if (typeof rawField.type !== 'string') {
      throw new TypeError(`loadConfig: field "${key}".type must be a string`);
    }
    if (!VALID_TYPES.has(rawField.type as FieldType)) {
      throw new RangeError(`loadConfig: unknown field type "${rawField.type}" for "${key}"`);
    }
    type = rawField.type as FieldType;
  }

  let envName: string;
  if (rawField.env !== undefined) {
    if (typeof rawField.env !== 'string') {
      throw new TypeError(`loadConfig: field "${key}".env must be a string`);
    }
    if (rawField.env.length === 0) {
      throw new RangeError(`loadConfig: field "${key}".env must not be empty`);
    }
    envName = rawField.env;
  } else {
    envName = prefix + toEnvName(key);
  }

  let optional = false;
  if (rawField.optional !== undefined) {
    if (typeof rawField.optional !== 'boolean') {
      throw new TypeError(`loadConfig: field "${key}".optional must be a boolean`);
    }
    optional = rawField.optional;
  }

  let allowEmpty = false;
  if (rawField.allowEmpty !== undefined) {
    if (typeof rawField.allowEmpty !== 'boolean') {
      throw new TypeError(`loadConfig: field "${key}".allowEmpty must be a boolean`);
    }
    allowEmpty = rawField.allowEmpty;
  }

  let min: number | undefined;
  if (rawField.min !== undefined) {
    if (typeof rawField.min !== 'number') {
      throw new TypeError(`loadConfig: field "${key}".min must be a number`);
    }
    if (!Number.isFinite(rawField.min)) {
      throw new RangeError(`loadConfig: field "${key}".min must be finite`);
    }
    min = rawField.min;
  }

  let max: number | undefined;
  if (rawField.max !== undefined) {
    if (typeof rawField.max !== 'number') {
      throw new TypeError(`loadConfig: field "${key}".max must be a number`);
    }
    if (!Number.isFinite(rawField.max)) {
      throw new RangeError(`loadConfig: field "${key}".max must be finite`);
    }
    max = rawField.max;
  }

  if (
    (min !== undefined || max !== undefined) &&
    type !== 'integer' &&
    type !== 'number' &&
    type !== 'list'
  ) {
    throw new RangeError(`loadConfig: min/max is not supported for type "${type}" on "${key}"`);
  }
  if (min !== undefined && max !== undefined && min > max) {
    throw new RangeError(`loadConfig: min (${min}) exceeds max (${max}) on "${key}"`);
  }

  let oneOf: readonly string[] | undefined;
  if (rawField.oneOf !== undefined) {
    if (
      !Array.isArray(rawField.oneOf) ||
      !rawField.oneOf.every((item) => typeof item === 'string')
    ) {
      throw new TypeError(`loadConfig: field "${key}".oneOf must be an array of strings`);
    }
    if (type !== 'string' && type !== 'list') {
      throw new RangeError(`loadConfig: oneOf is not supported for type "${type}" on "${key}"`);
    }
    oneOf = [...rawField.oneOf];
  }

  const hasDefault = rawField.default !== undefined;
  const defaultValue = hasDefault ? validateDefault(key, type, rawField.default) : undefined;

  return {
    key,
    envName,
    type,
    hasDefault,
    defaultValue,
    optional,
    allowEmpty,
    min,
    max,
    oneOf,
  };
}

function isSafeIntString(raw: string): number | undefined {
  if (!INT_PATTERN.test(raw)) return undefined;
  let idx = raw[0] === '+' || raw[0] === '-' ? 1 : 0;
  while (idx < raw.length && raw[idx] === '0') {
    idx++;
  }
  if (raw.length - idx > 16) return undefined;
  const parsed = Number(raw);
  if (!Number.isSafeInteger(parsed) || Math.abs(parsed) > MAX_SAFE_INT) {
    return undefined;
  }
  return parsed === 0 ? 0 : parsed;
}

function coerceAndCheck(
  field: ValidatedField,
  raw: string,
): { ok: true; value: unknown } | { ok: false; issue: ConfigIssue } {
  const { envName, type, min, max, oneOf } = field;

  if (type === 'string') {
    if (oneOf !== undefined && !oneOf.includes(raw)) {
      return {
        ok: false,
        issue: {
          env: envName,
          code: 'not_allowed',
          message: `${envName} must be one of: ${oneOf.join(', ')}`,
        },
      };
    }
    return { ok: true, value: raw };
  }

  if (type === 'integer') {
    const parsed = isSafeIntString(raw);
    if (parsed === undefined) {
      return {
        ok: false,
        issue: { env: envName, code: 'invalid_type', message: `${envName} must be an integer` },
      };
    }
    if ((min !== undefined && parsed < min) || (max !== undefined && parsed > max)) {
      return {
        ok: false,
        issue: { env: envName, code: 'out_of_range', message: `${envName} is out of range` },
      };
    }
    return { ok: true, value: parsed };
  }

  if (type === 'number') {
    if (!NUMBER_PATTERN.test(raw)) {
      return {
        ok: false,
        issue: { env: envName, code: 'invalid_type', message: `${envName} must be a number` },
      };
    }
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) {
      return {
        ok: false,
        issue: { env: envName, code: 'invalid_type', message: `${envName} must be a number` },
      };
    }
    const normalized = parsed === 0 ? 0 : parsed;
    if ((min !== undefined && normalized < min) || (max !== undefined && normalized > max)) {
      return {
        ok: false,
        issue: { env: envName, code: 'out_of_range', message: `${envName} is out of range` },
      };
    }
    return { ok: true, value: normalized };
  }

  if (type === 'boolean') {
    if (raw.length <= 5) {
      const lowered = asciiLower(raw);
      if (TRUE_VALUES.has(lowered)) return { ok: true, value: true };
      if (FALSE_VALUES.has(lowered)) return { ok: true, value: false };
    }
    return {
      ok: false,
      issue: { env: envName, code: 'invalid_type', message: `${envName} must be a boolean` },
    };
  }

  // type === 'list'
  const parts = raw.split(',');
  const items: string[] = [];
  for (let i = 0; i < parts.length; i++) {
    const item = trimAsciiSpaceTab(parts[i] ?? '');
    if (item.length > 0) {
      items.push(item);
    }
  }
  if ((min !== undefined && items.length < min) || (max !== undefined && items.length > max)) {
    return {
      ok: false,
      issue: { env: envName, code: 'out_of_range', message: `${envName} is out of range` },
    };
  }
  if (oneOf !== undefined) {
    for (let i = 0; i < items.length; i++) {
      if (!oneOf.includes(items[i] ?? '')) {
        return {
          ok: false,
          issue: {
            env: envName,
            code: 'not_allowed',
            message: `${envName} must be one of: ${oneOf.join(', ')}`,
          },
        };
      }
    }
  }
  return { ok: true, value: items };
}

/**
 * Load, coerce, and validate typed configuration from environment variables
 * optionally layered over `.env` text.
 *
 * All schema fields are evaluated so every problem is reported in a single
 * {@link ConfigError}. The returned object is frozen and contains only the
 * schema keys as own properties.
 *
 * @throws {TypeError} If `schema`, `options`, `dotenv`, `prefix`, `env`, or a field `default` has the wrong type.
 * @throws {RangeError} If a schema key is invalid, a field type is unknown, constraints are misplaced, `min > max`, or `field.env` is empty.
 * @throws {SyntaxError} If `options.dotenv` contains malformed `.env` syntax.
 * @throws {ConfigError} If one or more fields are missing or fail coercion/validation.
 */
export function loadConfig<const S extends Readonly<Record<string, Field>>>(
  schema: S,
  options?: LoadOptions,
): Config<S> {
  if (!isPlainRecord(schema)) {
    throw new TypeError('loadConfig: schema must be an object');
  }
  if (options !== undefined && !isPlainRecord(options)) {
    throw new TypeError('loadConfig: options must be an object');
  }

  let envObj: Readonly<Record<string, string | undefined>>;
  if (options?.env !== undefined) {
    if (!isPlainRecord(options.env)) {
      throw new TypeError('loadConfig: options.env must be an object');
    }
    envObj = options.env as Readonly<Record<string, string | undefined>>;
  } else {
    envObj = typeof process !== 'undefined' && process.env ? process.env : {};
  }

  let dotenvText: string | undefined;
  if (options?.dotenv !== undefined) {
    if (typeof options.dotenv !== 'string') {
      throw new TypeError('loadConfig: options.dotenv must be a string');
    }
    dotenvText = options.dotenv;
  }

  let prefix = '';
  if (options?.prefix !== undefined) {
    if (typeof options.prefix !== 'string') {
      throw new TypeError('loadConfig: options.prefix must be a string');
    }
    prefix = options.prefix;
  }

  const fields: ValidatedField[] = [];
  for (const key of Object.keys(schema)) {
    if (FORBIDDEN_KEYS.has(key) || !KEY_PATTERN.test(key)) {
      throw new RangeError(`loadConfig: invalid schema key "${key}"`);
    }
    fields.push(validateField(key, schema[key], prefix));
  }

  const dotenvMap = dotenvText !== undefined ? parseDotenv(dotenvText) : undefined;

  const result: Record<string, unknown> = {};
  const issues: ConfigIssue[] = [];

  for (const field of fields) {
    let raw: string | undefined;
    if (Object.prototype.hasOwnProperty.call(envObj, field.envName)) {
      const envVal = envObj[field.envName];
      if (envVal !== undefined) {
        if (typeof envVal !== 'string') {
          throw new TypeError(`loadConfig: env["${field.envName}"] must be a string or undefined`);
        }
        raw = envVal;
      } else if (dotenvMap !== undefined && field.envName in dotenvMap) {
        raw = dotenvMap[field.envName];
      }
    } else if (dotenvMap !== undefined && field.envName in dotenvMap) {
      raw = dotenvMap[field.envName];
    }

    if (raw === undefined || (raw === '' && !field.allowEmpty)) {
      if (field.hasDefault) {
        result[field.key] =
          field.type === 'list'
            ? [...(field.defaultValue as readonly string[])]
            : field.defaultValue;
      } else if (field.optional) {
        result[field.key] = undefined;
      } else {
        issues.push({
          env: field.envName,
          code: 'missing',
          message: `${field.envName} is required`,
        });
      }
      continue;
    }

    const outcome = coerceAndCheck(field, raw);
    if (outcome.ok) {
      result[field.key] = outcome.value;
    } else {
      issues.push(outcome.issue);
    }
  }

  if (issues.length > 0) {
    const joined = issues.map((issue) => issue.message).join('; ');
    throw new ConfigError(`loadConfig: invalid configuration: ${joined}`, issues);
  }

  return Object.freeze(result) as Config<S>;
}
