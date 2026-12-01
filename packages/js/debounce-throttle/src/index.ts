/**
 * Debounce and throttle with leading, trailing and maxWait options, built on
 * one exactly specified state machine and an injectable scheduler.
 */

/** Clock and timer source. Inject one to test timing without real waiting. */
export interface Scheduler {
  /** Current time in milliseconds. Must be monotonic. */
  now(): number;
  /** Run `callback` once after `ms` milliseconds and return a handle. */
  setTimeout(callback: () => void, ms: number): unknown;
  /** Cancel a timer created by `setTimeout`. */
  clearTimeout(handle: unknown): void;
}

/** Options for {@link debounce}. */
export interface DebounceOptions {
  /** Invoke on the leading edge of the wait. Default `false`. */
  leading?: boolean;
  /** Invoke on the trailing edge of the wait. Default `true`. */
  trailing?: boolean;
  /** Longest time in ms `fn` may be delayed. Raised to `wait` when smaller. */
  maxWait?: number;
  /** Clock and timer source. Defaults to the global timers. */
  scheduler?: Scheduler;
}

/** Options for {@link throttle}. */
export interface ThrottleOptions {
  /** Invoke on the leading edge of the interval. Default `true`. */
  leading?: boolean;
  /** Invoke on the trailing edge of the interval. Default `true`. */
  trailing?: boolean;
  /** Clock and timer source. Defaults to the global timers. */
  scheduler?: Scheduler;
}

/** A debounced or throttled function with control methods. */
export interface Debounced<A extends unknown[], R> {
  /** Schedule an invocation. Returns the result of the most recent invocation, or `undefined` before the first. */
  (...args: A): R | undefined;
  /** Drop any pending invocation and reset all state. */
  cancel(): void;
  /** Run a pending trailing invocation now. Returns the latest result. */
  flush(): R | undefined;
  /** Whether a timer is currently waiting. */
  pending(): boolean;
}

const MAX_TIMER_MS = 2147483647;

const defaultScheduler: Scheduler = {
  now(): number {
    return typeof performance !== 'undefined' && typeof performance.now === 'function'
      ? performance.now()
      : Date.now();
  },
  setTimeout(callback, ms) {
    // Timers above 2^31-1 ms fire immediately in most runtimes. The state
    // machine re-arms when woken early, so clamping is safe.
    return setTimeout(callback, Math.min(ms, MAX_TIMER_MS));
  },
  clearTimeout(handle) {
    clearTimeout(handle as ReturnType<typeof setTimeout>);
  },
};

function checkDuration(name: string, value: unknown): number {
  if (typeof value !== 'number') {
    throw new TypeError(`${name} must be a number`);
  }
  if (!Number.isFinite(value) || value < 0) {
    throw new RangeError(`${name} must be a finite number >= 0`);
  }
  return value;
}

function ownValue(options: object | undefined, key: string): unknown {
  if (options === undefined || !Object.prototype.hasOwnProperty.call(options, key)) {
    return undefined;
  }
  return (options as Record<string, unknown>)[key];
}

function checkBool(options: object | undefined, key: string, fallback: boolean): boolean {
  const value = ownValue(options, key);
  if (value === undefined) {
    return fallback;
  }
  if (typeof value !== 'boolean') {
    throw new TypeError(`options.${key} must be a boolean`);
  }
  return value;
}

function checkScheduler(options: object | undefined): Scheduler {
  const value = ownValue(options, 'scheduler');
  if (value === undefined) {
    return defaultScheduler;
  }
  if (typeof value !== 'object' || value === null) {
    throw new TypeError('options.scheduler must be an object');
  }
  const s = value as Record<string, unknown>;
  for (const method of ['now', 'setTimeout', 'clearTimeout']) {
    if (typeof s[method] !== 'function') {
      throw new TypeError(`options.scheduler.${method} must be a function`);
    }
  }
  return value as Scheduler;
}

function checkOptions(options: unknown): object | undefined {
  if (options === undefined) {
    return undefined;
  }
  if (typeof options !== 'object' || options === null || Array.isArray(options)) {
    throw new TypeError('options must be an object');
  }
  return options;
}

function checkFn<A extends unknown[], R>(fn: unknown): (...args: A) => R {
  if (typeof fn !== 'function') {
    throw new TypeError('fn must be a function');
  }
  return fn as (...args: A) => R;
}

