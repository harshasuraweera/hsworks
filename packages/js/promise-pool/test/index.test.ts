// Spec: promisePool(items, worker(item, index, signal), { concurrency=4, signal }): Promise<R[]>
//       promisePoolSettled(...): Promise<PromiseSettledResult<R>[]>
// Same vectors as packages/py/promise-pool/tests/test_promise_pool.py.
import { describe, expect, it } from 'vitest';
import { promisePool, promisePoolSettled } from '../src/index';

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (reason: unknown) => void;
}

function deferred<T = string>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

/** Let all pending microtasks run. */
const flush = async (): Promise<void> => {
  for (let i = 0; i < 10; i++) await Promise.resolve();
};

function setup(count: number): {
  d: Record<number, Deferred<string>>;
  started: number[];
  worker: (item: number) => Promise<string>;
  running: () => { current: number; max: number };
} {
  const d: Record<number, Deferred<string>> = {};
  for (let i = 1; i <= count; i++) d[i] = deferred();
  const started: number[] = [];
  let current = 0;
  let max = 0;
  const worker = (item: number): Promise<string> => {
    started.push(item);
    current++;
    max = Math.max(max, current);
    const entry = d[item] as Deferred<string>;
    return entry.promise.finally(() => {
      current--;
    });
  };
  return { d, started, worker, running: () => ({ current, max }) };
}

describe('promisePool ordering and concurrency', () => {
  it('starts workers synchronously up to the limit, then as slots free', async () => {
    const { d, started, worker, running } = setup(4);
    const p = promisePool([1, 2, 3, 4], worker, { concurrency: 2 });
    expect(started).toEqual([1, 2]);
    (d[2] as Deferred<string>).resolve('r2');
    await flush();
    expect(started).toEqual([1, 2, 3]);
    (d[1] as Deferred<string>).resolve('r1');
    await flush();
    expect(started).toEqual([1, 2, 3, 4]);
    (d[4] as Deferred<string>).resolve('r4');
    (d[3] as Deferred<string>).resolve('r3');
    expect(await p).toEqual(['r1', 'r2', 'r3', 'r4']);
    expect(running().max).toBe(2);
  });

  it('empty input resolves [] without calling the worker', async () => {
    let calls = 0;
    expect(
      await promisePool([], () => {
        calls++;
      }),
    ).toEqual([]);
    expect(await promisePoolSettled([], () => 1)).toEqual([]);
    expect(calls).toBe(0);
  });

  it('single item and concurrency larger than the item count', async () => {
    expect(await promisePool([5], (x) => x * 2)).toEqual([10]);
    expect(await promisePool([1, 2], (x) => x + 1, { concurrency: 50 })).toEqual([2, 3]);
  });

  it('concurrency Infinity starts every item immediately', async () => {
    const { d, started, worker } = setup(3);
    const p = promisePool([1, 2, 3], worker, { concurrency: Number.POSITIVE_INFINITY });
    expect(started).toEqual([1, 2, 3]);
    for (const i of [1, 2, 3]) (d[i] as Deferred<string>).resolve(`r${i}`);
    expect(await p).toEqual(['r1', 'r2', 'r3']);
  });

  it('default concurrency is 4', async () => {
    const { started, worker } = setup(6);
    void promisePool([1, 2, 3, 4, 5, 6], worker);
    expect(started).toEqual([1, 2, 3, 4]);
  });

  it('accepts generators and Sets, pulling lazily', async () => {
    const log: string[] = [];
    function* gen(): Generator<number> {
      for (let i = 1; i <= 3; i++) {
        log.push(`pull${i}`);
        yield i;
      }
    }
    const gates = [deferred<number>(), deferred<number>(), deferred<number>()];
    const p = promisePool(
      gen(),
      (n) => {
        log.push(`start${n}`);
        return (gates[n - 1] as Deferred<number>).promise;
      },
      { concurrency: 1 },
    );
    expect(log).toEqual(['pull1', 'start1']);
    (gates[0] as Deferred<number>).resolve(10);
    await flush();
    expect(log).toEqual(['pull1', 'start1', 'pull2', 'start2']);
    (gates[1] as Deferred<number>).resolve(20);
    await flush();
    (gates[2] as Deferred<number>).resolve(30);
    expect(await p).toEqual([10, 20, 30]);
    expect(await promisePool(new Set([1, 2, 3]), (x) => x * x)).toEqual([1, 4, 9]);
  });

  it('passes (item, index, signal) to the worker', async () => {
    const calls: Array<[string, number, boolean]> = [];
    await promisePool(['a', 'b'], (item, index, signal) => {
      calls.push([item, index, signal.aborted]);
    });
    expect(calls).toEqual([
      ['a', 0, false],
      ['b', 1, false],
    ]);
  });

  it('handles non-promise results, undefined and promise-valued results', async () => {
    expect(await promisePool([1, 2], (x) => x)).toEqual([1, 2]);
    expect(await promisePool([1], () => undefined)).toEqual([undefined]);
    const inner = Promise.resolve(1);
    const wrapped = await promisePool([1], () => ({ inner }));
    expect(wrapped[0]?.inner).toBe(inner);
  });

  it('does not abort the internal signal on normal completion', async () => {
    let seen: AbortSignal | undefined;
    await promisePool([1, 2], (_x, _i, signal) => {
      seen = signal;
    });
    expect(seen?.aborted).toBe(false);
  });

  it('processes 100000 items with concurrency 10 in constant stack', async () => {
    const items = Array.from({ length: 100_000 }, (_, i) => i);
    const out = await promisePool(items, async (x) => x + 1, { concurrency: 10 });
    expect(out.length).toBe(100_000);
    expect(out[99_999]).toBe(100_000);
  });

  it('handles 100000 synchronously completing items', async () => {
    const items = Array.from({ length: 100_000 }, (_, i) => i);
    const out = await promisePool(items, (x) => x, { concurrency: 1 });
    expect(out[5]).toBe(5);
  });
});

