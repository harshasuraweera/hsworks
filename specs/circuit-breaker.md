# circuit-breaker

Status: specified, not built. npm `@hsworks/circuit-breaker`, PyPI `hsworks-circuit-breaker`, import `hsworks.circuit_breaker`.

## Purpose

Stop calling a failing dependency: after a run of consecutive failures the breaker opens and rejects calls immediately, then lets limited probe calls through (half-open) to detect recovery. A small alternative to `opossum` and `cockatiel` (npm) and `pybreaker` and `circuitbreaker` (PyPI), with an injectable clock so every state transition is testable.

## Draft README

Circuit breaker with half-open probing. Zero dependencies, fully typed.

```sh
npm install @hsworks/circuit-breaker
pip install hsworks-circuit-breaker
```

```ts
import { CircuitBreaker, CircuitOpenError } from '@hsworks/circuit-breaker';

const breaker = new CircuitBreaker(callApi, { failureThreshold: 5, resetTimeoutMs: 30_000 });
try { const data = await breaker.fire(id); }
catch (e) { if (e instanceof CircuitOpenError) console.log(e.retryAfterMs); }
breaker.state;   // 'closed' | 'open' | 'half-open'
```

```python
from hsworks.circuit_breaker import CircuitBreaker, CircuitOpenError

breaker = CircuitBreaker(call_api, failure_threshold=5, reset_timeout_ms=30_000)
data = await breaker.fire(id)
```

## API

### JavaScript

```ts
export type CircuitState = 'closed' | 'open' | 'half-open';
export interface CircuitBreakerOptions {
  failureThreshold?: number;     // default 5, consecutive failures that open the circuit, integer >= 1
  resetTimeoutMs?: number;       // default 30000, open duration before half-open, >= 0
  halfOpenMaxCalls?: number;     // default 1, concurrent probe calls allowed in half-open, integer >= 1
  successThreshold?: number;     // default 1, probe successes needed to close, integer >= 1
  isFailure?: (error: unknown) => boolean;   // default () => true
  onStateChange?: (from: CircuitState, to: CircuitState) => void;
  now?: () => number;            // ms, default Date.now
}
export class CircuitOpenError extends Error { readonly retryAfterMs: number; }   // name 'CircuitOpenError'
export class CircuitBreaker<A extends unknown[], R> {
  constructor(fn: (...args: A) => R | PromiseLike<R>, options?: CircuitBreakerOptions);
  fire(...args: A): Promise<R>;
  readonly state: CircuitState;                       // getter; applies the open -> half-open check
  stats(): { state: CircuitState; failures: number; successes: number; openedAt: number | null };
  open(): void;  close(): void;  reset(): void;       // reset is an alias of close
}
```

### Python

```python
class CircuitOpenError(Exception): retry_after_ms: int
class CircuitBreaker(Generic[R]):
    def __init__(self, fn: Callable[..., R | Awaitable[R]], *, failure_threshold: int = 5, reset_timeout_ms: float = 30000,
                 half_open_max_calls: int = 1, success_threshold: int = 1, is_failure: Callable[[BaseException], bool] | None = None,
                 on_state_change: Callable[[str, str], None] | None = None, now: Callable[[], float] | None = None) -> None: ...
    async def fire(self, *args, **kwargs) -> R: ...
    @property
    def state(self) -> str: ...
    def stats(self) -> dict: ...   # keys state, failures, successes, opened_at
    def open(self) -> None: ...
    def close(self) -> None: ...
    def reset(self) -> None: ...
```

Async only; no sync variant. Python `now` defaults to `time.monotonic() * 1000`. `is_failure` is given `Exception` instances only.

## Behaviour

