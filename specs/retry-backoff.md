# retry-backoff

Status: specified, not built. npm `@hsworks/retry-backoff`, PyPI `hsworks-retry-backoff`, import `hsworks.retry_backoff`.

## Purpose

Retry a failing function with exponential backoff and optional jitter, with cancellation and an injectable sleep and random source so every delay is testable without waiting. It is a small alternative to `p-retry` and `async-retry` (npm) and `tenacity` and `backoff` (PyPI). Async is primary; Python also gets a synchronous variant.

## Draft README

Retry functions with exponential backoff and jitter. Zero dependencies, fully typed.

```sh
npm install @hsworks/retry-backoff
pip install hsworks-retry-backoff
```

```ts
import { retry } from '@hsworks/retry-backoff';

const data = await retry(async (attempt) => fetchJson(url), { retries: 4, initialDelay: 200, jitter: 'full' });
await retry(fn, { shouldRetry: (err) => err.status >= 500, signal: AbortSignal.timeout(10_000) });
```

```python
from hsworks.retry_backoff import retry, retry_sync

data = await retry(fetch_json, retries=4, initial_delay=200, jitter="full")
value = retry_sync(flaky, retries=2, jitter="none")
```

## API

### JavaScript

```ts
export type Jitter = 'none' | 'full' | 'equal';
export interface RetryInfo { error: unknown; attempt: number; delay: number; }
export interface RetryOptions {
  retries?: number;        // default 3 (so up to 4 calls); non-negative safe integer
  initialDelay?: number;   // default 100 (ms)
  factor?: number;         // default 2, must be >= 1
  maxDelay?: number;       // default 30000 (ms)
  jitter?: Jitter;         // default 'full'
  shouldRetry?: (error: unknown, attempt: number) => boolean | Promise<boolean>;  // default always true
  onRetry?: (info: RetryInfo) => void | Promise<void>;
  signal?: AbortSignal;
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;   // default setTimeout-based, rejects with signal.reason on abort
  random?: () => number;   // default Math.random; must return [0, 1)
}
export function retry<T>(fn: (attempt: number) => T | Promise<T>, options?: RetryOptions): Promise<T>;
export function computeDelay(failedAttempt: number, options?: Pick<RetryOptions, 'initialDelay' | 'factor' | 'maxDelay' | 'jitter' | 'random'>): number;
```

### Python

```python
async def retry(fn: Callable[[int], T | Awaitable[T]], *, retries: int = 3, initial_delay: float = 100, factor: float = 2,
                max_delay: float = 30000, jitter: str = "full", should_retry=None, on_retry=None,
                sleep: Callable[[float], Awaitable[None]] | None = None, random: Callable[[], float] | None = None) -> T: ...
def retry_sync(fn: Callable[[int], T], *, ..., sleep: Callable[[float], None] | None = None, random=None) -> T: ...
def compute_delay(failed_attempt: int, *, initial_delay=100, factor=2, max_delay=30000, jitter="full", random=None) -> int: ...
```

`sleep` receives milliseconds. Python's `should_retry` and `on_retry` may be sync or async functions in `retry`, sync only in `retry_sync`.

## Behaviour

1. `fn` is called with the attempt number starting at 1. If it returns (or its promise resolves), `retry` resolves with that value.
2. A thrown error or rejection counts as a failure of attempt `n`. If `n > retries` (all attempts used) `retry` rejects with the last error unchanged (the same object).
3. Otherwise `shouldRetry(error, n)` is awaited if given; `false` rejects with that error immediately, without sleeping. An error thrown by `shouldRetry` rejects with that new error.
4. The delay for failed attempt `n` is `computeDelay(n)`: `base` starts at `min(initialDelay, maxDelay)` and is multiplied by `factor` (n - 1) times, applying `min(base, maxDelay)` after every multiplication (so it never overflows). Then by jitter: `none` gives `base`; `full` gives `random() * base`; `equal` gives `base / 2 + random() * (base / 2)`. The result is floored to an integer (`Math.floor`, `math.floor`). `random` is called exactly once per delay when jitter is not `none`, and never otherwise.
5. `onRetry({error, attempt: n, delay})` is awaited after the delay is computed and before sleeping. An error from `onRetry` rejects `retry`.
6. `sleep(delay)` is awaited; then attempt `n + 1` runs. A delay of 0 still calls `sleep(0)`.
7. Cancellation (JS): if `signal` is already aborted when `retry` is called, reject with `signal.reason` without calling `fn`. The signal is checked before every attempt and passed to `sleep`; an abort during sleep rejects immediately with `signal.reason` and no further attempt runs. A running `fn` is not interrupted (callers can read `signal` themselves).
8. Cancellation (Python): cancelling the task that runs `retry` raises `asyncio.CancelledError` from the current `await` (in `fn`, `sleep` or a hook). It is never caught, never retried and never passed to `shouldRetry`; `KeyboardInterrupt` and other `BaseException`s propagate the same way. Only `Exception` subclasses are failures.
9. `retry_sync` follows rules 1-6 with a blocking `sleep` (default `time.sleep(ms / 1000)`); it has no cancellation.
10. The default `sleep` in JS uses `setTimeout` and clears it on abort. The default Python `sleep` is `asyncio.sleep(ms / 1000)`.

