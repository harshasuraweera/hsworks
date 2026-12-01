# hsworks-promise-pool

[![PyPI](https://img.shields.io/pypi/v/hsworks-promise-pool.svg)](https://pypi.org/project/hsworks-promise-pool/)
[![Python](https://img.shields.io/pypi/pyversions/hsworks-promise-pool.svg)](https://pypi.org/project/hsworks-promise-pool/)
[![CI](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml/badge.svg)](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml)
[![license](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

Run async tasks with a concurrency limit and ordered results.

Zero dependencies. Fully typed. Python 3.9+.

## Install

```sh
pip install hsworks-promise-pool
```

## Usage

```python
from hsworks.promise_pool import promise_pool, promise_pool_settled

pages = await promise_pool(urls, fetch_text, concurrency=3)  # worker(item, index)
outcomes = await promise_pool_settled(ids, load_one, concurrency=5)
# [Settled(status="fulfilled", value=...), Settled(status="rejected", reason=...), ...]
```

## API

### `promise_pool(items, worker, *, concurrency=4) -> list[R]`

Runs `worker(item, index)` over `items` with at most `concurrency` workers at once and returns the results in input order. Items are pulled lazily from a single iterator, one per free slot. The first exception from a worker (or from the iterator) stops the pool: no further item starts, running workers are cancelled and awaited, and that exception is raised. Cancelling the task that runs the pool cancels every running worker, awaits them and re-raises `CancelledError`.

- `items`: any iterable except `str`, `bytes` or `bytearray`.
- `worker`: a sync or async callable. A sync worker is called inline and its return value is used as is (it blocks the event loop while it runs). `index` is the zero-based pull order.
- `concurrency`: a positive `int` up to `2**53 - 1`, or `math.inf`. Default `4`. `bool` is rejected.
- Empty input returns `[]` without calling the worker.
- Raises `TypeError` for non-iterable or string/bytes `items`, a non-callable `worker`, or a non-numeric `concurrency` (including `bool`); `ValueError` for `concurrency` of 0, negative, fractional, `nan`, a finite `float` or above `2**53 - 1`; otherwise the first worker `Exception`, an iterator exception, or `asyncio.CancelledError`. `BaseException`s other than `Exception` propagate unchanged.

### `promise_pool_settled(items, worker, *, concurrency=4) -> list[Settled[R]]`

Same as `promise_pool`, but every item is attempted and one `Settled` is returned per item, in input order. Worker `Exception`s are captured; iterator errors, cancellation and invalid arguments still raise.

### `Settled`

Frozen dataclass with `status` (`"fulfilled"` or `"rejected"`), `value` (set when fulfilled) and `reason` (the exception, set when rejected).

## JavaScript

A JavaScript/TypeScript version with the same behaviour is available: `npm install @hsworks/promise-pool` ([source](https://github.com/harshasuraweera/hsworks/tree/main/packages/js/promise-pool)). Differences: JavaScript workers also receive an `AbortSignal` and start synchronously inside the call, accept an external `signal` option, and fail-fast rejects without waiting for in-flight workers.

## License

MIT