function create<A extends unknown[], R>(
  fn: (...args: A) => R,
  wait: number,
  leading: boolean,
  trailing: boolean,
  maxWaitOption: number | undefined,
  scheduler: Scheduler,
): Debounced<A, R> {
  const maxing = maxWaitOption !== undefined;
  const maxWait = maxing ? Math.max(maxWaitOption, wait) : 0;

  let lastArgs: A | undefined;
  let lastCallTime: number | undefined;
  let lastInvokeTime = 0;
  let timerSet = false;
  let timerHandle: unknown;
  let result: R | undefined;

  const startTimer = (ms: number): void => {
    timerHandle = scheduler.setTimeout(timerExpired, ms);
    timerSet = true;
  };

  const invokeFunc = (time: number): R | undefined => {
    const args = lastArgs as A;
    lastArgs = undefined;
    lastInvokeTime = time;
    result = fn(...args);
    return result;
  };

  const leadingEdge = (time: number): R | undefined => {
    lastInvokeTime = time;
    startTimer(wait);
    return leading ? invokeFunc(time) : result;
  };

  const remainingWait = (time: number): number => {
    const waiting = wait - (time - (lastCallTime as number));
    return maxing ? Math.min(waiting, maxWait - (time - lastInvokeTime)) : waiting;
  };

  const shouldInvoke = (time: number): boolean => {
    if (lastCallTime === undefined) {
      return true;
    }
    const sinceCall = time - lastCallTime;
    return sinceCall >= wait || sinceCall < 0 || (maxing && time - lastInvokeTime >= maxWait);
  };

  const trailingEdge = (time: number): R | undefined => {
    timerSet = false;
    timerHandle = undefined;
    if (trailing && lastArgs !== undefined) {
      return invokeFunc(time);
    }
    lastArgs = undefined;
    return result;
  };

  function timerExpired(): void {
    const time = scheduler.now();
    if (shouldInvoke(time)) {
      trailingEdge(time);
    } else {
      startTimer(remainingWait(time));
    }
  }

  const call = (...args: A): R | undefined => {
    const time = scheduler.now();
    const isInvoking = shouldInvoke(time);
    lastArgs = args;
    lastCallTime = time;
    if (isInvoking) {
      if (!timerSet) {
        return leadingEdge(time);
      }
      if (maxing) {
        scheduler.clearTimeout(timerHandle);
        startTimer(wait);
        return invokeFunc(time);
      }
    }
    if (!timerSet) {
      startTimer(wait);
    }
    return result;
  };

  const cancel = (): void => {
    if (timerSet) {
      scheduler.clearTimeout(timerHandle);
    }
    lastInvokeTime = 0;
    lastArgs = undefined;
    lastCallTime = undefined;
    timerSet = false;
    timerHandle = undefined;
  };

  const flush = (): R | undefined => {
    if (!timerSet) {
      return result;
    }
    scheduler.clearTimeout(timerHandle);
    return trailingEdge(scheduler.now());
  };

  const pending = (): boolean => timerSet;

  return Object.assign(call, { cancel, flush, pending });
}

/**
 * Create a debounced version of `fn` that delays invocation until `wait`
 * milliseconds have passed since the last call.
 *
 * Only the arguments of the last call are used. `this` is not preserved.
 *
 * @param fn Function to debounce.
 * @param wait Delay in milliseconds, finite and >= 0.
 * @param options `leading` (default false), `trailing` (default true),
 * `maxWait` and `scheduler`. Only own properties are read.
 * @returns A function with `cancel`, `flush` and `pending` methods.
 * @throws {TypeError} If `fn` is not a function, `wait` or an option has the wrong type, or the scheduler lacks a method.
 * @throws {RangeError} If `wait` or `maxWait` is negative, `NaN` or infinite.
 */
export function debounce<A extends unknown[], R>(
  fn: (...args: A) => R,
  wait: number,
  options?: DebounceOptions,
): Debounced<A, R> {
  const f = checkFn<A, R>(fn);
  const w = checkDuration('wait', wait);
  const o = checkOptions(options);
  const leading = checkBool(o, 'leading', false);
  const trailing = checkBool(o, 'trailing', true);
  const rawMax = ownValue(o, 'maxWait');
  const maxWait = rawMax === undefined ? undefined : checkDuration('maxWait', rawMax);
  return create(f, w, leading, trailing, maxWait, checkScheduler(o));
}

/**
 * Create a throttled version of `fn` that runs at most once per `wait`
 * milliseconds. Equivalent to `debounce` with `maxWait` set to `wait` and
 * `leading` and `trailing` both true by default.
 *
 * @param fn Function to throttle.
 * @param wait Interval in milliseconds, finite and >= 0.
 * @param options `leading` (default true), `trailing` (default true) and
 * `scheduler`. Only own properties are read.
 * @returns A function with `cancel`, `flush` and `pending` methods.
 * @throws {TypeError} If `fn` is not a function, `wait` or an option has the wrong type, or the scheduler lacks a method.
 * @throws {RangeError} If `wait` is negative, `NaN` or infinite.
 */
export function throttle<A extends unknown[], R>(
  fn: (...args: A) => R,
  wait: number,
  options?: ThrottleOptions,
): Debounced<A, R> {
  const f = checkFn<A, R>(fn);
  const w = checkDuration('wait', wait);
  const o = checkOptions(options);
  const leading = checkBool(o, 'leading', true);
  const trailing = checkBool(o, 'trailing', true);
  return create(f, w, leading, trailing, w, checkScheduler(o));
}
