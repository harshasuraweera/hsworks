/**
 * Split sequences into chunks, windows and partitions.
 */

const MAX_SAFE_INT = Number.MAX_SAFE_INTEGER;
const MAX_COUNT = 1_000_000;

/**
 * Options for {@link windows}.
 */
export interface WindowsOptions {
  /** Number of elements to advance between windows. Default `1`. */
  step?: number;
  /** Include trailing windows shorter than `size`. Default `false`. */
  partial?: boolean;
}

function assertArray<T>(items: readonly T[], fnName: string): void {
  if (!Array.isArray(items)) {
    throw new TypeError(
      `${fnName}: expected items to be an array, got ${items === null ? 'null' : typeof items}`,
    );
  }
}

function assertPositiveInt(value: unknown, name: string, max: number, fnName: string): number {
  if (typeof value !== 'number') {
    throw new TypeError(
      `${fnName}: ${name} must be a number, got ${value === null ? 'null' : typeof value}`,
    );
  }
  if (!Number.isInteger(value) || value < 1 || value > max) {
    throw new RangeError(`${fnName}: ${name} must be an integer between 1 and ${max}`);
  }
  return value;
}

function copySlice<T>(items: readonly T[], start: number, end: number): T[] {
  const len = end - start;
  const out = new Array<T>(len);
  for (let i = 0; i < len; i += 1) {
    // Explicit index read materializes sparse array holes as undefined.
    out[i] = items[start + i] as T;
  }
  return out;
}

/**
 * Split `items` into consecutive chunks of `size` elements.
 * Only the final chunk may be shorter than `size`.
 *
 * @throws {TypeError} If `items` is not an array or `size` is not a number.
 * @throws {RangeError} If `size` is not an integer between `1` and `Number.MAX_SAFE_INTEGER`.
 */
export function chunk<T>(items: readonly T[], size: number): T[][] {
  assertArray(items, 'chunk');
  const chunkSize = assertPositiveInt(size, 'size', MAX_SAFE_INT, 'chunk');

  const n = items.length;
  if (n === 0) return [];

  const result: T[][] = [];
  for (let i = 0; i < n; i += chunkSize) {
    const end = chunkSize > n - i ? n : i + chunkSize;
    result.push(copySlice(items, i, end));
  }
  return result;
}

/**
 * Split `items` into exactly `count` balanced chunks, preserving order.
 * When `items.length` is not divisible by `count`, the first `items.length % count`
 * chunks receive one extra element. Trailing chunks are empty when `items.length < count`.
 *
 * @throws {TypeError} If `items` is not an array or `count` is not a number.
 * @throws {RangeError} If `count` is not an integer between `1` and `1_000_000`.
 */
export function chunkInto<T>(items: readonly T[], count: number): T[][] {
  assertArray(items, 'chunkInto');
  const numChunks = assertPositiveInt(count, 'count', MAX_COUNT, 'chunkInto');

  const n = items.length;
  const base = Math.floor(n / numChunks);
  const extra = n % numChunks;

  const result = new Array<T[]>(numChunks);
  let offset = 0;
  for (let i = 0; i < numChunks; i += 1) {
    const len = i < extra ? base + 1 : base;
    result[i] = copySlice(items, offset, offset + len);
    offset += len;
  }
  return result;
}

/**
 * Generate sliding windows of `size` elements across `items`.
 * Window `k` starts at index `k * step`. By default only full windows of length
 * `size` are returned; set `partial: true` to include trailing shorter windows.
 *
 * @throws {TypeError} If `items` is not an array, `size` or `step` is not a number,
 *   `options` is not an object, or `partial` is not a boolean.
 * @throws {RangeError} If `size` or `step` is not an integer between `1` and `Number.MAX_SAFE_INTEGER`.
 */
export function windows<T>(items: readonly T[], size: number, options?: WindowsOptions): T[][] {
  assertArray(items, 'windows');
  const winSize = assertPositiveInt(size, 'size', MAX_SAFE_INT, 'windows');

  let step = 1;
  let partial = false;
  if (options !== undefined) {
    if (typeof options !== 'object' || options === null || Array.isArray(options)) {
      throw new TypeError('windows: options must be an object');
    }
    if (options.step !== undefined) {
      step = assertPositiveInt(options.step, 'step', MAX_SAFE_INT, 'windows');
    }
    if (options.partial !== undefined) {
      if (typeof options.partial !== 'boolean') {
        throw new TypeError('windows: partial must be a boolean');
      }
      partial = options.partial;
    }
  }

  const n = items.length;
  if (n === 0 || (!partial && winSize > n)) return [];

  const result: T[][] = [];
  if (partial) {
    for (let start = 0; start < n; start += step) {
      const end = winSize > n - start ? n : start + winSize;
      result.push(copySlice(items, start, end));
    }
  } else {
    const limit = n - winSize;
    for (let start = 0; start <= limit; start += step) {
      result.push(copySlice(items, start, start + winSize));
    }
  }
  return result;
}

/**
 * Split `items` into `[matching, nonMatching]` according to `predicate`.
 * `predicate` is called once per element in order with only the element.
 *
 * @throws {TypeError} If `items` is not an array, `predicate` is not a function,
 *   or `predicate` returns a non-boolean value.
 */
export function partition<T>(items: readonly T[], predicate: (item: T) => boolean): [T[], T[]] {
  assertArray(items, 'partition');
  if (typeof predicate !== 'function') {
    throw new TypeError(
      `partition: predicate must be a function, got ${predicate === null ? 'null' : typeof predicate}`,
    );
  }

  const matching: T[] = [];
  const nonMatching: T[] = [];
  const len = items.length;
  for (let i = 0; i < len; i += 1) {
    const item = items[i] as T;
    const matched = predicate(item);
    if (typeof matched !== 'boolean') {
      throw new TypeError(
        `partition: predicate must return a boolean, got ${matched === null ? 'null' : typeof matched}`,
      );
    }
    if (matched) {
      matching.push(item);
    } else {
      nonMatching.push(item);
    }
  }
  return [matching, nonMatching];
}
