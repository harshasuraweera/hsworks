import { describe, expect, it } from 'vitest';
import { CircuitBreaker, CircuitOpenError } from '../src/index';

describe('adversarial', () => {
  it('handles 100k+ sequential calls in generous time', async () => {
    const start = Date.now();
    const breaker = new CircuitBreaker((n: number) => n, { failureThreshold: 3 });
    let sum = 0;
    for (let i = 0; i < 120_000; i++) sum += await breaker.fire(1);
    expect(sum).toBe(120_000);
    expect(Date.now() - start).toBeLessThan(60_000);
  });

  it('handles 100k+ rejected calls while open in generous time', async () => {
    const start = Date.now();
    let calls = 0;
    const breaker = new CircuitBreaker(
      () => {
        calls += 1;
        throw new Error('x');
      },
      { failureThreshold: 1, resetTimeoutMs: 1e9 },
    );
    await breaker.fire().catch(() => undefined);
    let rejected = 0;
    for (let i = 0; i < 120_000; i++) {
      await breaker.fire().catch((e: unknown) => {
        if (e instanceof CircuitOpenError) rejected += 1;
      });
    }
    expect(rejected).toBe(120_000);
    expect(calls).toBe(1);
    expect(Date.now() - start).toBeLessThan(60_000);
  });

  it('handles a huge argument without copying work beyond the call', async () => {
    const big = 'x'.repeat(200_000);
    const breaker = new CircuitBreaker((s: string) => s.length);
    await expect(breaker.fire(big)).resolves.toBe(200_000);
  });

  it('ignores prototype-polluting keys in options and arguments', async () => {
    const options = JSON.parse(
      '{"__proto__":{"failureThreshold":0},"constructor":{"prototype":{"polluted":true}},"prototype":1}',
    ) as Record<string, unknown>;
    const breaker = new CircuitBreaker((o: Record<string, unknown>) => o, options);
    const arg = JSON.parse('{"__proto__":{"polluted":true}}') as Record<string, unknown>;
    await breaker.fire(arg);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(breaker.stats().state).toBe('closed');
  });

  it('accepts only safe integers for counts', () => {
    expect(() => new CircuitBreaker(() => 1, { failureThreshold: 2 ** 53 - 1 })).not.toThrow();
    expect(() => new CircuitBreaker(() => 1, { failureThreshold: 2 ** 53 })).toThrow(RangeError);
    expect(() => new CircuitBreaker(() => 1, { successThreshold: 1e300 })).toThrow(RangeError);
  });

  it('never leaks an unexpected error type from option validation', () => {
    const weird: unknown[] = [Symbol('s'), 10n, [], () => 1, new Date(0), Number.NaN];
    for (const bad of weird) {
      let caught: unknown;
      try {
        new CircuitBreaker(() => 1, { failureThreshold: bad as number });
      } catch (e) {
        caught = e;
      }
      expect(caught instanceof TypeError || caught instanceof RangeError).toBe(true);
    }
  });

  it('produces the same event trace as the Python reference scenario', async () => {
    let t = 0;
    const events: string[] = [];
    let fail = true;
    const breaker = new CircuitBreaker(
      async () => {
        if (fail) throw new Error('x');
        return 1;
      },
      {
        failureThreshold: 2,
        resetTimeoutMs: 100,
        successThreshold: 2,
        now: () => t,
        onStateChange: (a, b) => events.push(`${a}->${b}`),
      },
    );
    await breaker.fire().catch(() => undefined);
    await breaker.fire().catch(() => undefined);
    t = 100;
    fail = false;
    await breaker.fire();
    await breaker.fire();
    expect(events.join(',')).toBe('closed->open,open->half-open,half-open->closed');
    expect(breaker.stats()).toEqual({ state: 'closed', failures: 0, successes: 0, openedAt: null });
  });
});
