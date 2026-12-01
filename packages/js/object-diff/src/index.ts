/**
 * Compute structured differences between two JSON-like values.
 */

/** Operation type for a {@link Change} entry. */
export type ChangeOp = 'add' | 'remove' | 'change';

/**
 * A single difference between two values at a specific path.
 *
 * `oldValue` is present only for `'remove'` and `'change'`.
 * `newValue` is present only for `'add'` and `'change'`.
 */
export interface Change {
  op: ChangeOp;
  path: (string | number)[];
  oldValue?: unknown;
  newValue?: unknown;
}

/** Options for {@link diff} and {@link isEqual}. */
export interface DiffOptions {
  /** Object keys to exclude from comparison at any depth. Default `[]`. */
  ignoreKeys?: string[];
}

const MAX_DEPTH = 100;

type ValueKind = 'null' | 'boolean' | 'number' | 'string' | 'array' | 'object';
type PlainObject = Record<string, unknown>;

function isPlainObject(value: unknown): value is PlainObject {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function getKind(value: unknown): ValueKind {
  if (value === null) return 'null';
  const t = typeof value;
  if (t === 'boolean') return 'boolean';
  if (t === 'number') return 'number';
  if (t === 'string') return 'string';
  if (Array.isArray(value)) return 'array';
  if (isPlainObject(value)) return 'object';
  const label =
    value === undefined ? 'undefined' : t === 'object' ? Object.prototype.toString.call(value) : t;
  throw new TypeError(`object-diff: unsupported value of type ${label}`);
}

function resolveIgnoreKeys(options: unknown): Set<string> {
  if (options === undefined) return new Set();
  if (typeof options !== 'object' || options === null || Array.isArray(options)) {
    throw new TypeError('object-diff: options must be a plain object');
  }
  const proto = Object.getPrototypeOf(options);
  if (proto !== Object.prototype && proto !== null) {
    throw new TypeError('object-diff: options must be a plain object');
  }
  const raw = (options as DiffOptions).ignoreKeys;
  if (raw === undefined) return new Set();
  if (!Array.isArray(raw)) {
    throw new TypeError('object-diff: ignoreKeys must be an array of strings');
  }
  const keys = new Set<string>();
  for (let i = 0; i < raw.length; i++) {
    const item = raw[i];
    if (typeof item !== 'string') {
      throw new TypeError('object-diff: ignoreKeys must be an array of strings');
    }
    keys.add(item);
  }
  return keys;
}

function compareCodePoints(a: string, b: string): number {
  if (a === b) return 0;
  let i = 0;
  let j = 0;
  const lenA = a.length;
  const lenB = b.length;
  while (i < lenA && j < lenB) {
    const cpA = a.codePointAt(i) as number;
    const cpB = b.codePointAt(j) as number;
    if (cpA !== cpB) return cpA < cpB ? -1 : 1;
    i += cpA > 0xffff ? 2 : 1;
    j += cpB > 0xffff ? 2 : 1;
  }
  return i < lenA ? 1 : j < lenB ? -1 : 0;
}

function readObjectEntries(obj: PlainObject, ignoreKeys: Set<string>): Array<[string, unknown]> {
  const keys = Object.keys(obj);
  const entries: Array<[string, unknown]> = [];
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i] as string;
    if (ignoreKeys.has(key)) continue;
    const val = obj[key];
    if (val === undefined) continue;
    entries.push([key, val]);
  }
  return entries;
}

interface ValidationFrame {
  node: object;
  depth: number;
  children: unknown[];
  index: number;
  maxChildHeight: number;
}

