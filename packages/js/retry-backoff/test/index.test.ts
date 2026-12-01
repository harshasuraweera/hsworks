// Spec: specs/retry-backoff.md
// Same vectors as packages/py/retry-backoff/tests/test_retry_backoff.py.
import { describe, expect, it } from 'vitest';
import { type RetryInfo, type RetryOptions, computeDelay, retry } from '../src/index';

class E extends Error {
  constructor(public readonly n: number) {
    super(`E${n}`);
  }
}

interface Outcome {
  calls: number;
  sleeps: number[];
  result?: unknown;
  error?: unknown;
}

async function run(options: RetryOptions, failFirst: number): Promise<Outcome> {
  const out: Outcome = { calls: 0, sleeps: [] };
  const fn = async (n: number): Promise<string> => {
    out.calls++;
    if (n <= failFirst) throw new E(n);
    return 'ok';
  };
  try {
    out.result = await retry(fn, {
      ...options,
      sleep: async (ms) => {
        out.sleeps.push(ms);
      },
    });
  } catch (error) {
    out.error = error;
  }
  return out;
}

const half = () => 0.5;

// [name, options, failFirst, sleeps, calls, result ('ok' or the attempt number of the rejecting E)]
const vectors: Array<[string, RetryOptions, number, number[], number, string | number]> = [
  ['none', { jitter: 'none' }, 3, [100, 200, 400], 4, 'ok'],
  ['full 0.5', { jitter: 'full', random: half }, 3, [50, 100, 200], 4, 'ok'],
  ['equal 0.5', { jitter: 'equal', random: half }, 3, [75, 150, 300], 4, 'ok'],
  ['full 0', { jitter: 'full', random: () => 0 }, 2, [0, 0], 3, 'ok'],
  ['maxDelay 250', { jitter: 'none', maxDelay: 250 }, 3, [100, 200, 250], 4, 'ok'],
  ['retries 2 exhausted', { jitter: 'none', retries: 2 }, 5, [100, 200], 3, 3],
  ['retries 0', { retries: 0 }, 1, [], 1, 1],
  ['factor 3', { jitter: 'none', factor: 3, initialDelay: 10 }, 3, [10, 30, 90], 4, 'ok'],
  ['shouldRetry false', { jitter: 'none', shouldRetry: () => false }, 1, [], 1, 1],
  ['shouldRetry n<2', { jitter: 'none', shouldRetry: (_e, n) => n < 2 }, 5, [100], 2, 2],
  [
    'maxDelay below initial',
    { jitter: 'none', maxDelay: 30, initialDelay: 100 },
    3,
    [30, 30, 30],
    4,
    'ok',
  ],
  ['factor 1', { jitter: 'none', factor: 1 }, 3, [100, 100, 100], 4, 'ok'],
  ['random 0.999999 full', { jitter: 'full', random: () => 0.999999 }, 1, [99], 2, 'ok'],
];

