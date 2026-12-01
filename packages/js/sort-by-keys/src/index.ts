/**
 * Stable multi-key sorting with per-key direction and explicit null placement.
 */

/** Key extractor function called once per item. */
export type KeyFn<T> = (item: T) => unknown;

/** Options object configuring a single sort key. */
export interface KeyOptions<T> {
  /** Own property name (dots are literal) or key extractor function. */
  key: string | KeyFn<T>;
  /** Sort direction for non-null values. Default `'asc'`. */
  order?: 'asc' | 'desc';
  /** Placement of nullish (`null` or `undefined`) values regardless of `order`. Default `'last'`. */
  nulls?: 'first' | 'last';
}

/** A sort key specifier: property name, extractor function, or options object. */
export type SortKey<T> = string | KeyFn<T> | KeyOptions<T>;

const hasOwn = Object.prototype.hasOwnProperty;

type ValueType = 'number' | 'string' | 'boolean';
type ComparableValue = number | string | boolean | null;

interface NormalizedKeySpec<T> {
  prop: string | null;
  fn: KeyFn<T> | null;
  desc: boolean;
  nullsFirst: boolean;
}

interface ExtractedColumns {
  columns: ComparableValue[][];
  colTypes: Array<ValueType | null>;
}

function parseKeys<T>(keys: readonly SortKey<T>[], fnName: string): NormalizedKeySpec<T>[] {
  if (!Array.isArray(keys)) {
    throw new TypeError(`${fnName}: expected keys to be an array`);
  }
  const specs: NormalizedKeySpec<T>[] = new Array(keys.length);
  for (let i = 0; i < keys.length; i++) {
    const raw = keys[i];
    if (typeof raw === 'string') {
      specs[i] = { prop: raw, fn: null, desc: false, nullsFirst: false };
    } else if (typeof raw === 'function') {
      specs[i] = { prop: null, fn: raw, desc: false, nullsFirst: false };
    } else if (typeof raw === 'object' && raw !== null && !Array.isArray(raw)) {
      if (!hasOwn.call(raw, 'key')) {
        throw new TypeError(`${fnName}: key spec at index ${i} must have a "key" property`);
      }
      const keyVal = (raw as { key: unknown }).key;
      if (typeof keyVal !== 'string' && typeof keyVal !== 'function') {
        throw new TypeError(`${fnName}: key spec "key" at index ${i} must be a string or function`);
      }
      const orderVal = hasOwn.call(raw, 'order') ? (raw as { order: unknown }).order : undefined;
      if (orderVal !== undefined && orderVal !== 'asc' && orderVal !== 'desc') {
        throw new RangeError(`${fnName}: key spec "order" at index ${i} must be 'asc' or 'desc'`);
      }
      const nullsVal = hasOwn.call(raw, 'nulls') ? (raw as { nulls: unknown }).nulls : undefined;
      if (nullsVal !== undefined && nullsVal !== 'first' && nullsVal !== 'last') {
        throw new RangeError(`${fnName}: key spec "nulls" at index ${i} must be 'first' or 'last'`);
      }
      specs[i] = {
        prop: typeof keyVal === 'string' ? keyVal : null,
        fn: typeof keyVal === 'function' ? (keyVal as KeyFn<T>) : null,
        desc: orderVal === 'desc',
        nullsFirst: nullsVal === 'first',
      };
    } else {
      throw new TypeError(
        `${fnName}: key spec at index ${i} must be a string, function, or options object`,
      );
    }
  }
  return specs;
}

function extractColumns<T>(
  items: readonly T[],
  specs: readonly NormalizedKeySpec<T>[],
  fnName: string,
): ExtractedColumns {
  const n = items.length;
  const m = specs.length;
  const columns: ComparableValue[][] = new Array(m);
  const colTypes: Array<ValueType | null> = new Array(m).fill(null);
  for (let k = 0; k < m; k++) {
    columns[k] = new Array<ComparableValue>(n);
  }

  for (let i = 0; i < n; i++) {
    const item = items[i] as T;
    for (let k = 0; k < m; k++) {
      const spec = specs[k];
      const col = columns[k];
      if (spec === undefined || col === undefined) continue;

      let raw: unknown;
      if (spec.prop !== null) {
        if (typeof item !== 'object' || item === null) {
          throw new TypeError(
            `${fnName}: cannot read property "${spec.prop}" of non-object item at index ${i}`,
          );
        }
        raw = hasOwn.call(item, spec.prop) ? (item as Record<string, unknown>)[spec.prop] : null;
      } else if (spec.fn !== null) {
        raw = spec.fn(item);
      }

      if (raw === null || raw === undefined) {
        col[i] = null;
        continue;
      }

      const t = typeof raw;
      let valType: ValueType;
      if (t === 'number') {
        if (Number.isNaN(raw as number)) {
          throw new TypeError(`${fnName}: key ${k} produced NaN`);
        }
        valType = 'number';
      } else if (t === 'string') {
        valType = 'string';
      } else if (t === 'boolean') {
        valType = 'boolean';
      } else {
        throw new TypeError(`${fnName}: unsupported key value of type ${t} at key ${k}`);
      }

      const expected = colTypes[k] ?? null;
      if (expected === null) {
        colTypes[k] = valType;
      } else if (expected !== valType) {
        throw new TypeError(
          `${fnName}: mixed types in key ${k} (expected ${expected}, got ${valType})`,
        );
      }
      col[i] = raw as ComparableValue;
    }
  }

  return { columns, colTypes };
}

