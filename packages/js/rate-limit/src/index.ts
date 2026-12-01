/**
 * Token bucket and sliding window rate limiters with injectable time and sleep.
 * @packageDocumentation
 */

/** Outcome of a consume attempt. `remaining` and `retryAfterMs` are integers. */
export interface RateLimitResult {
  /** Whether the requested units were granted. */
  allowed: boolean;
  /** Whole units still available after the attempt. */
  remaining: number;
  /** Milliseconds to wait before the same request can succeed; 0 when allowed. */
  retryAfterMs: number;
}

/** Options shared by both limiters. */
export interface LimiterOptions {
  /** Clock in milliseconds. Defaults to `performance.now()` with a `Date.now()` fallback. */
  now?: () => number;
  /** Sleep in milliseconds. Defaults to a `setTimeout` based sleep. Receives the abort signal. */
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
}

/** Options for {@link TokenBucket}. */
export interface TokenBucketOptions extends LimiterOptions {
  /** Maximum tokens held; a positive safe integer. */
  capacity: number;
  /** Tokens added per second; a positive finite number. */
  refillPerSecond: number;
  /** Starting tokens in `[0, capacity]`. Defaults to `capacity`. */
  initial?: number;
}

/** Options for {@link SlidingWindow}. */
export interface SlidingWindowOptions extends LimiterOptions {
  /** Units allowed per window; a positive integer, at most 1,000,000. */
  limit: number;
  /** Window length in milliseconds; a positive finite number. */
  windowMs: number;
}

/** Options for `acquire`. */
export interface AcquireOptions {
  /** Aborts the wait. `acquire` rejects with `signal.reason`. */
  signal?: AbortSignal;
}

const MAX_LIMIT = 1_000_000;
const MAX_TIMER = 2_147_483_647;
const MAX_SAFE = Number.MAX_SAFE_INTEGER;

function checkObject(value: unknown, name: string): Record<string, unknown> {
  if (typeof value !== 'object' || value === null) {
    throw new TypeError(`${name} must be an object`);
  }
  return value as Record<string, unknown>;
}

function checkNumber(value: unknown, name: string): number {
  if (typeof value !== 'number') {
    throw new TypeError(`${name} must be a number`);
  }
  return value;
}

function checkPositiveInteger(value: unknown, name: string): number {
  const n = checkNumber(value, name);
  if (!Number.isSafeInteger(n) || n < 1) {
    throw new RangeError(`${name} must be a positive safe integer`);
  }
  return n;
}

function checkPositiveFinite(value: unknown, name: string): number {
  const n = checkNumber(value, name);
  if (!Number.isFinite(n) || n <= 0) {
    throw new RangeError(`${name} must be a positive finite number`);
  }
  return n;
}

function checkFunction<T>(value: unknown, name: string): T | undefined {
  if (value === undefined) {
    return undefined;
  }
  if (typeof value !== 'function') {
    throw new TypeError(`${name} must be a function`);
  }
  return value as T;
}

function checkCount(value: unknown, max: number, name: string): number {
  const n = value === undefined ? 1 : checkNumber(value, 'n');
  if (!Number.isSafeInteger(n) || n < 1 || n > max) {
    throw new RangeError(`n must be an integer from 1 to ${name} (${max})`);
  }
  return n;
}

function checkSignal(options: unknown): AbortSignal | undefined {
  if (options === undefined) {
    return undefined;
  }
  const signal = checkObject(options, 'options').signal;
  if (signal === undefined) {
    return undefined;
  }
  const s = checkObject(signal, 'signal');
  if (typeof s.aborted !== 'boolean' || typeof s.addEventListener !== 'function') {
    throw new TypeError('signal must be an AbortSignal');
  }
  return signal as AbortSignal;
}

