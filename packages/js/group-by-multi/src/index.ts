/**
 * Group records by one or more keys into nested maps, preserving first-seen order.
 */

/** A property name or key-extractor function for grouping items. */
export type KeySpec<T> = string | ((item: T) => string | number | null | undefined);

/** Nested map produced by {@link groupBy}, with item arrays at the leaves. */
export type Groups<T> = Map<string, Groups<T> | T[]>;

/** Nested map produced by {@link countBy}, with integer counts at the leaves. */
export type Counts = Map<string, Counts | number>;

/** Options for {@link groupBy} and {@link countBy}. */
export interface GroupOptions {
  /** Group name used when a key is missing. When omitted, missing keys throw a `TypeError`. */
  missingKey?: string;
}

function validateInputs<T>(
  items: readonly T[],
  keys: readonly KeySpec<T>[],
  options: GroupOptions | undefined,
): string | undefined {
  if (!Array.isArray(items)) {
    throw new TypeError(
      `group-by-multi: expected items to be an array, got ${items === null ? 'null' : typeof items}`,
    );
  }
  if (!Array.isArray(keys)) {
    throw new TypeError(
      `group-by-multi: expected keys to be an array, got ${keys === null ? 'null' : typeof keys}`,
    );
  }
  if (
    options !== undefined &&
    (typeof options !== 'object' || options === null || Array.isArray(options))
  ) {
    throw new TypeError('group-by-multi: options must be an object');
  }
  const missingKey = options?.missingKey;
  if (missingKey !== undefined && typeof missingKey !== 'string') {
    throw new TypeError(
      `group-by-multi: missingKey must be a string, got ${missingKey === null ? 'null' : typeof missingKey}`,
    );
  }
  if (keys.length === 0) {
    throw new RangeError('group-by-multi: keys must not be empty');
  }
  for (let i = 0; i < keys.length; i++) {
    const spec = keys[i];
    if (typeof spec !== 'string' && typeof spec !== 'function') {
      throw new TypeError(
        `group-by-multi: each key spec must be a string or function, got ${spec === null ? 'null' : typeof spec}`,
      );
    }
  }
  return missingKey;
}

function extractKey<T>(item: T, spec: KeySpec<T>, missingKey: string | undefined): string {
  let raw: unknown;
  if (typeof spec === 'string') {
    if (typeof item !== 'object' || item === null) {
      throw new TypeError(
        `group-by-multi: expected item to be a non-null object for string key "${spec}", got ${item === null ? 'null' : typeof item}`,
      );
    }
    raw = Object.hasOwn(item, spec) ? (item as Record<string, unknown>)[spec] : undefined;
  } else {
    raw = spec(item);
  }

  if (raw === undefined || raw === null) {
    if (missingKey !== undefined) {
      return missingKey;
    }
    throw new TypeError('group-by-multi: missing key value');
  }

  if (typeof raw === 'string') {
    return raw;
  }

  if (typeof raw === 'number') {
    if (!Number.isInteger(raw)) {
      throw new TypeError(`group-by-multi: key number must be an integer, got ${raw}`);
    }
    if (!Number.isSafeInteger(raw)) {
      throw new RangeError(`group-by-multi: key integer ${raw} is outside the safe integer range`);
    }
    return raw === 0 ? '0' : String(raw);
  }

  throw new TypeError(`group-by-multi: key must be a string or safe integer, got ${typeof raw}`);
}

function collect<T>(
  items: readonly T[],
  keys: readonly KeySpec<T>[],
  options: GroupOptions | undefined,
  countOnly: true,
): Counts;
function collect<T>(
  items: readonly T[],
  keys: readonly KeySpec<T>[],
  options: GroupOptions | undefined,
  countOnly: false,
): Groups<T>;
function collect<T>(
  items: readonly T[],
  keys: readonly KeySpec<T>[],
  options: GroupOptions | undefined,
  countOnly: boolean,
): Groups<T> | Counts {
  const missingKey = validateInputs(items, keys, options);
  const root = new Map<string, unknown>();
  const lastIdx = keys.length - 1;
  const lastSpec = keys[lastIdx] as KeySpec<T>;

  for (let i = 0; i < items.length; i++) {
    const item = items[i] as T;
    let current = root;
    for (let k = 0; k < lastIdx; k++) {
      const key = extractKey(item, keys[k] as KeySpec<T>, missingKey);
      let next = current.get(key) as Map<string, unknown> | undefined;
      if (next === undefined) {
        next = new Map<string, unknown>();
        current.set(key, next);
      }
      current = next;
    }

    const leafKey = extractKey(item, lastSpec, missingKey);
    if (countOnly) {
      const prev = current.get(leafKey) as number | undefined;
      current.set(leafKey, prev === undefined ? 1 : prev + 1);
    } else {
      let bucket = current.get(leafKey) as T[] | undefined;
      if (bucket === undefined) {
        bucket = [];
        current.set(leafKey, bucket);
      }
      bucket.push(item);
    }
  }

  return root as Groups<T> | Counts;
}

/**
 * Group `items` by one or more key specs into nested `Map`s, preserving
 * first-seen key order and input item order.
 *
 * String specs read own properties on non-null objects (ignoring inherited
 * properties); function specs are called once per item per level.
 *
 * @throws {TypeError} If `items`, `keys`, `options`, `missingKey`, an item
 *   (for a string spec), or a key value has an invalid type, or if a key is
 *   missing without `options.missingKey`.
 * @throws {RangeError} If `keys` is empty or an integer key is outside the
 *   safe integer range.
 */
export function groupBy<T>(
  items: readonly T[],
  keys: readonly KeySpec<T>[],
  options?: GroupOptions,
): Groups<T> {
  return collect(items, keys, options, false);
}

/**
 * Count `items` grouped by one or more key specs into nested `Map`s,
 * preserving first-seen key order.
 *
 * Has the same key structure and ordering as {@link groupBy}, with integer
 * counts at the leaves.
 *
 * @throws {TypeError} If `items`, `keys`, `options`, `missingKey`, an item
 *   (for a string spec), or a key value has an invalid type, or if a key is
 *   missing without `options.missingKey`.
 * @throws {RangeError} If `keys` is empty or an integer key is outside the
 *   safe integer range.
 */
export function countBy<T>(
  items: readonly T[],
  keys: readonly KeySpec<T>[],
  options?: GroupOptions,
): Counts {
  return collect(items, keys, options, true);
}