## Errors

| Condition | JS | Python |
| --- | --- | --- |
| `fn` not a function; option of wrong type; `jitter` not a string | `TypeError` | `TypeError` |
| `retries` not an integer in 0..2^53-1, `initialDelay` or `maxDelay` negative or non-finite, `factor` below 1 or non-finite, unknown `jitter`, `random()` result outside [0, 1) | `RangeError` | `ValueError` |
| all attempts failed or `shouldRetry` false | the last error, unchanged | the last error, unchanged |
| aborted | `signal.reason` | `asyncio.CancelledError` |

Python rejects `bool` where a number is expected. Numbers over `2**53 - 1` are rejected for `retries` in Python for JS parity.

## Edge cases

`retries: 0` (one call, no sleep); `maxDelay` below `initialDelay` (delay capped at `maxDelay` from the first retry); `factor: 1`; very large `retries` with `factor: 2` (no `Infinity`/overflow, delay stays `maxDelay`); a non-Error value thrown (`throw 'x'`, `raise` of a custom exception); synchronous throw from an `async` and a non-async `fn`; `fn` returning a non-promise value; `random()` returning `0` and `0.999999`; aborting exactly while `onRetry` runs.

## Test vectors

Fake `sleep` records the delay and resolves immediately. `fn` fails the first K calls with `E(n)` (the attempt number) and then returns `'ok'`.

| Options | K | Recorded sleeps / result |
| --- | --- | --- |
| `jitter:'none'` (defaults otherwise) | 3 | sleeps `[100, 200, 400]`, result `'ok'`, 4 calls |
| `jitter:'full'`, `random: ()=>0.5` | 3 | `[50, 100, 200]` |
| `jitter:'equal'`, `random: ()=>0.5` | 3 | `[75, 150, 300]` |
| `jitter:'full'`, `random: ()=>0` | 2 | `[0, 0]` |
| `jitter:'none'`, `maxDelay: 250` | 3 | `[100, 200, 250]` |
| `jitter:'none'`, `retries: 2` | 5 (always fails) | sleeps `[100, 200]`, rejects with `E(3)`, 3 calls |
| `retries: 0` | 1 | rejects with `E(1)`, no sleeps |
| `jitter:'none'`, `factor: 3`, `initialDelay: 10` | 3 | `[10, 30, 90]` |
| `jitter:'none'`, `shouldRetry: ()=>false` | 1 | rejects `E(1)`, 1 call, no sleeps |
| `jitter:'none'`, `shouldRetry: (e,n)=>n<2` | 5 | sleeps `[100]`, rejects `E(2)` |
| `jitter:'none'`, `onRetry` collector | 2 | infos `{attempt:1, delay:100}`, `{attempt:2, delay:200}` |
| `computeDelay(1, {jitter:'none'})` / `computeDelay(40, {jitter:'none'})` | | `100` / `30000` |
| `random: ()=>1` | | RangeError / ValueError on the first delay |
| signal aborted before call | | rejects with `signal.reason`, `fn` never called |

Cancellation test (JS): `sleep` is a fake that never resolves until its signal aborts; abort after the first failure; `retry` rejects with the reason and `fn` was called once. Python equivalent: `task.cancel()` while the fake sleep is pending; awaiting the task raises `CancelledError`.

## Language differences

JS has an `AbortSignal` option; Python has none, because asyncio cancellation of the running task is the idiomatic equivalent. Python adds `retry_sync`; JS has no sync variant because a blocking sleep is not possible. Python `fn` may be sync or async; its result is awaited only if awaitable.

## Out of scope

Retry-After header parsing, circuit breaking (see `circuit-breaker`), per-error-type delay policies, decorators, a global attempt timeout (see `with-timeout`), logging.