State: `state`, `failures` (consecutive, closed state), `successes` (probe successes in half-open), `inFlight` (probes running), `openedAt`.
1. Initial state is `closed` with all counters 0 and `openedAt` null.
2. Time check: whenever `state` is read, `fire` is called or `stats()` runs, if the state is `open` and `now() - openedAt >= resetTimeoutMs` the breaker moves to `half-open` (`successes = 0`, `inFlight = 0`) and `onStateChange('open', 'half-open')` runs.
3. `fire` in `closed`: call `fn`. On success set `failures = 0`. On error, if `isFailure(error)` then `failures += 1` and if `failures >= failureThreshold` open the circuit; an error that `isFailure` rejects is propagated and counts as a success (resets `failures`). The original error is always rethrown unchanged.
4. Opening: `state = open`, `openedAt = now()`, `failures = 0`, then `onStateChange(from, 'open')`.
5. `fire` in `open`: do not call `fn`; reject with `CircuitOpenError` whose `retryAfterMs = max(0, resetTimeoutMs - (now() - openedAt))` rounded up to an integer (`ceil`). Message `Circuit is open; retry in {retryAfterMs}ms`.
6. `fire` in `half-open`: if `inFlight >= halfOpenMaxCalls` reject with `CircuitOpenError` (`retryAfterMs: 0`); else `inFlight += 1` and call `fn`. When the call settles, `inFlight -= 1` first. On success `successes += 1`; when `successes >= successThreshold` close the circuit (`failures = 0`, `successes = 0`, `openedAt = null`, notify). On a counted failure reopen immediately (rule 4). An error that `isFailure` rejects counts as a success.
7. `open()` forces `open` with `openedAt = now()`; `close()`/`reset()` forces `closed` with counters cleared and `openedAt = null`. `onStateChange` is called only when the state actually changes. A call that was already in flight when the state changes still updates counters when it settles only if the state at that time is the state it started in; otherwise its outcome is ignored.
8. `fn` is called synchronously within `fire`, with the given arguments; a synchronous throw is treated as a rejection. `fire` always returns a promise.
9. Python cancellation: if the task awaiting `fire` is cancelled while `fn` runs, `CancelledError` propagates, `inFlight` is decremented, and the outcome is neither success nor failure. `BaseException`s other than `Exception` are never failures. JS has no cancellation; callers may pass their own signal through `fn`'s arguments.
10. Exceptions from `onStateChange` are swallowed in the breaker (the call outcome is not affected) in both languages.

## Errors

| Condition | JS | Python |
| --- | --- | --- |
| `fn` not a function; an option of the wrong type (`bool` for a number in Python) | `TypeError` | `TypeError` |
| threshold or max-calls not an integer >= 1; `resetTimeoutMs` negative or NaN | `RangeError` | `ValueError` |
| call while open, or half-open probe slots full | `CircuitOpenError` | `CircuitOpenError` |
| `fn` error | the same error | the same exception |

## Edge cases

`failureThreshold` 1; `resetTimeoutMs` 0 (half-open on the next check); `halfOpenMaxCalls` 2 with 3 concurrent calls; `successThreshold` 2; a probe that settles after a forced `open()`/`close()`; `isFailure` returning false for 4xx-style errors; non-Error rejections; `fn` returning a non-promise; clock going backwards (`now() - openedAt` negative: treated as 0 elapsed).

## Test vectors

Fake clock `t`; `fn` is controlled and counted. `threshold 3, reset 1000` unless noted.

| Scenario | Expected |
| --- | --- |
| three failing calls at t=0 | each rejects with the original error; state after third is `open`; `onStateChange` saw `closed->open` |
| fourth call at t=0 | rejects `CircuitOpenError`, `retryAfterMs 1000`; `fn` called 3 times in total |
| call at t=999 | `CircuitOpenError`, `retryAfterMs 1` |
| read `state` at t=1000 | `half-open` (event `open->half-open`) |
| probe succeeds at t=1000 | state `closed`; events `half-open->closed`; stats `{failures 0, successes 0, openedAt null}` |
| probe fails at t=1000 | state `open`, `openedAt` 1000; call at t=1500 gives `retryAfterMs 500` |
| fail, fail, success, fail, fail (threshold 3) | still `closed` (success reset the count); a third consecutive failure then opens |
| half-open, probe pending, second `fire` | second rejects `CircuitOpenError` with `retryAfterMs 0`, `fn` called once |
| `halfOpenMaxCalls 2`, three concurrent calls in half-open | first two run, third rejected |
| `successThreshold 2` | one probe success keeps `half-open`; second closes |
| `isFailure: e => e.code >= 500`; three errors with code 404 | state stays `closed`; count reset each time |
| `open()` then call | `CircuitOpenError`, `retryAfterMs 1000`; `close()` then call works |
| `failureThreshold 0` | RangeError / ValueError |
| Python: cancel a probe in half-open | `CancelledError`; `inFlight` back to 0; state unchanged |

## Language differences

JS `state` is a property getter and `stats()` returns `{ openedAt }`; Python uses `opened_at` keys. Python catches `Exception` only so cancellation and `KeyboardInterrupt` pass through; JS has no equivalent. Python `fn` may be sync or async; sync results are returned from `fire` as is.

## Out of scope

Rolling failure-rate windows, volume thresholds, timeouts (compose with `with-timeout`), fallbacks, bulkheads, metrics and event emitters beyond `onStateChange`, shared state across processes, decorators.
