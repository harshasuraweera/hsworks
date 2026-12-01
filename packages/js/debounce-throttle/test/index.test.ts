import { afterEach, describe, expect, it, vi } from 'vitest';
import { type Debounced, type Scheduler, debounce, throttle } from '../src/index';
import { FakeScheduler } from './fake-scheduler';

type Log = Array<[number, string]>;

function setup() {
  const s = new FakeScheduler();
  const log: Log = [];
  const f = (x: string): string => {
    log.push([s.time, x]);
    return x;
  };
  return { s, log, f };
}

/** Play "call at T" scripts: due timers run before a call at the same instant. */
function play(
  s: FakeScheduler,
  d: Debounced<[string], string>,
  calls: Array<[string, number]>,
  end = 1000,
): void {
  for (const [arg, t] of calls) {
    s.advanceTo(t);
    d(arg);
  }
  s.advanceTo(end);
}

describe('shared test vectors', () => {
  it('debounce trailing only', () => {
    const { s, log, f } = setup();
    play(s, debounce(f, 100, { scheduler: s }), [
      ['a', 0],
      ['b', 50],
    ]);
    expect(log).toEqual([[150, 'b']]);
  });

  it('leading only', () => {
    const { s, log, f } = setup();
    play(s, debounce(f, 100, { leading: true, trailing: false, scheduler: s }), [
      ['a', 0],
      ['b', 50],
      ['c', 200],
    ]);
    expect(log).toEqual([
      [0, 'a'],
      [200, 'c'],
    ]);
  });

  it('leading and trailing', () => {
    const { s, log, f } = setup();
    play(s, debounce(f, 100, { leading: true, scheduler: s }), [
      ['a', 0],
      ['b', 50],
    ]);
    expect(log).toEqual([
      [0, 'a'],
      [150, 'b'],
    ]);
  });

  it('single leading call has no trailing repeat', () => {
    const { s, log, f } = setup();
    play(s, debounce(f, 100, { leading: true, scheduler: s }), [['a', 0]]);
    expect(log).toEqual([[0, 'a']]);
  });

  it('throttle default', () => {
    const { s, log, f } = setup();
    play(s, throttle(f, 100, { scheduler: s }), [
      ['a', 0],
      ['b', 30],
      ['c', 60],
      ['d', 90],
      ['e', 120],
    ]);
    expect(log).toEqual([
      [0, 'a'],
      [100, 'd'],
      [220, 'e'],
    ]);
  });

  it('throttle without leading', () => {
    const { s, log, f } = setup();
    play(s, throttle(f, 100, { leading: false, scheduler: s }), [
      ['a', 0],
      ['b', 50],
    ]);
    expect(log).toEqual([[100, 'b']]);
  });

  it('maxWait caps the delay', () => {
    const { s, log, f } = setup();
    const calls: Array<[string, number]> = [
      ['a', 0],
      ['b', 50],
      ['c', 100],
      ['d', 150],
      ['e', 200],
    ];
    play(s, debounce(f, 100, { maxWait: 250, scheduler: s }), calls);
    expect(log).toEqual([[250, 'e']]);
    const other = setup();
    play(other.s, debounce(other.f, 100, { scheduler: other.s }), calls);
    expect(other.log).toEqual([[300, 'e']]);
  });

  it('cancel drops the pending call', () => {
    const { s, log, f } = setup();
    const d = debounce(f, 100, { scheduler: s });
    d('a');
    s.advanceTo(10);
    d.cancel();
    expect(d.pending()).toBe(false);
    s.advanceTo(500);
    expect(log).toEqual([]);
  });

  it('flush invokes immediately and the later timer does nothing', () => {
    const { s, log, f } = setup();
    const d = debounce(f, 100, { scheduler: s });
    d('a');
    s.advanceTo(10);
    d.flush();
    expect(d.pending()).toBe(false);
    s.advanceTo(500);
    expect(log).toEqual([[10, 'a']]);
  });

  it('pending reflects the timer', () => {
    const { s, f } = setup();
    const d = debounce(f, 100, { scheduler: s });
    d('a');
    s.advanceTo(50);
    expect(d.pending()).toBe(true);
    s.advanceTo(100);
    expect(d.pending()).toBe(false);
  });

  it('wait 0 invokes once timers run', () => {
    const { s, log, f } = setup();
    const d = debounce(f, 0, { scheduler: s });
    d('a');
    expect(log).toEqual([]);
    s.advanceTo(0);
    expect(log).toEqual([[0, 'a']]);
  });

  it('returns the most recent result', () => {
    const { s, log, f } = setup();
    const d = debounce(f, 100, { scheduler: s });
    expect(d('a')).toBeUndefined();
    s.advanceTo(10);
    expect(d.flush()).toBe('a');
    s.advanceTo(20);
    expect(d('b')).toBe('a');
    s.advanceTo(500);
    expect(log).toEqual([
      [10, 'a'],
      [120, 'b'],
    ]);
  });
});

