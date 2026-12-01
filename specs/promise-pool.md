# promise-pool

Status: specified, not built. npm `@hsworks/promise-pool`, PyPI `hsworks-promise-pool`, import `hsworks.promise_pool`.

## Purpose

Run an async worker over many items with a fixed concurrency limit, lazily pulling items, and return results in input order, either failing fast on the first error or collecting every outcome. A small alternative to `p-limit`, `p-map` and `@supercharge/promise-pool` (npm) and `asyncio.Semaphore` plus `gather` recipes or `aiometer` (PyPI). No timers are involved, so tests are deterministic with manually settled promises.

## Draft README

Run async tasks with a concurrency limit and ordered results. Zero dependencies, fully typed.

```sh
npm install @hsworks/promise-pool
pip install hsworks-promise-pool
```

```ts
import { promisePool, promisePoolSettled } from '@hsworks/promise-pool';

const pages = await promisePool(urls, (url, i, signal) => fetch(url, { signal }).then((r) => r.text()), { concurrency: 3 });
const outcomes = await promisePoolSettled(ids, loadOne, { concurrency: 5 });
// [{ status: 'fulfilled', value }, { status: 'rejected', reason }, ...]
```

```python
from hsworks.promise_pool import promise_pool, promise_pool_settled

pages = await promise_pool(urls, fetch_text, concurrency=3)          # worker(item, index)
outcomes = await promise_pool_settled(ids, load_one, concurrency=5)
```

## API

### JavaScript

```ts
export interface PoolOptions { concurrency?: number; signal?: AbortSignal; }   // concurrency default 4: positive integer or Infinity
export type Worker<T, R> = (item: T, index: number, signal: AbortSignal) => R | PromiseLike<R>;
export function promisePool<T, R>(items: Iterable<T>, worker: Worker<T, R>, options?: PoolOptions): Promise<R[]>;
export function promisePoolSettled<T, R>(items: Iterable<T>, worker: Worker<T, R>, options?: PoolOptions): Promise<PromiseSettledResult<R>[]>;
```

### Python

```python
@dataclass(frozen=True)
class Settled(Generic[R]):
    status: str            # "fulfilled" or "rejected"
    value: R | None = None
    reason: BaseException | None = None
async def promise_pool(items: Iterable[T], worker: Callable[[T, int], R | Awaitable[R]], *, concurrency: float = 4) -> list[R]: ...
async def promise_pool_settled(items, worker, *, concurrency: float = 4) -> list[Settled[R]]: ...
```

`concurrency` is a positive int or `math.inf`. Async only; there is no sync variant. A sync `worker` in Python is called inline and its return value used as is (it blocks the loop while it runs).

## Behaviour

1. `items` must be an iterable that is not a string, bytes or bytearray. It is consumed lazily with one iterator: an item is pulled only when a slot is free. Index `i` is the zero-based pull order.
2. Initial start: the pool starts workers until `concurrency` are running or the iterator is exhausted. In JS this happens synchronously inside the `promisePool` call, in index order, before it returns its promise. A worker is called as `worker(item, index, signal)` (JS) or `worker(item, index)` (Python), where `signal` is the pool's internal `AbortSignal`.
3. When a worker finishes (resolve, reject, or synchronous throw), store its outcome at its index, free the slot, and start the next item (if any) before processing anything else. A synchronous throw is a rejection.
4. Result: when the iterator is exhausted and nothing is running, `promisePool` resolves with `results` in index order; `promisePoolSettled` resolves with one outcome per item (`{status:'fulfilled', value}` or `{status:'rejected', reason}`; Python `Settled`). Empty input resolves with an empty list without calling the worker.
5. Fail-fast (`promisePool`): the first rejection observed (in settlement order) stops everything: no further item is pulled or started; the internal signal is aborted with the error as its reason; the returned promise rejects with that same error object. JS does not wait for workers still running (their later results and errors are ignored, with a no-op handler attached to avoid unhandled rejections). Python cancels every running task, awaits their completion, then raises the error.
6. `promisePoolSettled` never rejects because of a worker; every item is attempted.
7. An exception raised by the iterator itself (while pulling) stops the pool the same way as rule 5 in both functions, and the pool rejects with it.
8. External cancellation (JS): if `signal` is already aborted, reject with `signal.reason` without pulling or calling anything. If it aborts later, stop starting items, abort the internal signal with the same reason and reject with `signal.reason` (for both functions). Python: cancelling the task running the pool cancels every running worker task, awaits them, and re-raises `CancelledError`.
9. The internal signal is aborted only on fail-fast, iterator error or external abort, never on normal completion.
10. The number of workers running at once never exceeds `concurrency`. Items are started in index order; completion order does not affect result order.
11. `concurrency` of `Infinity` starts every item immediately (a finite input is assumed).
12. Python tasks are created with `asyncio.create_task` in index order, so workers begin running in index order the first time the loop yields. The internal helper uses no timers and no locks beyond task bookkeeping.

