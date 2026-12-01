# debounce-throttle

Status: specified, not built. npm `@hsworks/debounce-throttle`, PyPI `hsworks-debounce-throttle`, import `hsworks.debounce_throttle`.

## Purpose

`debounce` and `throttle` with leading, trailing and `maxWait` options, `cancel`, `flush` and `pending`, built on one exactly specified state machine (the well-known lodash algorithm) and an injectable scheduler so timing tests need no real waiting. It is a small alternative to `lodash.debounce`, `lodash.throttle` and `p-debounce` (npm); Python has no standard equivalent for asyncio callbacks.

## Draft README

Debounce and throttle with leading/trailing options. Zero dependencies, fully typed.

```sh
npm install @hsworks/debounce-throttle
pip install hsworks-debounce-throttle
```

```ts
import { debounce, throttle } from '@hsworks/debounce-throttle';

const save = debounce(writeToDisk, 300);          // trailing edge only
save('a'); save('b');                             // writeToDisk('b') runs 300 ms after the last call
const onScroll = throttle(update, 100);           // leading and trailing, at most once per 100 ms
save.cancel(); save.flush(); save.pending();
```

```python
from hsworks.debounce_throttle import debounce, throttle

save = debounce(write_to_disk, 300)               # requires a running asyncio loop when called
save("a"); save("b")
save.cancel(); save.flush(); save.pending()
```

## API

### JavaScript

```ts
export interface Scheduler {
  now(): number;                                    // ms, monotonic
  setTimeout(callback: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}
export interface DebounceOptions { leading?: boolean; trailing?: boolean; maxWait?: number; scheduler?: Scheduler; }  // leading false, trailing true
export interface ThrottleOptions { leading?: boolean; trailing?: boolean; scheduler?: Scheduler; }                   // both true
export interface Debounced<A extends unknown[], R> {
  (...args: A): R | undefined;     // returns the result of the most recent invocation (undefined before the first)
  cancel(): void;
  flush(): R | undefined;
  pending(): boolean;
}
export function debounce<A extends unknown[], R>(fn: (...args: A) => R, wait: number, options?: DebounceOptions): Debounced<A, R>;
export function throttle<A extends unknown[], R>(fn: (...args: A) => R, wait: number, options?: ThrottleOptions): Debounced<A, R>;
```

Default scheduler: `Date.now` / `performance.now`, global `setTimeout`/`clearTimeout`.

### Python

```python
class Scheduler(Protocol):
    def now(self) -> float: ...                                     # ms
    def set_timeout(self, callback: Callable[[], None], ms: float) -> object: ...
    def clear_timeout(self, handle: object) -> None: ...
class Debounced(Generic[R]):
    def __call__(self, *args, **kwargs) -> R | None: ...
    def cancel(self) -> None: ...
    def flush(self) -> R | None: ...
    def pending(self) -> bool: ...
def debounce(fn, wait_ms: float, *, leading=False, trailing=True, max_wait_ms: float | None = None, scheduler=None) -> Debounced: ...
def throttle(fn, wait_ms: float, *, leading=True, trailing=True, scheduler=None) -> Debounced: ...
```

The default Python scheduler wraps the running asyncio loop (`loop.call_later`, `loop.time() * 1000`). `fn` is a plain callable invoked synchronously from the scheduler callback; if it returns a coroutine, the coroutine is returned as is and not awaited. There is no sync (thread-based) variant.

## Behaviour

`throttle(fn, wait, o)` is exactly `debounce(fn, wait, {leading: o.leading ?? true, trailing: o.trailing ?? true, maxWait: wait})`. For `debounce`, `maxing = maxWait !== undefined` and `maxWait = max(maxWait, wait)`. Variables: `lastArgs`, `lastCallTime`, `lastInvokeTime = 0`, `timerId`, `result`, all initially unset (except `lastInvokeTime`).

