# with-timeout

Status: specified, not built. npm `@hsworks/with-timeout`, PyPI `hsworks-with-timeout`, import `hsworks.with_timeout`.

## Purpose

Race an async operation against a timer and reject with a typed error if the timer wins, aborting the work when the operation supports cancellation. It is a small alternative to `p-timeout` (npm), `AbortSignal.timeout` (which only makes a signal) and `asyncio.wait_for` (which has awkward cancellation semantics and no injectable timer). Timers are injectable so tests never wait.

## Draft README

Wrap async operations with a timeout and cancellation. Zero dependencies, fully typed.

```sh
npm install @hsworks/with-timeout
pip install hsworks-with-timeout
```

```ts
import { withTimeout, OperationTimeoutError } from '@hsworks/with-timeout';

const res = await withTimeout((signal) => fetch(url, { signal }), 2000);   // aborts the fetch on timeout
try { await withTimeout(slowPromise, 500, { message: 'db query too slow' }); }
catch (e) { if (e instanceof OperationTimeoutError) console.log(e.ms); }    // 500
```

```python
from hsworks.with_timeout import with_timeout, OperationTimeoutError

res = await with_timeout(lambda: fetch(url), 2000)       # the task is cancelled on timeout
res = await with_timeout(some_awaitable, 500, message="db query too slow")
```

## API

### JavaScript

```ts
export class OperationTimeoutError extends Error { readonly ms: number; }   // name 'OperationTimeoutError'
export interface Timer { setTimeout(cb: () => void, ms: number): unknown; clearTimeout(handle: unknown): void; }
export interface WithTimeoutOptions { message?: string; signal?: AbortSignal; timer?: Timer; }
export function withTimeout<T>(operation: Promise<T> | PromiseLike<T> | ((signal: AbortSignal) => T | PromiseLike<T>), ms: number, options?: WithTimeoutOptions): Promise<T>;
```

### Python

```python
class OperationTimeoutError(TimeoutError):
    ms: float
class Scheduler(Protocol):
    def set_timeout(self, callback: Callable[[], None], ms: float) -> object: ...
    def clear_timeout(self, handle: object) -> None: ...
async def with_timeout(operation: Awaitable[T] | Callable[[], Awaitable[T]], ms: float, *, message: str | None = None,
                       scheduler: Scheduler | None = None) -> T: ...
```

Async only; there is no sync variant. The default Python scheduler uses `loop.call_later(ms / 1000, ...)` on the running loop.

## Behaviour

1. `ms` is a number from 0 up to and including `Infinity` (Python `math.inf`). With `Infinity` no timer is created and the result simply follows the operation.
2. The default message is `Operation timed out after {ms}ms`, with `ms` formatted as an integer when integral (`100`) and with its default decimal form otherwise (`1.5`). `message`, when given, replaces it. The error has the `ms` property.
3. JS function form: if `options.signal` is already aborted, reject with `signal.reason` and do not call the function. Otherwise create an internal `AbortController`; call `operation(controller.signal)` synchronously; arm the timer; if the function throws synchronously, reject with that error (and clear the timer).
4. JS promise form: the promise is raced as is. It cannot be cancelled; if it settles after a timeout its value or rejection is silently ignored (a no-op rejection handler must be attached so no unhandled-rejection event fires).
5. The timer is always created through the scheduler with `ms` exactly (including 0), never short-circuited, so `ms = 0` times out on the scheduler's next turn unless the operation has already settled. On fire: settle with `OperationTimeoutError`, then (function form) abort the internal controller with that same error as the reason.
6. The first of {operation settles, timer fires, external signal aborts} wins; later events are ignored. When two occur at the same fake instant the one whose callback the scheduler runs first wins; the operation's own settlement is delivered by microtask before the next timer callback.
7. External abort: when `options.signal` aborts, reject with `signal.reason`, abort the internal controller with the same reason, clear the timer.
8. On every settle path the timer is cleared exactly once and the abort listener on the external signal is removed (no leaked timers or listeners).
9. Operation errors propagate unchanged (same object).
10. Python: a callable operation is called with no arguments; its awaitable is wrapped in a task (`asyncio.ensure_future`). An awaitable operation is wrapped the same way. The timer callback marks the timeout; then `with_timeout` cancels the task, awaits its cancellation to finish (swallowing its `CancelledError`) and raises `OperationTimeoutError` (`raise ... from None`). If the task finishes successfully during that await its result is discarded.
11. Python cancellation: if the task running `with_timeout` is cancelled, the inner task is cancelled and awaited, the timer is cleared and `CancelledError` propagates. A timeout is never reported as `CancelledError`.
12. Python errors raised by the operation propagate unchanged; `OperationTimeoutError` subclasses the builtin `TimeoutError` so `except TimeoutError` also catches it.

