// Spec: specs/rate-limit.md. Same vectors as packages/py/rate-limit/tests/test_rate_limit.py.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SlidingWindow, TokenBucket } from '../src/index';

function fake(start = 0) {
  const c = {
    t: start,
    sleeps: [] as number[],
    now: () => c.t,
    sleep: async (ms: number): Promise<void> => {
      c.sleeps.push(ms);
      c.t += ms;
    },
  };
  return c;
}

const ok = (remaining: number) => ({ allowed: true, remaining, retryAfterMs: 0 });
const no = (remaining: number, retryAfterMs: number) => ({
  allowed: false,
  remaining,
  retryAfterMs,
});
const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 5));

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('TokenBucket vectors', () => {
  it('capacity 5, rate 1/s', () => {
    const c = fake();
    const b = new TokenBucket({ capacity: 5, refillPerSecond: 1, now: c.now });
    for (const remaining of [4, 3, 2, 1, 0]) {
      expect(b.tryConsume()).toEqual(ok(remaining));
    }
    expect(b.tryConsume()).toEqual(no(0, 1000));
    c.t = 500;
    expect(b.tryConsume()).toEqual(no(0, 500));
    c.t = 1000;
    expect(b.tryConsume()).toEqual(ok(0));
    c.t = 100000;
    expect(b.tryConsume()).toEqual(ok(4));
  });

  it('capacity 10, rate 2/s, initial 0', () => {
    const c = fake();
    const b = new TokenBucket({ capacity: 10, refillPerSecond: 2, initial: 0, now: c.now });
    c.t = 250;
    expect(b.tryConsume()).toEqual(no(0, 250));
    c.t = 500;
    expect(b.tryConsume()).toEqual(ok(0));
  });

  it('rejects n above capacity', () => {
    const b = new TokenBucket({ capacity: 3, refillPerSecond: 1, now: fake().now });
    expect(() => b.tryConsume(4)).toThrow(RangeError);
    expect(b.tryConsume(3)).toEqual(ok(0));
  });

  it('acquire sleeps for the retry delay', async () => {
    const c = fake();
    const b = new TokenBucket({
      capacity: 1,
      refillPerSecond: 1,
      initial: 0,
      now: c.now,
      sleep: c.sleep,
    });
    expect(await b.acquire()).toEqual(ok(0));
    expect(c.sleeps).toEqual([1000]);
  });

  it('two concurrent acquires resolve in call order', async () => {
    const c = fake();
    const b = new TokenBucket({
      capacity: 1,
      refillPerSecond: 1,
      initial: 0,
      now: c.now,
      sleep: c.sleep,
    });
    const order: number[] = [];
    const first = b.acquire().then((r) => {
      order.push(1);
      return r;
    });
    const second = b.acquire().then((r) => {
      order.push(2);
      return r;
    });
    expect(await Promise.all([first, second])).toEqual([ok(0), ok(0)]);
    expect(c.sleeps).toEqual([1000, 1000]);
    expect(order).toEqual([1, 2]);
  });
});

describe('SlidingWindow vectors', () => {
  it('limit 3, window 1000', () => {
    const c = fake();
    const w = new SlidingWindow({ limit: 3, windowMs: 1000, now: c.now });
    for (const [t, remaining] of [
      [0, 2],
      [100, 1],
      [200, 0],
    ] as const) {
      c.t = t;
      expect(w.tryConsume()).toEqual(ok(remaining));
    }
    c.t = 300;
    expect(w.tryConsume()).toEqual(no(0, 700));
    c.t = 1000;
    expect(w.tryConsume()).toEqual(ok(0));
    c.t = 1050;
    expect(w.tryConsume()).toEqual(no(0, 50));
    c.t = 1100;
    expect(w.tryConsume()).toEqual(ok(0));
  });

  it('consumes several units at once', () => {
    const c = fake();
    const w = new SlidingWindow({ limit: 3, windowMs: 1000, now: c.now });
    expect(w.tryConsume(2)).toEqual(ok(1));
    c.t = 10;
    expect(w.tryConsume(2)).toEqual(no(1, 990));
    expect(() => w.tryConsume(4)).toThrow(RangeError);
  });

  it('acquire waits for the oldest entry to expire', async () => {
    const c = fake();
    const w = new SlidingWindow({ limit: 1, windowMs: 1000, now: c.now, sleep: c.sleep });
    expect(await w.acquire()).toEqual(ok(0));
    expect(await w.acquire()).toEqual(ok(0));
    expect(c.sleeps).toEqual([1000]);
  });
});

