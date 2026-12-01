/**
 * Circuit breaker for unreliable calls with half-open probing.
 *
 * @packageDocumentation
 */

/** The three states of a circuit breaker. */
export type CircuitState = 'closed' | 'open' | 'half-open';

/** Options accepted by {@link CircuitBreaker}. */
export interface CircuitBreakerOptions {
  /** Consecutive failures that open the circuit. Integer >= 1, default 5. */
  failureThreshold?: number;
  /** Milliseconds the circuit stays open before probing. Finite and >= 0, default 30000. */
  resetTimeoutMs?: number;
  /** Concurrent probe calls allowed in the half-open state. Integer >= 1, default 1. */
  halfOpenMaxCalls?: number;
  /** Probe successes needed to close the circuit. Integer >= 1, default 1. */
  successThreshold?: number;
  /** Decides whether an error counts as a failure. Default: every error counts. */
  isFailure?: (error: unknown) => boolean;
  /** Called after every state change. Exceptions it throws are swallowed. */
  onStateChange?: (from: CircuitState, to: CircuitState) => void;
  /** Clock in milliseconds. Default `Date.now`. */
  now?: () => number;
}

/** Snapshot returned by {@link CircuitBreaker.stats}. */
export interface CircuitStats {
  state: CircuitState;
  failures: number;
  successes: number;
  openedAt: number | null;
}

/**
 * Thrown by {@link CircuitBreaker.fire} when a call is rejected without
 * running the wrapped function.
 */
export class CircuitOpenError extends Error {
  /** Milliseconds until the breaker will allow a probe (0 when probe slots are full). */
  readonly retryAfterMs: number;

  constructor(retryAfterMs: number) {
    super(`Circuit is open; retry in ${retryAfterMs}ms`);
    Object.setPrototypeOf(this, new.target.prototype);
    this.name = 'CircuitOpenError';
    this.retryAfterMs = retryAfterMs;
  }
}

function intOption(name: string, value: unknown, fallback: number): number {
  if (value === undefined) return fallback;
  if (typeof value !== 'number') throw new TypeError(`${name} must be a number`);
  if (!Number.isSafeInteger(value) || value < 1) {
    throw new RangeError(`${name} must be an integer between 1 and 2^53 - 1`);
  }
  return value;
}

function fnOption<T>(name: string, value: unknown): T | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== 'function') throw new TypeError(`${name} must be a function`);
  return value as T;
}

/**
 * Wraps an async or sync function with a circuit breaker.
 *
 * @throws {TypeError} If `fn` is not a function, `options` is not an object, or an option has the wrong type.
 * @throws {RangeError} If a threshold or max-calls option is not a safe integer >= 1, or
 * `resetTimeoutMs` is negative, NaN or infinite.
 */
export class CircuitBreaker<A extends unknown[], R> {
  readonly #fn: (...args: A) => R | PromiseLike<R>;
  readonly #failureThreshold: number;
  readonly #resetTimeoutMs: number;
  readonly #halfOpenMaxCalls: number;
  readonly #successThreshold: number;
  readonly #isFailure: (error: unknown) => boolean;
  readonly #onStateChange: ((from: CircuitState, to: CircuitState) => void) | undefined;
  readonly #now: () => number;

  #state: CircuitState = 'closed';
  #failures = 0;
  #successes = 0;
  #inFlight = 0;
  #openedAt: number | null = null;
  #epoch = 0;

  /**
   * @param fn Function to protect. Called synchronously by `fire` with its arguments.
   * @param options See {@link CircuitBreakerOptions}.
   */
  constructor(fn: (...args: A) => R | PromiseLike<R>, options?: CircuitBreakerOptions) {
    if (typeof fn !== 'function') throw new TypeError('fn must be a function');
    if (options !== undefined && (typeof options !== 'object' || options === null)) {
      throw new TypeError('options must be an object');
    }
    const o: CircuitBreakerOptions = options ?? {};
    this.#fn = fn;
    this.#failureThreshold = intOption('failureThreshold', o.failureThreshold, 5);
    this.#halfOpenMaxCalls = intOption('halfOpenMaxCalls', o.halfOpenMaxCalls, 1);
    this.#successThreshold = intOption('successThreshold', o.successThreshold, 1);
    const reset = o.resetTimeoutMs;
    if (reset === undefined) {
      this.#resetTimeoutMs = 30000;
    } else {
      if (typeof reset !== 'number') throw new TypeError('resetTimeoutMs must be a number');
      if (!Number.isFinite(reset) || reset < 0) {
        throw new RangeError('resetTimeoutMs must be a finite number >= 0');
      }
      this.#resetTimeoutMs = reset;
    }
    this.#isFailure =
      fnOption<(error: unknown) => boolean>('isFailure', o.isFailure) ?? (() => true);
    this.#onStateChange = fnOption('onStateChange', o.onStateChange);
    this.#now = fnOption<() => number>('now', o.now) ?? Date.now;
  }