function validateValue(root: unknown, ignoreKeys: Set<string>, heights: Map<object, number>): void {
  const rootKind = getKind(root);
  if (rootKind !== 'array' && rootKind !== 'object') return;

  const rootObj = root as object;
  if (heights.has(rootObj)) return;

  const ancestors = new Set<object>();
  const getChildren = (node: object, isArr: boolean): unknown[] => {
    if (isArr) {
      const arr = node as unknown[];
      const children: unknown[] = new Array(arr.length);
      for (let i = 0; i < arr.length; i++) {
        const item = arr[i];
        if (item === undefined) {
          throw new TypeError('object-diff: unsupported value of type undefined');
        }
        children[i] = item;
      }
      return children;
    }
    const entries = readObjectEntries(node as PlainObject, ignoreKeys);
    const children: unknown[] = new Array(entries.length);
    for (let i = 0; i < entries.length; i++) {
      children[i] = (entries[i] as [string, unknown])[1];
    }
    return children;
  };

  ancestors.add(rootObj);
  const stack: ValidationFrame[] = [
    {
      node: rootObj,
      depth: 0,
      children: getChildren(rootObj, rootKind === 'array'),
      index: 0,
      maxChildHeight: -1,
    },
  ];

  while (stack.length > 0) {
    const frame = stack[stack.length - 1] as ValidationFrame;
    if (frame.index >= frame.children.length) {
      stack.pop();
      ancestors.delete(frame.node);
      const height = frame.maxChildHeight + 1;
      heights.set(frame.node, height);
      if (stack.length > 0) {
        const parent = stack[stack.length - 1] as ValidationFrame;
        if (height > parent.maxChildHeight) parent.maxChildHeight = height;
      }
      continue;
    }

    const child = frame.children[frame.index++];
    const childKind = getKind(child);
    const childDepth = frame.depth + 1;

    if (childKind !== 'array' && childKind !== 'object') {
      if (childDepth > MAX_DEPTH) {
        throw new RangeError(`object-diff: nesting exceeds maximum depth of ${MAX_DEPTH}`);
      }
      if (0 > frame.maxChildHeight) frame.maxChildHeight = 0;
      continue;
    }

    const childObj = child as object;
    if (ancestors.has(childObj)) {
      throw new TypeError('object-diff: circular reference detected');
    }
    if (childDepth > MAX_DEPTH) {
      throw new RangeError(`object-diff: nesting exceeds maximum depth of ${MAX_DEPTH}`);
    }

    const cachedHeight = heights.get(childObj);
    if (cachedHeight !== undefined) {
      if (childDepth + cachedHeight > MAX_DEPTH) {
        throw new RangeError(`object-diff: nesting exceeds maximum depth of ${MAX_DEPTH}`);
      }
      if (cachedHeight > frame.maxChildHeight) frame.maxChildHeight = cachedHeight;
      continue;
    }

    ancestors.add(childObj);
    stack.push({
      node: childObj,
      depth: childDepth,
      children: getChildren(childObj, childKind === 'array'),
      index: 0,
      maxChildHeight: -1,
    });
  }
}

function numbersEqual(a: number, b: number): boolean {
  return a === b || (Number.isNaN(a) && Number.isNaN(b));
}

function markEqualPair(equalPairs: Map<object, Set<object>>, a: object, b: object): void {
  let set = equalPairs.get(a);
  if (set === undefined) {
    set = new Set<object>();
    equalPairs.set(a, set);
  }
  set.add(b);
}

function isKnownEqualPair(equalPairs: Map<object, Set<object>>, a: object, b: object): boolean {
  return equalPairs.get(a)?.has(b) ?? false;
}

function readObjectMap(obj: PlainObject, ignoreKeys: Set<string>): Map<string, unknown> {
  const map = new Map<string, unknown>();
  const keys = Object.keys(obj);
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i] as string;
    if (ignoreKeys.has(key)) continue;
    const val = obj[key];
    if (val === undefined) continue;
    map.set(key, val);
  }
  return map;
}

function diffValues(
  a: unknown,
  b: unknown,
  path: (string | number)[],
  ignoreKeys: Set<string>,
  changes: Change[],
  equalPairs: Map<object, Set<object>>,
): void {
  if (a === b) {
    // Handles identical primitives (except NaN) and identical container references.
    return;
  }

  const kindA = getKind(a);
  const kindB = getKind(b);
  if (kindA !== kindB) {
    changes.push({ op: 'change', path: path.slice(), oldValue: a, newValue: b });
    return;
  }

  if (kindA === 'number') {
    if (!numbersEqual(a as number, b as number)) {
      changes.push({ op: 'change', path: path.slice(), oldValue: a, newValue: b });
    }
    return;
  }

  if (kindA === 'boolean' || kindA === 'string') {
    changes.push({ op: 'change', path: path.slice(), oldValue: a, newValue: b });
    return;
  }

  const objA = a as object;
  const objB = b as object;
  if (isKnownEqualPair(equalPairs, objA, objB)) return;

  const startLen = changes.length;

  if (kindA === 'array') {
    const arrA = a as unknown[];
    const arrB = b as unknown[];
    const maxLen = arrA.length > arrB.length ? arrA.length : arrB.length;
    for (let i = 0; i < maxLen; i++) {
      if (i < arrA.length && i < arrB.length) {
        path.push(i);
        diffValues(arrA[i], arrB[i], path, ignoreKeys, changes, equalPairs);
        path.pop();
      } else if (i < arrA.length) {
        changes.push({ op: 'remove', path: [...path, i], oldValue: arrA[i] });
      } else {
        changes.push({ op: 'add', path: [...path, i], newValue: arrB[i] });
      }
    }
  } else {
    const mapA = readObjectMap(a as PlainObject, ignoreKeys);
    const mapB = readObjectMap(b as PlainObject, ignoreKeys);
    const keySet = new Set<string>(mapA.keys());
    for (const k of mapB.keys()) keySet.add(k);
    const keys = Array.from(keySet).sort(compareCodePoints);

    for (let i = 0; i < keys.length; i++) {
      const key = keys[i] as string;
      const inA = mapA.has(key);
      const inB = mapB.has(key);
      if (inA && inB) {
        path.push(key);
        diffValues(mapA.get(key), mapB.get(key), path, ignoreKeys, changes, equalPairs);
        path.pop();
      } else if (inA) {
        changes.push({ op: 'remove', path: [...path, key], oldValue: mapA.get(key) });
      } else {
        changes.push({ op: 'add', path: [...path, key], newValue: mapB.get(key) });
      }
    }
  }

  if (changes.length === startLen) {
    markEqualPair(equalPairs, objA, objB);
  }
}