describe('edge cases', () => {
  it('raises maxWait below wait to wait', () => {
    const { s, log, f } = setup();
    play(s, debounce(f, 100, { maxWait: 10, scheduler: s }), [
      ['a', 0],
      ['b', 50],
    ]);
    expect(log).toEqual([[100, 'b']]);
  });

  it('works again after cancel', () => {
    const { s, log, f } = setup();
    const d = debounce(f, 100, { leading: true, scheduler: s });
    d('a');
    d.cancel();
    d('b');
    s.advanceTo(500);
    expect(log).toEqual([
      [0, 'a'],
      [0, 'b'],
    ]);
  });

  it('flush with nothing pending returns the last result without invoking', () => {
    const { s, log, f } = setup();
    const d = debounce(f, 100, { scheduler: s });
    expect(d.flush()).toBeUndefined();
    d('a');
    s.advanceTo(100);
    expect(d.flush()).toBe('a');
    expect(log).toHaveLength(1);
  });

  it('flush after a leading-only call does not repeat it', () => {
    const { s, log, f } = setup();
    const d = debounce(f, 100, { leading: true, scheduler: s });
    d('a');
    expect(d.flush()).toBe('a');
    expect(log).toEqual([[0, 'a']]);
    expect(d.pending()).toBe(false);
  });

  it('never invokes with leading and trailing both false', () => {
    const { s, log, f } = setup();
    const d = debounce(f, 100, { leading: false, trailing: false, scheduler: s });
    d('a');
    d.flush();
    d('b');
    s.advanceTo(1000);
    expect(log).toEqual([]);
  });

  it('propagates a throwing leading call and stays consistent', () => {
    const s = new FakeScheduler();
    let boom = true;
    const calls: string[] = [];
    const d = debounce(
      (x: string) => {
        calls.push(x);
        if (boom) {
          throw new Error('boom');
        }
        return x;
      },
      100,
      { leading: true, scheduler: s },
    );
    expect(() => d('a')).toThrow('boom');
    expect(d.pending()).toBe(true);
    boom = false;
    s.advanceTo(100);
    expect(calls).toEqual(['a']);
    expect(d('b')).toBe('b');
    s.advanceTo(300);
    expect(calls).toEqual(['a', 'b']);
  });

  it('propagates a throwing trailing call out of the scheduler callback', () => {
    const s = new FakeScheduler();
    const d = debounce(
      () => {
        throw new Error('late');
      },
      100,
      { scheduler: s },
    );
    d();
    expect(() => s.advanceTo(100)).toThrow('late');
    expect(d.pending()).toBe(false);
  });

  it('supports reentrant calls from inside fn', () => {
    const s = new FakeScheduler();
    const seen: number[] = [];
    const d: Debounced<[number], void> = debounce(
      (n: number) => {
        seen.push(n);
        if (n < 3) {
          d(n + 1);
        }
      },
      100,
      { scheduler: s },
    );
    d(1);
    s.advanceTo(1000);
    expect(seen).toEqual([1, 2, 3]);
  });

  it('treats a backwards clock as an invoking call, which runs at once only when maxing', () => {
    const s = new FakeScheduler();
    const seen: string[] = [];
    const d = debounce((x: string) => seen.push(x), 100, {
      leading: true,
      maxWait: 1000,
      scheduler: s,
    });
    s.advanceTo(500);
    d('a');
    s.time = 100;
    d('b');
    expect(seen).toEqual(['a', 'b']);
    const s2 = new FakeScheduler();
    const seen2: string[] = [];
    const d2 = debounce((x: string) => seen2.push(x), 100, { leading: true, scheduler: s2 });
    s2.advanceTo(500);
    d2('a');
    s2.time = 100;
    d2('b');
    expect(seen2).toEqual(['a']);
    d2.flush();
    expect(seen2).toEqual(['a', 'b']);
  });

  it('keeps one timer for very many calls', () => {
    const { s, f } = setup();
    const d = debounce(f, 100, { scheduler: s });
    for (let i = 0; i < 1000; i++) {
      d('x');
    }
    expect(s.timerCount).toBe(1);
  });

  it('uses only positional arguments of the last call', () => {
    const s = new FakeScheduler();
    const seen: unknown[][] = [];
    const d = debounce((...a: number[]) => seen.push(a), 100, { scheduler: s });
    d(1, 2);
    d(3);
    s.advanceTo(100);
    expect(seen).toEqual([[3]]);
  });

  it('re-arms with maxWait when woken early', () => {
    const { s, log, f } = setup();
    const d = debounce(f, 100, { maxWait: 120, scheduler: s });
    d('a');
    s.advanceTo(60);
    d('b');
    s.advanceTo(1000);
    expect(log).toEqual([[120, 'b']]);
  });

  it('maxing call while a timer is set invokes immediately', () => {
    const { s, log, f } = setup();
    const d = debounce(f, 100, { maxWait: 100, scheduler: s });
    d('a');
    s.time = 100;
    d('b');
    expect(log).toEqual([[100, 'b']]);
    expect(s.timerCount).toBe(1);
  });
});

