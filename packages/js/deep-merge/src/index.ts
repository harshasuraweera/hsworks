/** How arrays found at the same key in both objects are combined. */
export type ArrayStrategy = 'replace' | 'concat' | 'union';

/** Options for {@link deepMerge} and {@link deepMergeAll}. */
export interface DeepMergeOptions {
  /** Array strategy. Defaults to `'replace'`. */
  arrays?: ArrayStrategy;
}

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const STRATEGIES: readonly string[] = ['replace', 'concat', 'union'];

type PlainObject = Record<string, unknown>;

function isPlainObject(value: unknown): value is PlainObject {
  if (typeof value !== 'object' || value === null) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function resolveStrategy(options: unknown): ArrayStrategy {
  if (options === undefined) return 'replace';
  if (typeof options !== 'object' || options === null || Array.isArray(options)) {
    throw new TypeError('options must be an object');
  }
  const arrays = (options as DeepMergeOptions).arrays;
  if (arrays === undefined) return 'replace';
  if (typeof arrays !== 'string' || !STRATEGIES.includes(arrays)) {
    throw new RangeError(
      `arrays must be one of ${STRATEGIES.join(', ')}; received ${String(arrays)}`,
    );
  }
  return arrays;
}

function clone(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(clone);
  if (isPlainObject(value)) {
    const out: PlainObject = {};
    for (const key of Object.keys(value)) {
      if (!FORBIDDEN_KEYS.has(key)) out[key] = clone(value[key]);
    }
    return out;
  }
  return value;
}

function mergeArrays(a: unknown[], b: unknown[], strategy: ArrayStrategy): unknown[] {
  if (strategy === 'replace') return b.map(clone);
  const all = [...a, ...b];
  if (strategy === 'union') {
    const seen = new Set<unknown>();
    const out: unknown[] = [];
    for (const item of all) {
      if (!seen.has(item)) {
        seen.add(item);
        out.push(item);
      }
    }
    return out.map(clone);
  }
  return all.map(clone);
}

function mergeObjects(
  target: PlainObject,
  source: PlainObject,
  strategy: ArrayStrategy,
): PlainObject {
  // Keep original (uncloned) target values while merging so union can compare references;
  // untouched values are cloned afterwards.
  const out: PlainObject = {};
  for (const key of Object.keys(target)) {
    if (!FORBIDDEN_KEYS.has(key)) out[key] = target[key];
  }
  const touched = new Set<string>();
  for (const key of Object.keys(source)) {
    if (FORBIDDEN_KEYS.has(key)) continue;
    const value = source[key];
    if (value === undefined) continue;
    touched.add(key);
    const existing = Object.hasOwn(out, key) ? out[key] : undefined;
    if (isPlainObject(value) && isPlainObject(existing)) {
      out[key] = mergeObjects(existing, value, strategy);
    } else if (Array.isArray(value) && Array.isArray(existing)) {
      out[key] = mergeArrays(existing, value, strategy);
    } else {
      out[key] = clone(value);
    }
  }
  for (const key of Object.keys(out)) {
    if (!touched.has(key)) out[key] = clone(out[key]);
  }
  return out;
}

/**
 * Recursively merge `source` into `target` and return a new object. Inputs are never mutated.
 *
 * Only plain objects (prototype `Object.prototype` or `null`) are merged recursively. Every
 * other source value (arrays per the `arrays` option, Dates, Maps, class instances, `null`)
 * replaces the target value. Properties whose value is `undefined` in `source` are skipped.
 * The keys `__proto__`, `constructor` and `prototype` are ignored to prevent prototype pollution.
 *
 * @param target - The base object.
 * @param source - The object whose values take precedence.
 * @param options - `arrays`: `'replace'` (default), `'concat'` or `'union'` (SameValueZero equality).
 * @returns A new merged object.
 * @throws {TypeError} If `target`, `source` or `options` is invalid.
 * @throws {RangeError} If `options.arrays` is not a known strategy.
 */
export function deepMerge<T extends object = PlainObject, S extends object = PlainObject>(
  target: T,
  source: S,
  options?: DeepMergeOptions,
): T & S {
  const strategy = resolveStrategy(options);
  if (!isPlainObject(target)) throw new TypeError('target must be a plain object');
  if (!isPlainObject(source)) throw new TypeError('source must be a plain object');
  return mergeObjects(target, source, strategy) as T & S;
}

/**
 * Merge a list of objects from left to right into a new object. An empty list returns `{}`.
 *
 * @param objects - Plain objects to merge; later entries take precedence.
 * @param options - Same options as {@link deepMerge}.
 * @returns A new merged object.
 * @throws {TypeError} If `objects` is not an array, an entry is not a plain object, or `options` is invalid.
 * @throws {RangeError} If `options.arrays` is not a known strategy.
 */
export function deepMergeAll(objects: readonly object[], options?: DeepMergeOptions): PlainObject {
  const strategy = resolveStrategy(options);
  if (!Array.isArray(objects)) throw new TypeError('objects must be an array');
  let result: PlainObject = {};
  objects.forEach((item, index) => {
    if (!isPlainObject(item)) throw new TypeError(`objects[${index}] must be a plain object`);
    result = mergeObjects(result, item, strategy);
  });
  return result;
}
