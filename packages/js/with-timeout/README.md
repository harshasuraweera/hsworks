# @hsworks/with-timeout

[![npm](https://img.shields.io/npm/v/@hsworks/with-timeout.svg)](https://www.npmjs.com/package/@hsworks/with-timeout)
[![CI](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml/badge.svg)](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml)
[![license](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

Wrap async operations with a timeout and cancellation.

Zero dependencies. ESM and CommonJS. Fully typed.

## Install

```sh
npm install @hsworks/with-timeout
```

## Usage

```ts
import { withTimeout, OperationTimeoutError } from '@hsworks/with-timeout';

// Function form: the fetch is aborted on timeout.
const res = await withTimeout((signal) => fetch(url, { signal }), 2000);

// Promise form: raced as is, cannot be cancelled.
try {
  await withTimeout(slowPromise, 500, { message: 'db query too slow' });
} catch (e) {
  if (e instanceof OperationTimeoutError) console.log(e.ms); // 500
}

// External cancellation: rejects with the signal's reason.
const controller = new AbortController();
await withTimeout((signal) => work(signal), 5000, { signal: controller.signal });
```

## API

### `withTimeout<T>(operation, ms, options?): Promise<T>`

Races `operation` against a timer. The first of operation settled, timer fired or external signal aborted wins; later events are ignored. The timer is always cleared and the external abort listener removed when the result settles.

- `operation` is a promise, a thenable, or a function `(signal: AbortSignal) => T | PromiseLike<T>`. A function is called synchronously with an internal signal that is aborted on timeout or external abort, using the `OperationTimeoutError` or `signal.reason` as its reason. A promise cannot be cancelled: if it settles after the timeout, its value or rejection is ignored and no unhandled rejection is raised.
- `ms` is a number from 0 to `Infinity`. With `Infinity` no timer is created. With `0` the timer is still created and fires on the timer's next turn, unless the operation has already settled. Delays above the 32-bit `setTimeout` limit are chained by the default timer.
- Errors from the operation propagate unchanged. A synchronous throw in the function becomes a rejection.

| Option | Type | Description |
| --- | --- | --- |
| `message` | `string` | Replaces the default message `Operation timed out after {ms}ms`. |
| `signal` | `AbortSignal` | If already aborted, rejects with `signal.reason` without calling the function. If it aborts later, rejects with `signal.reason` and aborts the internal signal with it. |
| `timer` | `Timer` | `{ setTimeout(cb, ms): unknown; clearTimeout(handle): void }`. Inject a fake timer in tests. |

Errors:

- `TypeError` (thrown synchronously) if `operation` is not a promise, thenable or function, `ms` is not a number, `message` is not a string, `signal` is not an `AbortSignal`, or `timer` lacks the methods.
- `RangeError` (thrown synchronously) if `ms` is negative or `NaN`.
- `OperationTimeoutError` (rejection) when the timer wins.

### `OperationTimeoutError`

Extends `Error`. `name` is `'OperationTimeoutError'` and `ms` holds the timeout. Integral `ms` is shown as an integer in the default message and other values use the default number format (`1.5`).

## Differences from Python

JS passes an `AbortSignal` to the function form and accepts an external `signal`. Python has neither: asyncio cancels the wrapped task directly, and callers cancel the outer task. The JS promise form cannot cancel work, while Python always wraps the awaitable in a task and cancels it. JS validation errors are thrown synchronously, Python raises them when the coroutine is awaited. Python rejects integers above `2**53 - 1`.

## Python

A Python version with the same behaviour is available: `pip install hsworks-with-timeout` ([source](https://github.com/harshasuraweera/hsworks/tree/main/packages/py/with-timeout)).

## License

MIT
