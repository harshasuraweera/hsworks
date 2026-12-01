// Spec: specs/memo-ttl.md. Same vectors as packages/py/memo-ttl/tests/test_memo_ttl.py.
import { describe, expect, it } from 'vitest';
import { type MemoizeOptions, memoize } from '../src/index';

function setup<A extends unknown[]>(opts: MemoizeOptions<A> = {}) {
  let t = 0;
  let calls = 0;
  const f = memoize(
    (...args: A) => {
      calls++;
      return `r${calls}:${args.length}`;
    },
    { now: () => t, ...opts },
  );
  return {
    f,
    at: (n: number) => {
      t = n;
    },
    calls: () => calls,
  };
}

function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('vectors', () => {
  it('ttl 1000', () => {
    const s = setup<[number]>({ ttl: 1000 });
    s.at(0);
    s.f(1);
    expect(s.calls()).toBe(1);
    s.at(999);
    s.f(1);
    expect(s.calls()).toBe(1);
    s.at(1000);
    s.f(1);
    expect(s.calls()).toBe(2);
  });

  it('maxSize 2 evicts least recently used', () => {
    const s = setup<[number]>({ maxSize: 2 });
    const seen = [1, 2, 1, 3, 1, 2, 3].map((n) => {
      s.f(n);
      return s.calls();
    });
    expect(seen).toEqual([1, 2, 2, 3, 3, 4, 5]);
  });

  it('refreshOnGet', () => {
    for (const [refresh, expected] of [
      [true, [1, 1, 1]],
      [false, [1, 1, 2]],
    ] as const) {
      const s = setup<[number]>({ ttl: 1000, refreshOnGet: refresh });
      const out = [0, 600, 1500].map((t) => {
        s.at(t);
        s.f(1);
        return s.calls();
      });
      expect(out).toEqual(expected);
    }
  });

  it('custom key', () => {
    const s = setup<[number, number]>({ key: (a) => a });
    const first = s.f(1, 2);
    expect(s.f(1, 3)).toBe(first);
    expect(s.calls()).toBe(1);
  });

  it('default key distinguishes types, unifies 1 and 1.0 and NaN', () => {
    const s = setup<[unknown]>();
    for (const v of [1, '1', true, 1.0, Number.NaN, Number.NaN]) s.f(v);
    expect(s.calls()).toBe(4);
  });

  it('argument count is part of the key', () => {
    const s = setup<unknown[]>();
    s.f();
    s.f(undefined);
    expect(s.calls()).toBe(2);
    s.f(null);
    expect(s.calls()).toBe(2);
  });

  it('-0 equals 0', () => {
    const s = setup<[number]>();
    s.f(0);
    s.f(-0);
    expect(s.calls()).toBe(1);
  });

  it('rejects unsupported arguments', () => {
    const s = setup<[unknown]>();
    for (const bad of [{}, [], () => 1, BigInt(1), Symbol('x')]) {
      expect(() => s.f(bad)).toThrow(TypeError);
    }
    expect(s.calls()).toBe(0);
  });

  it('shares a pending promise', async () => {
    let calls = 0;
    const d = deferred<number>();
    const f = memoize((_n: number) => {
      calls++;
      return d.promise;
    });
    const p1 = f(1);
    const p2 = f(1);
    expect(p1).toBe(p2);
    d.resolve(5);
    expect(await p1).toBe(5);
    expect(calls).toBe(1);
  });

  it('does not reuse a rejected promise', async () => {
    let calls = 0;
    const f = memoize((_n: number) => {
      calls++;
      return calls === 1 ? Promise.reject(new Error('boom')) : Promise.resolve('ok');
    });
    await expect(f(1)).rejects.toThrow('boom');
    await expect(f(1)).resolves.toBe('ok');
    expect(calls).toBe(2);
    expect(f.has(1)).toBe(true);
  });

  it('does not cache synchronous throws', () => {
    let calls = 0;
    const f = memoize((_n: number) => {
      calls++;
      if (calls === 1) throw new Error('once');
      return 'ok';
    });
    expect(() => f(1)).toThrow('once');
    expect(f(1)).toBe('ok');
    expect(calls).toBe(2);
  });

  it('delete', () => {
    const s = setup<[number]>();
    s.f(1);
    expect(s.f.delete(1)).toBe(true);
    expect(s.f.delete(1)).toBe(false);
    expect(s.f.size).toBe(0);
  });

  it('size and has with ttl 100', () => {
    const s = setup<[number]>({ ttl: 100 });
    s.at(0);
    s.f(1);
    s.at(50);
    s.f(2);
    s.at(120);
    expect(s.f.has(1)).toBe(false);
    expect(s.f.size).toBe(1);
    expect(s.f.has(2)).toBe(true);
  });

  it('ttl 0 never serves', () => {
    const s = setup<[number]>({ ttl: 0 });
    s.f(1);
    s.f(1);
    expect(s.calls()).toBe(2);
    expect(s.f.size).toBe(0);
    expect(s.f.has(1)).toBe(false);
  });

  it('clear', () => {
    const s = setup<[number]>();
    s.f(1);
    s.f.clear();
    expect(s.f.size).toBe(0);
    s.f(1);
    expect(s.calls()).toBe(2);
  });

  it('validates options', () => {
    const fn = (x: number) => x;
    expect(() => memoize(fn, { ttl: -1 })).toThrow(RangeError);
    expect(() => memoize(fn, { ttl: Number.NaN })).toThrow(RangeError);
    for (const m of [0, 1.5, -2, Number.NaN, 2 ** 60]) {
      expect(() => memoize(fn, { maxSize: m })).toThrow(RangeError);
    }
    expect(() => memoize(1 as never)).toThrow(TypeError);
    expect(() => memoize(fn, null as never)).toThrow(TypeError);
    expect(() => memoize(fn, 5 as never)).toThrow(TypeError);
    expect(() => memoize(fn, { ttl: '1' as never })).toThrow(TypeError);
    expect(() => memoize(fn, { maxSize: '1' as never })).toThrow(TypeError);
    expect(() => memoize(fn, { key: 1 as never })).toThrow(TypeError);
    expect(() => memoize(fn, { key: null as never })).toThrow(TypeError);
    expect(() => memoize(fn, { now: 1 as never })).toThrow(TypeError);
    expect(() => memoize(fn, { refreshOnGet: 1 as never })).toThrow(TypeError);
    expect(() =>
      memoize(fn, { ttl: Number.POSITIVE_INFINITY, maxSize: Number.POSITIVE_INFINITY }),
    ).not.toThrow();
  });
});

