/**
 * Run async tasks with a concurrency limit and ordered results.
 *
 * @packageDocumentation
 */

/** Options accepted by {@link promisePool} and {@link promisePoolSettled}. */
export interface PoolOptions {
  /** Maximum workers running at once: a positive safe integer or `Infinity`. Default `4`. */
  concurrency?: number;
  /** External cancellation signal. When it aborts, the pool rejects with `signal.reason`. */
  signal?: AbortSignal;
}

/**
 * An async or sync worker. Receives the item, its zero-based pull index and the
 * pool's internal `AbortSignal` (aborted on fail-fast, iterator error or external abort).
 */
export type Worker<T, R> = (item: T, index: number, signal: AbortSignal) => R | PromiseLike<R>;

const DEFAULT_CONCURRENCY = 4;

function isSignal(value: unknown): value is AbortSignal {
  if (typeof value !== 'object' || value === null) return false;
  const s = value as Record<string, unknown>;
  return (
    typeof s.aborted === 'boolean' &&
    typeof s.addEventListener === 'function' &&
    typeof s.removeEventListener === 'function'
  );
}

interface Config<T> {
  items: Iterable<T>;
  concurrency: number;
  signal: AbortSignal | undefined;
}

function validate<T, R>(
  items: Iterable<T>,
  worker: Worker<T, R>,
  options: PoolOptions | undefined,
): Config<T> {
  if (
    typeof items === 'string' ||
    items === null ||
    items === undefined ||
    typeof (items as { [Symbol.iterator]?: unknown })[Symbol.iterator] !== 'function'
  ) {
    throw new TypeError('items must be an iterable that is not a string');
  }
  if (typeof worker !== 'function') throw new TypeError('worker must be a function');
  if (options !== undefined && (typeof options !== 'object' || options === null)) {
    throw new TypeError('options must be an object');
  }
  const concurrency = options?.concurrency;
  const signal = options?.signal;
  if (signal !== undefined && !isSignal(signal)) {
    throw new TypeError('options.signal must be an AbortSignal');
  }
  if (concurrency !== undefined && typeof concurrency !== 'number') {
    throw new TypeError('options.concurrency must be a number');
  }
  const limit = concurrency ?? DEFAULT_CONCURRENCY;
  if (limit !== Number.POSITIVE_INFINITY && !(Number.isSafeInteger(limit) && limit >= 1)) {
    throw new RangeError('options.concurrency must be a positive integer or Infinity');
  }
  return { items, concurrency: limit, signal };
}

function run<T, R>(
  config: Config<T>,
  worker: Worker<T, R>,
  settledMode: boolean,
): Promise<unknown[]> {
  const { items, concurrency, signal: external } = config;
  return new Promise<unknown[]>((resolve, reject) => {
    if (external?.aborted) {
      reject(external.reason);
      return;
    }
    const controller = new AbortController();
    const internal = controller.signal;
    const outcomes: unknown[] = [];
    let running = 0;
    let next = 0;
    let exhausted = false;
    let finished = false;

    const onExternalAbort = (): void => {
      if (external) stop(external.reason);
    };

    function stop(reason: unknown): void {
      if (finished) return;
      finished = true;
      external?.removeEventListener('abort', onExternalAbort);
      controller.abort(reason);
      reject(reason);
    }

    function record(index: number, ok: boolean, payload: unknown): void {
      if (settledMode) {
        outcomes[index] = ok
          ? { status: 'fulfilled', value: payload }
          : { status: 'rejected', reason: payload };
      } else if (ok) {
        outcomes[index] = payload;
      } else {
        stop(payload);
      }
    }

    const iterator = items[Symbol.iterator]();

    function launch(): void {
      while (!finished && !exhausted && running < concurrency) {
        let step: IteratorResult<T>;
        try {
          step = iterator.next();
        } catch (error) {
          stop(error);
          return;
        }
        if (step.done) {
          exhausted = true;
          break;
        }
        const index = next++;
        let returned: R | PromiseLike<R>;
        try {
          returned = worker(step.value, index, internal);
        } catch (error) {
          record(index, false, error);
          continue;
        }
        running++;
        Promise.resolve(returned).then(
          (value) => settle(index, true, value),
          (error: unknown) => settle(index, false, error),
        );
      }
      if (!finished && exhausted && running === 0) {
        finished = true;
        external?.removeEventListener('abort', onExternalAbort);
        resolve(outcomes);
      }
    }

    function settle(index: number, ok: boolean, payload: unknown): void {
      running--;
      if (finished) return;
      record(index, ok, payload);
      launch();
    }

    external?.addEventListener('abort', onExternalAbort, { once: true });
    launch();
  });
}

/**
 * Run `worker` over `items` with at most `options.concurrency` running at once and
 * resolve with the results in input order. Items are pulled lazily, one per free slot.
 * The first rejection (fail-fast) stops the pool: no further items start, the internal
 * signal aborts with that error and the returned promise rejects with the same error.
 * Workers still running are not awaited.
 *
 * @param items Iterable of items (not a string). Consumed lazily with one iterator.
 * @param worker Called as `worker(item, index, signal)`; may return a value or a promise.
 * @param options `concurrency` (positive safe integer or `Infinity`, default 4) and `signal`.
 * @returns Results in input order.
 * @throws {TypeError} (as a rejection) If `items` is not iterable or is a string, `worker`
 * is not a function, or `options`, `options.signal` or the type of `options.concurrency` is wrong.
 * @throws {RangeError} (as a rejection) If `concurrency` is 0, negative, fractional, NaN or unsafe.
 * @throws The first worker or iterator error, or `signal.reason` when aborted.
 */
export function promisePool<T, R>(
  items: Iterable<T>,
  worker: Worker<T, R>,
  options?: PoolOptions,
): Promise<R[]> {
  try {
    return run(validate(items, worker, options), worker, false) as Promise<R[]>;
  } catch (error) {
    return Promise.reject(error);
  }
}

/**
 * Like {@link promisePool}, but every item is attempted and the promise resolves with one
 * `PromiseSettledResult` per item in input order. Worker errors never reject the pool;
 * iterator errors and external aborts still do.
 *
 * @param items Iterable of items (not a string).
 * @param worker Called as `worker(item, index, signal)`.
 * @param options `concurrency` (positive safe integer or `Infinity`, default 4) and `signal`.
 * @returns One outcome per item, in input order.
 * @throws {TypeError} (as a rejection) For invalid `items`, `worker`, `options` or `signal`.
 * @throws {RangeError} (as a rejection) For an invalid `concurrency`.
 * @throws The iterator error, or `signal.reason` when aborted.
 */
export function promisePoolSettled<T, R>(
  items: Iterable<T>,
  worker: Worker<T, R>,
  options?: PoolOptions,
): Promise<PromiseSettledResult<R>[]> {
  try {
    return run(validate(items, worker, options), worker, true) as Promise<
      PromiseSettledResult<R>[]
    >;
  } catch (error) {
    return Promise.reject(error);
  }
}
