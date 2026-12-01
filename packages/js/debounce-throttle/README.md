# @hsworks/debounce-throttle

[![npm](https://img.shields.io/npm/v/@hsworks/debounce-throttle.svg)](https://www.npmjs.com/package/@hsworks/debounce-throttle)
[![CI](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml/badge.svg)](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml)
[![license](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

Debounce and throttle functions with leading/trailing options.

Zero dependencies. ESM and CommonJS. Fully typed.

## Install

```sh
npm install @hsworks/debounce-throttle
```

## Usage

```ts
import { debounce, throttle } from '@hsworks/debounce-throttle';

const save = debounce(writeToDisk, 300);           // trailing edge only
save('a');
save('b');                                          // writeToDisk('b') runs 300 ms after the last call

const onScroll = throttle(update, 100);             // leading and trailing, at most once per 100 ms

const search = debounce(runSearch, 200, { leading: true, trailing: false });
const sync = debounce(push, 500, { maxWait: 2000 }); // never delayed more than 2 s

save.pending();                                     // true while a call is waiting
save.flush();                                       // run the waiting call now, returns its result
save.cancel();                                      // drop the waiting call
```

Inject a scheduler to test timing without real waiting:

```ts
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
const d = debounce(fn, 100, { scheduler });
```

## API

Both functions return a `Debounced` function. Calling it returns the result of the most recent invocation of `fn`, or `undefined` before the first one. Only the arguments of the last call are passed to `fn`. `this` is not preserved.

### `debounce(fn, wait, options?): Debounced`

Delays calling `fn` until `wait` milliseconds have passed since the last call.

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `leading` | `boolean` | `false` | Invoke on the leading edge. |
| `trailing` | `boolean` | `true` | Invoke on the trailing edge, with the last arguments. |
| `maxWait` | `number` | none | Longest `fn` may be delayed. Raised to `wait` when smaller. |
| `scheduler` | `Scheduler` | global timers | Clock and timer source. |

`leading: false` with `trailing: false` is allowed and never invokes `fn`. A `wait` of `0` is allowed. Options are read from own properties only, so `__proto__` and inherited keys have no effect.

### `throttle(fn, wait, options?): Debounced`

Calls `fn` at most once per `wait` milliseconds. Exactly `debounce(fn, wait, { leading, trailing, maxWait: wait })` with `leading` and `trailing` both `true` by default. Options: `leading`, `trailing`, `scheduler`.

### `Debounced`

- `(...args)` schedules an invocation and returns the latest result.
- `cancel()` clears the timer and resets all state.
- `flush()` runs a pending trailing invocation now and returns the latest result. With nothing pending it returns the last result without invoking.
- `pending()` returns `true` while a timer is waiting.

If `fn` throws, the error propagates from the debounced call (leading edge) or from the timer callback (trailing edge). The state stays consistent. A clock that moves backwards counts as the wait having elapsed.

### `Scheduler`

```ts
interface Scheduler {
  now(): number;                                    // ms, monotonic
  setTimeout(callback: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}
```

The default uses `performance.now()` (or `Date.now()`) and the global timers. Waits above 2^31-1 ms are clamped to the platform limit and re-armed.

### Errors

- `TypeError` if `fn` is not a function, `wait` or `maxWait` is not a number, an option has the wrong type (including `null`) or the scheduler lacks a method.
- `RangeError` if `wait` or `maxWait` is negative, `NaN` or infinite.

## Python

The same behaviour is available for Python (asyncio, snake_case names, keyword options): `pip install hsworks-debounce-throttle` ([source](https://github.com/harshasuraweera/hsworks/tree/main/packages/py/debounce-throttle)).

## License

MIT