function defaultNow(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

function defaultSleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    const onAbort = (): void => {
      clearTimeout(timer);
      reject(signal?.reason);
    };
    const timer = setTimeout(
      () => {
        signal?.removeEventListener('abort', onAbort);
        resolve();
      },
      Math.min(Math.max(ms, 0), MAX_TIMER),
    );
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

function toRetry(ms: number): number {
  // Always at least 1 for a denied call so a retry loop cannot spin; capped at a safe integer.
  return Math.min(Math.max(Math.ceil(ms), 1), MAX_SAFE);
}

/** A monotonic view of a caller supplied clock: a clock that goes backwards stands still. */
class Clock {
  private last: number;

  constructor(private readonly read: () => number) {
    this.last = this.sample();
  }

  private sample(): number {
    const t = checkNumber(this.read(), 'now()');
    if (!Number.isFinite(t)) {
      throw new RangeError('now() must return a finite number');
    }
    return t;
  }

  peek(): number {
    return this.last;
  }

  tick(): number {
    const t = this.sample();
    if (t > this.last) {
      this.last = t;
    }
    return this.last;
  }
}

function abortable<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) {
    return promise;
  }
  return new Promise<T>((resolve, reject) => {
    const onAbort = (): void => reject(signal.reason);
    signal.addEventListener('abort', onAbort, { once: true });
    promise.then(
      (value) => {
        signal.removeEventListener('abort', onAbort);
        resolve(value);
      },
      (error) => {
        signal.removeEventListener('abort', onAbort);
        reject(error);
      },
    );
  });
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw signal.reason;
  }
}

/** FIFO queue: only the caller at the head touches the limiter. */
class Gate {
  private tail: Promise<void> = Promise.resolve();

  async run(
    signal: AbortSignal | undefined,
    attempt: () => RateLimitResult,
    sleep: (ms: number, signal?: AbortSignal) => Promise<void>,
  ): Promise<RateLimitResult> {
    throwIfAborted(signal);
    const prev = this.tail;
    let release!: () => void;
    this.tail = new Promise<void>((resolve) => {
      release = resolve;
    });
    try {
      await abortable(prev, signal);
    } catch (error) {
      // Leave the queue, but keep successors behind the callers still ahead of us.
      prev.then(release);
      throw error;
    }
    try {
      for (;;) {
        throwIfAborted(signal);
        const result = attempt();
        if (result.allowed) {
          return result;
        }
        await abortable(Promise.resolve(sleep(result.retryAfterMs, signal)), signal);
      }
    } finally {
      release();
    }
  }
}

/**
 * Token bucket: holds up to `capacity` tokens, refilled continuously at `refillPerSecond`.
 *
 * @throws {TypeError} If an option has the wrong type.
 * @throws {RangeError} If `capacity` or `refillPerSecond` is not positive, or `initial` is outside `[0, capacity]`.
 */
export class TokenBucket {
  private readonly capacity: number;
  private readonly refillPerSecond: number;
  private readonly initial: number;
  private readonly clock: Clock;
  private readonly sleeper: (ms: number, signal?: AbortSignal) => Promise<void>;
  private readonly gate = new Gate();
  private tokens: number;
  private last: number;

  constructor(options: TokenBucketOptions) {
    const o = checkObject(options, 'options');
    this.capacity = checkPositiveInteger(o.capacity, 'capacity');
    this.refillPerSecond = checkPositiveFinite(o.refillPerSecond, 'refillPerSecond');
    if (o.initial === undefined) {
      this.initial = this.capacity;
    } else {
      const initial = checkNumber(o.initial, 'initial');
      if (!(initial >= 0 && initial <= this.capacity)) {
        throw new RangeError('initial must be a number from 0 to capacity');
      }
      this.initial = initial;
    }
    const now = checkFunction<() => number>(o.now, 'now');
    this.sleeper =
      checkFunction<(ms: number, signal?: AbortSignal) => Promise<void>>(o.sleep, 'sleep') ??
      defaultSleep;
    this.clock = new Clock(now ?? defaultNow);
    this.tokens = this.initial;
    this.last = this.clock.peek();
  }

  /**
   * Takes `n` tokens if available, without waiting.
   *
   * @param n Whole tokens to take, from 1 to `capacity`. Defaults to 1.
   * @throws {TypeError} If `n` is not a number.
   * @throws {RangeError} If `n` is not an integer from 1 to `capacity`.
   */
  tryConsume(n?: number): RateLimitResult {
    const count = checkCount(n, this.capacity, 'capacity');
    const t = this.clock.tick();
    if (t > this.last) {
      this.tokens = Math.min(
        this.capacity,
        this.tokens + ((t - this.last) * this.refillPerSecond) / 1000,
      );
      this.last = t;
    }
    if (this.tokens >= count) {
      this.tokens -= count;
      return { allowed: true, remaining: Math.floor(this.tokens), retryAfterMs: 0 };
    }
    return {
      allowed: false,
      remaining: Math.floor(this.tokens),
      retryAfterMs: toRetry(((count - this.tokens) * 1000) / this.refillPerSecond),
    };
  }

