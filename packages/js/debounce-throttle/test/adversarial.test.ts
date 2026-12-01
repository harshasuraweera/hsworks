import { describe, expect, it } from 'vitest';
import { debounce, throttle } from '../src/index';
import { FakeScheduler } from './fake-scheduler';

/** Generous absolute bound in ms, far above the expected cost. */
const BOUND_MS = 20000;

describe('hostile input', () => {
  it('handles 300k calls with one timer in linear time', () => {
    const s = new FakeScheduler();
    let count = 0;
    const d = debounce(() => ++count, 100, { maxWait: 1000, scheduler: s });
    const start = performance.now();
    for (let i = 0; i < 300_000; i++) {
      s.advanceTo(i % 7);
      d();
      s.time = i % 7;
    }
    expect(s.timerCount).toBeLessThanOrEqual(1);
    s.advanceTo(10_000_000);
    expect(performance.now() - start).toBeLessThan(BOUND_MS);
    expect(count).toBeGreaterThan(0);
  });

  it('throttle with 200k calls over advancing time stays linear', () => {
    const s = new FakeScheduler();
    let count = 0;
    const t = throttle(() => ++count, 10, { scheduler: s });
    const start = performance.now();
    for (let i = 0; i < 200_000; i++) {
      s.advanceTo(i);
      t();
    }
    s.advanceTo(300_000);
    expect(performance.now() - start).toBeLessThan(BOUND_MS);
    expect(count).toBeGreaterThan(10_000);
    expect(count).toBeLessThanOrEqual(200_000 / 10 + 2);
  });

  it('survives 100k cancel/flush cycles', () => {
    const s = new FakeScheduler();
    const d = debounce((x: number) => x, 5, { scheduler: s });
    for (let i = 0; i < 100_000; i++) {
      d(i);
      if (i % 2) {
        d.cancel();
      } else {
        d.flush();
      }
    }
    expect(s.timerCount).toBe(0);
    expect(d.pending()).toBe(false);
  });

  it('passes 100k arguments through intact', () => {
    const s = new FakeScheduler();
    let seen = 0;
    const d = debounce(
      (...a: number[]) => {
        seen = a.length;
      },
      1,
      { scheduler: s },
    );
    d(...Array.from({ length: 100_000 }, (_, i) => i));
    s.advanceTo(10);
    expect(seen).toBe(100_000);
  });
});

describe('prototype safety', () => {
  it('ignores inherited and __proto__ option keys', () => {
    const polluted = JSON.parse(
      '{"__proto__":{"leading":true,"trailing":false},"constructor":{"prototype":{"leading":true}}}',
    );
    const s = new FakeScheduler();
    const seen: string[] = [];
    const d = debounce((x: string) => seen.push(x), 100, { ...polluted, scheduler: s });
    d('a');
    expect(seen).toEqual([]);
    s.advanceTo(100);
    expect(seen).toEqual(['a']);
    expect(({} as Record<string, unknown>).leading).toBeUndefined();
  });

  it('reads only own properties, so Object.prototype pollution has no effect', () => {
    (Object.prototype as Record<string, unknown>).leading = true;
    (Object.prototype as Record<string, unknown>).maxWait = -5;
    try {
      const s = new FakeScheduler();
      const seen: string[] = [];
      const d = debounce((x: string) => seen.push(x), 100, { scheduler: s });
      d('a');
      expect(seen).toEqual([]);
      s.advanceTo(100);
      expect(seen).toEqual(['a']);
      expect(() => throttle(() => 1, 10, Object.create({ leading: 'bad' }))).not.toThrow();
    } finally {
      // biome-ignore lint/performance/noDelete: restoring the prototype
      delete (Object.prototype as Record<string, unknown>).leading;
      // biome-ignore lint/performance/noDelete: restoring the prototype
      delete (Object.prototype as Record<string, unknown>).maxWait;
    }
  });

  it('does not touch prototypes via a hostile scheduler handle', () => {
    const handles: unknown[] = [];
    const d = debounce(() => 1, 10, {
      scheduler: {
        now: () => 0,
        setTimeout: () => {
          const h = '__proto__';
          handles.push(h);
          return h;
        },
        clearTimeout: () => undefined,
      },
    });
    d();
    d.cancel();
    expect(handles).toEqual(['__proto__']);
    expect(Object.getPrototypeOf({})).toBe(Object.prototype);
  });
});

describe('number edge cases', () => {
  it('accepts huge finite waits without overflow', () => {
    const s = new FakeScheduler();
    const d = debounce(() => 1, Number.MAX_VALUE, { maxWait: Number.MAX_VALUE, scheduler: s });
    d();
    expect(d.pending()).toBe(true);
    expect(s.lastMs).toBe(Number.MAX_VALUE);
    d.cancel();
  });

  it('keeps exact integer arithmetic at the safe-integer limit', () => {
    const s = new FakeScheduler();
    const seen: number[] = [];
    const d = debounce((x: number) => seen.push(x), 5, { scheduler: s });
    s.time = Number.MAX_SAFE_INTEGER - 10;
    d(1);
    s.advanceTo(Number.MAX_SAFE_INTEGER - 5);
    expect(seen).toEqual([1]);
  });

  it('treats a wait of 2**53 as valid', () => {
    expect(() => debounce(() => 1, 2 ** 53)).not.toThrow();
    expect(() => debounce(() => 1, 2 ** 53 + 2)).not.toThrow();
  });
});

describe('JS and Python output parity', () => {
  function checksum(kind: number): string {
    const s = new FakeScheduler();
    let count = 0;
    let h = 0;
    const f = (arg: number): number => {
      count++;
      h = (h * 31 + s.time * 1000 + arg) % 1000003;
      return arg;
    };
    const d =
      kind === 0
        ? debounce(f, 50, { scheduler: s })
        : kind === 1
          ? debounce(f, 40, { leading: true, maxWait: 120, scheduler: s })
          : kind === 2
            ? throttle(f, 60, { scheduler: s })
            : throttle(f, 70, { leading: false, scheduler: s });
    let x = 12345;
    const next = (): number => {
      x = (x * 48271) % 2147483647;
      return x;
    };
    let t = 0;
    let returned = 0;
    for (let step = 0; step < 3000; step++) {
      t += next() % 90;
      s.advanceTo(t);
      const r = next() % 100;
      if (r < 85) {
        returned = (returned + (d(step) ?? -1)) % 1000003;
      } else if (r < 92) {
        returned = (returned + (d.flush() ?? -1)) % 1000003;
      } else if (r < 96) {
        d.cancel();
      } else {
        returned = (returned + (d.pending() ? 1 : 0)) % 1000003;
      }
    }
    s.advanceTo(t + 100000);
    return `${count}:${h}:${returned}`;
  }

  const EXPECTED = [
    '1287:540984:123786',
    '2141:876384:128195',
    '2021:114310:127836',
    '1280:576319:124916',
  ];

  it('matches the Python implementation', () => {
    expect([0, 1, 2, 3].map(checksum)).toEqual(EXPECTED);
  });
});
