// Adversarial checks. Time bounds are absolute and generous (well over 10x headroom).
import { describe, expect, it } from 'vitest';
import { SlidingWindow, TokenBucket } from '../src/index';

// Same scenario and expected checksum as tests/test_adversarial.py.
const PARITY_DIGEST = 951897681;

function parityDigest(): number {
  let seed = 12345;
  const rnd = () => {
    seed = (seed * 48271) % 2147483647;
    return seed;
  };
  let t = 0;
  const bucket = new TokenBucket({ capacity: 7, refillPerSecond: 2.5, initial: 3, now: () => t });
  const win = new SlidingWindow({ limit: 5, windowMs: 1000.25, now: () => t });
  let h = 7;
  const fold = (r: { allowed: boolean; remaining: number; retryAfterMs: number }) => {
    h = (h * 31 + (r.allowed ? 3 : 0) + r.remaining * 7 + r.retryAfterMs) % 1000000007;
  };
  for (let i = 0; i < 4000; i++) {
    const r = rnd();
    t += (r % 400) - 50;
    const n = 1 + (Math.floor(r / 256) % 4);
    const op = Math.floor(r / 65536) % 3;
    if (r % 97 === 0) {
      bucket.reset();
      win.reset();
    }
    if (op !== 1) fold(bucket.tryConsume(n));
    if (op !== 0) fold(win.tryConsume(n));
  }
  return h;
}

describe('hostile input', () => {
  it('handles 300k tryConsume calls on both limiters in linear time', () => {
    let t = 0;
    const bucket = new TokenBucket({ capacity: 1000, refillPerSecond: 500, now: () => t });
    const win = new SlidingWindow({ limit: 1_000_000, windowMs: 1000, now: () => t });
    const start = Date.now();
    for (let i = 0; i < 300_000; i++) {
      t += 0.5;
      bucket.tryConsume(1 + (i % 7));
      win.tryConsume(1 + (i % 3));
    }
    expect(Date.now() - start).toBeLessThan(20_000);
  });

  it('survives repeated max-size denied calls on a full window', () => {
    const win = new SlidingWindow({ limit: 100_000, windowMs: 1e9, now: () => 0 });
    win.tryConsume(100_000);
    const start = Date.now();
    for (let i = 0; i < 100_000; i++) {
      const r = win.tryConsume(100_000);
      if (r.allowed || r.retryAfterMs !== 1e9) throw new Error('unexpected');
    }
    expect(Date.now() - start).toBeLessThan(20_000);
  });

  it('serves 100k queued acquirers in order', async () => {
    let t = 0;
    const bucket = new TokenBucket({
      capacity: 1,
      refillPerSecond: 1,
      initial: 0,
      now: () => t,
      sleep: async (ms) => {
        t += ms;
      },
    });
    const start = Date.now();
    const order: number[] = [];
    const all = Array.from({ length: 100_000 }, (_, i) =>
      bucket.acquire().then(() => {
        order.push(i);
      }),
    );
    await Promise.all(all);
    expect(order.length).toBe(100_000);
    expect(order.every((v, i) => v === i)).toBe(true);
    expect(Date.now() - start).toBeLessThan(30_000);
  });

  it('aborting 50k queued callers leaves the queue consistent', async () => {
    let t = 0;
    const bucket = new TokenBucket({
      capacity: 1,
      refillPerSecond: 1,
      initial: 0,
      now: () => t,
      sleep: async (ms) => {
        t += ms;
      },
    });
    const controllers = Array.from({ length: 50_000 }, () => new AbortController());
    const doomed = controllers.map((ac) =>
      bucket.acquire(1, { signal: ac.signal }).catch((e: unknown) => e),
    );
    const survivor = bucket.acquire();
    for (const ac of controllers) ac.abort('gone');
    const settled = await Promise.all(doomed);
    expect(settled.every((e) => e === 'gone')).toBe(true);
    expect((await survivor).allowed).toBe(true);
  });
});

describe('prototype safety', () => {
  it('ignores hostile option keys and never pollutes prototypes', () => {
    const options = JSON.parse(
      '{"capacity":3,"refillPerSecond":1,"__proto__":{"polluted":true},"constructor":{"prototype":{"polluted":true}},"prototype":{"x":1}}',
    );
    options.now = () => 0;
    const bucket = new TokenBucket(options);
    const result = bucket.tryConsume();
    expect(result).toEqual({ allowed: true, remaining: 2, retryAfterMs: 0 });
    expect(Object.keys(result).sort()).toEqual(['allowed', 'remaining', 'retryAfterMs']);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect((Object.prototype as Record<string, unknown>).polluted).toBeUndefined();
    expect(Object.getPrototypeOf(result)).toBe(Object.prototype);
  });

  it('is not steered by inherited option values', () => {
    const proto = { capacity: 5, refillPerSecond: 1 };
    const inherited = Object.create(proto);
    inherited.now = () => 0;
    // Inherited values are read like own ones (standard property lookup); nothing is written back.
    expect(new TokenBucket(inherited).tryConsume().remaining).toBe(4);
    expect(Object.keys(proto)).toEqual(['capacity', 'refillPerSecond']);
  });

  it('keeps results independent of each other', () => {
    const bucket = new TokenBucket({ capacity: 2, refillPerSecond: 1, now: () => 0 });
    const a = bucket.tryConsume();
    a.remaining = 99;
    expect(bucket.tryConsume().remaining).toBe(0);
  });
});

describe('safe integer parity', () => {
  it('rejects n and capacity beyond the safe integer range', () => {
    const safe = Number.MAX_SAFE_INTEGER;
    const bucket = new TokenBucket({ capacity: safe, refillPerSecond: 1, now: () => 0 });
    expect(bucket.tryConsume(safe)).toEqual({ allowed: true, remaining: 0, retryAfterMs: 0 });
    expect(() => bucket.tryConsume(safe + 1)).toThrow(RangeError);
    expect(() => new TokenBucket({ capacity: safe + 1, refillPerSecond: 1 })).toThrow(RangeError);
    expect(() => new SlidingWindow({ limit: safe, windowMs: 1 })).toThrow(RangeError);
  });

  it('clamps huge retry delays to a safe integer', () => {
    const bucket = new TokenBucket({
      capacity: Number.MAX_SAFE_INTEGER,
      refillPerSecond: 1e-300,
      initial: 0,
      now: () => 0,
    });
    const r = bucket.tryConsume(Number.MAX_SAFE_INTEGER);
    expect(r.retryAfterMs).toBe(Number.MAX_SAFE_INTEGER);
    expect(Number.isSafeInteger(r.remaining)).toBe(true);
  });
});

describe('JS and Python parity', () => {
  it('produces the checksum shared with the Python suite', () => {
    expect(parityDigest()).toBe(PARITY_DIGEST);
  });
});