describe('validation', () => {
  const noop = () => 1;
  it('rejects bad fn', () => {
    for (const bad of [undefined, null, 1, 'x', {}]) {
      expect(() => debounce(bad as never, 1)).toThrow(TypeError);
      expect(() => throttle(bad as never, 1)).toThrow(TypeError);
    }
  });

  it('rejects bad wait types and ranges', () => {
    for (const bad of ['1', null, undefined, true, 1n]) {
      expect(() => debounce(noop, bad as never)).toThrow(TypeError);
    }
    for (const bad of [-1, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      expect(() => debounce(noop, bad)).toThrow(RangeError);
      expect(() => throttle(noop, bad)).toThrow(RangeError);
    }
  });

  it('accepts zero and negative zero', () => {
    expect(() => debounce(noop, 0)).not.toThrow();
    expect(() => debounce(noop, -0)).not.toThrow();
  });

  it('rejects bad maxWait', () => {
    expect(() => debounce(noop, 1, { maxWait: -1 })).toThrow(RangeError);
    expect(() => debounce(noop, 1, { maxWait: Number.NaN })).toThrow(RangeError);
    expect(() => debounce(noop, 1, { maxWait: Number.POSITIVE_INFINITY })).toThrow(RangeError);
    expect(() => debounce(noop, 1, { maxWait: '5' as never })).toThrow(TypeError);
    expect(() => debounce(noop, 1, { maxWait: null as never })).toThrow(TypeError);
  });

  it('rejects bad options', () => {
    for (const bad of [null, 1, 'x', [], true]) {
      expect(() => debounce(noop, 1, bad as never)).toThrow(TypeError);
      expect(() => throttle(noop, 1, bad as never)).toThrow(TypeError);
    }
    expect(() => debounce(noop, 1, { leading: 1 as never })).toThrow(TypeError);
    expect(() => debounce(noop, 1, { trailing: null as never })).toThrow(TypeError);
    expect(() => throttle(noop, 1, { leading: 'y' as never })).toThrow(TypeError);
  });

  it('rejects bad schedulers', () => {
    expect(() => debounce(noop, 1, { scheduler: null as never })).toThrow(TypeError);
    expect(() => debounce(noop, 1, { scheduler: 5 as never })).toThrow(TypeError);
    for (const missing of ['now', 'setTimeout', 'clearTimeout']) {
      const s = { now: () => 0, setTimeout: () => 0, clearTimeout: () => undefined } as Record<
        string,
        unknown
      >;
      delete s[missing];
      expect(() => debounce(noop, 1, { scheduler: s as unknown as Scheduler })).toThrow(TypeError);
    }
  });

  it('accepts explicit undefined options', () => {
    expect(() =>
      debounce(noop, 1, {
        leading: undefined,
        trailing: undefined,
        maxWait: undefined,
        scheduler: undefined,
      }),
    ).not.toThrow();
  });
});

const FAKE = ['setTimeout', 'clearTimeout', 'Date', 'performance'] as const;

describe('default scheduler', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('debounces with real (fake-timer) timers', () => {
    vi.useFakeTimers({ toFake: [...FAKE] });
    const seen: string[] = [];
    const d = debounce((x: string) => seen.push(x), 300);
    d('a');
    d('b');
    expect(d.pending()).toBe(true);
    vi.advanceTimersByTime(299);
    expect(seen).toEqual([]);
    vi.advanceTimersByTime(2);
    expect(seen).toEqual(['b']);
    d.cancel();
  });

  it('cancel clears a real timer', () => {
    vi.useFakeTimers({ toFake: [...FAKE] });
    const seen: string[] = [];
    const d = debounce((x: string) => seen.push(x), 50);
    d('a');
    d.cancel();
    vi.advanceTimersByTime(500);
    expect(seen).toEqual([]);
  });

  it('falls back to Date.now without performance', () => {
    vi.useFakeTimers({ toFake: [...FAKE] });
    vi.stubGlobal('performance', undefined);
    const seen: string[] = [];
    const d = debounce((x: string) => seen.push(x), 100);
    d('a');
    vi.advanceTimersByTime(150);
    expect(seen).toEqual(['a']);
  });

  it('clamps huge waits to the timer limit and re-arms', () => {
    vi.useFakeTimers({ toFake: [...FAKE] });
    const seen: string[] = [];
    const wait = 2 ** 31 + 1000;
    const d = debounce((x: string) => seen.push(x), wait);
    d('a');
    vi.advanceTimersByTime(2 ** 31 - 1);
    expect(seen).toEqual([]);
    expect(d.pending()).toBe(true);
    vi.advanceTimersByTime(2000);
    expect(seen).toEqual(['a']);
  });
});
