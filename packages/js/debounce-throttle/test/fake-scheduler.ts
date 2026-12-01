import type { Scheduler } from '../src/index';

interface Timer {
  id: number;
  due: number;
  callback: () => void;
}

/** Deterministic scheduler: `advanceTo` runs due timers in due-time order, ties by creation. */
export class FakeScheduler implements Scheduler {
  time = 0;
  lastMs: number | undefined;
  private nextId = 1;
  private timers: Timer[] = [];

  now(): number {
    return this.time;
  }

  setTimeout(callback: () => void, ms: number): unknown {
    const id = this.nextId++;
    this.lastMs = ms;
    this.timers.push({ id, due: this.time + ms, callback });
    return id;
  }

  clearTimeout(handle: unknown): void {
    this.timers = this.timers.filter((t) => t.id !== handle);
  }

  get timerCount(): number {
    return this.timers.length;
  }

  advanceTo(target: number): void {
    for (;;) {
      let best: Timer | undefined;
      for (const t of this.timers) {
        if (t.due <= target && (best === undefined || t.due < best.due)) {
          best = t;
        }
      }
      if (best === undefined) {
        break;
      }
      const chosen = best;
      this.timers = this.timers.filter((t) => t !== chosen);
      this.time = Math.max(this.time, chosen.due);
      chosen.callback();
    }
    this.time = target;
  }
}