  /** Current state. Reading it applies the open to half-open time check. */
  get state(): CircuitState {
    this.#check();
    return this.#state;
  }

  /** Snapshot of the state and counters. */
  stats(): CircuitStats {
    this.#check();
    return {
      state: this.#state,
      failures: this.#failures,
      successes: this.#successes,
      openedAt: this.#openedAt,
    };
  }

  /**
   * Runs the wrapped function through the breaker. Always returns a promise.
   * Rejects with the original error when `fn` fails, or with
   * {@link CircuitOpenError} when the call is not allowed.
   */
  fire(...args: A): Promise<R> {
    this.#check();
    const startState = this.#state;
    if (startState === 'open') {
      return Promise.reject(new CircuitOpenError(this.#retryAfter()));
    }
    if (startState === 'half-open') {
      if (this.#inFlight >= this.#halfOpenMaxCalls) {
        return Promise.reject(new CircuitOpenError(0));
      }
      this.#inFlight += 1;
    }
    const epoch = this.#epoch;
    let result: R | PromiseLike<R>;
    try {
      result = this.#fn(...args);
    } catch (error) {
      this.#settle(epoch, startState, error, true);
      return Promise.reject(error);
    }
    return Promise.resolve(result).then(
      (value) => {
        this.#settle(epoch, startState, undefined, false);
        return value;
      },
      (error: unknown) => {
        this.#settle(epoch, startState, error, true);
        throw error;
      },
    );
  }

  /** Forces the circuit open. */
  open(): void {
    this.#epoch += 1;
    this.#openCircuit();
  }

  /** Forces the circuit closed and clears all counters. */
  close(): void {
    this.#epoch += 1;
    this.#closeCircuit();
  }

  /** Alias of {@link CircuitBreaker.close}. */
  reset(): void {
    this.close();
  }

  #elapsed(): number {
    return Math.max(0, this.#now() - (this.#openedAt ?? 0));
  }

  #retryAfter(): number {
    return Math.ceil(Math.max(0, this.#resetTimeoutMs - this.#elapsed()));
  }

  #check(): void {
    if (this.#state === 'open' && this.#elapsed() >= this.#resetTimeoutMs) {
      this.#epoch += 1;
      this.#state = 'half-open';
      this.#successes = 0;
      this.#inFlight = 0;
      this.#notify('open', 'half-open');
    }
  }

  #notify(from: CircuitState, to: CircuitState): void {
    if (from === to || this.#onStateChange === undefined) return;
    try {
      this.#onStateChange(from, to);
    } catch {
      // A failing observer must not affect the call outcome.
    }
  }

  #openCircuit(): void {
    const from = this.#state;
    this.#state = 'open';
    this.#openedAt = this.#now();
    this.#failures = 0;
    this.#successes = 0;
    this.#inFlight = 0;
    if (from !== 'open') this.#epoch += 1;
    this.#notify(from, 'open');
  }

  #closeCircuit(): void {
    const from = this.#state;
    this.#state = 'closed';
    this.#openedAt = null;
    this.#failures = 0;
    this.#successes = 0;
    this.#inFlight = 0;
    if (from !== 'closed') this.#epoch += 1;
    this.#notify(from, 'closed');
  }

  #counts(error: unknown): boolean {
    try {
      return this.#isFailure(error);
    } catch {
      return true;
    }
  }

  #settle(epoch: number, startState: CircuitState, error: unknown, failed: boolean): void {
    if (epoch !== this.#epoch) return;
    const failure = failed && this.#counts(error);
    if (startState === 'half-open') {
      this.#inFlight = Math.max(0, this.#inFlight - 1);
      if (failure) {
        this.#openCircuit();
        return;
      }
      this.#successes += 1;
      if (this.#successes >= this.#successThreshold) this.#closeCircuit();
      return;
    }
    if (!failure) {
      this.#failures = 0;
      return;
    }
    this.#failures += 1;
    if (this.#failures >= this.#failureThreshold) this.#openCircuit();
  }
}
