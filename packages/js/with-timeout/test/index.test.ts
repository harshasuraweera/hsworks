import { describe, expect, it, vi } from 'vitest';
import { OperationTimeoutError, type Timer, withTimeout } from '../src/index';

class FakeTimer implements Timer {
  now = 0;
  count = 0;
  clears = 0;
  private seq = 0;
  private items = new Map<number, { at: number; cb: () => void }>();

  setTimeout(cb: () => void, ms: number): unknown {
    const id = ++this.seq;
    this.items.set(id, { at: this.now + ms, cb });
    this.count = this.items.size;
    return id;
  }

  clearTimeout(handle: unknown): void {
    this.clears++;
    this.items.delete(handle as number);
    this.count = this.items.size;
  }

  async advance(ms: number): Promise<void> {
    const target = this.now + ms;
    for (;;) {
      const due = [...this.items.entries()]
        .filter(([, v]) => v.at <= target)
        .sort((a, b) => a[1].at - b[1].at || a[0] - b[0])[0];
      if (!due) break;
      this.now = Math.max(this.now, due[1].at);
      this.items.delete(due[0]);
      this.count = this.items.size;
      due[1].cb();
      await flush();
    }
    this.now = target;
    await flush();
  }
}

const flush = async (): Promise<void> => {
  for (let i = 0; i < 10; i++) await Promise.resolve();
};

function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

type State =
  | { status: 'pending' }
  | { status: 'ok'; value: unknown }
  | { status: 'err'; error: unknown };

function track(p: Promise<unknown>): State {
  const state = { status: 'pending' } as State;
  p.then(
    (value) => Object.assign(state, { status: 'ok', value }),
    (error) => Object.assign(state, { status: 'err', error }),
  );
  return state;
}

