// Adversarial tests. The parity checksum matches packages/py/progress-bar/tests/test_adversarial.py.
import { describe, expect, it } from 'vitest';
import { createProgressBar, formatEta, renderBar } from '../src/index';

const PARITY_CHECKSUM = 743031061;
const PARITY_LINES = 3000;

function parityChecksum(): number {
  let x = 12345n;
  let h = 7;
  const rnd = (): number => {
    x = (x * 1103515245n + 12345n) % 2147483648n;
    return Number(x);
  };
  for (let i = 0; i < PARITY_LINES; i++) {
    const a = rnd();
    const total = a % (10 ** (rnd() % 13) + 1);
    const current = rnd() % (total + 5);
    const started = (rnd() % 1000) - 500;
    const b = rnd();
    const now = started + (b % 10 ** (rnd() % 15));
    const width = 1 + (rnd() % 30);
    const line = renderBar({ current, total, startedAt: started, now }, { width });
    for (const ch of line) h = (h * 31 + (ch.codePointAt(0) as number)) % 4294967296;
  }
  return h;
}

describe('adversarial', () => {
  it('matches the Python output checksum', () => {
    expect(parityChecksum()).toBe(PARITY_CHECKSUM);
  });

  it('renders hostile 100k+ formats in linear time', () => {
    const start = performance.now();
    const colons = ':'.repeat(200_000);
    expect(renderBar({ current: 1, total: 2, startedAt: 0, now: 0 }, { format: colons })).toBe(
      colons,
    );
    const state = { current: 1, total: 2, startedAt: 0, now: 0 };
    renderBar(state, { width: 1, format: ':bar:percent:'.repeat(20_000) });
    renderBar(state, { format: ':perc'.repeat(40_000) });
    expect(performance.now() - start).toBeLessThan(20_000);
  });

  it('handles hostile formats through the wrapper', () => {
    const out: string[] = [];
    const bar = createProgressBar({
      total: 10 ** 12,
      clock: () => 0,
      format: ':'.repeat(100_000),
      write: (f) => out.push(f),
    });
    const start = performance.now();
    for (let i = 0; i < 3; i++) bar.tick();
    expect(performance.now() - start).toBeLessThan(20_000);
    expect(out).toHaveLength(3);
  });

  it('matches safe-integer limits of the Python version', () => {
    const limit = Number.MAX_SAFE_INTEGER;
    expect(formatEta(limit)).toBe('2501999792983:36:31');
    expect(() => formatEta(limit + 1)).toThrow(RangeError);
    for (const field of ['startedAt', 'now'] as const) {
      const base = { current: 1, total: 2, startedAt: 0, now: 0 };
      expect(() => renderBar({ ...base, [field]: limit })).not.toThrow();
      expect(() => renderBar({ ...base, [field]: limit + 1 })).toThrow(RangeError);
      expect(() => renderBar({ ...base, [field]: -limit - 1 })).toThrow(RangeError);
    }
    expect(() => renderBar({ current: 2 ** 53, total: 2, startedAt: 0, now: 0 })).toThrow(
      RangeError,
    );
    expect(() =>
      renderBar({ current: 1, total: 2, startedAt: 0, now: 0 }, { width: 1e30 }),
    ).toThrow(RangeError);
  });

  it('only throws TypeError or RangeError for hostile values', () => {
    const values: unknown[] = [
      null,
      true,
      1.5,
      Number.POSITIVE_INFINITY,
      Number.NaN,
      '1',
      [],
      {},
      10n ** 400n,
      Number('1e400'),
      'x'.repeat(100_000),
    ];
    for (const v of values) {
      for (const field of ['current', 'total', 'startedAt', 'now']) {
        const state = { current: 1, total: 2, startedAt: 0, now: 0, [field]: v };
        expect(() => renderBar(state as never)).toThrow(/(Type|Range)Error|must be/);
      }
      expect(() =>
        renderBar({ current: 1, total: 2, startedAt: 0, now: 0 }, { width: v as never }),
      ).toThrow();
      if (v !== null) expect(() => formatEta(v as never)).toThrow();
      expect(() => createProgressBar({ total: v as never })).toThrow();
    }
  });

  it('does not let prototype keys leak through or pollute', () => {
    const hostile = JSON.parse(
      '{"__proto__":{"width":3,"polluted":true},"constructor":{"prototype":{"polluted":true}},"prototype":1}',
    );
    const line = renderBar({ current: 0, total: 10, startedAt: 0, now: 0 }, hostile);
    expect(line.startsWith('░'.repeat(20))).toBe(true);
    const state = JSON.parse(
      '{"current":1,"total":2,"startedAt":0,"now":0,"__proto__":{"current":99},"constructor":5}',
    );
    expect(renderBar(state, { width: 2 })).toBe('█░  50% 1/2 ETA --:--');
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(Object.prototype.hasOwnProperty.call(Object.prototype, 'width')).toBe(false);
  });

  it('keeps huge elapsed with max total exact and well formed', () => {
    const line = renderBar(
      {
        current: 1,
        total: 10 ** 12,
        startedAt: -Number.MAX_SAFE_INTEGER,
        now: Number.MAX_SAFE_INTEGER,
      },
      { width: 1, format: ':eta' },
    );
    expect(line.split(':')).toHaveLength(3);
  });
});