function compareStringsByCodePoint(a: string, b: string): number {
  if (a === b) return 0;
  const lenA = a.length;
  const lenB = b.length;
  let i = 0;
  let j = 0;
  while (i < lenA && j < lenB) {
    const cpA = a.codePointAt(i) ?? 0;
    const cpB = b.codePointAt(j) ?? 0;
    if (cpA !== cpB) return cpA < cpB ? -1 : 1;
    i += cpA > 0xffff ? 2 : 1;
    j += cpB > 0xffff ? 2 : 1;
  }
  return i < lenA ? 1 : j < lenB ? -1 : 0;
}

function compareColumnValues(
  va: ComparableValue,
  vb: ComparableValue,
  desc: boolean,
  nullsFirst: boolean,
  colType: ValueType,
): number {
  if (va === null) {
    if (vb === null) return 0;
    return nullsFirst ? -1 : 1;
  }
  if (vb === null) {
    return nullsFirst ? 1 : -1;
  }

  let cmp = 0;
  if (colType === 'number') {
    const na = va as number;
    const nb = vb as number;
    cmp = na < nb ? -1 : na > nb ? 1 : 0;
  } else if (colType === 'string') {
    cmp = compareStringsByCodePoint(va as string, vb as string);
  } else {
    const ba = va as boolean;
    const bb = vb as boolean;
    cmp = ba === bb ? 0 : ba ? 1 : -1;
  }

  return desc && cmp !== 0 ? -cmp : cmp;
}

/**
 * Return a new stably sorted copy of `items` ordered by `keys`.
 *
 * Does not mutate `items`. Key functions run once per item per key in item order,
 * then key order, before any comparison. Numbers compare numerically (`-0` equals `0`),
 * strings compare by Unicode code point sequence, and `false < true`.
 * `null` and `undefined` (including missing own properties) are placed last by default
 * regardless of `order`.
 *
 * @throws {TypeError} If `items` or `keys` is not an array, a key spec has an invalid
 *   shape, a string key is used on a non-object item, a key produces `NaN` or an
 *   unsupported type, or a key column mixes value types.
 * @throws {RangeError} If a key spec's `order` is not `'asc'`/`'desc'` or `nulls` is
 *   not `'first'`/`'last'`.
 */
export function sortBy<T>(items: readonly T[], keys: readonly SortKey<T>[]): T[] {
  if (!Array.isArray(items)) {
    throw new TypeError('sortBy: expected items to be an array');
  }
  const specs = parseKeys(keys, 'sortBy');
  const n = items.length;
  if (n <= 1 || specs.length === 0) {
    return items.slice();
  }

  const { columns, colTypes } = extractColumns(items, specs, 'sortBy');
  const indices = new Array<number>(n);
  for (let i = 0; i < n; i++) {
    indices[i] = i;
  }

  indices.sort((ia, ib) => {
    for (let k = 0; k < specs.length; k++) {
      const colType = colTypes[k] ?? null;
      if (colType === null) continue;
      const col = columns[k];
      const spec = specs[k];
      if (col === undefined || spec === undefined) continue;
      const cmp = compareColumnValues(
        col[ia] ?? null,
        col[ib] ?? null,
        spec.desc,
        spec.nullsFirst,
        colType,
      );
      if (cmp !== 0) return cmp;
    }
    return ia - ib;
  });

  const result = new Array<T>(n);
  for (let i = 0; i < n; i++) {
    result[i] = items[indices[i] ?? 0] as T;
  }
  return result;
}

/**
 * Return `true` if `items` is already sorted according to `keys` (ties count as sorted).
 *
 * Applies the exact same key validation and column type checks as `sortBy`.
 *
 * @throws {TypeError} If `items` or `keys` is not an array, a key spec has an invalid
 *   shape, a string key is used on a non-object item, a key produces `NaN` or an
 *   unsupported type, or a key column mixes value types.
 * @throws {RangeError} If a key spec's `order` is not `'asc'`/`'desc'` or `nulls` is
 *   not `'first'`/`'last'`.
 */
export function isSortedBy<T>(items: readonly T[], keys: readonly SortKey<T>[]): boolean {
  if (!Array.isArray(items)) {
    throw new TypeError('isSortedBy: expected items to be an array');
  }
  const specs = parseKeys(keys, 'isSortedBy');
  const n = items.length;
  if (n <= 1 || specs.length === 0) {
    return true;
  }

  const { columns, colTypes } = extractColumns(items, specs, 'isSortedBy');
  for (let i = 0; i < n - 1; i++) {
    for (let k = 0; k < specs.length; k++) {
      const colType = colTypes[k] ?? null;
      if (colType === null) continue;
      const col = columns[k];
      const spec = specs[k];
      if (col === undefined || spec === undefined) continue;
      const cmp = compareColumnValues(
        col[i] ?? null,
        col[i + 1] ?? null,
        spec.desc,
        spec.nullsFirst,
        colType,
      );
      if (cmp > 0) return false;
      if (cmp < 0) break;
    }
  }
  return true;
}
