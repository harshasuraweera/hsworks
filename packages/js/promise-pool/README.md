# @hsworks/promise-pool

[![npm](https://img.shields.io/npm/v/@hsworks/promise-pool.svg)](https://www.npmjs.com/package/@hsworks/promise-pool)
[![CI](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml/badge.svg)](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml)
[![license](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

Run async tasks with a concurrency limit and ordered results.

Zero dependencies. ESM and CommonJS. Fully typed.

## Install

```sh
npm install @hsworks/promise-pool
```

## Usage

```ts
import { promisePool, promisePoolSettled } from '@hsworks/promise-pool';

const pages = await promisePool(urls, (url, i, signal) => fetchText(url, signal), { concurrency: 3 });

const outcomes = await promisePoolSettled(ids, loadOne, { concurrency: 5 });
// [{ status: 'fulfilled', value }, { status: 'rejected', reason }, ...]

const controller = new AbortController();
const pending = promisePool(items, work, { signal: controller.signal });
controller.abort(new Error('stop'));
```

## API

### `promisePool(items, worker, options?)`

Runs `worker(item, index, signal)` over `items` with at most `options.concurrency` workers at once and resolves with the results in input order. Items are pulled lazily from a single iterator, one per free slot. The first rejection stops the pool: no further item starts, the internal `signal` is aborted with the error, and the returned promise rejects with that same error. Workers still running are not awaited.

- `items: Iterable<T>`: any iterable except a string. Arrays, `Set`s and generators work.
- `worker: (item, index, signal) => R | PromiseLike<R>`: `index` is the zero-based pull order; `signal` is the pool's internal `AbortSignal`, aborted only on fail-fast, an iterator error or external abort.
- `options.concurrency`: positive safe integer or `Infinity`. Default `4`.
- `options.signal`: external `AbortSignal`. If already aborted, the pool rejects with `signal.reason` without calling anything. If it aborts later, no new item starts and the pool rejects with `signal.reason`.
- Returns `Promise<R[]>`. Empty input resolves `[]` without calling the worker. Results that are promises are not unwrapped twice.
- Errors, delivered as a rejected promise: `TypeError` for non-iterable or string `items`, a non-function `worker`, a non-object `options`, a bad `signal` or a non-number `concurrency`; `RangeError` for `concurrency` of 0, negative, fractional, `NaN` or above `Number.MAX_SAFE_INTEGER`; otherwise the first worker error, an error thrown by the iterator, or `signal.reason`.

### `promisePoolSettled(items, worker, options?)`

Same as `promisePool`, but every item is attempted and the promise resolves with one `PromiseSettledResult` per item (`{ status: 'fulfilled', value }` or `{ status: 'rejected', reason }`) in input order. Worker errors never reject it. Iterator errors, external aborts and invalid arguments still do.

### Types

`PoolOptions` (`{ concurrency?: number; signal?: AbortSignal }`) and `Worker<T, R>`.

## Python

A Python version with the same behaviour is available: `pip install hsworks-promise-pool` ([source](https://github.com/harshasuraweera/hsworks/tree/main/packages/py/promise-pool)). Differences: Python workers receive only `(item, index)`, start when the event loop first yields, and are cancelled and awaited on fail-fast, whereas JavaScript rejects without waiting for in-flight workers.

## License

MIT
