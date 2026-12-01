/**
 * Options for {@link LRUCache}.
 */
export interface LRUOptions<K, V> {
  /** Maximum number of entries. A positive integer, at most `2**53 - 1`. */
  maxSize: number;
  /** Called with `(key, value)` for every entry evicted by `set` or `resize`. */
  onEvict?: (key: K, value: V) => void;
}

function checkMaxSize(maxSize: unknown): number {
  if (typeof maxSize !== 'number') {
    throw new TypeError('maxSize must be a number');
  }
  if (!Number.isSafeInteger(maxSize) || maxSize < 1) {
    throw new RangeError('maxSize must be a positive integer no greater than 2**53 - 1');
  }
  return maxSize;
}

/**
 * A least-recently-used cache with a fixed maximum size and O(1) operations.
 *
 * Keys use `Map` semantics (SameValueZero). Entries are kept in a `Map` with the
 * least recently used entry first.
 *
 * @throws {TypeError} If `options` is not an object, `maxSize` is not a number or `onEvict` is not a function.
 * @throws {RangeError} If `maxSize` is not a positive integer no greater than `2**53 - 1`.
 */
export class LRUCache<K, V> {
  #map = new Map<K, V>();
  #maxSize: number;
  readonly #onEvict: ((key: K, value: V) => void) | undefined;

  constructor(options: LRUOptions<K, V>) {
    if (typeof options !== 'object' || options === null) {
      throw new TypeError('options must be an object');
    }
    this.#maxSize = checkMaxSize(options.maxSize);
    const onEvict = options.onEvict;
    if (onEvict !== undefined && typeof onEvict !== 'function') {
      throw new TypeError('onEvict must be a function');
    }
    this.#onEvict = onEvict;
  }

  /** Number of entries currently stored. */
  get size(): number {
    return this.#map.size;
  }

  /** Maximum number of entries. */
  get maxSize(): number {
    return this.#maxSize;
  }

  /** Returns the value for `key` and marks it most recently used, or `undefined` on a miss. */
  get(key: K): V | undefined {
    const map = this.#map;
    if (!map.has(key)) return undefined;
    const value = map.get(key) as V;
    map.delete(key);
    map.set(key, value);
    return value;
  }

  /** Returns the value for `key` without changing recency, or `undefined` on a miss. */
  peek(key: K): V | undefined {
    return this.#map.get(key);
  }

  /** Returns whether `key` is present, without changing recency. */
  has(key: K): boolean {
    return this.#map.has(key);
  }

  /**
   * Stores `value` under `key` as the most recently used entry. If the cache then
   * exceeds `maxSize`, the least recently used entry is removed and passed to `onEvict`.
   * Replacing an existing key never evicts. An exception from `onEvict` propagates
   * after the cache is already consistent.
   */
  set(key: K, value: V): this {
    const map = this.#map;
    map.delete(key);
    map.set(key, value);
    if (map.size > this.#maxSize) {
      this.#evict(map.size - this.#maxSize);
    }
    return this;
  }

  /** Removes `key` without calling `onEvict`. Returns whether it existed. */
  delete(key: K): boolean {
    return this.#map.delete(key);
  }

  /** Removes every entry without calling `onEvict`. */
  clear(): void {
    this.#map.clear();
  }

  /**
   * Changes `maxSize`. When shrinking, evicts from the least recently used end and
   * calls `onEvict` for each entry in that order.
   *
   * @throws {TypeError} If `maxSize` is not a number.
   * @throws {RangeError} If `maxSize` is not a positive integer no greater than `2**53 - 1`.
   */
  resize(maxSize: number): void {
    this.#maxSize = checkMaxSize(maxSize);
    if (this.#map.size > maxSize) {
      this.#evict(this.#map.size - maxSize);
    }
  }

  /** Snapshot of keys, most recently used first. */
  keys(): K[] {
    return [...this.#map.keys()].reverse();
  }

  /** Snapshot of values, most recently used first. */
  values(): V[] {
    return [...this.#map.values()].reverse();
  }

  /** Snapshot of `[key, value]` pairs, most recently used first. */
  entries(): [K, V][] {
    return [...this.#map.entries()].reverse();
  }

  #evict(count: number): void {
    const removed: [K, V][] = [];
    const iterator = this.#map.entries();
    for (let i = 0; i < count; i++) {
      removed.push(iterator.next().value as [K, V]);
    }
    for (const [key] of removed) this.#map.delete(key);
    const onEvict = this.#onEvict;
    if (onEvict !== undefined) {
      for (const [key, value] of removed) onEvict(key, value);
    }
  }
}