describe('retry vectors', () => {
  it.each(vectors)('%s', async (_name, options, failFirst, sleeps, calls, expected) => {
    const out = await run(options, failFirst);
    expect(out.sleeps).toEqual(sleeps);
    expect(out.calls).toBe(calls);
    if (expected === 'ok') {
      expect(out.result).toBe('ok');
      expect(out.error).toBeUndefined();
    } else {
      expect(out.error).toBeInstanceOf(E);
      expect((out.error as E).n).toBe(expected);
    }
  });

  it('onRetry collector', async () => {
    const infos: RetryInfo[] = [];
    const out = await run({ jitter: 'none', onRetry: (i) => void infos.push(i) }, 2);
    expect(out.result).toBe('ok');
    expect(infos.map((i) => [i.attempt, i.delay])).toEqual([
      [1, 100],
      [2, 200],
    ]);
    expect((infos[0]?.error as E).n).toBe(1);
  });

  it('awaits an async onRetry and async shouldRetry', async () => {
    const order: string[] = [];
    const out = await run(
      {
        jitter: 'none',
        shouldRetry: async () => {
          order.push('should');
          return true;
        },
        onRetry: async () => {
          order.push('hook');
        },
      },
      1,
    );
    expect(out.result).toBe('ok');
    expect(order).toEqual(['should', 'hook']);
  });

  it('computeDelay vectors', () => {
    expect(computeDelay(1, { jitter: 'none' })).toBe(100);
    expect(computeDelay(40, { jitter: 'none' })).toBe(30000);
    expect(computeDelay(1, { jitter: 'none', initialDelay: 50, maxDelay: 20 })).toBe(20);
  });

  it('computeDelay parity vectors', () => {
    const cases: Array<[number, Parameters<typeof computeDelay>[1], number]> = [
      [1, { jitter: 'equal', random: () => 1 / 3, initialDelay: 7, factor: 1.5 }, 4],
      [5, { jitter: 'equal', random: () => 0.999999, initialDelay: 7, factor: 1.5 }, 35],
      [
        9,
        {
          jitter: 'full',
          random: () => 0.123456789,
          initialDelay: 13,
          factor: 1.7,
          maxDelay: 5000,
        },
        111,
      ],
      [2 ** 53 - 1, { jitter: 'none', factor: 1.0000000001 }, 30000],
      [3000, { jitter: 'none', initialDelay: 1, factor: 1.01, maxDelay: 1e9 }, 1_000_000_000],
      [2000, { jitter: 'none', initialDelay: 1, factor: 1.001, maxDelay: 1e9 }, 7],
      [10, { jitter: 'full', random: half, initialDelay: 0.5, factor: 1, maxDelay: 1000 }, 0],
      [
        7,
        { jitter: 'none', initialDelay: 1e300, factor: 10, maxDelay: 1e308 },
        9.999999999999999e305,
      ],
    ];
    for (const [n, o, expected] of cases) expect(computeDelay(n, o)).toBe(expected);
  });
});

describe('behaviour', () => {
  it('passes the attempt number and returns sync values', async () => {
    const seen: number[] = [];
    const value = await retry(
      (n) => {
        seen.push(n);
        if (n < 3) throw new Error('x');
        return n * 10;
      },
      { sleep: async () => {} },
    );
    expect(value).toBe(30);
    expect(seen).toEqual([1, 2, 3]);
  });

  it('rejects with the very same error object', async () => {
    const err = new Error('boom');
    await expect(
      retry(
        () => {
          throw err;
        },
        { retries: 1, sleep: async () => {}, jitter: 'none' },
      ),
    ).rejects.toBe(err);
  });

  it('handles non-Error throws and rejections', async () => {
    await expect(retry(() => Promise.reject('x'), { retries: 0 })).rejects.toBe('x');
    await expect(
      retry(
        () => {
          throw undefined;
        },
        { retries: 0 },
      ),
    ).rejects.toBeUndefined();
  });

  it('uses the same error from shouldRetry throwing', async () => {
    const boom = new Error('hook');
    await expect(
      retry(
        () => {
          throw new Error('a');
        },
        {
          shouldRetry: () => {
            throw boom;
          },
        },
      ),
    ).rejects.toBe(boom);
  });

  it('rejects with an error thrown by onRetry', async () => {
    const boom = new Error('hook');
    await expect(
      retry(
        () => {
          throw new Error('a');
        },
        {
          onRetry: () => {
            throw boom;
          },
          sleep: async () => {},
        },
      ),
    ).rejects.toBe(boom);
  });

  it('calls sleep(0) when the delay is zero', async () => {
    const sleeps: number[] = [];
    await retry(
      (n) => {
        if (n < 2) throw new Error('x');
      },
      { initialDelay: 0, sleep: async (ms) => void sleeps.push(ms) },
    );
    expect(sleeps).toEqual([0]);
  });

  it('draws random exactly once per delay, and never for jitter none', async () => {
    let draws = 0;
    const random = () => {
      draws++;
      return 0.5;
    };
    await run({ jitter: 'full', random }, 3);
    expect(draws).toBe(3);
    draws = 0;
    await run({ jitter: 'none', random }, 3);
    expect(draws).toBe(0);
  });

  it('does not overflow with a huge retries value and factor', async () => {
    const out = await run({ jitter: 'none', retries: 2 ** 53 - 1, factor: 1e300 }, 6);
    expect(out.sleeps).toEqual([100, 30000, 30000, 30000, 30000, 30000]);
  });

  it('README example', async () => {
    let calls = 0;
    const fetchJson = async (_url: string) => {
      calls++;
      if (calls < 3) throw new Error('network');
      return { ok: true };
    };
    const sleeps: number[] = [];
    const data = await retry(async (_attempt) => fetchJson('https://x.test'), {
      retries: 4,
      initialDelay: 200,
      jitter: 'full',
      random: half,
      sleep: async (ms) => void sleeps.push(ms),
    });
    expect(data).toEqual({ ok: true });
    expect(sleeps).toEqual([100, 200]);

    const value = await retry(async () => 'fine', {
      shouldRetry: (err) => (err as { status: number }).status >= 500,
      signal: AbortSignal.timeout(10_000),
    });
    expect(value).toBe('fine');
  });
});

