/**
 * Retry functions with exponential backoff and jitter.
 *
 * @packageDocumentation
 */

/** Jitter strategy applied to each backoff delay. */
export type Jitter = 'none' | 'full' | 'equal';

/** Information passed to the `onRetry` hook before each sleep. */
export interface RetryInfo {
  /** The error that made the attempt fail. */
  error: unknown;
  /** The attempt number that failed, starting at 1. */
  attempt: number;
  /** The delay in milliseconds about to be slept. */
  delay: number;
}

/** Options that control how a delay is computed. */
export interface DelayOptions {
  /** Delay before the first retry, in milliseconds. Default 100. */
  initialDelay?: number;
  /** Multiplier applied per attempt, at least 1. Default 2. */
  factor?: number;
  /** Upper bound for any delay, in milliseconds. Default 30000. */
  maxDelay?: number;
  /** Jitter strategy. Default `'full'`. */
  jitter?: Jitter;
  /** Random source returning a number in [0, 1). Default `Math.random`. */
  random?: () => number;
}

/** Options for {@link retry}. */
export interface RetryOptions extends DelayOptions {
  /** Retries after the first call (so up to `retries + 1` calls). Default 3. */
  retries?: number;
  /** Decides whether a failed attempt is retried. Default: always retry. */
  shouldRetry?: (error: unknown, attempt: number) => boolean | Promise<boolean>;
  /** Called after the delay is computed and before sleeping. */
  onRetry?: (info: RetryInfo) => void | Promise<void>;
  /** Cancels the retry loop. A running `fn` is not interrupted. */
  signal?: AbortSignal;
  /** Sleep implementation. Default is `setTimeout` based and honours `signal`. */
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
}

interface ResolvedDelay {
  initialDelay: number;
  factor: number;
  maxDelay: number;
  jitter: Jitter;
  random: () => number;
}

const MAX_SAFE = Number.MAX_SAFE_INTEGER;
const MAX_TIMER = 2_147_483_647;
const MAX_DIRECT_STEPS = 1024;

function readObject(options: unknown): Record<string, unknown> {
  if (options === undefined) return {};
  if (typeof options !== 'object' || options === null) {
    throw new TypeError('options must be an object');
  }
  return options as Record<string, unknown>;
}

function readNumber(name: string, value: unknown, fallback: number, min: number): number {
  if (value === undefined) return fallback;
  if (typeof value !== 'number') throw new TypeError(`${name} must be a number`);
  if (!Number.isFinite(value) || value < min) {
    throw new RangeError(`${name} must be a finite number >= ${min}`);
  }
  return value;
}

function readFunction<F>(name: string, value: unknown): F | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== 'function') throw new TypeError(`${name} must be a function`);
  return value as F;
}

function resolveDelay(o: Record<string, unknown>): ResolvedDelay {
  const initialDelay = readNumber('initialDelay', o.initialDelay, 100, 0);
  const factor = readNumber('factor', o.factor, 2, 1);
  const maxDelay = readNumber('maxDelay', o.maxDelay, 30000, 0);
  let jitter: Jitter = 'full';
  if (o.jitter !== undefined) {
    if (typeof o.jitter !== 'string') throw new TypeError('jitter must be a string');
    if (o.jitter !== 'none' && o.jitter !== 'full' && o.jitter !== 'equal') {
      throw new RangeError("jitter must be 'none', 'full' or 'equal'");
    }
    jitter = o.jitter;
  }
  const random = readFunction<() => number>('random', o.random) ?? Math.random;
  return { initialDelay, factor, maxDelay, jitter, random };
}

function delayFor(failedAttempt: number, c: ResolvedDelay): number {
  let base = Math.min(c.initialDelay, c.maxDelay);
  const steps = failedAttempt - 1;
  if (c.factor > 1 && base > 0 && base < c.maxDelay) {
    const direct = Math.min(steps, MAX_DIRECT_STEPS);
    for (let i = 0; i < direct && base < c.maxDelay; i++) {
      base = Math.min(base * c.factor, c.maxDelay);
    }
    if (base < c.maxDelay && steps > direct) {
      base = Math.min(base * c.factor ** (steps - direct), c.maxDelay);
    }
  }
  if (c.jitter === 'none') return Math.floor(base);
  const r = c.random();
  if (typeof r !== 'number') throw new TypeError('random() must return a number');
  if (!(r >= 0 && r < 1)) throw new RangeError('random() must return a number in [0, 1)');
  const value = c.jitter === 'full' ? r * base : base / 2 + r * (base / 2);
  return Math.floor(value);
}