describe('promisePool fail-fast', () => {
  it('synchronous throw with concurrency 1 stops the pool', async () => {
    const started: number[] = [];
    const E = new Error('boom');
    const p = promisePool(
      [1, 2, 3],
      (x) => {
        started.push(x);
        if (x === 2) throw E;
        return x;
      },
      { concurrency: 1 },
    );
    await expect(p).rejects.toBe(E);
    expect(started).toEqual([1, 2]);
  });

  it('rejects immediately, never starts item 3 and aborts the internal signal', async () => {
    const { d, started } = setup(3);
    const signals: AbortSignal[] = [];
    const p = promisePool(
      [1, 2, 3],
      (x, _i, signal) => {
        signals.push(signal);
        started.push(x);
        return (d[x] as Deferred<string>).promise;
      },
      { concurrency: 2 },
    );
    const E = new Error('fail');
    (d[2] as Deferred<string>).reject(E);
    await expect(p).rejects.toBe(E);
    expect(started).toEqual([1, 2]);
    expect(signals[0]?.aborted).toBe(true);
    expect(signals[0]?.reason).toBe(E);
    // late settlements are ignored and do not start work or cause unhandled rejections
    (d[1] as Deferred<string>).reject(new Error('late'));
    await flush();
    expect(started).toEqual([1, 2]);
  });

  it('the same error object thrown by two workers rejects with it', async () => {
    const E = new Error('same');
    await expect(
      promisePool(
        [1, 2],
        () => {
          throw E;
        },
        { concurrency: 2 },
      ),
    ).rejects.toBe(E);
  });

  it('a worker may abort the external signal', async () => {
    const ac = new AbortController();
    const reason = new Error('inside');
    const started: number[] = [];
    const p = promisePool(
      [1, 2, 3],
      (x) => {
        started.push(x);
        if (x === 1) ac.abort(reason);
        return x;
      },
      { concurrency: 3, signal: ac.signal },
    );
    await expect(p).rejects.toBe(reason);
    expect(started).toEqual([1]);
  });

  it('iterator throwing on the third pull rejects after two items started', async () => {
    const E = new Error('iter');
    const started: number[] = [];
    function* gen(): Generator<number> {
      yield 1;
      yield 2;
      throw E;
    }
    const p = promisePool(
      gen(),
      (x) => {
        started.push(x);
        return x;
      },
      { concurrency: 1 },
    );
    await expect(p).rejects.toBe(E);
    expect(started).toEqual([1, 2]);
  });

  it('iterator error also rejects promisePoolSettled', async () => {
    const E = new Error('iter');
    function* gen(): Generator<number> {
      yield 1;
      throw E;
    }
    await expect(promisePoolSettled(gen(), (x) => x)).rejects.toBe(E);
  });

  it('a throwing Symbol.iterator method rejects', async () => {
    const E = new Error('no iterator');
    const bad = {
      [Symbol.iterator](): Iterator<number> {
        throw E;
      },
    };
    await expect(promisePool(bad, (x) => x)).rejects.toBe(E);
  });
});

describe('promisePoolSettled', () => {
  it('collects every outcome in order and calls every worker', async () => {
    const E = new Error('E');
    const started: number[] = [];
    const out = await promisePoolSettled(
      [1, 2, 3],
      async (x) => {
        started.push(x);
        if (x === 2) throw E;
        return `r${x}`;
      },
      { concurrency: 1 },
    );
    expect(out).toEqual([
      { status: 'fulfilled', value: 'r1' },
      { status: 'rejected', reason: E },
      { status: 'fulfilled', value: 'r3' },
    ]);
    expect(started).toEqual([1, 2, 3]);
  });

  it('records synchronous throws as rejections', async () => {
    const E = new Error('sync');
    const out = await promisePoolSettled([1, 2], (x) => {
      if (x === 1) throw E;
      return x;
    });
    expect(out).toEqual([
      { status: 'rejected', reason: E },
      { status: 'fulfilled', value: 2 },
    ]);
  });
});

