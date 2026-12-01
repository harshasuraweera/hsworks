/**
 * Flatten nested objects to dotted keys and back.
 *
 * Escaping rules (the round-trip guarantee): in every key, a backslash, a `[` and the
 * first character of the delimiter are prefixed with a backslash. `unflatten` reverses this.
 */

/** How `flatten` treats arrays. */
export type FlattenArrays = 'index' | 'bracket' | 'keep';
/** How `unflatten` treats numeric segments. */
export type UnflattenArrays = 'auto' | 'never';

/** Options for {@link flatten}. */
export interface FlattenOptions {
  /** Key separator. Non-empty, must not contain `\`, `[`, `]` or ASCII digits. Default `'.'`. */
  delimiter?: string;
  /** Maximum number of key levels to flatten (integer >= 1). Default: unlimited. */
  maxDepth?: number;
  /** `'index'` (`items.0`), `'bracket'` (`items[0]`) or `'keep'` (arrays stay values). Default `'index'`. */
  arrays?: FlattenArrays;
  /** When `true`, arrays are kept as values (same as `arrays: 'keep'`). Default `false`. */
  safe?: boolean;
}

/** Options for {@link unflatten}. */
export interface UnflattenOptions {
  /** Key separator. Must match the one used to flatten. Default `'.'`. */
  delimiter?: string;
  /** `'auto'` builds arrays from contiguous `0..n-1` segments, `'never'` always builds objects. Default `'auto'`. */
  arrays?: UnflattenArrays;
}

function isPlain(v: unknown): v is Record<string, unknown> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false;
  const p = Object.getPrototypeOf(v);
  return p === Object.prototype || p === null;
}

function setOwn(obj: object, key: string, value: unknown): void {
  Object.defineProperty(obj, key, { value, enumerable: true, writable: true, configurable: true });
}

function checkOptions(options: unknown): Record<string, unknown> {
  if (options === undefined) return {};
  if (typeof options !== 'object' || options === null || Array.isArray(options)) {
    throw new TypeError('options must be an object');
  }
  return options as Record<string, unknown>;
}

function readDelimiter(v: unknown): string {
  if (v === undefined) return '.';
  if (typeof v !== 'string') throw new TypeError('delimiter must be a string');
  if (v === '' || /[\\[\]0-9]/.test(v)) {
    throw new RangeError(
      'delimiter must be non-empty and must not contain "\\", "[", "]" or digits',
    );
  }
  return v;
}

function readEnum<T extends string>(v: unknown, name: string, allowed: readonly T[], def: T): T {
  if (v === undefined) return def;
  if (typeof v !== 'string') throw new TypeError(`${name} must be a string`);
  if (!(allowed as readonly string[]).includes(v)) {
    throw new RangeError(`${name} must be one of ${allowed.map((a) => `"${a}"`).join(', ')}`);
  }
  return v as T;
}

interface Frame {
  c: Record<string, unknown> | unknown[];
  keys: string[] | null;
  n: number;
  i: number;
}

function makeFrame(c: Record<string, unknown> | unknown[]): Frame {
  if (Array.isArray(c)) return { c, keys: null, n: c.length, i: 0 };
  const keys = Object.keys(c);
  return { c, keys, n: keys.length, i: 0 };
}

/**
 * Flatten nested plain objects (and arrays) into a single-level object with delimited keys.
 *
 * Keys containing a backslash, `[` or the first character of the delimiter are escaped with a
 * backslash, so `unflatten(flatten(x))` round-trips. Empty objects and arrays are kept as values.
 * Values that are not descended into (class instances, Dates, Maps, kept arrays, structure below
 * `maxDepth`) are copied by reference. With `arrays: 'bracket'`, indices below the top level are
 * written as `[n]`. Top-level array indices are always plain (`0`, `1`).
 *
 * @param input A plain object or an array. It is never mutated.
 * @param options See {@link FlattenOptions}.
 * @returns A new flat object.
 * @throws {TypeError} If `input` is not a plain object or array, an option has the wrong type,
 * or the input contains a circular reference.
 * @throws {RangeError} If `delimiter`, `arrays` or `maxDepth` has an invalid value.
 */
