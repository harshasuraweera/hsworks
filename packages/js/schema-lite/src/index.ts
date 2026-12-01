/**
 * Minimal runtime schema validation with readable error paths.
 */

/** A single validation failure with its JSON-like path, error code, and message. */
export interface Issue {
  path: string;
  code: string;
  message: string;
}

/** Result returned by {@link validate}. */
export type Result = { ok: true } | { ok: false; errors: Issue[] };

/** Options controlling {@link validate} and {@link assertValid}. */
export interface ValidateOptions {
  /** Maximum number of issues to collect before stopping. Default `100`. */
  maxErrors?: number;
}

/** Primitive values allowed inside a schema `enum` list. */
export type EnumPrimitive = string | number | boolean | null;

/** Supported schema node type names. */
export type SchemaType =
  | 'any'
  | 'string'
  | 'number'
  | 'integer'
  | 'boolean'
  | 'null'
  | 'array'
  | 'object';

/** Plain-object schema definition. */
export interface Schema {
  type?: SchemaType | (string & {});
  optional?: boolean;
  nullable?: boolean;
  enum?: readonly EnumPrimitive[];
  minLength?: number;
  maxLength?: number;
  min?: number;
  max?: number;
  items?: Schema;
  minItems?: number;
  maxItems?: number;
  properties?: Readonly<Record<string, Schema>>;
  additionalProperties?: boolean;
  anyOf?: readonly Schema[];
}

/** Error thrown by {@link assertValid} when a value fails validation. */
export class ValidationError extends Error {
  readonly errors: Issue[];

  constructor(errors: readonly Issue[]) {
    const copy = errors.slice();
    const first = copy[0];
    const msg = first
      ? `${first.path}: ${first.message}${copy.length > 1 ? ` (and ${copy.length - 1} more)` : ''}`
      : 'validation failed';
    super(msg);
    this.name = 'ValidationError';
    this.errors = copy;
  }
}

const MAX_SCHEMA_DEPTH = 64;
const MAX_VALUE_DEPTH = 128;
const DEFAULT_MAX_ERRORS = 100;

const ASCII_IDENT_RE = /^[A-Za-z_][A-Za-z0-9_]*$/;

const COMMON_KEYS = ['optional', 'nullable', 'enum'] as const;

const ALLOWED_KEYS_BY_TYPE: Readonly<Record<SchemaType, ReadonlySet<string>>> = {
  any: new Set(['type', ...COMMON_KEYS]),
  string: new Set(['type', ...COMMON_KEYS, 'minLength', 'maxLength']),
  number: new Set(['type', ...COMMON_KEYS, 'min', 'max']),
  integer: new Set(['type', ...COMMON_KEYS, 'min', 'max']),
  boolean: new Set(['type', ...COMMON_KEYS]),
  null: new Set(['type', ...COMMON_KEYS]),
  array: new Set(['type', ...COMMON_KEYS, 'items', 'minItems', 'maxItems']),
  object: new Set(['type', ...COMMON_KEYS, 'properties', 'additionalProperties']),
};

const ALLOWED_ANY_OF_KEYS = new Set(['anyOf', ...COMMON_KEYS]);

interface CompiledCommon {
  optional: boolean;
  nullable: boolean;
  enumValues: readonly EnumPrimitive[] | undefined;
}

type CompiledNode =
  | (CompiledCommon & { kind: 'any' | 'boolean' | 'null' })
  | (CompiledCommon & {
      kind: 'string';
      minLength: number | undefined;
      maxLength: number | undefined;
    })
  | (CompiledCommon & {
      kind: 'number' | 'integer';
      min: number | undefined;
      max: number | undefined;
    })
  | (CompiledCommon & {
      kind: 'array';
      items: CompiledNode;
      minItems: number | undefined;
      maxItems: number | undefined;
    })
  | (CompiledCommon & {
      kind: 'object';
      properties: readonly [string, CompiledNode][];
      propertySet: ReadonlySet<string>;
      additionalProperties: boolean;
    })
  | (CompiledCommon & {
      kind: 'anyOf';
      alternatives: readonly CompiledNode[];
    });

const DEFAULT_ANY_NODE: CompiledNode = {
  kind: 'any',
  optional: false,
  nullable: false,
  enumValues: undefined,
};

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false;
  }
  const proto = Object.getPrototypeOf(value) as object | null;
  return proto === null || Object.getPrototypeOf(proto) === null;
}

function compareCodePoints(a: string, b: string): number {
  if (a === b) return 0;
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    const ca = a.codePointAt(i) ?? 0;
    const cb = b.codePointAt(j) ?? 0;
    if (ca !== cb) return ca < cb ? -1 : 1;
    i += ca > 0xffff ? 2 : 1;
    j += cb > 0xffff ? 2 : 1;
  }
  return i < a.length ? 1 : -1;
}