/**
 * Computes the delay in milliseconds to wait after a failed attempt.
 *
 * @param failedAttempt - The attempt that failed, a positive safe integer (1 for the first).
 * @param options - Delay options: `initialDelay`, `factor`, `maxDelay`, `jitter`, `random`.
 * @returns An integer number of milliseconds.
 * @throws {TypeError} If an option has the wrong type or `failedAttempt` is not a number.
 * @throws {RangeError} If a value is out of range, `jitter` is unknown, or `random()` is outside [0, 1).
 */
export function computeDelay(failedAttempt: number, options?: DelayOptions): number {
  if (typeof failedAttempt !== 'number') throw new TypeError('failedAttempt must be a number');
  if (!Number.isInteger(failedAttempt) || failedAttempt < 1 || failedAttempt > MAX_SAFE) {
    throw new RangeError('failedAttempt must be an integer from 1 to 2^53 - 1');
  }
  return delayFor(failedAttempt, resolveDelay(readObject(options)));
}

function throwIfAborted(signal: AbortSignal | undefined): void {
  if (signal?.aborted) throw signal.reason;
}

function defaultSleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted) {
      reject(signal.reason);
      return;
    }
    let remaining = ms;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onAbort = (): void => {
      clearTimeout(timer);
      reject(signal?.reason);
    };
    const step = (): void => {
      if (remaining <= 0) {
        signal?.removeEventListener('abort', onAbort);
        resolve();
        return;
      }
      const chunk = Math.min(remaining, MAX_TIMER);
      remaining -= chunk;
      timer = setTimeout(step, chunk);
    };
    signal?.addEventListener('abort', onAbort, { once: true });
    step();
  });
}

/**
 * Calls `fn` until it succeeds, retrying failures with exponential backoff and jitter.
 *
 * @param fn - Called with the attempt number (starting at 1). May be sync or async.
 * @param options - See {@link RetryOptions}.
 * @returns The value `fn` returned (or resolved with) on the first successful attempt.
 * @throws The last error, unchanged, when all attempts fail or `shouldRetry` returns false;
 * `signal.reason` when aborted; any error thrown by `shouldRetry` or `onRetry`.
 * @throws {TypeError} If `fn` is not a function or an option has the wrong type.
 * @throws {RangeError} If an option is out of range or `random()` is outside [0, 1).
 */
export async function retry<T>(
  fn: (attempt: number) => T | Promise<T>,
  options?: RetryOptions,
): Promise<T> {
  if (typeof fn !== 'function') throw new TypeError('fn must be a function');
  const o = readObject(options);
  const retries = readNumber('retries', o.retries, 3, 0);
  if (!Number.isInteger(retries) || retries > MAX_SAFE) {
    throw new RangeError('retries must be an integer from 0 to 2^53 - 1');
  }
  const delayConfig = resolveDelay(o);
  const shouldRetry = readFunction<NonNullable<RetryOptions['shouldRetry']>>(
    'shouldRetry',
    o.shouldRetry,
  );
  const onRetry = readFunction<NonNullable<RetryOptions['onRetry']>>('onRetry', o.onRetry);
  const sleep = readFunction<NonNullable<RetryOptions['sleep']>>('sleep', o.sleep) ?? defaultSleep;
  let signal: AbortSignal | undefined;
  if (o.signal !== undefined) {
    const s = o.signal as AbortSignal | null;
    if (typeof s !== 'object' || s === null || typeof s.aborted !== 'boolean') {
      throw new TypeError('signal must be an AbortSignal');
    }
    signal = s;
  }

  for (let attempt = 1; ; attempt++) {
    throwIfAborted(signal);
    let error: unknown;
    try {
      return await fn(attempt);
    } catch (e) {
      error = e;
    }
    if (attempt > retries) throw error;
    if (shouldRetry && !(await shouldRetry(error, attempt))) throw error;
    const delay = delayFor(attempt, delayConfig);
    if (onRetry) await onRetry({ error, attempt, delay });
    throwIfAborted(signal);
    await sleep(delay, signal);
  }
}
