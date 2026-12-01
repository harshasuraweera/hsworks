/**
 * Wrap async operations with a timeout and cancellation.
 */

/** A pluggable timer. The default uses the global `setTimeout`. */
export interface Timer {
  setTimeout(callback: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

/** Options for {@link withTimeout}. */
export interface WithTimeoutOptions {
  /** Replaces the default timeout message. */
  message?: string;
  /** External signal. Aborting it rejects with `signal.reason` and cancels the work. */
  signal?: AbortSignal;
  /** Injectable timer, mainly for tests. */
  timer?: Timer;
}

/** Rejection reason used when the timer wins the race. */
export class OperationTimeoutError extends Error {
  /** The timeout in milliseconds. */
  readonly ms: number;

  constructor(ms: number, message?: string) {
    super(message ?? `Operation timed out after ${formatMs(ms)}ms`);
    this.name = 'OperationTimeoutError';
    this.ms = ms;
  }
}

function formatMs(ms: number): string {
  return Number.isInteger(ms) ? BigInt(ms).toString() : String(ms);
}

const MAX_DELAY = 2147483647;

interface DefaultHandle {
  id: ReturnType<typeof setTimeout> | undefined;
}

const defaultTimer: Timer = {
  setTimeout(callback, ms) {
    const handle: DefaultHandle = { id: undefined };
    const arm = (left: number): void => {
      handle.id = setTimeout(
        () => {
          if (left > MAX_DELAY) arm(left - MAX_DELAY);
          else callback();
        },
        Math.min(left, MAX_DELAY),
      );
    };
    arm(ms);
    return handle;
  },
  clearTimeout(handle) {
    clearTimeout((handle as DefaultHandle).id);
  },
};

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function validate(operation: unknown, ms: unknown, options: unknown): void {
  const isThenable = isObject(operation) && typeof operation.then === 'function';
  if (typeof operation !== 'function' && !isThenable) {
    throw new TypeError('operation must be a promise, thenable or function');
  }
  if (typeof ms !== 'number') throw new TypeError('ms must be a number');
  if (Number.isNaN(ms) || ms < 0) throw new RangeError('ms must be a non-negative number');
  if (options === undefined) return;
  if (!isObject(options)) throw new TypeError('options must be an object');
  const { message, signal, timer } = options;
  if (message !== undefined && typeof message !== 'string') {
    throw new TypeError('message must be a string');
  }
  if (
    signal !== undefined &&
    !(
      isObject(signal) &&
      typeof signal.aborted === 'boolean' &&
      typeof signal.addEventListener === 'function' &&
      typeof signal.removeEventListener === 'function'
    )
  ) {
    throw new TypeError('signal must be an AbortSignal');
  }
  if (
    timer !== undefined &&
    !(
      isObject(timer) &&
      typeof timer.setTimeout === 'function' &&
      typeof timer.clearTimeout === 'function'
    )
  ) {
    throw new TypeError('timer must have setTimeout and clearTimeout methods');
  }
}

/**
 * Race an operation against a timer.
 *
 * A function receives an `AbortSignal` that is aborted on timeout or external abort. A promise or
 * thenable is raced as is and cannot be cancelled; a late result is ignored.
 *
 * @param operation A promise, thenable, or function `(signal) => value | PromiseLike`.
 * @param ms Timeout in milliseconds, from 0 up to `Infinity` (no timer is created).
 * @param options `message`, an external `signal` and an injectable `timer`.
 * @returns The operation's result.
 * @throws {TypeError} Synchronously, for an invalid `operation`, `ms` type or option.
 * @throws {RangeError} Synchronously, if `ms` is negative or `NaN`.
 * @throws {OperationTimeoutError} (rejection) if the timer wins.
 * @throws The `signal.reason` (rejection) on external abort; the operation's own error unchanged.
 */
export function withTimeout<T>(
  operation: Promise<T> | PromiseLike<T> | ((signal: AbortSignal) => T | PromiseLike<T>),
  ms: number,
  options?: WithTimeoutOptions,
): Promise<T> {
  validate(operation, ms, options);
  const external = options?.signal;
  const timer = options?.timer ?? defaultTimer;
  const message = options?.message;

  return new Promise<T>((resolve, reject) => {
    if (external?.aborted) {
      reject(external.reason);
      return;
    }
    const controller = typeof operation === 'function' ? new AbortController() : undefined;
    let settled = false;
    let armed = false;
    let handle: unknown;

    const finish = (action: () => void): void => {
      if (settled) return;
      settled = true;
      if (armed) {
        armed = false;
        timer.clearTimeout(handle);
      }
      external?.removeEventListener('abort', onAbort);
      action();
    };
    const onAbort = (): void => {
      finish(() => {
        reject(external?.reason);
        controller?.abort(external?.reason);
      });
    };

    if (ms !== Number.POSITIVE_INFINITY) {
      handle = timer.setTimeout(() => {
        armed = false;
        finish(() => {
          const error = new OperationTimeoutError(ms, message);
          reject(error);
          controller?.abort(error);
        });
      }, ms);
      armed = true;
    }
    external?.addEventListener('abort', onAbort);

    let pending: T | PromiseLike<T>;
    try {
      pending =
        typeof operation === 'function'
          ? operation((controller as AbortController).signal)
          : operation;
    } catch (error) {
      finish(() => reject(error));
      return;
    }
    Promise.resolve(pending).then(
      (value) => finish(() => resolve(value)),
      (error: unknown) => finish(() => reject(error)),
    );
  });
}