export function flatten(input: unknown, options?: FlattenOptions): Record<string, unknown> {
  const o = checkOptions(options);
  const delimiter = readDelimiter(o.delimiter);
  const arrays = readEnum(o.arrays, 'arrays', ['index', 'bracket', 'keep'] as const, 'index');
  if (o.safe !== undefined && typeof o.safe !== 'boolean')
    throw new TypeError('safe must be a boolean');
  let maxDepth = Number.POSITIVE_INFINITY;
  if (o.maxDepth !== undefined) {
    if (typeof o.maxDepth !== 'number') throw new TypeError('maxDepth must be a number');
    if (!Number.isInteger(o.maxDepth) || o.maxDepth < 1) {
      throw new RangeError('maxDepth must be an integer >= 1');
    }
    maxDepth = o.maxDepth;
  }
  if (!Array.isArray(input) && !isPlain(input)) {
    throw new TypeError('input must be a plain object or an array');
  }
  const keep = arrays === 'keep' || o.safe === true;
  const bracket = arrays === 'bracket';
  const esc = String.fromCodePoint(delimiter.codePointAt(0) as number);
  const escapeKey = (k: string): string => {
    return k.split('\\').join('\\\\').split('[').join('\\[').split(esc).join(`\\${esc}`);
  };

  const out: Record<string, unknown> = {};
  const path: string[] = [];
  const isIdx: boolean[] = [];
  const buildKey = (): string => {
    let s = '';
    for (let k = 0; k < path.length; k++) {
      s += isIdx[k] ? `[${path[k]}]` : (k > 0 ? delimiter : '') + path[k];
    }
    return s;
  };

  const root = input as Record<string, unknown> | unknown[];
  const ancestors = new Set<object>([root]);
  const stack: Frame[] = [makeFrame(root)];
  while (stack.length > 0) {
    const f = stack[stack.length - 1] as Frame;
    if (f.i >= f.n) {
      stack.pop();
      ancestors.delete(f.c);
      if (stack.length > 0) {
        path.pop();
        isIdx.pop();
      }
      continue;
    }
    const i = f.i++;
    let val: unknown;
    if (f.keys === null) {
      val = (f.c as unknown[])[i];
      path.push(String(i));
      isIdx.push(bracket && path.length > 1);
    } else {
      const key = f.keys[i] as string;
      val = (f.c as Record<string, unknown>)[key];
      path.push(escapeKey(key));
      isIdx.push(false);
    }
    const arr = Array.isArray(val);
    if ((arr ? !keep : isPlain(val)) && path.length < maxDepth) {
      const child = val as Record<string, unknown> | unknown[];
      if (ancestors.has(child)) {
        throw new TypeError(`Circular reference detected at key "${buildKey()}"`);
      }
      const frame = makeFrame(child);
      if (frame.n > 0) {
        ancestors.add(child);
        stack.push(frame);
        continue;
      }
      val = arr ? [] : {};
    }
    setOwn(out, buildKey(), val);
    path.pop();
    isIdx.pop();
  }
  return out;
}

function parseKey(key: string, delimiter: string): string[] {
  const d0 = String.fromCodePoint(delimiter.codePointAt(0) as number);
  const segs: string[] = [];
  let buf = '';
  let afterBracket = false;
  let i = 0;
  const n = key.length;
  while (i < n) {
    const c = key[i] as string;
    if (c === '\\') {
      const nx = key[i + 1];
      if (nx === '\\' || nx === '[') {
        buf += nx;
        i += 2;
      } else if (key.startsWith(d0, i + 1)) {
        buf += d0;
        i += 1 + d0.length;
      } else {
        buf += c;
        i += 1;
      }
      afterBracket = false;
    } else if (key.startsWith(delimiter, i)) {
      if (afterBracket) afterBracket = false;
      else segs.push(buf);
      buf = '';
      i += delimiter.length;
    } else if (c === '[') {
      let j = i + 1;
      while (j < n && (key.charCodeAt(j) as number) >= 48 && (key.charCodeAt(j) as number) <= 57)
        j++;
      if (j > i + 1 && key[j] === ']') {
        if (!afterBracket) segs.push(buf);
        segs.push(key.slice(i + 1, j));
        buf = '';
        afterBracket = true;
        i = j + 1;
      } else {
        buf += c;
        i += 1;
        afterBracket = false;
      }
    } else {
      buf += c;
      i += 1;
      afterBracket = false;
    }
  }
  if (!afterBracket) segs.push(buf);
  return segs;
}

