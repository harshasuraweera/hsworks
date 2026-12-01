// Spec: specs/progress-bar.md. Same vectors as packages/py/progress-bar/tests/test_progress_bar.py.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { type RenderOptions, createProgressBar, formatEta, renderBar } from '../src/index';

const vectors: Array<[number, number, number, RenderOptions, string]> = [
  [0, 100, 0, {}, '░░░░░░░░░░   0% 0/100 ETA --:--'],
  [50, 100, 10000, {}, '█████░░░░░  50% 50/100 ETA 00:10'],
  [100, 100, 5, {}, '██████████ 100% 100/100 ETA 00:00'],
  [1, 3, 1000, {}, '███░░░░░░░  33% 1/3 ETA 00:02'],
  [7, 10, 3001, {}, '███████░░░  70% 7/10 ETA 00:02'],
  [0, 0, 0, {}, '██████████ 100% 0/0 ETA 00:00'],
  [150, 100, 5, {}, '██████████ 100% 100/100 ETA 00:00'],
  [99, 1000, 0, {}, '░░░░░░░░░░   9% 99/1000 ETA --:--'],
  [1, 2, 5, { width: 4, complete: '#', incomplete: '-', format: ':percent|:bar' }, ' 50%|##--'],
  [5, 10, 65000, { format: ':elapsed' }, '01:05'],
  [5, 10, 1000, { format: ':percentage ::eta' }, ' 50%age :00:01'],
];

const etaVectors: Array<[number | null, string]> = [
  [null, '--:--'],
  [0, '00:00'],
  [59, '00:59'],
  [3599, '59:59'],
  [3600, '1:00:00'],
  [3661, '1:01:01'],
  [360000, '100:00:00'],
];