  /**
   * Waits, first come first served, until `n` tokens are taken.
   *
   * @param n Whole tokens to take, from 1 to `capacity`. Defaults to 1.
   * @param options `signal` aborts the wait; the promise rejects with `signal.reason`.
   * @throws {TypeError} If `n` or `options` has the wrong type.
   * @throws {RangeError} If `n` is not an integer from 1 to `capacity`.
   */
  async acquire(n?: number, options?: AcquireOptions): Promise<RateLimitResult> {
    const count = checkCount(n, this.capacity, 'capacity');
    const signal = checkSignal(options);
    return this.gate.run(signal, () => this.tryConsume(count), this.sleeper);
  }

  /** Restores the initial token count and restarts refill from the current time. */
  reset(): void {
    this.tokens = this.initial;
    this.last = this.clock.tick();
  }
}

/**
 * Sliding window log: at most `limit` units in any span of `windowMs`.
 *
 * @throws {TypeError} If an option has the wrong type.
 * @throws {RangeError} If `limit` is not an integer from 1 to 1,000,000 or `windowMs` is not positive and finite.
 */
export class SlidingWindow {
  private readonly limit: number;
  private readonly windowMs: number;
  private readonly clock: Clock;
  private readonly sleeper: (ms: number, signal?: AbortSignal) => Promise<void>;
  private readonly gate = new Gate();
  private entries: number[] = [];
  private head = 0;

  constructor(options: SlidingWindowOptions) {
    const o = checkObject(options, 'options');
    this.limit = checkPositiveInteger(o.limit, 'limit');
    if (this.limit > MAX_LIMIT) {
      throw new RangeError(`limit must be at most ${MAX_LIMIT}`);
    }
    this.windowMs = checkPositiveFinite(o.windowMs, 'windowMs');
    const now = checkFunction<() => number>(o.now, 'now');
    this.sleeper =
      checkFunction<(ms: number, signal?: AbortSignal) => Promise<void>>(o.sleep, 'sleep') ??
      defaultSleep;
    this.clock = new Clock(now ?? defaultNow);
  }

  /**
   * Records `n` units if the window has room, without waiting.
   *
   * @param n Units to record, from 1 to `limit`. Defaults to 1.
   * @throws {TypeError} If `n` is not a number.
   * @throws {RangeError} If `n` is not an integer from 1 to `limit`.
   */
  tryConsume(n?: number): RateLimitResult {
    const count = checkCount(n, this.limit, 'limit');
    const t = this.clock.tick();
    const cutoff = t - this.windowMs;
    const entries = this.entries;
    while (this.head < entries.length && (entries[this.head] as number) <= cutoff) {
      this.head++;
    }
    if (this.head >= 4096 && this.head * 2 >= entries.length) {
      entries.splice(0, this.head);
      this.head = 0;
    }
    const used = entries.length - this.head;
    if (used + count <= this.limit) {
      for (let i = 0; i < count; i++) {
        entries.push(t);
      }
      return { allowed: true, remaining: this.limit - used - count, retryAfterMs: 0 };
    }
    const k = used + count - this.limit;
    const expires = (entries[this.head + k - 1] as number) + this.windowMs - t;
    return { allowed: false, remaining: this.limit - used, retryAfterMs: toRetry(expires) };
  }

  /**
   * Waits, first come first served, until `n` units are recorded.
   *
   * @param n Units to record, from 1 to `limit`. Defaults to 1.
   * @param options `signal` aborts the wait; the promise rejects with `signal.reason`.
   * @throws {TypeError} If `n` or `options` has the wrong type.
   * @throws {RangeError} If `n` is not an integer from 1 to `limit`.
   */
  async acquire(n?: number, options?: AcquireOptions): Promise<RateLimitResult> {
    const count = checkCount(n, this.limit, 'limit');
    const signal = checkSignal(options);
    return this.gate.run(signal, () => this.tryConsume(count), this.sleeper);
  }

  /** Clears every recorded unit. */
  reset(): void {
    this.entries = [];
    this.head = 0;
  }
}
