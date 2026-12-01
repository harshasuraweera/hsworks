/**
 * Leveled, structured logger with JSON and pretty output.
 */

/** Supported log severity levels, ordered from least to most severe. */
export type Level = 'trace' | 'debug' | 'info' | 'warn' | 'error' | 'fatal';

/** Configuration options for {@link createLogger}. */
export interface LoggerOptions {
  /** Minimum severity level to emit, or `'silent'` to suppress all output. Defaults to `'info'`. */
  level?: Level | 'silent';
  /** Output line format. Defaults to `'json'`. */
  format?: 'json' | 'pretty';
  /** Optional logger name included in every emitted line. */
  name?: string;
  /** Base fields attached to every log entry. */
  fields?: Readonly<Record<string, unknown>>;
  /** Top-level field keys whose values are masked as `"[REDACTED]"`. */
  redact?: readonly string[];
  /** Clock returning epoch milliseconds. Defaults to `Date.now`. */
  clock?: () => number;
  /** Output sink invoked once per emitted line without a trailing newline. */
  write?: (line: string) => void;
}

/** Immutable leveled, structured logger instance. */
export interface Logger {
  /** Emit a log entry at `'trace'` level. */
  trace(msg: string, fields?: Readonly<Record<string, unknown>>): void;
  /** Emit a log entry at `'debug'` level. */
  debug(msg: string, fields?: Readonly<Record<string, unknown>>): void;
  /** Emit a log entry at `'info'` level. */
  info(msg: string, fields?: Readonly<Record<string, unknown>>): void;
  /** Emit a log entry at `'warn'` level. */
  warn(msg: string, fields?: Readonly<Record<string, unknown>>): void;
  /** Emit a log entry at `'error'` level. */
  error(msg: string, fields?: Readonly<Record<string, unknown>>): void;
  /** Emit a log entry at `'fatal'` level. */
  fatal(msg: string, fields?: Readonly<Record<string, unknown>>): void;
  /** Create a child logger inheriting all options with merged base fields. */
  child(fields: Readonly<Record<string, unknown>>): Logger;
  /** Return whether entries at `level` will be emitted by this logger. */
  isLevelEnabled(level: Level): boolean;
}

const LEVEL_NUMBERS = new Map<string, number>([
  ['trace', 10],
  ['debug', 20],
  ['info', 30],
  ['warn', 40],
  ['error', 50],
  ['fatal', 60],
  ['silent', 70],
]);

const LOG_LEVELS = new Set<string>(['trace', 'debug', 'info', 'warn', 'error', 'fatal']);

const PRETTY_LEVELS: Record<Level, string> = {
  trace: 'TRACE',
  debug: 'DEBUG',
  info: 'INFO ',
  warn: 'WARN ',
  error: 'ERROR',
  fatal: 'FATAL',
};

const RESERVED_KEYS = new Set(['time', 'level', 'name', 'msg']);
const MAX_TIMESTAMP_MS = 253402300799999;
const MAX_DEPTH = 8;

function describeType(value: unknown): string {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  return typeof value;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false;
  }
  const proto: unknown = Object.getPrototypeOf(value);
  return proto === null || Object.getPrototypeOf(proto) === null;
}

function isOmittedPropertyValue(value: unknown): boolean {
  const t = typeof value;
  return t === 'undefined' || t === 'function' || t === 'symbol';
}

function defaultWrite(line: string): void {
  if (typeof process !== 'undefined' && process.stdout && typeof process.stdout.write === 'function') {
    process.stdout.write(`${line}\n`);
  } else {
    console.log(line);
  }
}

function cloneFieldValue(value: unknown, depth: number): unknown {
  if (
    value === null ||
    typeof value === 'boolean' ||
    typeof value === 'number' ||
    typeof value === 'string' ||
    typeof value === 'bigint'
  ) {
    return value;
  }
  if (isOmittedPropertyValue(value)) {
    return null;
  }
  if (depth > MAX_DEPTH) {
    return '[MaxDepth]';
  }
  if (value instanceof Error) {
    return value;
  }
  if (Array.isArray(value)) {
    const out: unknown[] = [];
    for (let i = 0; i < value.length; i++) {
      out.push(cloneFieldValue(value[i], depth + 1));
    }
    return out;
  }
  if (isPlainObject(value)) {
    // Store cloned plain objects as Map entries or null-prototype object?
    // Keeping a null-prototype object preserves key order and avoids prototype pollution.
    const out: Record<string, unknown> = Object.create(null) as Record<string, unknown>;
    for (const key of Object.keys(value)) {
      const prop = value[key];
      if (isOmittedPropertyValue(prop)) {
        continue;
      }
      Object.defineProperty(out, key, {
        value: cloneFieldValue(prop, depth + 1),
        enumerable: true,
        writable: true,
        configurable: true,
      });
    }
    return out;
  }
  return value;
}