describe('clock handling', () => {
  it('treats a clock that goes backwards as standing still', () => {
    const c = fake();
    const b = new TokenBucket({ capacity: 5, refillPerSecond: 1, initial: 0, now: c.now });
    c.t = 500;
    expect(b.tryConsume()).toEqual(no(0, 500));
    c.t = 400;
    expect(b.tryConsume()).toEqual(no(0, 500));

    const w = new SlidingWindow({ limit: 1, windowMs: 1000, now: c.now });
    c.t = 500;
    expect(w.tryConsume()).toEqual(ok(0));
    c.t = 400;
    expect(w.tryConsume()).toEqual(no(0, 1000));
  });

  it('lets two limiters share a clock', () => {
    const c = fake();
    const a = new TokenBucket({ capacity: 1, refillPerSecond: 1, now: c.now });
    const b = new TokenBucket({ capacity: 1, refillPerSecond: 1, now: c.now });
    expect(a.tryConsume().allowed).toBe(true);
    expect(b.tryConsume().allowed).toBe(true);
    expect(a.tryConsume().allowed).toBe(false);
    c.t = 1000;
    expect(a.tryConsume().allowed).toBe(true);
    expect(b.tryConsume().allowed).toBe(true);
  });

  it('rejects a clock returning bad values', () => {
    expect(
      () => new TokenBucket({ capacity: 1, refillPerSecond: 1, now: () => 'x' as never }),
    ).toThrow(TypeError);
    expect(
      () => new TokenBucket({ capacity: 1, refillPerSecond: 1, now: () => Number.NaN }),
    ).toThrow(RangeError);
    let t = 0;
    const w = new SlidingWindow({ limit: 1, windowMs: 10, now: () => t });
    t = Number.POSITIVE_INFINITY;
    expect(() => w.tryConsume()).toThrow(RangeError);
  });

  it('uses performance.now by default and falls back to Date.now', () => {
    const spy = vi.spyOn(performance, 'now').mockReturnValue(5);
    new TokenBucket({ capacity: 1, refillPerSecond: 1 }).tryConsume();
    expect(spy).toHaveBeenCalled();
    vi.stubGlobal('performance', undefined);
    const date = vi.spyOn(Date, 'now').mockReturnValue(7);
    new SlidingWindow({ limit: 1, windowMs: 1 }).tryConsume();
    expect(date).toHaveBeenCalled();
  });
});

describe('TokenBucket behaviour', () => {
  it('supports capacity 1, initial values and reset', () => {
    const c = fake();
    const b = new TokenBucket({ capacity: 1, refillPerSecond: 1, now: c.now });
    expect(b.tryConsume()).toEqual(ok(0));
    expect(b.tryConsume()).toEqual(no(0, 1000));
    b.reset();
    expect(b.tryConsume()).toEqual(ok(0));
    const half = new TokenBucket({ capacity: 4, refillPerSecond: 1, initial: 2.5, now: c.now });
    expect(half.tryConsume()).toEqual(ok(1));
    expect(half.tryConsume(2)).toEqual(no(1, 500));
    c.t = 100;
    half.reset();
    c.t = 100;
    expect(half.tryConsume(2)).toEqual(ok(0));
  });

  it('reports retryAfterMs beyond the timer limit and clamps to a safe integer', () => {
    const c = fake();
    const slow = new TokenBucket({ capacity: 1, refillPerSecond: 1e-6, initial: 0, now: c.now });
    expect(slow.tryConsume().retryAfterMs).toBe(1e9);
    const glacial = new TokenBucket({
      capacity: 1,
      refillPerSecond: 5e-324,
      initial: 0,
      now: c.now,
    });
    expect(glacial.tryConsume()).toEqual(no(0, Number.MAX_SAFE_INTEGER));
  });

  it('never exceeds capacity even with an enormous refill', () => {
    const c = fake();
    const b = new TokenBucket({ capacity: 3, refillPerSecond: 1e308, now: c.now });
    b.tryConsume(3);
    c.t = 1e300;
    expect(b.tryConsume()).toEqual(ok(2));
  });

  it('retries with at least 1ms when the delay underflows', () => {
    const c = fake();
    const b = new TokenBucket({ capacity: 1, refillPerSecond: 1e308, initial: 0, now: c.now });
    expect(b.tryConsume().retryAfterMs).toBe(1);
  });
});

