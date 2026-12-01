/**
 * Remove duplicate items from an array by property name or key function,
 * keeping either the first or last occurrence.
 */

/** Key selector: a property name or a function returning a primitive key. */
export type DedupeKey<T> = string | ((item: T) => string | number | boolean | null | undefined);

/** Options for {@link dedupeBy}. */
export interface DedupeOptions {
  /** Which occurrence of each duplicate key group to keep. Default `'first'`. */
  keep?: 'first' | 'last';
}

type NormalizedKey = string | number | boolean | null;

function hasOwn(obj: object, prop: string): boolean {
  return Object.prototype.hasOwnProperty.call(obj, prop);
}

function normalizeKey(value: unknown): NormalizedKey {
  if (value === null || value === undefined) return null;
  const kind = typeof value;
  if (kind === 'string' || kind === 'number' || kind === 'boolean') {
    return value as string | number | boolean;
  }
  throw new TypeError(
    `dedupeBy: key value must be a string, number, boolean, null, or undefined, got ${kind}`,
  );
}

function validateItemsAndKey<T>(items: readonly T[], key: unknown, fnName: string): void {
  if (!Array.isArray(items)) {
    throw new TypeError(
      `${fnName}: expected an array, got ${items === null ? 'null' : typeof items}`,
    );
  }
  if (key !== undefined && typeof key !== 'string' && typeof key !== 'function') {
    throw new TypeError(
      `${fnName}: key must be a string, function, or undefined, got ${key === null ? 'null' : typeof key}`,
    );
  }
}

function computeKeys<T>(items: readonly T[], key: DedupeKey<T> | undefined): NormalizedKey[] {
  const len = items.length;
  const keys = new Array<NormalizedKey>(len);
  if (typeof key === 'string') {
    for (let i = 0; i < len; i++) {
      const item = items[i];
      if (typeof item !== 'object' || item === null) {
        throw new TypeError(
          `dedupeBy: string key requires object items, got ${item === null ? 'null' : typeof item}`,
        );
      }
      const raw = hasOwn(item, key) ? (item as Record<string, unknown>)[key] : null;
      keys[i] = normalizeKey(raw);
    }
  } else if (typeof key === 'function') {
    for (let i = 0; i < len; i++) {
      keys[i] = normalizeKey(key(items[i] as T));
    }
  } else {
    for (let i = 0; i < len; i++) {
      keys[i] = normalizeKey(items[i]);
    }
  }
  return keys;
}

/**
 * Return a new array with duplicate items removed, preserving relative order.
 *
 * Keys are type-aware (`"1"`, `1`, `true`, and `null` are distinct). Numbers compare
 * by value (`0` equals `-0`, `NaN` equals `NaN`). `undefined` and missing properties
 * group with `null`.
 *
 * @throws {TypeError} If `items` is not an array, `key` is invalid, `options` is not
 *   an object, a string key is used on a non-object item, or a key value is not a
 *   string, number, boolean, null, or undefined.
 * @throws {RangeError} If `options.keep` is not `'first'` or `'last'`.
 */
export function dedupeBy<T>(items: readonly T[], key?: DedupeKey<T>, options?: DedupeOptions): T[] {
  validateItemsAndKey(items, key, 'dedupeBy');
  if (
    options !== undefined &&
    (typeof options !== 'object' || options === null || Array.isArray(options))
  ) {
    throw new TypeError(
      `dedupeBy: options must be an object, got ${options === null ? 'null' : Array.isArray(options) ? 'array' : typeof options}`,
    );
  }
  const keep = options === undefined || options.keep === undefined ? 'first' : options.keep;
  if (keep !== 'first' && keep !== 'last') {
    throw new RangeError(`dedupeBy: keep must be 'first' or 'last', got ${String(keep)}`);
  }

  const len = items.length;
  if (len === 0) return [];

  const keys = computeKeys(items, key);
  const seen = new Set<NormalizedKey>();
  const out: T[] = [];

  if (keep === 'first') {
    for (let i = 0; i < len; i++) {
      const k = keys[i] as NormalizedKey;
      if (!seen.has(k)) {
        seen.add(k);
        out.push(items[i] as T);
      }
    }
  } else {
    for (let i = len - 1; i >= 0; i--) {
      const k = keys[i] as NormalizedKey;
      if (!seen.has(k)) {
        seen.add(k);
        out.push(items[i] as T);
      }
    }
    out.reverse();
  }

  return out;
}

/**
 * Return every item that {@link dedupeBy} with `keep: 'first'` would remove,
 * in input order (all non-first occurrences).
 *
 * @throws {TypeError} If `items` is not an array, `key` is invalid, a string key is
 *   used on a non-object item, or a key value is not a string, number, boolean, null,
 *   or undefined.
 */
export function duplicatesBy<T>(items: readonly T[], key?: DedupeKey<T>): T[] {
  validateItemsAndKey(items, key, 'duplicatesBy');

  const len = items.length;
  if (len === 0) return [];

  const keys = computeKeys(items, key);
  const seen = new Set<NormalizedKey>();
  const out: T[] = [];

  for (let i = 0; i < len; i++) {
    const k = keys[i] as NormalizedKey;
    if (seen.has(k)) {
      out.push(items[i] as T);
    } else {
      seen.add(k);
    }
  }

  return out;
}
