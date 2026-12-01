// Spec: specs/circuit-breaker.md. Same vectors as packages/py/circuit-breaker/tests/test_circuit_breaker.py.
import { describe, expect, it } from 'vitest';
import { CircuitBreaker, type CircuitBreakerOptions, CircuitOpenError } from '../src/index';

type Fn = (...args: unknown[]) => unknown;

class Boom extends Error {
  code: number;
  constructor(code = 500) {
    super(`boom ${code}`);
    this.code = code;
  }
}

function setup(options: CircuitBreakerOptions = {}, impl: Fn = () => 'ok') {
  let t = 0;
  const events: string[] = [];
  const state = { calls: 0, impl };
  const fn: Fn = (...args) => {
    state.calls += 1;
    return state.impl(...args);
  };
  const breaker = new CircuitBreaker<unknown[], unknown>(fn, {
    failureThreshold: 3,
    resetTimeoutMs: 1000,
    now: () => t,
    onStateChange: (a, b) => events.push(`${a}->${b}`),
    ...options,
  });
  return {
    breaker,
    events,
    state,
    setTime: (n: number) => {
      t = n;
    },
  };
}

function deferred() {
  let resolve!: (v: unknown) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<unknown>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

async function failTimes(breaker: CircuitBreaker<unknown[], unknown>, n: number) {
  for (let i = 0; i < n; i++) await expect(breaker.fire()).rejects.toBeInstanceOf(Boom);
}

const failing: Fn = () => {
  throw new Boom();
};
const rejecting: Fn = () => Promise.reject(new Boom());

async function openIt(ctx: ReturnType<typeof setup>) {
  ctx.state.impl = rejecting;
  await failTimes(ctx.breaker, 3);
}

describe('test vectors', () => {
  it('three failing calls open the circuit', async () => {
    const ctx = setup({}, rejecting);
    const errors: unknown[] = [];
    for (let i = 0; i < 3; i++) errors.push(await ctx.breaker.fire().catch((e: unknown) => e));
    expect(errors.every((e) => e instanceof Boom)).toBe(true);
    expect(ctx.breaker.state).toBe('open');
    expect(ctx.events).toEqual(['closed->open']);
  });

  it('fourth call is rejected with retryAfterMs 1000 and fn not called', async () => {
    const ctx = setup();
    await openIt(ctx);
    const err = await ctx.breaker.fire().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(CircuitOpenError);
    expect((err as CircuitOpenError).retryAfterMs).toBe(1000);
    expect((err as CircuitOpenError).name).toBe('CircuitOpenError');
    expect((err as CircuitOpenError).message).toBe('Circuit is open; retry in 1000ms');
    expect(err).toBeInstanceOf(Error);
    expect(ctx.state.calls).toBe(3);
  });

  it('call at t=999 reports retryAfterMs 1', async () => {
    const ctx = setup();
    await openIt(ctx);
    ctx.setTime(999);
    const err = await ctx.breaker.fire().catch((e: unknown) => e);
    expect((err as CircuitOpenError).retryAfterMs).toBe(1);
  });

  it('reading state at t=1000 gives half-open', async () => {
    const ctx = setup();
    await openIt(ctx);
    ctx.setTime(1000);
    expect(ctx.breaker.state).toBe('half-open');
    expect(ctx.events).toEqual(['closed->open', 'open->half-open']);
  });

  it('successful probe closes the circuit', async () => {
    const ctx = setup();
    await openIt(ctx);
    ctx.setTime(1000);
    ctx.state.impl = () => 'ok';
    await expect(ctx.breaker.fire()).resolves.toBe('ok');
    expect(ctx.breaker.state).toBe('closed');
    expect(ctx.events).toEqual(['closed->open', 'open->half-open', 'half-open->closed']);
    expect(ctx.breaker.stats()).toEqual({
      state: 'closed',
      failures: 0,
      successes: 0,
      openedAt: null,
    });
  });

  it('failed probe reopens the circuit', async () => {
    const ctx = setup();
    await openIt(ctx);
    ctx.setTime(1000);
    await expect(ctx.breaker.fire()).rejects.toBeInstanceOf(Boom);
    expect(ctx.breaker.state).toBe('open');
    expect(ctx.breaker.stats().openedAt).toBe(1000);
    ctx.setTime(1500);
    const err = await ctx.breaker.fire().catch((e: unknown) => e);
    expect((err as CircuitOpenError).retryAfterMs).toBe(500);
  });

  it('a success resets the consecutive failure count', async () => {
    const ctx = setup();
    ctx.state.impl = rejecting;
    await failTimes(ctx.breaker, 2);
    ctx.state.impl = () => 'ok';
    await ctx.breaker.fire();
    ctx.state.impl = rejecting;
    await failTimes(ctx.breaker, 2);
    expect(ctx.breaker.state).toBe('closed');
    expect(ctx.breaker.stats().failures).toBe(2);
    await failTimes(ctx.breaker, 1);
    expect(ctx.breaker.state).toBe('open');
  });

  it('half-open with a pending probe rejects a second call', async () => {
    const ctx = setup();
    await openIt(ctx);
    ctx.setTime(1000);
    const d = deferred();
    ctx.state.impl = () => d.promise;
    const probe = ctx.breaker.fire();
    const err = await ctx.breaker.fire().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(CircuitOpenError);
    expect((err as CircuitOpenError).retryAfterMs).toBe(0);
    expect(ctx.state.calls).toBe(4);
    d.resolve('done');
    await expect(probe).resolves.toBe('done');
  });

  it('halfOpenMaxCalls 2 runs two of three concurrent calls', async () => {
    const ctx = setup({ halfOpenMaxCalls: 2 });
    await openIt(ctx);
    ctx.setTime(1000);
    const d = deferred();
    ctx.state.impl = () => d.promise;
    const a = ctx.breaker.fire();
    const b = ctx.breaker.fire();
    const c = await ctx.breaker.fire().catch((e: unknown) => e);
    expect(c).toBeInstanceOf(CircuitOpenError);
    expect(ctx.state.calls).toBe(5);
    d.resolve(1);
    await Promise.all([a, b]);
  });

  it('successThreshold 2 needs two probe successes', async () => {
    const ctx = setup({ successThreshold: 2 });
    await openIt(ctx);
    ctx.setTime(1000);
    ctx.state.impl = () => 'ok';
    await ctx.breaker.fire();
    expect(ctx.breaker.state).toBe('half-open');
    expect(ctx.breaker.stats().successes).toBe(1);
    await ctx.breaker.fire();
    expect(ctx.breaker.state).toBe('closed');
  });

  it('isFailure false resets the count and keeps the circuit closed', async () => {
    const ctx = setup({ isFailure: (e) => (e as Boom).code >= 500 });
    ctx.state.impl = () => Promise.reject(new Boom(404));
    for (let i = 0; i < 5; i++) {
      await expect(ctx.breaker.fire()).rejects.toMatchObject({ code: 404 });
      expect(ctx.breaker.stats().failures).toBe(0);
    }
    expect(ctx.breaker.state).toBe('closed');
  });

  it('open() then call rejects; close() then call works', async () => {
    const ctx = setup();
    ctx.breaker.open();
    const err = await ctx.breaker.fire().catch((e: unknown) => e);
    expect((err as CircuitOpenError).retryAfterMs).toBe(1000);
    ctx.breaker.close();
    await expect(ctx.breaker.fire()).resolves.toBe('ok');
  });

  it('invalid failureThreshold throws RangeError', () => {
    expect(() => new CircuitBreaker(() => 1, { failureThreshold: 0 })).toThrow(RangeError);
  });
});

describe('edge cases', () => {
  it('failureThreshold 1 opens on the first failure', async () => {
    const ctx = setup({ failureThreshold: 1 }, rejecting);
    await failTimes(ctx.breaker, 1);
    expect(ctx.breaker.state).toBe('open');
  });

  it('resetTimeoutMs 0 is half-open on the next check', async () => {
    const ctx = setup({ resetTimeoutMs: 0, failureThreshold: 1 }, rejecting);
    await failTimes(ctx.breaker, 1);
    expect(ctx.breaker.state).toBe('half-open');
  });

  it('clock going backwards counts as zero elapsed', async () => {
    const ctx = setup();
    ctx.setTime(5000);
    await openIt(ctx);
    ctx.setTime(1000);
    expect(ctx.breaker.state).toBe('open');
    const err = await ctx.breaker.fire().catch((e: unknown) => e);
    expect((err as CircuitOpenError).retryAfterMs).toBe(1000);
  });

  it('retryAfterMs rounds up fractional values', async () => {
    const ctx = setup({ resetTimeoutMs: 1000.5 });
    await openIt(ctx);
    ctx.setTime(0.25);
    const err = await ctx.breaker.fire().catch((e: unknown) => e);
    expect((err as CircuitOpenError).retryAfterMs).toBe(1001);
  });

  it('non-Error rejections are rethrown unchanged and counted', async () => {
    const ctx = setup({ failureThreshold: 2 });
    ctx.state.impl = () => Promise.reject('plain');
    await expect(ctx.breaker.fire()).rejects.toBe('plain');
    ctx.state.impl = () => {
      throw undefined;
    };
    await expect(ctx.breaker.fire()).rejects.toBeUndefined();
    expect(ctx.breaker.state).toBe('open');
  });

  it('a non-promise return value is wrapped in a promise', async () => {
    const ctx = setup({}, () => 42);
    const p = ctx.breaker.fire();
    expect(p).toBeInstanceOf(Promise);
    await expect(p).resolves.toBe(42);
  });

  it('a synchronous throw becomes a rejection', async () => {
    const ctx = setup({}, failing);
    const p = ctx.breaker.fire();
    await expect(p).rejects.toBeInstanceOf(Boom);
    expect(ctx.breaker.stats().failures).toBe(1);
  });

  it('fn receives the arguments synchronously', () => {
    const seen: unknown[][] = [];
    const breaker = new CircuitBreaker((a: number, b: string) => {
      seen.push([a, b]);
      return a;
    });
    void breaker.fire(1, 'x');
    expect(seen).toEqual([[1, 'x']]);
  });

  it('probe settling after forced open() is ignored', async () => {
    const ctx = setup();
    await openIt(ctx);
    ctx.setTime(1000);
    const d = deferred();
    ctx.state.impl = () => d.promise;
    const probe = ctx.breaker.fire();
    ctx.breaker.open();
    d.resolve('late');
    await probe;
    expect(ctx.breaker.state).toBe('open');
    expect(ctx.events).toContain('half-open->open');
  });

  it('probe settling after forced close() is ignored', async () => {
    const ctx = setup({ failureThreshold: 1 });
    ctx.state.impl = rejecting;
    await failTimes(ctx.breaker, 1);
    ctx.setTime(1000);
    const d = deferred();
    ctx.state.impl = () => d.promise;
    const probe = ctx.breaker.fire();
    ctx.breaker.close();
    d.reject(new Boom());
    await expect(probe).rejects.toBeInstanceOf(Boom);
    expect(ctx.breaker.state).toBe('closed');
    expect(ctx.breaker.stats().failures).toBe(0);
  });

  it('closed call settling after the circuit opened is ignored', async () => {
    const ctx = setup({ failureThreshold: 2 });
    const d = deferred();
    ctx.state.impl = () => d.promise;
    const slow = ctx.breaker.fire();
    ctx.breaker.open();
    ctx.breaker.close();
    d.reject(new Boom());
    await expect(slow).rejects.toBeInstanceOf(Boom);
    expect(ctx.breaker.stats().failures).toBe(0);
  });

  it('stale probe from an earlier half-open epoch does not touch new counters', async () => {
    const ctx = setup();
    await openIt(ctx);
    ctx.setTime(1000);
    const d = deferred();
    ctx.state.impl = () => d.promise;
    const stale = ctx.breaker.fire();
    ctx.breaker.open();
    ctx.setTime(2000);
    expect(ctx.breaker.state).toBe('half-open');
    const d2 = deferred();
    ctx.state.impl = () => d2.promise;
    const fresh = ctx.breaker.fire();
    d.resolve(1);
    await stale;
    expect(ctx.breaker.state).toBe('half-open');
    const err = await ctx.breaker.fire().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(CircuitOpenError);
    d2.resolve(2);
    await fresh;
    expect(ctx.breaker.state).toBe('closed');
  });

  it('open() on an open breaker refreshes openedAt without an event', async () => {
    const ctx = setup();
    ctx.breaker.open();
    ctx.setTime(500);
    ctx.breaker.open();
    expect(ctx.breaker.stats().openedAt).toBe(500);
    expect(ctx.events).toEqual(['closed->open']);
  });

  it('close() on a closed breaker emits nothing; reset is an alias', async () => {
    const ctx = setup({}, rejecting);
    await failTimes(ctx.breaker, 2);
    ctx.breaker.reset();
    expect(ctx.breaker.stats().failures).toBe(0);
    expect(ctx.events).toEqual([]);
    ctx.breaker.open();
    ctx.breaker.reset();
    expect(ctx.events).toEqual(['closed->open', 'open->closed']);
  });

  it('a throwing onStateChange does not affect the outcome', async () => {
    const ctx = setup({
      onStateChange: () => {
        throw new Error('observer');
      },
    });
    ctx.state.impl = rejecting;
    await failTimes(ctx.breaker, 3);
    expect(ctx.breaker.state).toBe('open');
  });

  it('a throwing isFailure counts as a failure and the original error is rethrown', async () => {
    const ctx = setup({
      failureThreshold: 1,
      isFailure: () => {
        throw new Error('predicate');
      },
    });
    ctx.state.impl = rejecting;
    await expect(ctx.breaker.fire()).rejects.toBeInstanceOf(Boom);
    expect(ctx.breaker.state).toBe('open');
  });

  it('works without onStateChange and with the default clock', async () => {
    const breaker = new CircuitBreaker(async (x: number) => x * 2);
    await expect(breaker.fire(2)).resolves.toBe(4);
    expect(breaker.stats()).toEqual({ state: 'closed', failures: 0, successes: 0, openedAt: null });
    breaker.open();
    expect(breaker.stats().openedAt).toBeGreaterThan(0);
    expect(breaker.state).toBe('open');
  });

  it('half-open failure in a wider window reopens only once', async () => {
    const ctx = setup({ halfOpenMaxCalls: 2 });
    await openIt(ctx);
    ctx.setTime(1000);
    const d1 = deferred();
    const d2 = deferred();
    const queue = [d1, d2];
    ctx.state.impl = () => queue.shift()?.promise;
    const a = ctx.breaker.fire();
    const b = ctx.breaker.fire();
    d1.reject(new Boom());
    await expect(a).rejects.toBeInstanceOf(Boom);
    d2.resolve('late');
    await b;
    expect(ctx.breaker.state).toBe('open');
    expect(ctx.events.filter((e) => e === 'half-open->open')).toHaveLength(1);
  });
});

describe('validation', () => {
  const fn = () => 1;
  it('rejects a non-function fn', () => {
    expect(() => new CircuitBreaker(null as never)).toThrow(TypeError);
    expect(() => new CircuitBreaker('x' as never)).toThrow(TypeError);
  });

  it('rejects non-object options', () => {
    expect(() => new CircuitBreaker(fn, null as never)).toThrow(TypeError);
    expect(() => new CircuitBreaker(fn, 5 as never)).toThrow(TypeError);
  });

  it('rejects wrong option types with TypeError', () => {
    for (const key of [
      'failureThreshold',
      'resetTimeoutMs',
      'halfOpenMaxCalls',
      'successThreshold',
    ]) {
      for (const bad of ['5', null, true, {}]) {
        expect(() => new CircuitBreaker(fn, { [key]: bad } as never)).toThrow(TypeError);
      }
    }
    for (const key of ['isFailure', 'onStateChange', 'now']) {
      for (const bad of [1, null, 'x']) {
        expect(() => new CircuitBreaker(fn, { [key]: bad } as never)).toThrow(TypeError);
      }
    }
  });

  it('rejects out-of-range integers with RangeError', () => {
    for (const key of ['failureThreshold', 'halfOpenMaxCalls', 'successThreshold']) {
      for (const bad of [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, 2 ** 53]) {
        expect(() => new CircuitBreaker(fn, { [key]: bad })).toThrow(RangeError);
      }
      expect(() => new CircuitBreaker(fn, { [key]: Number.MAX_SAFE_INTEGER })).not.toThrow();
    }
  });

  it('rejects invalid resetTimeoutMs with RangeError', () => {
    for (const bad of [-1, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() => new CircuitBreaker(fn, { resetTimeoutMs: bad })).toThrow(RangeError);
    }
    expect(() => new CircuitBreaker(fn, { resetTimeoutMs: 0 })).not.toThrow();
    expect(() => new CircuitBreaker(fn, { resetTimeoutMs: 0.5 })).not.toThrow();
  });

  it('treats undefined options as defaults', () => {
    expect(
      () =>
        new CircuitBreaker(fn, {
          failureThreshold: undefined,
          resetTimeoutMs: undefined,
          isFailure: undefined,
          now: undefined,
        }),
    ).not.toThrow();
  });
});

describe('README examples', () => {
  it('usage example', async () => {
    const callApi = async (id: number) => ({ id });
    const breaker = new CircuitBreaker(callApi, { failureThreshold: 5, resetTimeoutMs: 30_000 });
    const data = await breaker.fire(7);
    expect(data).toEqual({ id: 7 });
    expect(breaker.state).toBe('closed');
  });

  it('open circuit example reports retryAfterMs', async () => {
    let t = 0;
    const breaker = new CircuitBreaker(
      async () => {
        throw new Error('down');
      },
      { failureThreshold: 1, resetTimeoutMs: 30_000, now: () => t },
    );
    await breaker.fire().catch(() => undefined);
    t = 10_000;
    let retry = -1;
    try {
      await breaker.fire();
    } catch (e) {
      if (e instanceof CircuitOpenError) retry = e.retryAfterMs;
    }
    expect(retry).toBe(20_000);
  });

  it('isFailure example ignores client errors', async () => {
    const breaker = new CircuitBreaker(
      async () => {
        throw Object.assign(new Error('not found'), { status: 404 });
      },
      { failureThreshold: 2, isFailure: (e) => (e as { status: number }).status >= 500 },
    );
    await breaker.fire().catch(() => undefined);
    await breaker.fire().catch(() => undefined);
    expect(breaker.state).toBe('closed');
  });

  it('onStateChange example logs transitions', async () => {
    const log: string[] = [];
    const breaker = new CircuitBreaker(async () => 1, {
      onStateChange: (from, to) => log.push(`${from} -> ${to}`),
    });
    breaker.open();
    breaker.reset();
    expect(log).toEqual(['closed -> open', 'open -> closed']);
  });
});