describe('SlidingWindow behaviour', () => {
  it('reset clears entries', () => {
    const c = fake();
    const w = new SlidingWindow({ limit: 2, windowMs: 1000, now: c.now });
    w.tryConsume(2);
    expect(w.tryConsume().allowed).toBe(false);
    w.reset();
    expect(w.tryConsume()).toEqual(ok(1));
  });

  it('handles a 1,000,000 entry window and compacts evicted entries', () => {
    const c = fake();
    const w = new SlidingWindow({ limit: 1_000_000, windowMs: 1000, now: c.now });
    expect(w.tryConsume(1_000_000)).toEqual(ok(0));
    expect(w.tryConsume()).toEqual(no(0, 1000));
    c.t = 1000;
    expect(w.tryConsume(600_000)).toEqual(ok(400_000));
    c.t = 1500;
    expect(w.tryConsume(400_000)).toEqual(ok(0));
    c.t = 1999;
    expect(w.tryConsume(600_000)).toEqual(no(0, 1));
    c.t = 2000;
    expect(w.tryConsume(600_000)).toEqual(ok(0));
    c.t = 2500;
    expect(w.tryConsume(1_000_000)).toEqual(no(400_000, 500));
  });

  it('keeps counts exact across many compactions', () => {
    const c = fake();
    const w = new SlidingWindow({ limit: 10000, windowMs: 10, now: c.now });
    for (let i = 0; i < 30000; i++) {
      c.t = i;
      const r = w.tryConsume();
      expect(r.allowed).toBe(true);
      expect(r.remaining).toBe(10000 - Math.min(i + 1, 10));
    }
  });
});

