# @hsworks/circuit-breaker

[![npm](https://img.shields.io/npm/v/@hsworks/circuit-breaker.svg)](https://www.npmjs.com/package/@hsworks/circuit-breaker)
[![CI](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml/badge.svg)](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml)
[![license](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

Circuit breaker with half-open probing. Zero dependencies, fully typed.

Stops calling a failing dependency, then probes for recovery. ESM and CommonJS. Injectable clock, so every state transition is testable.

## Install

```sh
npm install @hsworks/circuit-breaker
```

## Usage

```ts
import { CircuitBreaker, CircuitOpenError } from '@hsworks/circuit-breaker';

const callApi = async (id: number) => ({ id });
const breaker = new CircuitBreaker(callApi, { failureThreshold: 5, resetTimeoutMs: 30_000 });

try {
  const data = await breaker.fire(7);
} catch (e) {
  if (e instanceof CircuitOpenError) console.log(e.retryAfterMs);
}
breaker.state; // 'closed' | 'open' | 'half-open'
```

Count only server errors as failures:

```ts
const breaker = new CircuitBreaker(callApi, {
  failureThreshold: 2,
  isFailure: (e) => (e as { status: number }).status >= 500,
});
```

Observe transitions:

```ts
const breaker = new CircuitBreaker(callApi, {
  onStateChange: (from, to) => console.log(`${from} -> ${to}`),
});
```

## How it works

The breaker starts `closed` and counts consecutive failures. When the count reaches `failureThreshold` the circuit opens and calls are rejected immediately with `CircuitOpenError`, without running the function. After `resetTimeoutMs` the breaker becomes `half-open` and lets a limited number of probe calls through. Enough probe successes close the circuit; a counted probe failure reopens it. A success while closed resets the failure count. The state is evaluated lazily whenever `state`, `fire` or `stats()` is used, so no timers are created. Exceptions thrown by `onStateChange` are swallowed. A call that settles after the breaker has changed state (for example after a forced `open()` or `close()`) is ignored.

## API

### `new CircuitBreaker(fn, options?)`

Wraps `fn`, a sync or async function. Options:

- `failureThreshold` (default `5`): consecutive failures that open the circuit. Safe integer >= 1.
- `resetTimeoutMs` (default `30000`): how long the circuit stays open before probing. Finite number >= 0.
- `halfOpenMaxCalls` (default `1`): concurrent probe calls allowed while half-open. Safe integer >= 1.
- `successThreshold` (default `1`): probe successes needed to close. Safe integer >= 1.
- `isFailure` (default counts everything): `(error) => boolean`. An error it rejects is rethrown but counts as a success. If it throws, the error counts as a failure.
- `onStateChange`: `(from, to) => void`, called only when the state actually changes.
- `now` (default `Date.now`): clock in milliseconds. A clock that moves backwards counts as zero elapsed time.

Throws `TypeError` if `fn` is not a function, `options` is not an object, or an option has the wrong type. Throws `RangeError` if an integer option is not a safe integer >= 1, or `resetTimeoutMs` is negative, NaN or infinite.

### `breaker.fire(...args): Promise<R>`

Calls `fn(...args)` synchronously and always returns a promise. Rejects with the original error when `fn` fails (including a synchronous throw), or with `CircuitOpenError` when the circuit is open or all half-open probe slots are taken.

### `breaker.state`

Getter returning `'closed'`, `'open'` or `'half-open'`.

### `breaker.stats()`

Returns `{ state, failures, successes, openedAt }`. `openedAt` is the clock value when the circuit opened, or `null`.

### `breaker.open()`, `breaker.close()`, `breaker.reset()`

Force the circuit open (setting `openedAt`) or closed (clearing counters). `reset()` is an alias of `close()`.

### `CircuitOpenError`

Extends `Error`; `name` is `'CircuitOpenError'`. `retryAfterMs` is `ceil(max(0, resetTimeoutMs - elapsed))`, or `0` when half-open probe slots are full. The message is `Circuit is open; retry in {retryAfterMs}ms`.

### Exported types

`CircuitState`, `CircuitBreakerOptions`, `CircuitStats`.

## Differences from the Python version

Python uses `snake_case` names and `stats()` returns a dict with an `opened_at` key. Python is async only, `fn` may be sync or async, and cancellation of the awaiting task releases the probe slot without counting as a success or failure. JavaScript has no cancellation.

## Python

A Python version with the same behaviour is available: `pip install hsworks-circuit-breaker` ([source](https://github.com/harshasuraweera/hsworks/tree/main/packages/py/circuit-breaker)).

## License

MIT