describe('edge cases', () => {
  it('caches undefined results', () => {
    let calls = 0;
    const f = memoize((_n: number) => {
      calls++;
      return undefined;
    });
    expect(f(1)).toBeUndefined();
    expect(f(1)).toBeUndefined();
    expect(calls).toBe(1);
  });

  it('maxSize 1 keeps the newest entry', () => {
    const s = setup<[number]>({ maxSize: 1 });
    s.f(1);
    s.f(2);
    s.f(1);
    expect(s.calls()).toBe(3);
    expect(s.f.size).toBe(1);
  });

  it('a clock going backwards does not expire entries', () => {
    const s = setup<[number]>({ ttl: 100 });
    s.at(1000);
    s.f(1);
    s.at(10);
    s.f(1);
    expect(s.calls()).toBe(1);
  });

  it('reads the clock once per operation', () => {
    let reads = 0;
    const f = memoize((n: number) => n, {
      now: () => {
        reads++;
        return 0;
      },
    });
    f(1);
    f(1);
    expect(reads).toBe(2);
    f.has(1);
    expect(reads).toBe(3);
    expect(f.size).toBe(1);
    expect(reads).toBe(4);
  });

  it('has does not change recency or age', () => {
    const s = setup<[number]>({ maxSize: 2, ttl: 100, refreshOnGet: true });
    s.f(1);
    s.f(2);
    s.at(50);
    expect(s.f.has(1)).toBe(true);
    s.f(3); // evicts 1: has did not touch recency
    expect(s.f.has(1)).toBe(false);
    s.at(100);
    expect(s.f.has(2)).toBe(false); // age not renewed by has
  });

  it('ttl is measured from the call time, not the settle time', async () => {
    let t = 0;
    const d = deferred<string>();
    const f = memoize((_n: number) => d.promise, { ttl: 100, now: () => t });
    f(1);
    t = 90;
    d.resolve('x');
    await d.promise;
    t = 100;
    expect(f.has(1)).toBe(false);
  });

  it('a late rejection of an evicted entry does not delete a newer one', async () => {
    const d1 = deferred<string>();
    let n = 0;
    const f = memoize(
      (_k: number) => {
        n++;
        return n === 1 ? d1.promise : Promise.resolve('new');
      },
      { maxSize: 1 },
    );
    const p1 = f(1);
    p1.catch(() => undefined);
    f(2); // evicts key 1
    const newer = f(1); // key 1 again, new entry
    d1.reject(new Error('late'));
    await expect(p1).rejects.toThrow('late');
    await new Promise((r) => setTimeout(r, 0));
    expect(f(1)).toBe(newer);
    expect(n).toBe(3);
  });

  it('handles thenables whose then throws', () => {
    const bad = Object.defineProperty({}, 'then', {
      value() {
        throw new Error('nope');
      },
    });
    const f = memoize((_n: number) => bad);
    expect(f(1)).toBe(bad);
    expect(f.has(1)).toBe(false);
  });

  it('treats non-thenable objects and functions as plain values', () => {
    const obj = Object.defineProperty({}, 'then', { value: 1 });
    const f = memoize((_n: number) => obj);
    expect(f(1)).toBe(obj);
    expect(f(1)).toBe(obj);
    const g = memoize((_n: number) => () => 1);
    expect(g(1)).toBe(g(1));
  });

  it('custom key results are validated and encoded', () => {
    const s = setup<[unknown]>({ key: (v) => v as string });
    s.f('a');
    s.f('a');
    s.f(null);
    s.f(undefined);
    s.f(1);
    s.f(true);
    s.f(Number.NaN);
    expect(s.calls()).toBe(5);
    expect(() => s.f({})).toThrow(TypeError);
  });

  it('works with infinities, floats and large numbers', () => {
    const s = setup<[number]>();
    for (const v of [Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, 0.1, 0.1, 1e21, 2 ** 60])
      s.f(v);
    expect(s.calls()).toBe(5);
  });

  it('uses Date.now by default', () => {
    const f = memoize((n: number) => n, { ttl: 60_000 });
    expect(f(1)).toBe(1);
    expect(f.has(1)).toBe(true);
  });
});

describe('README examples', () => {
  it('basic usage', async () => {
    let fetches = 0;
    const fetchUser = async (id: number) => {
      fetches++;
      return { id };
    };
    const getUser = memoize(fetchUser, { ttl: 60_000, maxSize: 500 });
    const a = await getUser(7);
    const b = await getUser(7);
    expect(a).toBe(b);
    expect(fetches).toBe(1);
    expect(getUser.delete(7)).toBe(true);
    getUser.clear();
    expect(getUser.size).toBe(0);
  });

  it('custom key', () => {
    let n = 0;
    const compute = (a: number, _b: number) => ++n + a;
    const f = memoize(compute, { ttl: 1000, key: (a, _b) => a });
    expect(f(1, 2)).toBe(f(1, 3));
    expect(n).toBe(1);
  });
});