1. `invokeFunc(time)`: `args = lastArgs; lastArgs = unset; lastInvokeTime = time; result = fn(...args); return result`.
2. `leadingEdge(time)`: `lastInvokeTime = time; timerId = setTimeout(timerExpired, wait); return leading ? invokeFunc(time) : result`.
3. `remainingWait(time)`: `waiting = wait - (time - lastCallTime)`; if `maxing` return `min(waiting, maxWait - (time - lastInvokeTime))`, else `waiting`.
4. `shouldInvoke(time)`: true if `lastCallTime` is unset, or `time - lastCallTime >= wait`, or `time - lastCallTime < 0`, or (`maxing` and `time - lastInvokeTime >= maxWait`).
5. `timerExpired()`: `time = now()`; if `shouldInvoke(time)` call `trailingEdge(time)`; else `timerId = setTimeout(timerExpired, remainingWait(time))`.
6. `trailingEdge(time)`: `timerId = unset`; if `trailing` and `lastArgs` is set return `invokeFunc(time)`; else `lastArgs = unset; return result`.
7. Debounced call with `args`: `time = now(); isInvoking = shouldInvoke(time); lastArgs = args; lastCallTime = time`. If `isInvoking`: when `timerId` is unset return `leadingEdge(time)`; when `maxing`, `clearTimeout(timerId); timerId = setTimeout(timerExpired, wait); return invokeFunc(time)`. Then, if `timerId` is unset, `timerId = setTimeout(timerExpired, wait)`. Return `result`.
8. `cancel()`: clear the timer if set; `lastInvokeTime = 0; lastArgs = lastCallTime = timerId = unset`.
9. `flush()`: if `timerId` is unset return `result`; else clear the timer and return `trailingEdge(now())`.
10. `pending()`: `timerId` is set.
11. `fn` exceptions propagate out of the debounced call (leading) or out of the scheduler callback (trailing); state is left consistent (`lastArgs` already cleared).
12. A `wait` of 0 is allowed. `leading: false` and `trailing: false` together is allowed and never invokes.
13. Test harness semantics for the fake scheduler: `advanceTo(T)` repeatedly runs the earliest timer due at or before `T` (setting `now` to its due time first; ties by creation order) then sets `now = T`. Calls made "at T" happen after `advanceTo(T)`, so due timers run before a call at the same instant.

## Errors

| Condition | JS | Python |
| --- | --- | --- |
| `fn` not callable; option of the wrong type; scheduler missing a method | `TypeError` | `TypeError` |
| `wait` or `maxWait` negative, `NaN` or infinite | `RangeError` | `ValueError` |
| default scheduler used with no running asyncio loop | not applicable | `RuntimeError("debounce: no running event loop")` |

## Edge cases

`wait` 0; `maxWait` below `wait` (raised to `wait`); `cancel` then call again; `flush` with nothing pending (returns last result, no invoke); `flush` after a leading-only call; throwing `fn`; reentrant call from inside `fn`; arguments are those of the last call only; clock going backwards (`time - lastCallTime < 0` invokes); very many calls (O(1) per call, one timer).

## Test vectors

Notation: `c(x)@T` is a call with argument `x` at fake time T; `f(x)@T` is an invocation of `fn`.

| Setup | Calls | Invocations |
| --- | --- | --- |
| `debounce(f, 100)` | `c(a)@0 c(b)@50` | `f(b)@150` only |
| `debounce(f, 100, {leading:true, trailing:false})` | `c(a)@0 c(b)@50 c(c)@200` | `f(a)@0`, `f(c)@200` |
| `debounce(f, 100, {leading:true})` (trailing true) | `c(a)@0 c(b)@50` | `f(a)@0`, `f(b)@150` |
| `debounce(f, 100, {leading:true})` | `c(a)@0` | `f(a)@0` only (no trailing repeat) |
| `throttle(f, 100)` | `c(a)@0 c(b)@30 c(c)@60 c(d)@90 c(e)@120` | `f(a)@0`, `f(d)@100`, `f(e)@220` |
| `throttle(f, 100, {leading:false})` | `c(a)@0 c(b)@50` | `f(b)@100` |
| `debounce(f, 100, {maxWait:250})` | `c@0, 50, 100, 150, 200` with arguments a, b, c, d, e | `f(e)@250` (without `maxWait`: `f(e)@300`) |
| `debounce(f, 100)` | `c(a)@0 cancel()@10` | none; `pending()` false |
| `debounce(f, 100)` | `c(a)@0 flush()@10` | `f(a)@10`; later timer does nothing; `pending()` false |
| `debounce(f, 100)` | `c(a)@0` then `pending()` at 50 / after 100 | true / false |
| `debounce(f, 0)` | `c(a)@0` | `f(a)@0` after timers run (timer at 0) |
| `debounce(f, 100)` where `f` returns its arg | `c(a)@0` returns undefined; `flush()@10` returns `a`; then `c(b)@20` returns `a` | `f(a)@10`, later `f(b)@120` |

Walk-through for the throttle row: `c(a)@0` leading edge invokes `f(a)` and sets a timer for 100; `b`, `c`, `d` only update `lastArgs`; the timer fires at 100 and, because `maxWait` is reached, `trailingEdge` invokes `f(d)`; `c(e)@120` sets a timer for 220 (`lastInvokeTime` is 100) and `trailingEdge` invokes `f(e)` there.

## Language differences

JS passes only positional arguments and does not preserve `this`. Python passes positional and keyword arguments (the last call's) and requires a running asyncio loop with the default scheduler, because `call_later` needs one; with an injected scheduler no loop is needed. Python durations are floats in ms (`wait_ms`), JS numbers.

## Out of scope

`this` binding, promise-returning debounce (`p-debounce`), thread-based Python timers, async-aware flush, `requestAnimationFrame` mode, `idle` mode, a combined `debounce` + `throttle` decorator form, `signal` support.