describe('acquire cancellation', () => {
  it('rejects with the reason when aborted while queued, others still complete', async () => {
    const c = fake();
    const gate = deferred();
    let calls = 0;
    const sleep = (ms: number): Promise<void> => {
      c.sleeps.push(ms);
      calls++;
      const advance = () => {
        c.t += ms;
      };
      return calls === 1 ? gate.promise.then(advance) : Promise.resolve().then(advance);
    };
    const b = new TokenBucket({ capacity: 1, refillPerSecond: 1, initial: 0, now: c.now, sleep });
    const order: string[] = [];
    const a1 = b.acquire().then((r) => {
      order.push('a1');
      return r;
    });
    const ac = new AbortController();
    const reason = new Error('stop');
    const a2 = b.acquire(1, { signal: ac.signal });
    const a3 = b.acquire().then((r) => {
      order.push('a3');
      return r;
    });
    await flush();
    ac.abort(reason);
    await expect(a2).rejects.toBe(reason);
    gate.resolve();
    expect(await a1).toEqual(ok(0));
    expect(await a3).toEqual(ok(0));
    expect(order).toEqual(['a1', 'a3']);
    expect(c.sleeps).toEqual([1000, 1000]);
  });

  it('rejects immediately for an already aborted signal', async () => {
    const c = fake();
    const b = new SlidingWindow({ limit: 1, windowMs: 10, now: c.now, sleep: c.sleep });
    const ac = new AbortController();
    ac.abort();
    await expect(b.acquire(1, { signal: ac.signal })).rejects.toBe(ac.signal.reason);
    expect(b.tryConsume()).toEqual(ok(0));
  });

  it('aborts the head during sleep even if sleep ignores the signal', async () => {
    const c = fake();
    const never = new Promise<void>(() => {});
    let first = true;
    const sleep = (ms: number): Promise<void> => {
      if (first) {
        first = false;
        return never;
      }
      c.t += ms;
      return Promise.resolve();
    };
    const b = new TokenBucket({ capacity: 1, refillPerSecond: 1, initial: 0, now: c.now, sleep });
    const ac = new AbortController();
    const head = b.acquire(1, { signal: ac.signal });
    const next = b.acquire();
    await flush();
    ac.abort('bye');
    await expect(head).rejects.toBe('bye');
    expect(await next).toEqual(ok(0));
  });

  it('keeps a grant that was made before the abort', async () => {
    const c = fake();
    const b = new TokenBucket({ capacity: 2, refillPerSecond: 1, now: c.now });
    const ac = new AbortController();
    const result = await b.acquire(1, { signal: ac.signal });
    ac.abort();
    expect(result).toEqual(ok(1));
    expect(b.tryConsume()).toEqual(ok(0));
  });

  it('rejects when the sleep itself fails and keeps serving the queue', async () => {
    const c = fake();
    let fail = true;
    const sleep = async (ms: number): Promise<void> => {
      if (fail) {
        fail = false;
        throw new Error('boom');
      }
      c.t += ms;
    };
    const b = new TokenBucket({ capacity: 1, refillPerSecond: 1, initial: 0, now: c.now, sleep });
    const first = b.acquire();
    const second = b.acquire();
    await expect(first).rejects.toThrow('boom');
    expect(await second).toEqual(ok(0));
  });
});

describe('default sleep', () => {
  it('waits for real time and honours the abort signal', async () => {
    const b = new TokenBucket({ capacity: 1, refillPerSecond: 1000, initial: 0 });
    expect((await b.acquire()).allowed).toBe(true);
    const slow = new TokenBucket({ capacity: 1, refillPerSecond: 0.001, initial: 0 });
    const ac = new AbortController();
    const pending = slow.acquire(1, { signal: ac.signal });
    setTimeout(() => ac.abort(new Error('cancelled')), 20);
    await expect(pending).rejects.toThrow('cancelled');
  });

  it('clamps long sleeps to the timer limit and retries', async () => {
    vi.useFakeTimers();
    const spy = vi.spyOn(globalThis, 'setTimeout');
    const c = fake();
    const b = new TokenBucket({ capacity: 1, refillPerSecond: 1e-9, initial: 0, now: c.now });
    const ac = new AbortController();
    const pending = b.acquire(1, { signal: ac.signal });
    const settled = expect(pending).rejects.toBe('stop');
    await vi.advanceTimersByTimeAsync(10);
    expect(spy.mock.calls.some((call) => call[1] === 2147483647)).toBe(true);
    ac.abort('stop');
    await settled;
  });

  it('rejects at once for an aborted signal in the default sleep', async () => {
    const b = new TokenBucket({ capacity: 1, refillPerSecond: 1, initial: 0 });
    const ac = new AbortController();
    const pending = b.acquire(1, { signal: ac.signal });
    await Promise.resolve();
    ac.abort('early');
    await expect(pending).rejects.toBe('early');
  });
});