interface Node {
  kids: Map<string, Node> | null;
  has: boolean;
  value: unknown;
  result: unknown;
}

function isIndexSeg(s: string): boolean {
  if (s.length === 0 || s.length > 15) return false;
  if (s === '0') return true;
  if (s.charCodeAt(0) === 48) return false;
  for (let k = 0; k < s.length; k++) {
    const c = s.charCodeAt(k);
    if (c < 48 || c > 57) return false;
  }
  return true;
}

/**
 * Rebuild a nested structure from delimited keys. Inverse of {@link flatten}.
 *
 * With `arrays: 'auto'`, a level becomes an array when all its keys are canonical indices
 * forming exactly `0..n-1`; otherwise it is an object. Note that an object whose keys are
 * `"0".."n-1"` therefore comes back as an array. Use `arrays: 'never'` to always get objects.
 * Bracket syntax (`items[0]`) is recognised. Values are copied by reference.
 *
 * @param input A plain object with string keys. It is never mutated.
 * @param options See {@link UnflattenOptions}.
 * @returns A new nested object (or an array when the top-level keys are `0..n-1` in `auto` mode).
 * @throws {TypeError} If `input` is not a plain object, an option has the wrong type, two keys
 * conflict (for example `"a"` and `"a.b"`), or a segment is `__proto__`. Segments named `constructor` or `prototype` are
 * accepted and become ordinary own properties.
 * @throws {RangeError} If `delimiter` or `arrays` has an invalid value.
 */
export function unflatten(
  input: unknown,
  options?: UnflattenOptions,
): Record<string, unknown> | unknown[] {
  const o = checkOptions(options);
  const delimiter = readDelimiter(o.delimiter);
  const arrays = readEnum(o.arrays, 'arrays', ['auto', 'never'] as const, 'auto');
  if (!isPlain(input)) throw new TypeError('input must be a plain object');

  const mk = (): Node => ({ kids: null, has: false, value: undefined, result: undefined });
  const root = mk();
  for (const key of Object.keys(input)) {
    const segs = parseKey(key, delimiter);
    for (const s of segs) {
      if (s === '__proto__') {
        throw new TypeError(`Forbidden key segment "${s}" in key "${key}"`);
      }
    }
    let node = root;
    for (let k = 0; k < segs.length; k++) {
      if (node.has) throw new TypeError(`Conflicting key "${key}"`);
      const seg = segs[k] as string;
      if (node.kids === null) node.kids = new Map();
      let next = node.kids.get(seg);
      if (next === undefined) {
        next = mk();
        node.kids.set(seg, next);
      } else if (k === segs.length - 1) {
        throw new TypeError(`Conflicting key "${key}"`);
      }
      node = next;
    }
    node.has = true;
    node.value = input[key];
  }

  const order: Node[] = [];
  const todo: Node[] = [root];
  while (todo.length > 0) {
    const nd = todo.pop() as Node;
    order.push(nd);
    if (nd.kids !== null) for (const kid of nd.kids.values()) todo.push(kid);
  }
  for (let k = order.length - 1; k >= 0; k--) {
    const nd = order[k] as Node;
    if (nd.kids === null) {
      nd.result = nd.has ? nd.value : {};
      continue;
    }
    const kids = nd.kids;
    let asArray = arrays === 'auto';
    if (asArray) {
      for (const [seg] of kids) {
        if (!isIndexSeg(seg) || Number(seg) >= kids.size) {
          asArray = false;
          break;
        }
      }
    }
    if (asArray) {
      const arr: unknown[] = new Array(kids.size);
      for (const [seg, kid] of kids) arr[Number(seg)] = kid.result;
      nd.result = arr;
    } else {
      const obj: Record<string, unknown> = {};
      for (const [seg, kid] of kids) setOwn(obj, seg, kid.result);
      nd.result = obj;
    }
  }
  return root.result as Record<string, unknown> | unknown[];
}
