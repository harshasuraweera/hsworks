import { describe, expect, it } from 'vitest';
import { OperationTimeoutError, withTimeout } from '../src/index';

describe('adversarial', () => {
  it('formats huge ms values in linear time', () => {
    const start = Date.now();
    for (let i = 0; i < 1000; i++) new OperationTimeoutError(Number.MAX_VALUE);
    expect(Date.now() - start).toBeLessThan(10000);
    expect(new OperationTimeoutError(Number.MAX_VALUE).message).toMatch(
      /^Operation timed out after 1797693134862\d+ms$/,
    );
  });

  it('handles a 200k character message and many concurrent operations', async () => {
    const message = 'x'.repeat(200_000);
    const start = Date.now();
    const jobs = Array.from({ length: 2000 }, (_, i) => withTimeout(Promise.resolve(i), 1000));
    const results = await Promise.all(jobs);
    expect(results[1999]).toBe(1999);
    await expect(withTimeout(new Promise(() => {}), 1, { message })).rejects.toHaveProperty(
      'message',
      message,
    );
    expect(Date.now() - start).toBeLessThan(20000);
  });

  it('does not pollute prototypes from hostile option and reason objects', async () => {
    const hostile = JSON.parse(
      '{"__proto__":{"polluted":true},"constructor":{"prototype":{"polluted":true}}}',
    );
    await expect(withTimeout(() => 1, 10, hostile)).resolves.toBe(1);
    const reason = JSON.parse('{"__proto__":{"polluted":true}}');
    const ac = new AbortController();
    ac.abort(reason);
    await expect(withTimeout(() => 1, 10, { signal: ac.signal })).rejects.toBe(reason);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(Object.prototype).not.toHaveProperty('polluted');
  });

  it('accepts large finite and unsafe numbers without leaking other error types', async () => {
    const huge = withTimeout(Promise.resolve('ok'), 2 ** 60);
    await expect(huge).resolves.toBe('ok');
    const big = withTimeout(Promise.resolve('ok'), Number.MAX_VALUE);
    await expect(big).resolves.toBe('ok');
    expect(() => withTimeout(Promise.resolve(), -0)).not.toThrow();
  });

  it('matches the shared message vectors used by the Python tests', () => {
    const vectors: [number, string][] = [
      [100, 'Operation timed out after 100ms'],
      [0, 'Operation timed out after 0ms'],
      [1.5, 'Operation timed out after 1.5ms'],
      [0.25, 'Operation timed out after 0.25ms'],
      [1e-7, 'Operation timed out after 1e-7ms'],
      [0.000001, 'Operation timed out after 0.000001ms'],
      [123456.789, 'Operation timed out after 123456.789ms'],
      [2 ** 53 - 1, 'Operation timed out after 9007199254740991ms'],
      [1e21, 'Operation timed out after 1000000000000000000000ms'],
    ];
    for (const [ms, text] of vectors) expect(new OperationTimeoutError(ms).message).toBe(text);
  });
});