function mergeFields(
  target: Map<string, unknown>,
  source: Readonly<Record<string, unknown>>,
  redact: ReadonlySet<string>,
  snapshotValues: boolean,
): void {
  for (const key of Object.keys(source)) {
    if (RESERVED_KEYS.has(key)) {
      continue;
    }
    const val = source[key];
    if (isOmittedPropertyValue(val)) {
      continue;
    }
    if (redact.has(key)) {
      target.set(key, '[REDACTED]');
    } else if (snapshotValues) {
      target.set(key, cloneFieldValue(val, 1));
    } else {
      target.set(key, val);
    }
  }
}

function encodeError(err: Error): string {
  const errName =
    typeof err.name === 'string' && err.name !== 'Error'
      ? err.name
      : err.constructor && typeof err.constructor.name === 'string' && err.constructor.name
        ? err.constructor.name
        : 'Error';
  const errMsg =
    typeof err.message === 'string'
      ? err.message
      : err.message === undefined
        ? ''
        : String(err.message);
  return `{"name":${JSON.stringify(errName)},"message":${JSON.stringify(errMsg)}}`;
}

function encodeJsonValue(value: unknown, depth: number): string {
  if (value === null) return 'null';
  const t = typeof value;
  if (t === 'boolean') return value ? 'true' : 'false';
  if (t === 'number') {
    const num = value as number;
    if (!Number.isFinite(num)) return 'null';
    return num === 0 ? '0' : String(num);
  }
  if (t === 'string') return JSON.stringify(value);
  if (t === 'undefined' || t === 'function' || t === 'symbol') return 'null';
  if (t === 'bigint') return JSON.stringify(String(value));

  if (depth > MAX_DEPTH) return '"[MaxDepth]"';

  if (value instanceof Error) {
    return encodeError(value);
  }
  if (Array.isArray(value)) {
    const items: string[] = [];
    for (let i = 0; i < value.length; i++) {
      items.push(encodeJsonValue(value[i], depth + 1));
    }
    return `[${items.join(',')}]`;
  }
  if (isPlainObject(value)) {
    const entries: string[] = [];
    for (const key of Object.keys(value)) {
      const prop = value[key];
      if (isOmittedPropertyValue(prop)) {
        continue;
      }
      entries.push(`${JSON.stringify(key)}:${encodeJsonValue(prop, depth + 1)}`);
    }
    return `{${entries.join(',')}}`;
  }
  return JSON.stringify(String(value));
}

function trimTrailingSpaces(line: string): string {
  let end = line.length;
  while (end > 0 && line.charCodeAt(end - 1) === 32) {
    end--;
  }
  return end === line.length ? line : line.slice(0, end);
}

interface LoggerConfig {
  readonly threshold: number;
  readonly format: 'json' | 'pretty';
  readonly name: string | undefined;
  readonly baseFields: ReadonlyMap<string, unknown>;
  readonly redact: ReadonlySet<string>;
  readonly clock: () => number;
  readonly write: (line: string) => void;
}

function buildLogger(config: LoggerConfig): Logger {
  const { threshold, format, name, baseFields, redact, clock, write } = config;

  function emit(level: Level, msg: string, fields?: Readonly<Record<string, unknown>>): void {
    if (typeof msg !== 'string') {
      throw new TypeError(`msg must be a string, got ${describeType(msg)}`);
    }
    if (fields !== undefined && !isPlainObject(fields)) {
      throw new TypeError(`fields must be a plain object, got ${describeType(fields)}`);
    }

    const levelNum = LEVEL_NUMBERS.get(level) ?? 0;
    if (levelNum < threshold) {
      return;
    }

    const rawTime = clock();
    if (typeof rawTime !== 'number' || !Number.isFinite(rawTime)) {
      throw new TypeError(`clock must return a finite number, got ${describeType(rawTime)}`);
    }
    const floored = Math.floor(rawTime);
    const ms = floored === 0 ? 0 : floored;
    if (ms < 0 || ms > MAX_TIMESTAMP_MS) {
      throw new RangeError(
        `clock timestamp ${ms} is out of range [0, ${MAX_TIMESTAMP_MS}]`,
      );
    }

    const iso = new Date(ms).toISOString();

    let merged: Map<string, unknown> | ReadonlyMap<string, unknown>;
    if (fields !== undefined) {
      const copy = new Map<string, unknown>(baseFields);
      mergeFields(copy, fields, redact, false);
      merged = copy;
    } else {
      merged = baseFields;
    }

    let line: string;
    if (format === 'json') {
      const parts: string[] = [
        `"time":${JSON.stringify(iso)}`,
        `"level":${JSON.stringify(level)}`,
      ];
      if (name !== undefined) {
        parts.push(`"name":${JSON.stringify(name)}`);
      }
      parts.push(`"msg":${JSON.stringify(msg)}`);
      for (const [key, val] of merged) {
        const encoded = redact.has(key) ? '"[REDACTED]"' : encodeJsonValue(val, 1);
        parts.push(`${JSON.stringify(key)}:${encoded}`);
      }
      line = `{${parts.join(',')}}`;
    } else {
      const timePart = iso.slice(11, 23);
      const levelPart = PRETTY_LEVELS[level];
      const namePart = name !== undefined ? `[${name}] ` : '';
      const parts: string[] = [`${timePart} ${levelPart} ${namePart}${msg}`];
      for (const [key, val] of merged) {
        const encoded = redact.has(key) ? '"[REDACTED]"' : encodeJsonValue(val, 1);
        parts.push(` ${key}=${encoded}`);
      }
      line = trimTrailingSpaces(parts.join(''));
    }

    write(line);
  }

  return Object.freeze({
    trace(msg: string, fields?: Readonly<Record<string, unknown>>): void {
      emit('trace', msg, fields);
    },
    debug(msg: string, fields?: Readonly<Record<string, unknown>>): void {
      emit('debug', msg, fields);
    },
    info(msg: string, fields?: Readonly<Record<string, unknown>>): void {
      emit('info', msg, fields);
    },
    warn(msg: string, fields?: Readonly<Record<string, unknown>>): void {
      emit('warn', msg, fields);
    },
    error(msg: string, fields?: Readonly<Record<string, unknown>>): void {
      emit('error', msg, fields);
    },
    fatal(msg: string, fields?: Readonly<Record<string, unknown>>): void {
      emit('fatal', msg, fields);
    },
    child(fields: Readonly<Record<string, unknown>>): Logger {
      if (!isPlainObject(fields)) {
        throw new TypeError(`fields must be a plain object, got ${describeType(fields)}`);
      }
      const nextFields = new Map<string, unknown>(baseFields);
      mergeFields(nextFields, fields, redact, true);
      return buildLogger({
        threshold,
        format,
        name,
        baseFields: nextFields,
        redact,
        clock,
        write,
      });
    },
    isLevelEnabled(level: Level): boolean {
      if (typeof level !== 'string') {
        throw new TypeError(`level must be a string, got ${describeType(level)}`);
      }
      if (!LOG_LEVELS.has(level)) {
        throw new RangeError(`unknown log level: ${JSON.stringify(level)}`);
      }
      return (LEVEL_NUMBERS.get(level) ?? 0) >= threshold;
    },
  });
}

