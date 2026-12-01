/**
 * Minimal command-line argument parser with flags and positionals.
 */

/** Options for {@link parseArgs}. Declared names must be canonical (not aliases). */
export interface ArgsOptions {
  /** Names parsed as booleans. */
  boolean?: readonly string[];
  /** Names that take a string value. */
  string?: readonly string[];
  /** Names that take a string value and may repeat. */
  array?: readonly string[];
  /** Alias name to canonical name. */
  alias?: Readonly<Record<string, string>>;
  /** Values for canonical names not seen on the command line. */
  default?: Readonly<Record<string, string | boolean | readonly string[]>>;
  /** When true, undeclared options throw. Default false. */
  strict?: boolean;
  /** When true, the first positional and everything after it are positionals. Default false. */
  stopAtFirstPositional?: boolean;
}

/** Result of {@link parseArgs}. `flags` has a null prototype. */
export interface ParsedArgs {
  flags: Record<string, string | boolean | string[]>;
  positionals: string[];
  rest: string[];
}

/** Thrown for invalid command-line input (unknown option, missing or bad value). */
export class ArgsError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ArgsError';
  }
}

type Kind = 'boolean' | 'string' | 'array';
type FlagValue = string | boolean | string[];

const NAME_RE = /^[A-Za-z0-9][A-Za-z0-9_-]*$/;