describe('external signal', () => {
  it('already aborted rejects with the reason and calls nothing', async () => {
    const ac = new AbortController();
    const reason = new Error('R');
    ac.abort(reason);
    let calls = 0;
    const worker = (): number => ++calls;
    await expect(promisePool([1], worker, { signal: ac.signal })).rejects.toBe(reason);
    await expect(promisePoolSettled([1], worker, { signal: ac.signal })).rejects.toBe(reason);
    expect(calls).toBe(0);
  });

  it('aborting while two workers run rejects and stops new items', async () => {
    const { d, started } = setup(4);
    const ac = new AbortController();
    const signals: AbortSignal[] = [];
    const run = (settled: boolean): Promise<unknown> => {
      const w = (x: number, _i: number, s: AbortSignal): Promise<string> => {
        signals.push(s);
        started.push(x);
        return (d[x] as Deferred<string>).promise;
      };
      return settled
        ? promisePoolSettled([1, 2, 3, 4], w, { concurrency: 2, signal: ac.signal })
        : promisePool([1, 2, 3, 4], w, { concurrency: 2, signal: ac.signal });
    };
    const p = run(false);
    const reason = new Error('R');
    ac.abort(reason);
    await expect(p).rejects.toBe(reason);
    expect(signals[0]?.aborted).toBe(true);
    expect(signals[0]?.reason).toBe(reason);
    (d[1] as Deferred<string>).resolve('x');
    await flush();
    expect(started).toEqual([1, 2]);
  });

  it('aborting after completion has no effect', async () => {
    const ac = new AbortController();
    const out = await promisePool([1], (x) => x, { signal: ac.signal });
    ac.abort();
    expect(out).toEqual([1]);
  });

  it('aborting a settled pool rejects it', async () => {
    const ac = new AbortController();
    const g = deferred<number>();
    const p = promisePoolSettled([1], () => g.promise, { signal: ac.signal });
    ac.abort('why');
    await expect(p).rejects.toBe('why');
  });
});

describe('validation', () => {
  it.each([0, 1.5, Number.NaN, -1, Number.NEGATIVE_INFINITY, 2 ** 53])(
    'rejects concurrency %s with RangeError',
    async (c) => {
      await expect(promisePool([1], (x) => x, { concurrency: c })).rejects.toBeInstanceOf(
        RangeError,
      );
      await expect(promisePoolSettled([1], (x) => x, { concurrency: c })).rejects.toBeInstanceOf(
        RangeError,
      );
    },
  );

  it('rejects wrong types with TypeError', async () => {
    const w = (x: unknown): unknown => x;
    const bad: Array<() => Promise<unknown>> = [
      () => promisePool('abc' as unknown as string[], w),
      () => promisePool(null as unknown as string[], w),
      () => promisePool(undefined as unknown as string[], w),
      () => promisePool(5 as unknown as string[], w),
      () => promisePool({} as unknown as string[], w),
      () => promisePool([1], null as unknown as () => void),
      () => promisePool([1], w, 5 as unknown as object),
      () => promisePool([1], w, null as unknown as object),
      () => promisePool([1], w, { signal: {} as AbortSignal }),
      () => promisePool([1], w, { signal: null as unknown as AbortSignal }),
      () => promisePool([1], w, { signal: 'x' as unknown as AbortSignal }),
      () => promisePool([1], w, { concurrency: '2' as unknown as number }),
      () => promisePool([1], w, { concurrency: null as unknown as number }),
      () => promisePoolSettled('abc' as unknown as string[], w),
    ];
    for (const fn of bad) await expect(fn()).rejects.toBeInstanceOf(TypeError);
  });

  it('treats explicit undefined options as not provided', async () => {
    expect(await promisePool([1], (x) => x, { concurrency: undefined, signal: undefined })).toEqual(
      [1],
    );
  });
});

describe('README examples', () => {
  it('ordered results with a concurrency limit', async () => {
    const urls = ['a', 'b', 'c', 'd'];
    const fakeFetch = async (url: string, _signal: AbortSignal): Promise<string> => `page:${url}`;
    const pages = await promisePool(urls, (url, _i, signal) => fakeFetch(url, signal), {
      concurrency: 3,
    });
    expect(pages).toEqual(['page:a', 'page:b', 'page:c', 'page:d']);
  });

  it('settled outcomes', async () => {
    const loadOne = async (id: number): Promise<number> => {
      if (id === 2) throw new Error('missing');
      return id * 10;
    };
    const outcomes = await promisePoolSettled([1, 2, 3], loadOne, { concurrency: 5 });
    expect(outcomes.map((o) => o.status)).toEqual(['fulfilled', 'rejected', 'fulfilled']);
    expect(outcomes[0]).toEqual({ status: 'fulfilled', value: 10 });
  });

  it('cancelling with a signal', async () => {
    const controller = new AbortController();
    const pending = promisePool([1, 2], () => new Promise<number>(() => {}), {
      signal: controller.signal,
    });
    controller.abort(new Error('stop'));
    await expect(pending).rejects.toThrow('stop');
  });
});