/**
 * Create a leveled, structured logger.
 *
 * @param options Optional logger configuration.
 * @returns An immutable {@link Logger} instance.
 * @throws {TypeError} If `options` or any option has an invalid type.
 * @throws {RangeError} If `level` or `format` is not a recognized value.
 */
export function createLogger(options?: LoggerOptions): Logger {
  if (options !== undefined && !isPlainObject(options)) {
    throw new TypeError(`options must be a plain object, got ${describeType(options)}`);
  }
  const opts: LoggerOptions = (options ?? {}) as LoggerOptions;

  const levelOpt = opts.level;
  let threshold = 30;
  if (levelOpt !== undefined) {
    if (typeof levelOpt !== 'string') {
      throw new TypeError(`level must be a string, got ${describeType(levelOpt)}`);
    }
    const found = LEVEL_NUMBERS.get(levelOpt);
    if (found === undefined) {
      throw new RangeError(`unknown log level: ${JSON.stringify(levelOpt)}`);
    }
    threshold = found;
  }

  const formatOpt = opts.format;
  let format: 'json' | 'pretty' = 'json';
  if (formatOpt !== undefined) {
    if (typeof formatOpt !== 'string') {
      throw new TypeError(`format must be a string, got ${describeType(formatOpt)}`);
    }
    if (formatOpt !== 'json' && formatOpt !== 'pretty') {
      throw new RangeError(`unknown format: ${JSON.stringify(formatOpt)}`);
    }
    format = formatOpt;
  }

  const nameOpt = opts.name;
  if (nameOpt !== undefined && typeof nameOpt !== 'string') {
    throw new TypeError(`name must be a string, got ${describeType(nameOpt)}`);
  }

  const redactOpt = opts.redact;
  const redactSet = new Set<string>();
  if (redactOpt !== undefined) {
    if (!Array.isArray(redactOpt)) {
      throw new TypeError(`redact must be an array of strings, got ${describeType(redactOpt)}`);
    }
    for (let i = 0; i < redactOpt.length; i++) {
      const entry: unknown = redactOpt[i];
      if (typeof entry !== 'string') {
        throw new TypeError(`redact entry at index ${i} must be a string, got ${describeType(entry)}`);
      }
      redactSet.add(entry);
    }
  }

  const clockOpt = opts.clock;
  if (clockOpt !== undefined && typeof clockOpt !== 'function') {
    throw new TypeError(`clock must be a function, got ${describeType(clockOpt)}`);
  }

  const writeOpt = opts.write;
  if (writeOpt !== undefined && typeof writeOpt !== 'function') {
    throw new TypeError(`write must be a function, got ${describeType(writeOpt)}`);
  }

  const fieldsOpt = opts.fields;
  if (fieldsOpt !== undefined && !isPlainObject(fieldsOpt)) {
    throw new TypeError(`fields must be a plain object, got ${describeType(fieldsOpt)}`);
  }

  const baseFields = new Map<string, unknown>();
  if (fieldsOpt !== undefined) {
    mergeFields(baseFields, fieldsOpt, redactSet, true);
  }

  return buildLogger({
    threshold,
    format,
    name: nameOpt,
    baseFields,
    redact: redactSet,
    clock: clockOpt ?? Date.now,
    write: writeOpt ?? defaultWrite,
  });
}