describe('validation', () => {
  const base = { capacity: 5, refillPerSecond: 1, now: fake().now };

  it('rejects wrong types with TypeError', () => {
    const bad = (o: unknown) => () => new TokenBucket(o as never);
    expect(bad(null)).toThrow(TypeError);
    expect(bad(undefined)).toThrow(TypeError);
    expect(bad('x')).toThrow(TypeError);
    expect(bad({ ...base, capacity: '5' })).toThrow(TypeError);
    expect(bad({ ...base, capacity: true })).toThrow(TypeError);
    expect(bad({ ...base, refillPerSecond: null })).toThrow(TypeError);
    expect(bad({ ...base, initial: '1' })).toThrow(TypeError);
    expect(bad({ ...base, initial: null })).toThrow(TypeError);
    expect(bad({ ...base, now: 5 })).toThrow(TypeError);
    expect(bad({ ...base, now: null })).toThrow(TypeError);
    expect(bad({ ...base, sleep: 'x' })).toThrow(TypeError);
    const win = (o: unknown) => () => new SlidingWindow(o as never);
    expect(win(null)).toThrow(TypeError);
    expect(win({ limit: '1', windowMs: 1 })).toThrow(TypeError);
    expect(win({ limit: 1, windowMs: '1' })).toThrow(TypeError);
    expect(win({ limit: 1, windowMs: 1, sleep: 1 })).toThrow(TypeError);
  });

  it('rejects out of range options with RangeError', () => {
    const bad = (o: unknown) => () => new TokenBucket(o as never);
    for (const capacity of [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, 2 ** 53]) {
      expect(bad({ ...base, capacity })).toThrow(RangeError);
    }
    for (const refillPerSecond of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(bad({ ...base, refillPerSecond })).toThrow(RangeError);
    }
    for (const initial of [-1, 5.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(bad({ ...base, initial })).toThrow(RangeError);
    }
    const win = (o: unknown) => () => new SlidingWindow(o as never);
    for (const limit of [0, 1.5, 1_000_001, Number.NaN]) {
      expect(win({ limit, windowMs: 1 })).toThrow(RangeError);
    }
    for (const windowMs of [0, -5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(win({ limit: 1, windowMs })).toThrow(RangeError);
    }
  });

  it('validates n for tryConsume and acquire', async () => {
    const b = new TokenBucket({ ...base });
    const w = new SlidingWindow({ limit: 5, windowMs: 100, now: base.now });
    for (const lim of [b, w]) {
      for (const n of [0, -1, 1.5, 6, Number.NaN, Number.POSITIVE_INFINITY, 2 ** 53]) {
        expect(() => lim.tryConsume(n)).toThrow(RangeError);
        await expect(lim.acquire(n)).rejects.toBeInstanceOf(RangeError);
      }
      for (const n of ['1', null, true, {}]) {
        expect(() => lim.tryConsume(n as never)).toThrow(TypeError);
        await expect(lim.acquire(n as never)).rejects.toBeInstanceOf(TypeError);
      }
    }
  });

  it('validates acquire options', async () => {
    const b = new TokenBucket({ ...base });
    await expect(b.acquire(1, null as never)).rejects.toBeInstanceOf(TypeError);
    await expect(b.acquire(1, 'x' as never)).rejects.toBeInstanceOf(TypeError);
    await expect(b.acquire(1, { signal: {} as never })).rejects.toBeInstanceOf(TypeError);
    await expect(b.acquire(1, { signal: null as never })).rejects.toBeInstanceOf(TypeError);
    expect((await b.acquire(1, {})).allowed).toBe(true);
    expect((await b.acquire(1, { signal: undefined })).allowed).toBe(true);
  });
});

describe('README example', () => {
  it('matches the documented results', async () => {
    const bucket = new TokenBucket({ capacity: 5, refillPerSecond: 1 });
    expect(bucket.tryConsume()).toEqual({ allowed: true, remaining: 4, retryAfterMs: 0 });
    expect((await bucket.acquire()).allowed).toBe(true);
    const win = new SlidingWindow({ limit: 100, windowMs: 60_000 });
    expect(win.tryConsume(2)).toEqual({ allowed: true, remaining: 98, retryAfterMs: 0 });

    const c = fake();
    const timed = new TokenBucket({ capacity: 2, refillPerSecond: 1, now: c.now });
    timed.tryConsume(2);
    expect(timed.tryConsume()).toEqual({ allowed: false, remaining: 0, retryAfterMs: 1000 });
    const ac = new AbortController();
    const waited = new SlidingWindow({ limit: 1, windowMs: 50, now: c.now, sleep: c.sleep });
    waited.tryConsume();
    expect((await waited.acquire(1, { signal: ac.signal })).allowed).toBe(true);
    expect(c.sleeps).toEqual([50]);
  });
});
