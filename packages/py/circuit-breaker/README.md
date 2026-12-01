# hsworks-circuit-breaker

[![PyPI](https://img.shields.io/pypi/v/hsworks-circuit-breaker.svg)](https://pypi.org/project/hsworks-circuit-breaker/)
[![Python](https://img.shields.io/pypi/pyversions/hsworks-circuit-breaker.svg)](https://pypi.org/project/hsworks-circuit-breaker/)
[![CI](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml/badge.svg)](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml)
[![license](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

Circuit breaker with half-open probing. Zero dependencies, fully typed.

Stops calling a failing dependency, then probes for recovery. Python 3.9+. Injectable clock, so every state transition is testable.

## Install

```sh
pip install hsworks-circuit-breaker
```

## Usage

```python
from hsworks.circuit_breaker import CircuitBreaker, CircuitOpenError


async def call_api(id): ...


breaker = CircuitBreaker(call_api, failure_threshold=5, reset_timeout_ms=30_000)

try:
    data = await breaker.fire(7)
except CircuitOpenError as e:
    print(e.retry_after_ms)
breaker.state  # "closed" | "open" | "half-open"
```

Count only server errors as failures:

```python
breaker = CircuitBreaker(
    call_api,
    failure_threshold=2,
    is_failure=lambda e: getattr(e, "status", 500) >= 500,
)
```

Observe transitions:

```python
breaker = CircuitBreaker(call_api, on_state_change=lambda a, b: print(f"{a} -> {b}"))
```

## How it works

The breaker starts `closed` and counts consecutive failures. When the count reaches `failure_threshold` the circuit opens and calls are rejected immediately with `CircuitOpenError`, without running the function. After `reset_timeout_ms` the breaker becomes `half-open` and lets a limited number of probe calls through. Enough probe successes close the circuit; a counted probe failure reopens it. A success while closed resets the failure count. The state is evaluated lazily whenever `state`, `fire` or `stats()` is used, so no timers are created. Exceptions raised by `on_state_change` are swallowed. A call that settles after the breaker has changed state (for example after a forced `open()` or `close()`) is ignored.

## API

### `CircuitBreaker(fn, *, failure_threshold=5, reset_timeout_ms=30000, half_open_max_calls=1, success_threshold=1, is_failure=None, on_state_change=None, now=None)`

Wraps `fn`, a sync or async callable. Options:

- `failure_threshold`: consecutive failures that open the circuit. Integer in `[1, 2**53 - 1]`.
- `reset_timeout_ms`: how long the circuit stays open before probing. Finite number >= 0.
- `half_open_max_calls`: concurrent probe calls allowed while half-open. Integer in `[1, 2**53 - 1]`.
- `success_threshold`: probe successes needed to close. Integer in `[1, 2**53 - 1]`.
- `is_failure`: `(exc) -> bool`, given `Exception` instances only. An exception it rejects is re-raised but counts as a success. If it raises, the exception counts as a failure.
- `on_state_change`: `(from_state, to_state) -> None`, called only when the state actually changes.
- `now`: clock in milliseconds, default `time.monotonic() * 1000`. A clock that moves backwards counts as zero elapsed time.

Raises `TypeError` if `fn` or a callable option is not callable, or a numeric option is not a number (`bool` is rejected). Raises `ValueError` if an integer option is out of range, or `reset_timeout_ms` is negative, NaN or infinite.

### `await breaker.fire(*args, **kwargs)`

Calls `fn(*args, **kwargs)`, awaits the result if it is awaitable, and returns it. Sync results are returned as is. Re-raises the function's exception unchanged, or raises `CircuitOpenError` when the circuit is open or all half-open probe slots are taken. If the awaiting task is cancelled, `CancelledError` propagates, the probe slot is released and the outcome counts as neither success nor failure. Exceptions that are not `Exception` subclasses are never failures.

### `breaker.state`

Property returning `"closed"`, `"open"` or `"half-open"`.

### `breaker.stats()`

Returns `{"state", "failures", "successes", "opened_at"}`.

### `breaker.open()`, `breaker.close()`, `breaker.reset()`

Force the circuit open (setting `opened_at`) or closed (clearing counters). `reset()` is an alias of `close()`.

### `CircuitOpenError`

Subclass of `Exception`. `retry_after_ms` is an `int`: `ceil(max(0, reset_timeout_ms - elapsed))`, or `0` when half-open probe slots are full. The message is `Circuit is open; retry in {retry_after_ms}ms`.

## Differences from the JavaScript version

JavaScript uses `camelCase` names and `stats()` returns `openedAt`. Python is async only, `fn` may be sync or async, and cancellation releases the probe slot. Python catches `Exception` only, so `KeyboardInterrupt` and `CancelledError` pass through untouched.

## JavaScript

A JavaScript/TypeScript version with the same behaviour is available: `npm install @hsworks/circuit-breaker` ([source](https://github.com/harshasuraweera/hsworks/tree/main/packages/js/circuit-breaker)).

## License

MIT
