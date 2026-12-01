/** A single path segment: a property name or an integer array index. */
export type PathKey = string | number;

/** A path: a string such as `a.b[0]["c.d"]` or an array of keys. */
export type Path = string | readonly PathKey[];

const BLOCKED = new Set(['__proto__', 'constructor', 'prototype']);
const MAX_INDEX = 1000000;
const MISSING: unique symbol = Symbol('missing');
const DIGITS = /^(0|[1-9][0-9]{0,14})$/;

type Container = Record<string, unknown> | unknown[];

function isContainer(value: unknown): value is Container {
  return typeof value === 'object' && value !== null;
}

function hasOwn(obj: object, key: PropertyKey): boolean {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

function readBracket(s: string, start: number, out: PathKey[]): number {
  let i = start + 1;
  if (i >= s.length) throw new SyntaxError('Unclosed bracket in path');
  const q = s[i];
  if (q === '"' || q === "'") {
    i++;
    let val = '';
    for (;;) {
      if (i >= s.length) throw new SyntaxError('Unterminated quoted key in path');
      const c = s[i];
      if (c === '\\') {
        if (i + 1 >= s.length) throw new SyntaxError('Unterminated quoted key in path');
        val += s[i + 1];
        i += 2;
      } else if (c === q) {
        i++;
        break;
      } else {
        val += c;
        i++;
      }
    }
    if (s[i] !== ']') throw new SyntaxError('Expected "]" after quoted key in path');
    out.push(val);
    return i + 1;
  }
  const end = s.indexOf(']', i);
  if (end === -1) throw new SyntaxError('Unclosed bracket in path');
  const raw = s.slice(i, end);
  if (!/^-?[0-9]+$/.test(raw)) {
    throw new SyntaxError(`Invalid bracket content "${raw}": use an integer or a quoted key`);
  }
  const num = Number(raw);
  if (!Number.isSafeInteger(num)) throw new SyntaxError(`Index out of range: ${raw}`);
  out.push(num + 0);
  return end + 1;
}

function parseString(s: string): PathKey[] {
  const out: PathKey[] = [];
  const n = s.length;
  let i = 0;
  for (;;) {
    if (i < n && s[i] === '[') {
      i = readBracket(s, i, out);
    } else {
      let j = i;
      while (j < n && s[j] !== '.' && s[j] !== '[') {
        if (s[j] === ']') throw new SyntaxError('Unexpected "]" in path');
        j++;
      }
      out.push(s.slice(i, j));
      i = j;
    }
    if (i >= n) break;
    if (s[i] === '.') i++;
    else if (s[i] !== '[') throw new SyntaxError(`Unexpected "${s[i]}" after bracket in path`);
  }
  return out;
}

/**
 * Parse a path into a list of keys.
 *
 * Strings use dots and brackets: `a.b[0].c`, `a["key.with.dots"]`, `list[-1]`.
 * Bracketed integers become numbers; everything else is a string. Inside quotes a
 * backslash escapes the next character. The empty string is the single key `""`.
 * Arrays are validated and returned as a copy; the empty array is the root.
 *
 * @throws {SyntaxError} on a malformed path string.
 * @throws {TypeError} if `path` is not a string or an array of strings and integers.
 */
export function parsePath(path: Path): PathKey[] {
  if (typeof path === 'string') return parseString(path);
  const p: unknown = path;
  if (!Array.isArray(p)) throw new TypeError('path must be a string or an array of keys');
  for (const k of p) {
    if (typeof k !== 'string' && !(typeof k === 'number' && Number.isSafeInteger(k))) {
      throw new TypeError('path keys must be strings or integers');
    }
  }
  return (p as PathKey[]).slice();
}

function toIndex(key: PathKey, length: number): number | undefined {
  if (typeof key === 'number') return key < 0 ? key + length : key;
  return DIGITS.test(key) ? Number(key) : undefined;
}

function isIndexKey(key: PathKey): boolean {
  return typeof key === 'number' ? key >= 0 : DIGITS.test(key);
}

function lookup(node: unknown, key: PathKey): unknown {
  if (typeof key === 'string' && BLOCKED.has(key)) return MISSING;
  if (Array.isArray(node)) {
    const idx = toIndex(key, node.length);
    if (idx === undefined || idx < 0 || idx >= node.length || !hasOwn(node, idx)) return MISSING;
    return node[idx];
  }
  if (isContainer(node)) {
    const k = String(key);
    return hasOwn(node, k) ? (node as Record<string, unknown>)[k] : MISSING;
  }
  return MISSING;
}

function walk(obj: unknown, keys: PathKey[]): unknown {
  let node = obj;
  for (const key of keys) {
    node = lookup(node, key);
    if (node === MISSING) return MISSING;
  }
  return node;
}

function assertSafe(keys: PathKey[]): void {
  for (const key of keys) {
    if (typeof key === 'string' && BLOCKED.has(key)) {
      throw new TypeError(`Refusing to use unsafe path segment "${key}"`);
    }
  }
}

/**
 * Read the value at `path`. Missing intermediates never throw.
 *
 * Only own properties are read. The segments `__proto__`, `constructor` and
 * `prototype` are always treated as missing. Returns `defaultValue` when the
 * path is missing or the value is `undefined`.
 *
 * @throws {SyntaxError} on a malformed path string.
 * @throws {TypeError} on an invalid path type.
 */
export function get(obj: unknown, path: Path, defaultValue?: unknown): unknown {
  const value = walk(obj, parsePath(path));
  return value === MISSING || value === undefined ? defaultValue : value;
}

/**
 * Return `true` if `path` exists (own property or array index in range).
 * The empty array path always exists. Never throws for missing intermediates.
 *
 * @throws {SyntaxError} on a malformed path string.
 * @throws {TypeError} on an invalid path type.
 */
export function has(obj: unknown, path: Path): boolean {
  return walk(obj, parsePath(path)) !== MISSING;
}

function assign(node: Container, key: PathKey, value: unknown): void {
  if (Array.isArray(node)) {
    const idx = toIndex(key, node.length);
    if (idx === undefined) throw new TypeError(`Cannot use key "${String(key)}" on an array`);
    if (idx < 0) throw new RangeError(`Array index ${String(key)} is out of range`);
    if (idx > MAX_INDEX) throw new RangeError(`Array index ${String(key)} exceeds ${MAX_INDEX}`);
    while (node.length < idx) node.push(null);
    node[idx] = value;
  } else {
    node[String(key)] = value;
  }
}

/**
 * Set `value` at `path`, mutating `obj` in place, and return `obj`.
 *
 * Missing intermediates are created: an array when the next key is a
 * non-negative integer, otherwise an object. Non-object intermediates are
 * replaced. Writing past the end of an array pads it with `null`.
 *
 * @throws {TypeError} if `obj` is not an object or array, the path contains
 * `__proto__`, `constructor` or `prototype`, or a non-index key is used on an array.
 * @throws {RangeError} if the path is empty, an index written into an array exceeds 1000000, or a
 * negative index is out of range.
 * @throws {SyntaxError} on a malformed path string.
 */
export function set<T>(obj: T, path: Path, value: unknown): T {
  if (!isContainer(obj)) throw new TypeError('obj must be an object or array');
  const keys = parsePath(path);
  if (keys.length === 0) throw new RangeError('Cannot set the root: path must not be empty');
  assertSafe(keys);
  const last = keys[keys.length - 1] as PathKey;
  let node: Container = obj;
  for (let i = 0; i < keys.length - 1; i++) {
    const key = keys[i] as PathKey;
    const child = lookup(node, key);
    if (isContainer(child)) {
      node = child;
      continue;
    }
    // Build the missing chain detached so a failure leaves obj untouched.
    const top: Container = isIndexKey(keys[i + 1] as PathKey) ? [] : {};
    let cur = top;
    for (let j = i + 1; j < keys.length - 1; j++) {
      const next: Container = isIndexKey(keys[j + 1] as PathKey) ? [] : {};
      assign(cur, keys[j] as PathKey, next);
      cur = next;
    }
    assign(cur, last, value);
    assign(node, key, top);
    return obj;
  }
  assign(node, last, value);
  return obj;
}

/**
 * Remove the value at `path`. Returns `true` if something was removed.
 * Removing an array element shifts the following elements down. The empty
 * array path returns `false`.
 *
 * @throws {TypeError} if the path contains `__proto__`, `constructor` or `prototype`.
 * @throws {SyntaxError} on a malformed path string.
 */
export function unset(obj: unknown, path: Path): boolean {
  const keys = parsePath(path);
  assertSafe(keys);
  if (keys.length === 0) return false;
  const parent = walk(obj, keys.slice(0, -1));
  if (parent === MISSING || !isContainer(parent)) return false;
  const key = keys[keys.length - 1] as PathKey;
  if (Array.isArray(parent)) {
    if (lookup(parent, key) === MISSING) return false;
    const idx = toIndex(key, parent.length) as number;
    parent.splice(idx, 1);
    return true;
  }
  const k = String(key);
  if (!hasOwn(parent, k)) return false;
  delete (parent as Record<string, unknown>)[k];
  return true;
}