describe('vectors', () => {
  it('stays pending before the timeout, then rejects and aborts the signal', async () => {
    const t = new FakeTimer();
    const d = deferred<string>();
    let seen!: AbortSignal;
    const state = track(
      withTimeout(
        (s) => {
          seen = s;
          return d.promise;
        },
        100,
        { timer: t },
      ),
    );
    await t.advance(99);
    expect(state.status).toBe('pending');
    expect(t.count).toBe(1);
    await t.advance(1);
    expect(state.status).toBe('err');
    const err = (state as { error: OperationTimeoutError }).error;
    expect(err).toBeInstanceOf(OperationTimeoutError);
    expect(err).toBeInstanceOf(Error);
    expect(err.name).toBe('OperationTimeoutError');
    expect(err.message).toBe('Operation timed out after 100ms');
    expect(err.ms).toBe(100);
    expect(seen.aborted).toBe(true);
    expect(seen.reason).toBe(err);
  });

  it('resolves when the operation settles first', async () => {
    const t = new FakeTimer();
    const d = deferred<string>();
    const state = track(withTimeout(() => d.promise, 100, { timer: t }));
    await t.advance(50);
    d.resolve('x');
    await flush();
    expect(state).toEqual({ status: 'ok', value: 'x' });
    expect(t.count).toBe(0);
    expect(t.clears).toBe(1);
    await t.advance(150);
    expect(state).toEqual({ status: 'ok', value: 'x' });
  });

  it('propagates the same error object', async () => {
    const t = new FakeTimer();
    const d = deferred<string>();
    const boom = new Error('boom');
    const state = track(withTimeout(() => d.promise, 100, { timer: t }));
    await t.advance(20);
    d.reject(boom);
    await flush();
    expect(state.status === 'err' && state.error).toBe(boom);
    expect(t.count).toBe(0);
  });

  it('ignores a late value in promise form', async () => {
    const t = new FakeTimer();
    const d = deferred<string>();
    const state = track(withTimeout(d.promise, 100, { timer: t }));
    await t.advance(100);
    expect(state.status === 'err' && state.error).toBeInstanceOf(OperationTimeoutError);
    await t.advance(50);
    d.resolve('late');
    await flush();
    expect(state.status).toBe('err');
  });

  it('ignores a late rejection with no unhandled rejection', async () => {
    const t = new FakeTimer();
    const d = deferred<string>();
    const unhandled = vi.fn();
    process.on('unhandledRejection', unhandled);
    const state = track(withTimeout(d.promise, 10, { timer: t }));
    await t.advance(10);
    d.reject(new Error('late'));
    await new Promise((r) => setTimeout(r, 20));
    process.off('unhandledRejection', unhandled);
    expect(state.status).toBe('err');
    expect(unhandled).not.toHaveBeenCalled();
  });

  it('uses a custom message', async () => {
    const t = new FakeTimer();
    const state = track(withTimeout(new Promise(() => {}), 100, { timer: t, message: 'slow' }));
    await t.advance(100);
    expect((state as { error: Error }).error.message).toBe('slow');
  });

  it('formats ms', async () => {
    const t = new FakeTimer();
    const a = track(withTimeout(new Promise(() => {}), 1.5, { timer: t }));
    await t.advance(2);
    expect((a as { error: Error }).error.message).toBe('Operation timed out after 1.5ms');
    expect(new OperationTimeoutError(1e21).message).toBe(
      'Operation timed out after 1000000000000000000000ms',
    );
    expect(new OperationTimeoutError(1e-7).message).toBe('Operation timed out after 1e-7ms');
    expect(new OperationTimeoutError(0.00001).message).toBe('Operation timed out after 0.00001ms');
  });

  it('creates no timer for Infinity', async () => {
    const t = new FakeTimer();
    const state = track(
      withTimeout(() => Promise.resolve(3), Number.POSITIVE_INFINITY, { timer: t }),
    );
    expect(t.count).toBe(0);
    await flush();
    expect(state).toEqual({ status: 'ok', value: 3 });
    expect(t.clears).toBe(0);
  });

  it('rejects invalid ms', () => {
    expect(() => withTimeout(Promise.resolve(), -1)).toThrow(RangeError);
    expect(() => withTimeout(Promise.resolve(), Number.NaN)).toThrow(RangeError);
    expect(() => withTimeout(Promise.resolve(), Number.NEGATIVE_INFINITY)).toThrow(RangeError);
    expect(() => withTimeout(Promise.resolve(), '5' as unknown as number)).toThrow(TypeError);
    expect(() => withTimeout(Promise.resolve(), null as unknown as number)).toThrow(TypeError);
  });

  it('rejects with the reason when the signal is already aborted', async () => {
    const t = new FakeTimer();
    const ac = new AbortController();
    const reason = new Error('R');
    ac.abort(reason);
    const fn = vi.fn();
    await expect(withTimeout(fn, 100, { timer: t, signal: ac.signal })).rejects.toBe(reason);
    expect(fn).not.toHaveBeenCalled();
    expect(t.count).toBe(0);
  });

  it('aborts on an external signal', async () => {
    const t = new FakeTimer();
    const ac = new AbortController();
    const reason = new Error('R');
    let seen!: AbortSignal;
    const state = track(
      withTimeout(
        (s) => {
          seen = s;
          return new Promise(() => {});
        },
        100,
        { timer: t, signal: ac.signal },
      ),
    );
    await t.advance(30);
    ac.abort(reason);
    await flush();
    expect(state.status === 'err' && state.error).toBe(reason);
    expect(seen.aborted).toBe(true);
    expect(seen.reason).toBe(reason);
    expect(t.count).toBe(0);
  });

  it('aborts on an external signal in promise form', async () => {
    const t = new FakeTimer();
    const ac = new AbortController();
    const state = track(withTimeout(new Promise(() => {}), 100, { timer: t, signal: ac.signal }));
    ac.abort();
    await flush();
    expect(state.status).toBe('err');
    expect(t.count).toBe(0);
  });

  it('rejects with a synchronous throw', async () => {
    const t = new FakeTimer();
    const boom = new Error('sync');
    await expect(
      withTimeout(
        () => {
          throw boom;
        },
        100,
        { timer: t },
      ),
    ).rejects.toBe(boom);
    expect(t.count).toBe(0);
  });

  it('resolves a non-promise return value', async () => {
    const t = new FakeTimer();
    await expect(withTimeout(() => 7, 100, { timer: t })).resolves.toBe(7);
    expect(t.count).toBe(0);
  });
});