describe('default sleep', () => {
  it('actually waits and resolves', async () => {
    let calls = 0;
    const value = await retry(
      () => {
        calls++;
        if (calls < 2) throw new Error('x');
        return 'done';
      },
      { initialDelay: 1, jitter: 'none' },
    );
    expect(value).toBe('done');
  });

  it('rejects with the reason when aborted during the default sleep', async () => {
    const controller = new AbortController();
    const reason = new Error('stop');
    const promise = retry(
      () => {
        throw new Error('x');
      },
      { initialDelay: 60_000, jitter: 'none', signal: controller.signal },
    );
    setTimeout(() => controller.abort(reason), 20);
    await expect(promise).rejects.toBe(reason);
  });

  it('does not sleep when the signal is aborted by onRetry (default sleep)', async () => {
    const controller = new AbortController();
    let calls = 0;
    const promise = retry(
      () => {
        calls++;
        throw new Error('x');
      },
      {
        initialDelay: 60_000,
        signal: controller.signal,
        onRetry: () => controller.abort('late'),
      },
    );
    await expect(promise).rejects.toBe('late');
    expect(calls).toBe(1);
  });

  it('rejects immediately from the default sleep with an aborted signal', async () => {
    // Reach defaultSleep with an aborted signal by aborting inside shouldRetry.
    const controller = new AbortController();
    const promise = retry(
      () => {
        throw new Error('x');
      },
      {
        signal: controller.signal,
        shouldRetry: () => {
          controller.abort('now');
          return true;
        },
      },
    );
    await expect(promise).rejects.toBe('now');
  });

  it('splits timers longer than the 32-bit limit', async () => {
    const { vi } = await import('vitest');
    vi.useFakeTimers();
    try {
      let calls = 0;
      const promise = retry(
        () => {
          calls++;
          if (calls < 2) throw new Error('x');
          return 'late';
        },
        { initialDelay: 3_000_000_000, maxDelay: 3_000_000_000, jitter: 'none' },
      );
      await vi.advanceTimersByTimeAsync(3_000_000_000);
      await expect(promise).resolves.toBe('late');
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('cancellation', () => {
  it('rejects with the reason without calling fn when already aborted', async () => {
    const controller = new AbortController();
    controller.abort();
    let calls = 0;
    const err = await retry(
      () => {
        calls++;
        return 1;
      },
      { signal: controller.signal },
    ).catch((e: unknown) => e);
    expect(err).toBe(controller.signal.reason);
    expect(calls).toBe(0);
  });

  it('abort during a never-resolving sleep rejects with the reason', async () => {
    const controller = new AbortController();
    const reason = new Error('cancelled');
    let calls = 0;
    const sleep = (_ms: number, signal?: AbortSignal) =>
      new Promise<void>((_resolve, reject) => {
        signal?.addEventListener('abort', () => reject(signal.reason));
        queueMicrotask(() => controller.abort(reason));
      });
    const promise = retry(
      () => {
        calls++;
        throw new Error('x');
      },
      { signal: controller.signal, sleep },
    );
    await expect(promise).rejects.toBe(reason);
    expect(calls).toBe(1);
  });

  it('checks the signal before the next attempt even when sleep ignores it', async () => {
    const controller = new AbortController();
    let calls = 0;
    const promise = retry(
      () => {
        calls++;
        throw new Error('x');
      },
      {
        signal: controller.signal,
        sleep: async () => controller.abort('after-sleep'),
      },
    );
    await expect(promise).rejects.toBe('after-sleep');
    expect(calls).toBe(1);
  });

  it('abort while onRetry runs stops before sleeping', async () => {
    const controller = new AbortController();
    const sleeps: number[] = [];
    const promise = retry(
      () => {
        throw new Error('x');
      },
      {
        signal: controller.signal,
        onRetry: async () => controller.abort('during-hook'),
        sleep: async (ms) => void sleeps.push(ms),
      },
    );
    await expect(promise).rejects.toBe('during-hook');
    expect(sleeps).toEqual([]);
  });
});

describe('validation', () => {
  const noop = () => 1;
  const bad = (fn: unknown, options?: unknown) =>
    retry(fn as () => number, options as RetryOptions).catch((e: unknown) => e);

  it('TypeError for wrong types', async () => {
    for (const [fn, options] of [
      [undefined, undefined],
      ['x', undefined],
      [noop, null],
      [noop, 5],
      [noop, { retries: '3' }],
      [noop, { initialDelay: '1' }],
      [noop, { factor: null }],
      [noop, { maxDelay: true }],
      [noop, { jitter: 1 }],
      [noop, { jitter: null }],
      [noop, { shouldRetry: 'x' }],
      [noop, { onRetry: 1 }],
      [noop, { sleep: {} }],
      [noop, { random: 1 }],
      [noop, { signal: {} }],
      [noop, { signal: null }],
    ] as Array<[unknown, unknown]>) {
      expect(await bad(fn, options)).toBeInstanceOf(TypeError);
    }
  });

  it('RangeError for bad values', async () => {
    for (const options of [
      { retries: -1 },
      { retries: 1.5 },
      { retries: 2 ** 53 },
      { retries: Number.NaN },
      { retries: Number.POSITIVE_INFINITY },
      { initialDelay: -1 },
      { initialDelay: Number.POSITIVE_INFINITY },
      { maxDelay: -1 },
      { maxDelay: Number.NaN },
      { factor: 0.5 },
      { factor: Number.POSITIVE_INFINITY },
      { jitter: 'bogus' },
      { jitter: 'FULL' },
    ]) {
      expect(await bad(noop, options)).toBeInstanceOf(RangeError);
    }
  });

  it('accepts retries up to 2^53 - 1', async () => {
    await expect(retry(noop, { retries: 2 ** 53 - 1 })).resolves.toBe(1);
  });

  it('random() outside [0, 1) is a RangeError on the first delay', async () => {
    for (const value of [1, -0.1, 2, Number.NaN]) {
      const out = await run({ jitter: 'full', random: () => value }, 1);
      expect(out.error).toBeInstanceOf(RangeError);
      expect(out.calls).toBe(1);
    }
  });

  it('random() returning a non-number is a TypeError', () => {
    expect(() => computeDelay(1, { random: (() => '0.5') as unknown as () => number })).toThrow(
      TypeError,
    );
  });

  it('computeDelay validates its arguments', () => {
    expect(() => computeDelay('1' as unknown as number)).toThrow(TypeError);
    for (const n of [0, -1, 1.5, 2 ** 53, Number.NaN]) {
      expect(() => computeDelay(n)).toThrow(RangeError);
    }
    expect(() => computeDelay(1, null as unknown as undefined)).toThrow(TypeError);
    expect(() => computeDelay(1, { jitter: 'nope' as 'none' })).toThrow(RangeError);
    expect(() => computeDelay(1, { factor: 0 })).toThrow(RangeError);
  });

  it('computeDelay with defaults stays within bounds', () => {
    const d = computeDelay(3);
    expect(d).toBeGreaterThanOrEqual(0);
    expect(d).toBeLessThan(400);
    expect(Number.isInteger(d)).toBe(true);
  });
});