## Errors

| Condition | JS | Python |
| --- | --- | --- |
| `items` not iterable, or a string/bytes; `worker` not a function; `options` or `signal` of the wrong type | `TypeError` | `TypeError` |
| `concurrency` not a positive integer or `Infinity`/`inf`, `NaN`, 0, negative, fractional | `RangeError` | `ValueError` |
| worker error under fail-fast | that error | that exception |
| aborted | `signal.reason` | `asyncio.CancelledError` |

`bool` is rejected for `concurrency` in Python. Python catches `Exception` from workers; `CancelledError` and other `BaseException`s propagate.

## Edge cases

Empty array; a single item; `concurrency` larger than the item count; a generator or `Set` as items; an iterator that throws on the third pull; a worker that throws synchronously; a worker that returns a non-promise value; the same error object thrown by two workers; the signal aborting inside a worker; 100000 items with `concurrency` 10 (no recursion, constant stack); worker returning `undefined`/`None`; results that are themselves promises (not unwrapped twice).

## Test vectors

`d1..d4` are manually settled deferreds; `worker(item)` returns `d{item}` and appends `item` to `started`.

| Scenario | Expected |
| --- | --- |
| `promisePool([1,2,3,4], w, {concurrency: 2})` right after the call | `started` is `[1, 2]` (JS; Python after one loop turn) |
| then resolve `d2` | `started` becomes `[1, 2, 3]` |
| then resolve `d1` | `started` becomes `[1, 2, 3, 4]`; running count never exceeded 2 |
| resolve `d4`, `d3` in that order, with results `'r4'`, `'r3'`, `'r1'`, `'r2'` for items 1..4 | final result `['r1', 'r2', 'r3', 'r4']` |
| `promisePool([], w)` | resolves `[]`; `w` not called |
| fail-fast, `concurrency 1`, items `[1,2,3]`, worker throws `E` for item 2 | rejects with `E`; `started` is `[1, 2]` |
| fail-fast, `concurrency 2`, items `[1,2,3]`, `d2` rejects while `d1` pending | rejects immediately with the error; item 3 never starts; JS internal signal aborted with reason = error; Python: item 1's task is cancelled |
| `promisePoolSettled([1,2,3], w, {concurrency: 1})` where item 2 rejects with `E` | `[{status:'fulfilled', value:'r1'}, {status:'rejected', reason:E}, {status:'fulfilled', value:'r3'}]`; all three workers called |
| `concurrency: Infinity`, 3 items | `started` is `[1, 2, 3]` before any settles |
| lazy source: generator logging pulls, `concurrency 1` | pull for item `n+1` happens only after item `n` settles |
| generator that throws on the third pull, `concurrency 1` | rejects with that error after items 1-2 started |
| worker receives `(item, index)` | `('a', 0)`, `('b', 1)` for `['a', 'b']` |
| JS external signal already aborted with reason `R` | rejects `R`; `w` not called |
| JS external signal aborted while two workers run | rejects `R`; internal signal aborted with `R`; no new item started |
| Python: outer task cancelled while two workers run | `CancelledError`; both worker tasks cancelled |
| `concurrency: 0`, `1.5`, `NaN` | RangeError / ValueError |
| `items: 'abc'` | TypeError |

## Language differences

JS workers receive an `AbortSignal` as a third argument and start synchronously in the call; Python workers receive only `(item, index)` and start when the loop first yields, and cancellation uses `asyncio` task cancellation. On fail-fast JS rejects without waiting for in-flight workers (it cannot interrupt them), while Python cancels and awaits them first. The settled outcome type is `PromiseSettledResult` in JS and the `Settled` dataclass in Python.

## Out of scope

Async iterables as input (`for await`), result streaming, per-item retries (see `retry-backoff`), timeouts (see `with-timeout`), priorities, rate limiting (see `rate-limit`), progress callbacks, dynamic concurrency changes, returning partial results on fail-fast.