function codePointLength(str: string): number {
  let count = 0;
  for (let i = 0; i < str.length; ) {
    const cp = str.codePointAt(i) ?? 0;
    count++;
    i += cp > 0xffff ? 2 : 1;
  }
  return count;
}

function formatPropPath(base: string, key: string): string {
  if (ASCII_IDENT_RE.test(key)) {
    return `${base}.${key}`;
  }
  const escaped = key.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  return `${base}["${escaped}"]`;
}

function parseNonNegSafeInt(value: unknown, name: string): number {
  if (typeof value !== 'number') {
    throw new TypeError(`schema-lite: ${name} must be a number`);
  }
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new RangeError(`schema-lite: ${name} must be a non-negative integer`);
  }
  return value;
}

function parseFiniteNumber(value: unknown, name: string): number {
  if (typeof value !== 'number') {
    throw new TypeError(`schema-lite: ${name} must be a number`);
  }
  if (!Number.isFinite(value)) {
    throw new RangeError(`schema-lite: ${name} must be a finite number`);
  }
  return value;
}

function parseBoolean(value: unknown, name: string): boolean {
  if (typeof value !== 'boolean') {
    throw new TypeError(`schema-lite: ${name} must be a boolean`);
  }
  return value;
}

function parseEnum(value: unknown): readonly EnumPrimitive[] {
  if (!Array.isArray(value)) {
    throw new TypeError('schema-lite: enum must be an array');
  }
  if (value.length === 0) {
    throw new RangeError('schema-lite: enum must not be empty');
  }
  const out: EnumPrimitive[] = [];
  for (const item of value) {
    if (item === null || typeof item === 'string' || typeof item === 'boolean') {
      out.push(item);
    } else if (typeof item === 'number') {
      if (!Number.isFinite(item)) {
        throw new RangeError('schema-lite: enum numbers must be finite');
      }
      out.push(item);
    } else {
      throw new TypeError('schema-lite: enum values must be string, number, boolean, or null');
    }
  }
  return out;
}

function compileSchema(node: unknown, depth: number): CompiledNode {
  if (!isPlainObject(node)) {
    throw new TypeError('schema-lite: schema must be a plain object');
  }
  if (depth > MAX_SCHEMA_DEPTH) {
    throw new RangeError(
      `schema-lite: schema nesting exceeds maximum depth of ${MAX_SCHEMA_DEPTH}`,
    );
  }

  const own = new Map<string, unknown>(Object.entries(node));
  const rawType = own.get('type');
  const rawAnyOf = own.get('anyOf');
  const hasType = rawType !== undefined;
  const hasAnyOf = rawAnyOf !== undefined;

  if (hasType && hasAnyOf) {
    throw new RangeError('schema-lite: schema node cannot have both "type" and "anyOf"');
  }
  if (!hasType && !hasAnyOf) {
    throw new RangeError('schema-lite: schema node must specify "type" or "anyOf"');
  }

  let allowedKeys: ReadonlySet<string>;
  let kind: SchemaType | 'anyOf';
  if (hasType) {
    if (typeof rawType !== 'string') {
      throw new TypeError('schema-lite: type must be a string');
    }
    if (!Object.prototype.hasOwnProperty.call(ALLOWED_KEYS_BY_TYPE, rawType)) {
      throw new RangeError(`schema-lite: unknown schema type "${rawType}"`);
    }
    kind = rawType as SchemaType;
    allowedKeys = ALLOWED_KEYS_BY_TYPE[kind];
  } else {
    kind = 'anyOf';
    allowedKeys = ALLOWED_ANY_OF_KEYS;
  }

  for (const key of own.keys()) {
    if (!allowedKeys.has(key)) {
      throw new RangeError(`schema-lite: unknown or misplaced keyword "${key}"`);
    }
  }

  const rawOptional = own.get('optional');
  const optional = rawOptional !== undefined ? parseBoolean(rawOptional, 'optional') : false;

  const rawNullable = own.get('nullable');
  const nullable = rawNullable !== undefined ? parseBoolean(rawNullable, 'nullable') : false;

  const rawEnum = own.get('enum');
  const enumValues = rawEnum !== undefined ? parseEnum(rawEnum) : undefined;

  if (kind === 'any' || kind === 'boolean' || kind === 'null') {
    return { kind, optional, nullable, enumValues };
  }

  if (kind === 'string') {
    const rawMin = own.get('minLength');
    const rawMax = own.get('maxLength');
    return {
      kind,
      optional,
      nullable,
      enumValues,
      minLength: rawMin !== undefined ? parseNonNegSafeInt(rawMin, 'minLength') : undefined,
      maxLength: rawMax !== undefined ? parseNonNegSafeInt(rawMax, 'maxLength') : undefined,
    };
  }

  if (kind === 'number' || kind === 'integer') {
    const rawMin = own.get('min');
    const rawMax = own.get('max');
    return {
      kind,
      optional,
      nullable,
      enumValues,
      min: rawMin !== undefined ? parseFiniteNumber(rawMin, 'min') : undefined,
      max: rawMax !== undefined ? parseFiniteNumber(rawMax, 'max') : undefined,
    };
  }

  if (kind === 'array') {
    const rawItems = own.get('items');
    const rawMin = own.get('minItems');
    const rawMax = own.get('maxItems');
    return {
      kind,
      optional,
      nullable,
      enumValues,
      items: rawItems !== undefined ? compileSchema(rawItems, depth + 1) : DEFAULT_ANY_NODE,
      minItems: rawMin !== undefined ? parseNonNegSafeInt(rawMin, 'minItems') : undefined,
      maxItems: rawMax !== undefined ? parseNonNegSafeInt(rawMax, 'maxItems') : undefined,
    };
  }

  if (kind === 'object') {
    const rawProps = own.get('properties');
    const rawAdditional = own.get('additionalProperties');
    const properties: [string, CompiledNode][] = [];
    const propertySet = new Set<string>();
    if (rawProps !== undefined) {
      if (!isPlainObject(rawProps)) {
        throw new TypeError('schema-lite: properties must be a plain object');
      }
      for (const [propName, propSchema] of Object.entries(rawProps)) {
        propertySet.add(propName);
        properties.push([propName, compileSchema(propSchema, depth + 1)]);
      }
      properties.sort((a, b) => compareCodePoints(a[0], b[0]));
    }
    const additionalProperties =
      rawAdditional !== undefined ? parseBoolean(rawAdditional, 'additionalProperties') : true;
    return {
      kind,
      optional,
      nullable,
      enumValues,
      properties,
      propertySet,
      additionalProperties,
    };
  }

  if (!Array.isArray(rawAnyOf)) {
    throw new TypeError('schema-lite: anyOf must be an array');
  }
  if (rawAnyOf.length === 0) {
    throw new RangeError('schema-lite: anyOf must not be empty');
  }
  const alternatives = rawAnyOf.map((alt) => compileSchema(alt, depth + 1));
  return { kind: 'anyOf', optional, nullable, enumValues, alternatives };
}