function render(
  current: number,
  total: number,
  now: number,
  opts: RenderOptions = {},
  startedAt = 0,
): string {
  return renderBar({ current, total, startedAt, now }, { width: 10, ...opts });
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('renderBar', () => {
  it.each(vectors)('%j/%j at %j %j -> %j', (current, total, now, opts, expected) => {
    expect(render(current, total, now, opts)).toBe(expected);
  });

  it('computes exact ETA with 10**12 total and elapsed', () => {
    const line = renderBar(
      { current: 1, total: 10 ** 12, startedAt: 0, now: 10 ** 12 },
      { width: 1, format: ':eta' },
    );
    expect(line).toBe('277777777777500000:00:00');
  });

  it('handles the full safe time range exactly', () => {
    const big = Number.MAX_SAFE_INTEGER;
    expect(render(1, 2, big, { format: ':elapsed' }, -big)).toBe('5003999585:58:01');
  });

  it('treats now before startedAt as zero elapsed', () => {
    expect(render(5, 10, 0, { format: ':elapsed|:eta' }, 100)).toBe('00:00|--:--');
    expect(render(0, 10, 10 ** 6, { format: ':eta' })).toBe('--:--');
  });

  it('supports astral cells, empty and token-free formats', () => {
    expect(
      render(1, 2, 0, { width: 2, complete: '\u{1F600}', incomplete: '.', format: ':bar' }),
    ).toBe('\u{1F600}.');
    expect(render(1, 2, 0, { format: '' })).toBe('');
    expect(render(1, 2, 0, { format: 'no tokens' })).toBe('no tokens');
    expect(render(1, 2, 0, { format: ':' })).toBe(':');
    expect(render(1, 2, 0, { format: ':bar:bar', width: 1 })).toBe('░░');
  });

  it('supports width bounds and never rescans substituted text', () => {
    expect(render(1, 1, 0, { width: 1, format: ':bar' })).toBe('█');
    expect(render(1, 2, 0, { width: 1000, format: ':bar' })).toBe(
      '█'.repeat(500) + '░'.repeat(500),
    );
    expect(render(1, 2, 0, { format: ':bar', width: 2, complete: ':', incomplete: 't' })).toBe(
      ':t',
    );
  });

  it('uses defaults', () => {
    expect(renderBar({ current: 0, total: 10, startedAt: 0, now: 0 })).toBe(
      `${'░'.repeat(20)}   0% 0/10 ETA --:--`,
    );
  });

  it('throws TypeError for wrong types', () => {
    const base = { current: 1, total: 2, startedAt: 0, now: 0 };
    for (const field of ['current', 'total', 'startedAt', 'now'] as const) {
      for (const bad of ['1', null, undefined, Number.NaN, 1n, true]) {
        expect(() => renderBar({ ...base, [field]: bad as never })).toThrow(TypeError);
      }
    }
    expect(() => renderBar(null as never)).toThrow(TypeError);
    expect(() => renderBar(base, null as never)).toThrow(TypeError);
    expect(() => renderBar(base, { width: '1' as never })).toThrow(TypeError);
    expect(() => renderBar(base, { complete: 1 as never })).toThrow(TypeError);
    expect(() => renderBar(base, { incomplete: null as never })).toThrow(TypeError);
    expect(() => renderBar(base, { format: 1 as never })).toThrow(TypeError);
    expect(() => renderBar(base, { format: null as never })).toThrow(TypeError);
  });

  it('throws RangeError for out-of-range values', () => {
    const base = { current: 1, total: 2, startedAt: 0, now: 0 };
    const bad: Array<Record<string, number>> = [
      { current: -1 },
      { current: 1.5 },
      { current: Number.POSITIVE_INFINITY },
      { total: -1 },
      { total: 10 ** 12 + 1 },
      { current: 2 ** 53 },
      { startedAt: 2 ** 53 },
      { now: -(2 ** 53) },
      { now: 0.5 },
    ];
    for (const patch of bad) {
      expect(() => renderBar({ ...base, ...patch })).toThrow(RangeError);
    }
    for (const width of [0, 1001, 1.5]) {
      expect(() => renderBar(base, { width })).toThrow(RangeError);
    }
    for (const c of ['', 'ab', '\u{1F600}\u{1F600}']) {
      expect(() => renderBar(base, { complete: c })).toThrow(RangeError);
      expect(() => renderBar(base, { incomplete: c })).toThrow(RangeError);
    }
  });
});

describe('formatEta', () => {
  it.each(etaVectors)('%j -> %j', (seconds, expected) => {
    expect(formatEta(seconds)).toBe(expected);
  });

  it('validates input', () => {
    for (const bad of ['1', undefined, Number.NaN, 1n]) {
      expect(() => formatEta(bad as never)).toThrow(TypeError);
    }
    for (const bad of [-1, 1.5, 2 ** 53, Number.POSITIVE_INFINITY]) {
      expect(() => formatEta(bad)).toThrow(RangeError);
    }
  });
});

describe('createProgressBar', () => {
  it('README example', () => {
    expect(renderBar({ current: 50, total: 100, startedAt: 0, now: 10000 }, { width: 10 })).toBe(
      '█████░░░░░  50% 50/100 ETA 00:10',
    );
    expect(formatEta(3661)).toBe('1:01:01');
    const out: string[] = [];
    const bar = createProgressBar({
      total: 4,
      width: 4,
      clock: () => 0,
      write: (f) => out.push(f),
    });
    bar.tick(2);
    expect(out[0]).toBe('\r██░░  50% 2/4 ETA --:--');
  });

  it('matches the wrapper vector', () => {
    const out: string[] = [];
    const bar = createProgressBar({
      total: 4,
      width: 4,
      clock: () => 0,
      write: (f) => out.push(f),
    });
    expect(bar.done).toBe(false);
    bar.tick(2);
    expect(out).toEqual(['\r██░░  50% 2/4 ETA --:--']);
    expect(bar.current).toBe(2);
    bar.tick(2);
    expect(out[1]).toBe('\r████ 100% 4/4 ETA 00:00\n');
    expect(bar.done).toBe(true);
    bar.tick();
    bar.update(1);
    expect(out).toHaveLength(2);
    expect(bar.current).toBe(4);
  });

  it('is done immediately for total 0 and writes nothing', () => {
    const out: string[] = [];
    const bar = createProgressBar({
      total: 0,
      width: 3,
      clock: () => 0,
      write: (f) => out.push(f),
    });
    expect(bar.done).toBe(true);
    bar.tick();
    bar.update(0);
    expect(out).toEqual([]);
    expect(bar.render()).toBe('███ 100% 0/0 ETA 00:00');
  });

  it('writes again for repeated updates and clamps', () => {
    let now = 0;
    const out: string[] = [];
    const bar = createProgressBar({
      total: 10,
      width: 2,
      clock: () => now,
      write: (f) => out.push(f),
    });
    now = 1000;
    bar.update(5);
    bar.update(5);
    expect(out).toEqual(['\r█░  50% 5/10 ETA 00:01', '\r█░  50% 5/10 ETA 00:01']);
    expect(bar.render()).toBe('█░  50% 5/10 ETA 00:01');
    expect(out).toHaveLength(2);
    bar.update(99);
    expect(out[2]).toBe('\r██ 100% 10/10 ETA 00:00\n');
    expect(bar.current).toBe(10);
  });

  it('stays silent when write is null and uses Date.now by default', () => {
    const bar = createProgressBar({ total: 2, write: null });
    bar.tick();
    bar.tick();
    expect(bar.done).toBe(true);
  });

  it('validates inputs', () => {
    const bar = createProgressBar({ total: 5, clock: () => 0, write: null });
    for (const bad of ['1', null, Number.NaN, true]) {
      expect(() => bar.update(bad as never)).toThrow(TypeError);
    }
    expect(() => bar.tick('1' as never)).toThrow(TypeError);
    expect(() => bar.tick(null as never)).toThrow(TypeError);
    for (const bad of [-1, 1.5, 2 ** 53]) {
      expect(() => bar.update(bad)).toThrow(RangeError);
    }
    expect(() => bar.tick(-1)).toThrow(RangeError);
    expect(() => createProgressBar(null as never)).toThrow(TypeError);
    expect(() => createProgressBar({ total: '5' as never })).toThrow(TypeError);
    expect(() => createProgressBar({ total: 10 ** 12 + 1 })).toThrow(RangeError);
    expect(() => createProgressBar({ total: 5, clock: null as never })).toThrow(TypeError);
    expect(() => createProgressBar({ total: 5, write: 'x' as never })).toThrow(TypeError);
    expect(() => createProgressBar({ total: 5, format: 3 as never })).toThrow(TypeError);
    expect(() => createProgressBar({ total: 5, clock: (() => '0') as never, write: null })).toThrow(
      TypeError,
    );
    expect(() => createProgressBar({ total: 5, clock: () => 2 ** 60, write: null })).toThrow(
      RangeError,
    );
  });

  it('writes to stderr only when it is a TTY by default', () => {
    const write = vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
    const desc = Object.getOwnPropertyDescriptor(process.stderr, 'isTTY');
    try {
      Object.defineProperty(process.stderr, 'isTTY', { value: true, configurable: true });
      const bar = createProgressBar({ total: 2, width: 2, clock: () => 0 });
      bar.tick();
      expect(write).toHaveBeenCalledWith('\r█░  50% 1/2 ETA --:--');
      Object.defineProperty(process.stderr, 'isTTY', { value: false, configurable: true });
      bar.tick();
      expect(write).toHaveBeenCalledTimes(1);
      vi.stubGlobal('process', undefined);
      createProgressBar({ total: 2, clock: () => 0 }).tick();
      expect(write).toHaveBeenCalledTimes(1);
    } finally {
      vi.unstubAllGlobals();
      if (desc) Object.defineProperty(process.stderr, 'isTTY', desc);
      else Reflect.deleteProperty(process.stderr, 'isTTY');
    }
  });
});