## Errors

| Condition | JS | Python |
| --- | --- | --- |
| `operation` not a promise, thenable, awaitable or function; `message` not a string; `timer` or `scheduler` missing methods | `TypeError` | `TypeError` |
| `ms` negative or `NaN`; `ms` not a number (`bool` in Python is a `TypeError`) | `RangeError` (NaN, negative) / `TypeError` | `ValueError` / `TypeError` |
| timeout | `OperationTimeoutError` | `OperationTimeoutError` |
| external abort (JS) | `signal.reason` | not applicable (task cancellation) |

## Edge cases

`ms` 0; `ms` `Infinity`; operation already settled; operation that rejects after the timeout (no unhandled rejection); a function that returns a non-promise value (resolved as is); synchronous throw; a function that ignores `signal`; external signal aborted with a custom reason; abort and timeout in the same tick; Python operation that suppresses `CancelledError` and keeps running (the timeout still raises after the inner task ends, document the hang risk); thenable that is not a native promise.

## Test vectors

Fake timer: `advance(ms)` runs due callbacks in order. `deferred()` gives a manually settled promise.

| Scenario | Expected |
| --- | --- |
| `withTimeout(() => deferred, 100)`; advance 99 | still pending; timer count 1 |
| same; advance to 100 | rejects with `OperationTimeoutError`, message `Operation timed out after 100ms`, `.ms === 100`; the signal passed to the function is aborted and its `reason` is that error |
| same; resolve at 50 with `'x'` | resolves `'x'`; timer count 0; advancing to 200 changes nothing |
| rejects at 20 with `new Error('boom')` | rejects with that same error object; timer count 0 |
| promise form `withTimeout(deferred.promise, 100)`, resolved at 150 (after timeout) | rejects with timeout at 100; the late value is ignored, no unhandled rejection |
| `withTimeout(promise, 100, {message:'slow'})` | message `slow` |
| `ms: 1.5` | message `Operation timed out after 1.5ms` |
| `ms: Infinity` | timer count 0 |
| `ms: -1` / `NaN` | RangeError / ValueError |
| already aborted external signal | rejects with `signal.reason`, function not called, timer count 0 |
| external signal aborted at 30 with reason `R` | rejects with `R`; internal signal aborted with `R`; timer cleared |
| function throws synchronously | rejects with it; timer count 0 |
| function returns the number `7` | resolves `7` |
| Python: callable returning an awaitable that never completes, timer fires | operation task is cancelled (assert `task.cancelled()`), `OperationTimeoutError` raised with `.ms` |
| Python: outer task cancelled while waiting | `CancelledError`, inner task cancelled, scheduler has 0 timers |

## Language differences

JS passes an `AbortSignal` to the function form and supports an external `signal`; Python has neither, because asyncio cancels the task directly and callers cancel the outer task instead. JS promise form cannot cancel work; Python always cancels the wrapped task (a bare awaitable is wrapped in one).

## Out of scope

Retry (see `retry-backoff`), fallback values, a sync/thread timeout variant, `Promise.race` over many operations, decorators, progress-based or idle timeouts, deadline propagation.
