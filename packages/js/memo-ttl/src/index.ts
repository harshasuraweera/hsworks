/**
 * Options for {@link memoize}.
 */
export interface MemoizeOptions<A extends unknown[]> {
  /** Time to live in milliseconds. Default `Infinity` (never expires). Must be `>= 0`; `0` never serves a cached value. */
  ttl?: number;
  /** Maximum number of entries. Default `Infinity`. Otherwise a positive safe integer. Least recently used entries are evicted first. */
  maxSize?: number;
  /** Custom key function. Must return a string, number, boolean, `null` or `undefined`. */
  key?: (...args: A) => string | number | boolean | null | undefined;
  /** When `true`, a cache hit renews the age of the entry. Default `false`. */
  refreshOnGet?: boolean;
  /** Clock in milliseconds. Default `Date.now`. */
  now?: () => number;
}

/**
 * A memoized function with cache control methods.
 */
export interface Memoized<A extends unknown[], R> {
  (...args: A): R;
  /** Removes the entry for these arguments. Returns whether one existed. */
  delete(...args: A): boolean;
  /** Returns whether an unexpired entry exists for these arguments. */
  has(...args: A): boolean;
  /** Removes every entry. */
  clear(): void;
  /** Number of unexpired entries. Expired entries are removed when read. */
  readonly size: number;
}

interface Entry {
  value: unknown;
  storedAt: number;
}

function encodeNumber(n: number): string {
  if (Number.isNaN(n)) return 'NaN';
  if (Object.is(n, -0)) return '0';
  return String(n);
}

function encodeItem(v: unknown, what: string): string {
  if (typeof v === 'string') return `s${v.length}:${v}`;
  if (typeof v === 'number') return `n${encodeNumber(v)};`;
  if (typeof v === 'boolean') return v ? 'b1' : 'b0';
  if (v === null || v === undefined) return 'z';
  throw new TypeError(
    `memoize: ${what} must be a string, number, boolean, null or undefined; pass a custom key option`,
  );
}

function validate<A extends unknown[]>(
  fn: unknown,
  options: unknown,
): { ttl: number; maxSize: number; opts: MemoizeOptions<A> } {
  if (typeof fn !== 'function') throw new TypeError('memoize: fn must be a function');
  if (options === undefined)
    return { ttl: Number.POSITIVE_INFINITY, maxSize: Number.POSITIVE_INFINITY, opts: {} };
  if (typeof options !== 'object' || options === null) {
    throw new TypeError('memoize: options must be an object');
  }
  const opts = options as MemoizeOptions<A>;
  let ttl = Number.POSITIVE_INFINITY;
  if (opts.ttl !== undefined) {
    if (typeof opts.ttl !== 'number') throw new TypeError('memoize: ttl must be a number');
    if (Number.isNaN(opts.ttl) || opts.ttl < 0) throw new RangeError('memoize: ttl must be >= 0');
    ttl = opts.ttl;
  }
  let maxSize = Number.POSITIVE_INFINITY;
  if (opts.maxSize !== undefined) {
    if (typeof opts.maxSize !== 'number') throw new TypeError('memoize: maxSize must be a number');
    if (
      opts.maxSize !== Number.POSITIVE_INFINITY &&
      !(Number.isSafeInteger(opts.maxSize) && opts.maxSize >= 1)
    ) {
      throw new RangeError('memoize: maxSize must be a positive integer or Infinity');
    }
    maxSize = opts.maxSize;
  }
  if (opts.key !== undefined && typeof opts.key !== 'function') {
    throw new TypeError('memoize: key must be a function');
  }
  if (opts.now !== undefined && typeof opts.now !== 'function') {
    throw new TypeError('memoize: now must be a function');
  }
  if (opts.refreshOnGet !== undefined && typeof opts.refreshOnGet !== 'boolean') {
    throw new TypeError('memoize: refreshOnGet must be a boolean');
  }
  return { ttl, maxSize, opts };
}

function isThenable(v: unknown): v is PromiseLike<unknown> {
  return (
    (typeof v === 'object' || typeof v === 'function') &&
    v !== null &&
    typeof (v as { then?: unknown }).then === 'function'
  );
}

/**
 * Memoizes `fn` with a per-entry time to live, an optional maximum size with
 * least-recently-used eviction and in-flight promise sharing.
 *
 * Default cache keys are built from primitive arguments (string, number,
 * boolean, `null`, `undefined`); `null` and `undefined` share one key, `-0` equals
 * `0` and `NaN` equals `NaN`. The argument count is part of the key.
 *
 * @param fn Function to memoize.
 * @param options Cache options.
 * @returns A function with the same signature plus `delete`, `has`, `clear` and `size`.
 * @throws {TypeError} If `fn`, `key`, `now` or an option has the wrong type, or when an
 * argument is not a primitive and no custom `key` is given.
 * @throws {RangeError} If `ttl` is negative or `NaN`, or `maxSize` is not a positive integer or `Infinity`.
 */
export function memoize<A extends unknown[], R>(
  fn: (...args: A) => R,
  options?: MemoizeOptions<A>,
): Memoized<A, R> {
  const { ttl, maxSize, opts } = validate<A>(fn, options);
  const refresh = opts.refreshOnGet === true;
  const clock = opts.now ?? Date.now;
  const keyFn = opts.key;
  const cache = new Map<string, Entry>();

  const keyOf = (args: A): string => {
    if (keyFn !== undefined) return encodeItem(keyFn(...args), 'custom key result');
    let out = `${args.length}#`;
    for (let i = 0; i < args.length; i++) out += encodeItem(args[i], `argument ${i}`);
    return out;
  };
  const expired = (e: Entry, t: number): boolean => ttl === 0 || t - e.storedAt >= ttl;

  const memoized = (...args: A): R => {
    const t = clock();
    const k = keyOf(args);
    const hit = cache.get(k);
    if (hit !== undefined) {
      if (!expired(hit, t)) {
        if (refresh) hit.storedAt = t;
        cache.delete(k);
        cache.set(k, hit);
        return hit.value as R;
      }
      cache.delete(k);
    }
    const value = fn(...args);
    const entry: Entry = { value, storedAt: t };
    cache.set(k, entry);
    if (cache.size > maxSize) {
      for (const oldest of cache.keys()) {
        cache.delete(oldest);
        break;
      }
    }
    if (isThenable(value)) {
      const drop = (): void => {
        if (cache.get(k) === entry) cache.delete(k);
      };
      try {
        value.then(undefined, drop);
      } catch {
        drop();
      }
    }
    return value;
  };

  Object.defineProperties(memoized, {
    delete: { value: (...args: A): boolean => cache.delete(keyOf(args)) },
    has: {
      value: (...args: A): boolean => {
        const t = clock();
        const e = cache.get(keyOf(args));
        return e !== undefined && !expired(e, t);
      },
    },
    clear: { value: (): void => cache.clear() },
    size: {
      get: (): number => {
        const t = clock();
        for (const [k, e] of cache) if (expired(e, t)) cache.delete(k);
        return cache.size;
      },
    },
  });
  return memoized as Memoized<A, R>;
}