function isLetter(ch: string): boolean {
  return (ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z');
}

function isDigit(ch: string): boolean {
  return ch >= '0' && ch <= '9';
}

function isStringArray(value: unknown): value is readonly string[] {
  if (!Array.isArray(value)) return false;
  for (let i = 0; i < value.length; i++) {
    if (typeof value[i] !== 'string') return false;
  }
  return true;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function checkList(value: unknown, label: string): readonly string[] {
  if (value === undefined) return [];
  if (!isStringArray(value)) {
    throw new TypeError(`parseArgs: options.${label} must be an array of strings`);
  }
  return value;
}

function checkFlag(value: unknown, label: string): boolean {
  if (value === undefined) return false;
  if (typeof value !== 'boolean') {
    throw new TypeError(`parseArgs: options.${label} must be a boolean`);
  }
  return value;
}

/**
 * Parses an already-split argument list into flags, positionals and a pass-through tail.
 *
 * @param argv Arguments, for example `process.argv.slice(2)`.
 * @param options Declarations, aliases, defaults and parsing mode.
 * @returns `flags` (null-prototype object), `positionals` and `rest` (everything after `--`).
 * @throws {TypeError} If `argv` is not an array of strings, or an option has the wrong type.
 * @throws {RangeError} If a declared name, alias or default key is invalid, an alias target is
 * itself an alias, or a name is declared in two lists.
 * @throws {ArgsError} For an invalid or unknown option, a missing value or a bad boolean value.
 */
export function parseArgs(argv: readonly string[], options?: ArgsOptions): ParsedArgs {
  if (!isStringArray(argv)) {
    throw new TypeError('parseArgs: argv must be an array of strings');
  }
  if (options !== undefined && !isRecord(options)) {
    throw new TypeError('parseArgs: options must be an object');
  }
  const opts: ArgsOptions = options ?? {};
  const lists: Array<[Kind, readonly string[]]> = [
    ['boolean', checkList(opts.boolean, 'boolean')],
    ['string', checkList(opts.string, 'string')],
    ['array', checkList(opts.array, 'array')],
  ];
  if (opts.alias !== undefined && !isRecord(opts.alias)) {
    throw new TypeError('parseArgs: options.alias must be an object');
  }
  if (opts.default !== undefined && !isRecord(opts.default)) {
    throw new TypeError('parseArgs: options.default must be an object');
  }
  const strict = checkFlag(opts.strict, 'strict');
  const stopAtFirst = checkFlag(opts.stopAtFirstPositional, 'stopAtFirstPositional');

  const aliases = new Map<string, string>();
  const aliasInput = opts.alias ?? {};
  for (const key of Object.keys(aliasInput)) {
    const target: unknown = aliasInput[key];
    if (typeof target !== 'string') {
      throw new TypeError(`parseArgs: alias "${key}" must map to a string`);
    }
    if (!NAME_RE.test(key) || !NAME_RE.test(target)) {
      throw new RangeError(`parseArgs: invalid alias "${key}" -> "${target}"`);
    }
    aliases.set(key, target);
  }
  for (const [key, target] of aliases) {
    if (aliases.has(target)) {
      throw new RangeError(`parseArgs: alias "${key}" targets "${target}", which is an alias`);
    }
  }

  const kinds = new Map<string, Kind>();
  for (const [kind, names] of lists) {
    for (const name of names) {
      if (!NAME_RE.test(name)) {
        throw new RangeError(`parseArgs: invalid option name "${name}"`);
      }
      if (aliases.has(name)) {
        throw new RangeError(`parseArgs: "${name}" is declared but is also an alias`);
      }
      const existing = kinds.get(name);
      if (existing !== undefined && existing !== kind) {
        throw new RangeError(`parseArgs: "${name}" is declared as both ${existing} and ${kind}`);
      }
      kinds.set(name, kind);
    }
  }

  const defaults: Array<[string, FlagValue]> = [];
  const defaultInput = opts.default ?? {};
  for (const key of Object.keys(defaultInput)) {
    if (!NAME_RE.test(key) || aliases.has(key)) {
      throw new RangeError(`parseArgs: invalid default name "${key}"`);
    }
    const value: unknown = defaultInput[key];
    const kind = kinds.get(key);
    let ok: boolean;
    if (kind === 'boolean') ok = typeof value === 'boolean';
    else if (kind === 'string') ok = typeof value === 'string';
    else if (kind === 'array') ok = isStringArray(value);
    else ok = typeof value === 'boolean' || typeof value === 'string' || isStringArray(value);
    if (!ok) {
      throw new TypeError(`parseArgs: default for "${key}" has the wrong type`);
    }
    defaults.push([key, Array.isArray(value) ? [...(value as string[])] : (value as FlagValue)]);
  }

  const flags = Object.create(null) as Record<string, FlagValue>;
  const seen = new Set<string>();
  const positionals: string[] = [];
  let rest: string[] = [];
  const canon = (name: string): string => aliases.get(name) ?? name;

  const store = (name: string, kind: Kind | undefined, value: FlagValue): void => {
    seen.add(name);
    if (kind === 'array') {
      const current = flags[name];
      if (Array.isArray(current)) current.push(value as string);
      else flags[name] = [value as string];
    } else {
      flags[name] = value;
    }
  };

  const n = argv.length;
  let i = 0;
  while (i < n) {
    const arg = argv[i] as string;
    i++;
    if (arg === '--') {
      rest = argv.slice(i);
      break;
    }
    if (arg.startsWith('--')) {
      const eq = arg.indexOf('=', 2);
      const hasEq = eq !== -1;
      const name = hasEq ? arg.slice(2, eq) : arg.slice(2);
      if (!NAME_RE.test(name)) {
        throw new ArgsError(`parseArgs: invalid option "${arg}"`);
      }
      const inline = hasEq ? arg.slice(eq + 1) : '';
      const canonical = canon(name);
      const kind = kinds.get(canonical);
      if (!hasEq && kind === undefined && name.startsWith('no-')) {
        const base = name.slice(3);
        if (NAME_RE.test(base)) {
          const target = canon(base);
          const targetKind = kinds.get(target);
          if (targetKind !== 'string' && targetKind !== 'array') {
            if (strict && targetKind === undefined) {
              throw new ArgsError(`parseArgs: unknown option "--${name}"`);
            }
            store(target, targetKind, false);
            continue;
          }
        }
      }
      if (strict && kind === undefined) {
        throw new ArgsError(`parseArgs: unknown option "--${name}"`);
      }
      if (kind === 'string' || kind === 'array') {
        let value = inline;
        if (!hasEq) {
          if (i >= n) {
            throw new ArgsError(`parseArgs: option "--${name}" requires a value`);
          }
          value = argv[i] as string;
          i++;
        }
        store(canonical, kind, value);
      } else if (!hasEq) {
        store(canonical, kind, true);
      } else if (kind === 'boolean') {
        if (inline !== 'true' && inline !== 'false') {
          throw new ArgsError(
            `parseArgs: invalid value "${inline}" for boolean option "--${name}"`,
          );
        }
        store(canonical, kind, inline === 'true');
      } else {
        store(canonical, kind, inline);
      }
    } else if (arg.length > 1 && arg[0] === '-' && !isDigit(arg[1] as string)) {
      for (let k = 1; k < arg.length; k++) {
        const ch = arg[k] as string;
        if (!isLetter(ch)) {
          throw new ArgsError(`parseArgs: invalid option "${arg}"`);
        }
        const canonical = canon(ch);
        const kind = kinds.get(canonical);
        if (strict && kind === undefined) {
          throw new ArgsError(`parseArgs: unknown option "-${ch}"`);
        }
        if (kind === 'string' || kind === 'array') {
          let value = arg.slice(k + 1);
          if (value.length === 0) {
            if (i >= n) {
              throw new ArgsError(`parseArgs: option "-${ch}" requires a value`);
            }
            value = argv[i] as string;
            i++;
          } else if (value[0] === '=') {
            value = value.slice(1);
          }
          store(canonical, kind, value);
          break;
        }
        store(canonical, kind, true);
      }
    } else {
      positionals.push(arg);
      if (stopAtFirst) {
        while (i < n) {
          positionals.push(argv[i] as string);
          i++;
        }
      }
    }
  }

  for (const [key, value] of defaults) {
    if (!seen.has(key)) flags[key] = value;
  }
  for (const [name, kind] of kinds) {
    if (kind === 'array' && flags[name] === undefined) flags[name] = [];
  }
  return { flags, positionals, rest };
}