function parseOptions(options: ValidateOptions | undefined): number {
  if (options === undefined) {
    return DEFAULT_MAX_ERRORS;
  }
  if (!isPlainObject(options)) {
    throw new TypeError('schema-lite: options must be a plain object');
  }
  const rawMax = Object.prototype.propertyIsEnumerable.call(options, 'maxErrors')
    ? options.maxErrors
    : undefined;
  if (rawMax === undefined) {
    return DEFAULT_MAX_ERRORS;
  }
  if (typeof rawMax !== 'number') {
    throw new TypeError('schema-lite: maxErrors must be a number');
  }
  if (!Number.isSafeInteger(rawMax) || rawMax < 1) {
    throw new RangeError('schema-lite: maxErrors must be a positive integer');
  }
  return rawMax;
}

function valueTypeName(value: unknown): string {
  if (value === null) return 'null';
  const t = typeof value;
  if (t === 'boolean') return 'boolean';
  if (t === 'number') return Number.isFinite(value) ? 'number' : 'unsupported';
  if (t === 'string') return 'string';
  if (Array.isArray(value)) return 'array';
  if (isPlainObject(value)) return 'object';
  return 'unsupported';
}

function matchesEnum(value: unknown, allowed: readonly EnumPrimitive[]): boolean {
  if (value === null) {
    return allowed.includes(null);
  }
  const t = typeof value;
  if (t === 'string' || t === 'boolean') {
    return allowed.includes(value as EnumPrimitive);
  }
  if (t === 'number' && Number.isFinite(value)) {
    return allowed.includes(value as number);
  }
  return false;
}