describe('edge cases', () => {
  it('ms 0 times out on the next timer turn', async () => {
    const t = new FakeTimer();
    const state = track(withTimeout(new Promise(() => {}), 0, { timer: t }));
    expect(t.count).toBe(1);
    await t.advance(0);
    expect(state.status).toBe('err');
    expect((state as { error: OperationTimeoutError }).error.ms).toBe(0);
  });

  it('an already settled operation wins over ms 0', async () => {
    const t = new FakeTimer();
    const state = track(withTimeout(Promise.resolve('v'), 0, { timer: t }));
    await flush();
    expect(state).toEqual({ status: 'ok', value: 'v' });
    await t.advance(0);
    expect(state).toEqual({ status: 'ok', value: 'v' });
  });

  it('settles only once and ignores later events', async () => {
    const t = new FakeTimer();
    const ac = new AbortController();
    const d = deferred<string>();
    const state = track(withTimeout(() => d.promise, 10, { timer: t, signal: ac.signal }));
    await t.advance(10);
    ac.abort(new Error('late'));
    d.resolve('x');
    await flush();
    expect(state.status === 'err' && state.error).toBeInstanceOf(OperationTimeoutError);
  });

  it('a function ignoring the signal still times out', async () => {
    const t = new FakeTimer();
    const state = track(withTimeout(() => new Promise(() => {}), 5, { timer: t }));
    await t.advance(5);
    expect(state.status).toBe('err');
  });

  it('accepts non-native thenables', async () => {
    const t = new FakeTimer();
    const thenable = new OkThenable();
    await expect(withTimeout(thenable as PromiseLike<number>, 10, { timer: t })).resolves.toBe(9);
    await expect(
      withTimeout(() => thenable as PromiseLike<number>, 10, { timer: t }),
    ).resolves.toBe(9);
    const bad = new BadThenable();
    await expect(withTimeout(bad as PromiseLike<never>, 10, { timer: t })).rejects.toThrow('t');
  });

  it('removes the abort listener on every path', async () => {
    const t = new FakeTimer();
    const ac = new AbortController();
    const add = vi.spyOn(ac.signal, 'addEventListener');
    const remove = vi.spyOn(ac.signal, 'removeEventListener');
    await withTimeout(() => 1, 10, { timer: t, signal: ac.signal });
    expect(add).toHaveBeenCalledTimes(1);
    expect(remove).toHaveBeenCalledTimes(1);
    await expect(
      withTimeout(
        () => {
          throw new Error('x');
        },
        10,
        { timer: t, signal: ac.signal },
      ),
    ).rejects.toThrow('x');
    expect(remove).toHaveBeenCalledTimes(2);
    const p = withTimeout(() => new Promise(() => {}), 10, { timer: t, signal: ac.signal });
    const s = track(p);
    await t.advance(10);
    expect(s.status).toBe('err');
    expect(remove).toHaveBeenCalledTimes(3);
    expect(t.count).toBe(0);
  });

  it('works with the default timer', async () => {
    await expect(withTimeout(new Promise(() => {}), 5)).rejects.toBeInstanceOf(
      OperationTimeoutError,
    );
    await expect(withTimeout(() => 'ok', 5000)).resolves.toBe('ok');
    const ac = new AbortController();
    const p = withTimeout(new Promise(() => {}), 60000, { signal: ac.signal });
    ac.abort();
    await expect(p).rejects.toBeDefined();
  });

  it('chunks delays above the 32-bit timer limit with the default timer', async () => {
    vi.useFakeTimers();
    try {
      const state = track(withTimeout(new Promise(() => {}), 2147483647 * 2 + 10));
      await vi.advanceTimersByTimeAsync(2147483647);
      expect(state.status).toBe('pending');
      await vi.advanceTimersByTimeAsync(2147483647);
      expect(state.status).toBe('pending');
      await vi.advanceTimersByTimeAsync(10);
      expect(state.status).toBe('err');
      const p = track(withTimeout(new Promise(() => {}), 2147483647 * 2));
      const ac = new AbortController();
      const q = track(withTimeout(new Promise(() => {}), 2147483647 * 3, { signal: ac.signal }));
      ac.abort();
      await vi.advanceTimersByTimeAsync(2147483647 * 4);
      expect(p.status).toBe('err');
      expect(q.status).toBe('err');
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it('validates arguments', () => {
    const w = withTimeout as (...args: unknown[]) => unknown;
    expect(() => w(5, 10)).toThrow(TypeError);
    expect(() => w(null, 10)).toThrow(TypeError);
    expect(() => w({}, 10)).toThrow(TypeError);
    expect(() => w(Promise.resolve(), 10, null)).toThrow(TypeError);
    expect(() => w(Promise.resolve(), 10, 'x')).toThrow(TypeError);
    expect(() => w(Promise.resolve(), 10, { message: 5 })).toThrow(TypeError);
    expect(() => w(Promise.resolve(), 10, { message: null })).toThrow(TypeError);
    expect(() => w(Promise.resolve(), 10, { signal: {} })).toThrow(TypeError);
    expect(() => w(Promise.resolve(), 10, { signal: null })).toThrow(TypeError);
    expect(() => w(Promise.resolve(), 10, { timer: {} })).toThrow(TypeError);
    expect(() => w(Promise.resolve(), 10, { timer: { setTimeout() {} } })).toThrow(TypeError);
    expect(() => w(Promise.resolve(), 10, { timer: null })).toThrow(TypeError);
    expect(() => w(Promise.resolve(), 10, {})).not.toThrow();
  });

  it('exposes OperationTimeoutError defaults', () => {
    const e = new OperationTimeoutError(250);
    expect(e.message).toBe('Operation timed out after 250ms');
    expect(new OperationTimeoutError(5, 'm').message).toBe('m');
  });
});

describe('README examples', () => {
  it('fetch-style function form aborts the work', async () => {
    const t = new FakeTimer();
    const fakeFetch = (_url: string, init: { signal: AbortSignal }) =>
      new Promise<string>((_res, rej) => {
        init.signal.addEventListener('abort', () => rej(init.signal.reason));
      });
    const state = track(
      withTimeout((signal) => fakeFetch('https://x', { signal }), 2000, { timer: t }),
    );
    await t.advance(2000);
    expect(state.status === 'err' && state.error).toBeInstanceOf(OperationTimeoutError);
  });

  it('promise form with message exposes ms', async () => {
    const t = new FakeTimer();
    const slowPromise = new Promise(() => {});
    const out: unknown[] = [];
    const run = (async () => {
      try {
        await withTimeout(slowPromise, 500, { message: 'db query too slow', timer: t });
      } catch (e) {
        if (e instanceof OperationTimeoutError) out.push(e.ms, e.message);
      }
    })();
    await t.advance(500);
    await run;
    expect(out).toEqual([500, 'db query too slow']);
  });

  it('external signal example', async () => {
    const controller = new AbortController();
    const p = withTimeout(
      (signal) =>
        new Promise((_r, rej) => signal.addEventListener('abort', () => rej(signal.reason))),
      5000,
      {
        signal: controller.signal,
      },
    );
    controller.abort(new Error('user cancelled'));
    await expect(p).rejects.toThrow('user cancelled');
  });
});

class OkThenable {
  // biome-ignore lint/suspicious/noThenProperty: a non-native thenable is the point of the test
  then(ok: (v: number) => void): void {
    ok(9);
  }
}

class BadThenable {
  // biome-ignore lint/suspicious/noThenProperty: a non-native thenable is the point of the test
  then(_ok: unknown, no: (e: unknown) => void): void {
    no(new Error('t'));
  }
}
