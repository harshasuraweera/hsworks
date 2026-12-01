import { afterEach, describe, expect, it, vi } from 'vitest';
import { debounce, throttle } from '../src/index';

const FAKE = ['setTimeout', 'clearTimeout', 'Date', 'performance'] as const;

describe('README examples', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('usage example', () => {
    vi.useFakeTimers({ toFake: [...FAKE] });
    const writeToDisk = vi.fn((x: string) => x);
    const update = vi.fn();
    const runSearch = vi.fn();
    const push = vi.fn();

    const save = debounce(writeToDisk, 300);
    save('a');
    save('b');
    vi.advanceTimersByTime(299);
    expect(writeToDisk).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(writeToDisk).toHaveBeenCalledTimes(1);
    expect(writeToDisk).toHaveBeenCalledWith('b');

    const onScroll = throttle(update, 100);
    onScroll();
    expect(update).toHaveBeenCalledTimes(1);
    onScroll();
    vi.advanceTimersByTime(100);
    expect(update).toHaveBeenCalledTimes(2);

    const search = debounce(runSearch, 200, { leading: true, trailing: false });
    search();
    search();
    expect(runSearch).toHaveBeenCalledTimes(1);

    const sync = debounce(push, 500, { maxWait: 2000 });
    for (let i = 0; i < 8; i++) {
      sync();
      vi.advanceTimersByTime(400);
    }
    expect(push).toHaveBeenCalled();

    save('c');
    expect(save.pending()).toBe(true);
    expect(save.flush()).toBe('c');
    save('d');
    save.cancel();
    expect(save.pending()).toBe(false);
    vi.advanceTimersByTime(1000);
    expect(writeToDisk).toHaveBeenCalledTimes(2);
    onScroll.cancel();
    search.cancel();
    sync.cancel();
  });

  it('injected scheduler example', () => {
    const clock = { time: 0, timers: [] as { due: number; cb: () => void }[] };
    const scheduler = {
      now: () => clock.time,
      setTimeout: (cb: () => void, ms: number) => {
        const timer = { due: clock.time + ms, cb };
        clock.timers.push(timer);
        return timer;
      },
      clearTimeout: (h: unknown) => {
        clock.timers = clock.timers.filter((t) => t !== h);
      },
    };
    const fn = vi.fn();
    const d = debounce(fn, 100, { scheduler });
    d();
    expect(clock.timers).toHaveLength(1);
    clock.time = 100;
    clock.timers[0]?.cb();
    expect(fn).toHaveBeenCalledTimes(1);
  });
});