function validateNode(
  node: CompiledNode,
  value: unknown,
  path: string,
  depth: number,
  errors: Issue[],
  maxErrors: number,
): void {
  if (errors.length >= maxErrors) return;

  if (depth > MAX_VALUE_DEPTH) {
    errors.push({ path, code: 'depth', message: 'value is nested too deeply' });
    return;
  }

  if (value === null && node.nullable) {
    return;
  }

  if (node.kind !== 'anyOf' && node.kind !== 'any') {
    const actual = valueTypeName(value);
    const typeMatch =
      node.kind === 'integer'
        ? actual === 'number' && Number.isInteger(value)
        : actual === node.kind;
    if (!typeMatch) {
      errors.push({ path, code: 'type', message: `expected ${node.kind}, got ${actual}` });
      return;
    }
  }

  if (node.enumValues !== undefined && !matchesEnum(value, node.enumValues)) {
    errors.push({ path, code: 'enum', message: 'value is not one of the allowed values' });
    if (errors.length >= maxErrors) return;
  }

  switch (node.kind) {
    case 'any':
    case 'boolean':
    case 'null':
      return;

    case 'string': {
      const len = codePointLength(value as string);
      if (node.minLength !== undefined && len < node.minLength) {
        errors.push({ path, code: 'minLength', message: 'string is too short' });
        if (errors.length >= maxErrors) return;
      }
      if (node.maxLength !== undefined && len > node.maxLength) {
        errors.push({ path, code: 'maxLength', message: 'string is too long' });
      }
      return;
    }

    case 'number':
    case 'integer': {
      const num = value as number;
      if (node.min !== undefined && num < node.min) {
        errors.push({ path, code: 'min', message: 'number is below the minimum' });
        if (errors.length >= maxErrors) return;
      }
      if (node.max !== undefined && num > node.max) {
        errors.push({ path, code: 'max', message: 'number is above the maximum' });
      }
      return;
    }

    case 'array': {
      const arr = value as unknown[];
      if (node.minItems !== undefined && arr.length < node.minItems) {
        errors.push({ path, code: 'minItems', message: 'array has too few items' });
        if (errors.length >= maxErrors) return;
      }
      if (node.maxItems !== undefined && arr.length > node.maxItems) {
        errors.push({ path, code: 'maxItems', message: 'array has too many items' });
        if (errors.length >= maxErrors) return;
      }
      for (let i = 0; i < arr.length; i++) {
        if (errors.length >= maxErrors) return;
        validateNode(node.items, arr[i], `${path}[${i}]`, depth + 1, errors, maxErrors);
      }
      return;
    }

    case 'object': {
      const obj = value as Record<string, unknown>;
      const ownEntries = new Map<string, unknown>(Object.entries(obj));

      for (const [propName, propNode] of node.properties) {
        if (errors.length >= maxErrors) return;
        const childPath = formatPropPath(path, propName);
        const hasOwn = ownEntries.has(propName);
        const propValue = hasOwn ? ownEntries.get(propName) : undefined;
        if (!hasOwn || propValue === undefined) {
          if (!propNode.optional) {
            errors.push({
              path: childPath,
              code: 'required',
              message: 'required property is missing',
            });
          }
          continue;
        }
        validateNode(propNode, propValue, childPath, depth + 1, errors, maxErrors);
      }

      if (!node.additionalProperties) {
        const extraKeys: string[] = [];
        for (const key of ownEntries.keys()) {
          if (!node.propertySet.has(key)) {
            extraKeys.push(key);
          }
        }
        extraKeys.sort(compareCodePoints);
        for (const extraKey of extraKeys) {
          if (errors.length >= maxErrors) return;
          errors.push({
            path: formatPropPath(path, extraKey),
            code: 'additional',
            message: 'unexpected property',
          });
        }
      }
      return;
    }

    case 'anyOf': {
      for (const alt of node.alternatives) {
        const probe: Issue[] = [];
        validateNode(alt, value, path, depth, probe, 1);
        if (probe.length === 0) {
          return;
        }
      }
      errors.push({ path, code: 'anyOf', message: 'value matches none of the alternatives' });
    }
  }
}

/**
 * Validate `value` against `schema` and collect up to `maxErrors` issues.
 *
 * @throws {TypeError} If `schema` or `options` is not a plain object, or a schema keyword / `maxErrors` has the wrong type.
 * @throws {RangeError} If `schema` is structurally invalid or `maxErrors` is not a positive safe integer.
 */
export function validate(schema: Schema, value: unknown, options?: ValidateOptions): Result {
  const maxErrors = parseOptions(options);
  const compiled = compileSchema(schema, 0);
  const errors: Issue[] = [];
  validateNode(compiled, value, '$', 0, errors, maxErrors);
  return errors.length === 0 ? { ok: true } : { ok: false, errors };
}

/**
 * Return `true` if `value` satisfies `schema`, `false` otherwise.
 *
 * @throws {TypeError} If `schema` is not a plain object or a schema keyword has the wrong type.
 * @throws {RangeError} If `schema` is structurally invalid.
 */
export function isValid(schema: Schema, value: unknown): boolean {
  return validate(schema, value, { maxErrors: 1 }).ok;
}

/**
 * Validate `value` against `schema` and throw {@link ValidationError} if invalid.
 *
 * @throws {TypeError} If `schema` or `options` is not a plain object, or a schema keyword / `maxErrors` has the wrong type.
 * @throws {RangeError} If `schema` is structurally invalid or `maxErrors` is not a positive safe integer.
 * @throws {ValidationError} If `value` fails validation.
 */
export function assertValid(schema: Schema, value: unknown, options?: ValidateOptions): void {
  const result = validate(schema, value, options);
  if (!result.ok) {
    throw new ValidationError(result.errors);
  }
}