function eqValues(
  a: unknown,
  b: unknown,
  ignoreKeys: Set<string>,
  equalPairs: Map<object, Set<object>>,
): boolean {
  if (a === b) return true;
  const kindA = getKind(a);
  const kindB = getKind(b);
  if (kindA !== kindB) return false;
  if (kindA === 'number') return numbersEqual(a as number, b as number);
  if (kindA === 'boolean' || kindA === 'string') return false;

  const objA = a as object;
  const objB = b as object;
  if (isKnownEqualPair(equalPairs, objA, objB)) return true;

  if (kindA === 'array') {
    const arrA = a as unknown[];
    const arrB = b as unknown[];
    if (arrA.length !== arrB.length) return false;
    for (let i = 0; i < arrA.length; i++) {
      if (!eqValues(arrA[i], arrB[i], ignoreKeys, equalPairs)) return false;
    }
    markEqualPair(equalPairs, objA, objB);
    return true;
  }

  const mapA = readObjectMap(a as PlainObject, ignoreKeys);
  const mapB = readObjectMap(b as PlainObject, ignoreKeys);
  if (mapA.size !== mapB.size) return false;
  for (const [key, valA] of mapA) {
    if (!mapB.has(key)) return false;
    if (!eqValues(valA, mapB.get(key), ignoreKeys, equalPairs)) return false;
  }
  markEqualPair(equalPairs, objA, objB);
  return true;
}

/**
 * Compute a flat, ordered list of changes between two JSON-like values.
 *
 * Supported values are `null`, booleans, numbers (finite or non-finite), strings,
 * arrays, and plain objects (own enumerable string keys; properties with value
 * `undefined` are treated as absent). Values returned in changes are the original
 * references, not copies.
 *
 * @param a - Original value.
 * @param b - Updated value.
 * @param options - Optional {@link DiffOptions}.
 * @returns Ordered list of {@link Change} records in depth-first order.
 * @throws {TypeError} If either input contains an unsupported value or circular reference,
 *   or if `options` or `options.ignoreKeys` has an invalid type.
 * @throws {RangeError} If nesting exceeds 100 levels.
 */
export function diff(a: unknown, b: unknown, options?: DiffOptions): Change[] {
  const ignoreKeys = resolveIgnoreKeys(options);
  const heights = new Map<object, number>();
  validateValue(a, ignoreKeys, heights);
  validateValue(b, ignoreKeys, heights);

  const changes: Change[] = [];
  const equalPairs = new Map<object, Set<object>>();
  diffValues(a, b, [], ignoreKeys, changes, equalPairs);
  return changes;
}

/**
 * Return `true` if `a` and `b` are structurally equal under the same rules as {@link diff}.
 *
 * @param a - First value.
 * @param b - Second value.
 * @param options - Optional {@link DiffOptions}.
 * @returns `true` when `diff(a, b, options)` would return an empty array.
 * @throws {TypeError} If either input contains an unsupported value or circular reference,
 *   or if `options` or `options.ignoreKeys` has an invalid type.
 * @throws {RangeError} If nesting exceeds 100 levels.
 */
export function isEqual(a: unknown, b: unknown, options?: DiffOptions): boolean {
  const ignoreKeys = resolveIgnoreKeys(options);
  const heights = new Map<object, number>();
  validateValue(a, ignoreKeys, heights);
  validateValue(b, ignoreKeys, heights);

  return eqValues(a, b, ignoreKeys, new Map());
}
