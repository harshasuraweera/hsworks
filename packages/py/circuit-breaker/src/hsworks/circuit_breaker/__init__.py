"""Circuit breaker for unreliable calls with half-open probing."""

from __future__ import annotations

import contextlib
import inspect
import math
import time
from collections.abc import Awaitable, Callable
from typing import Any, Generic, TypeVar, cast

__all__ = ["CircuitBreaker", "CircuitOpenError"]

R = TypeVar("R")

_MAX_SAFE_INTEGER = 2**53 - 1
_CLOSED = "closed"
_OPEN = "open"
_HALF_OPEN = "half-open"


class CircuitOpenError(Exception):
    """Raised when a call is rejected without running the wrapped function.

    Attributes:
        retry_after_ms: Milliseconds until the breaker will allow a probe
            (0 when the half-open probe slots are full).
    """

    retry_after_ms: int

    def __init__(self, retry_after_ms: int) -> None:
        super().__init__(f"Circuit is open; retry in {retry_after_ms}ms")
        self.retry_after_ms = retry_after_ms


def _number(name: str, value: object) -> int | float:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise TypeError(f"{name} must be a number")
    number: int | float = value
    return number


def _int_option(name: str, value: object) -> int:
    number = _number(name, value)
    if isinstance(number, int):
        valid = 1 <= number <= _MAX_SAFE_INTEGER
    else:
        valid = math.isfinite(number) and number.is_integer() and 1 <= number <= _MAX_SAFE_INTEGER
    if not valid:
        raise ValueError(f"{name} must be an integer between 1 and 2**53 - 1")
    return int(number)


def _reset_option(value: object) -> float:
    number = _number("reset_timeout_ms", value)
    try:
        as_float = float(number)
    except OverflowError:
        raise ValueError("reset_timeout_ms must be a finite number >= 0") from None
    if not math.isfinite(as_float) or as_float < 0:
        raise ValueError("reset_timeout_ms must be a finite number >= 0")
    return as_float


def _callable_option(name: str, value: Any) -> None:
    if not callable(value):
        raise TypeError(f"{name} must be callable")


def _monotonic_ms() -> float:
    return time.monotonic() * 1000


class CircuitBreaker(Generic[R]):
    """Wrap a sync or async function with a circuit breaker.

    Args:
        fn: Function to protect, sync or async.
        failure_threshold: Consecutive failures that open the circuit (int >= 1).
        reset_timeout_ms: Milliseconds the circuit stays open before probing (finite, >= 0).
        half_open_max_calls: Concurrent probe calls allowed when half-open (int >= 1).
        success_threshold: Probe successes needed to close the circuit (int >= 1).
        is_failure: Decides whether an ``Exception`` counts as a failure. Default: all do.
        on_state_change: Called as ``(from_state, to_state)`` after each change; its
            exceptions are swallowed.
        now: Clock in milliseconds. Default ``time.monotonic() * 1000``.

    Raises:
        TypeError: If ``fn`` or a callable option is not callable, or an option has the wrong type
            (``bool`` is rejected for numbers).
        ValueError: If a threshold or max-calls option is not an integer in ``[1, 2**53 - 1]``,
            or ``reset_timeout_ms`` is negative, NaN or infinite.
    """

    def __init__(
        self,
        fn: Callable[..., R | Awaitable[R]],
        *,
        failure_threshold: int = 5,
        reset_timeout_ms: float = 30000,
        half_open_max_calls: int = 1,
        success_threshold: int = 1,
        is_failure: Callable[[BaseException], bool] | None = None,
        on_state_change: Callable[[str, str], None] | None = None,
        now: Callable[[], float] | None = None,
    ) -> None:
        _callable_option("fn", fn)
        self._fn = fn
        self._failure_threshold = _int_option("failure_threshold", failure_threshold)
        self._half_open_max_calls = _int_option("half_open_max_calls", half_open_max_calls)
        self._success_threshold = _int_option("success_threshold", success_threshold)
        self._reset_timeout_ms = _reset_option(reset_timeout_ms)
        if is_failure is not None:
            _callable_option("is_failure", is_failure)
        if on_state_change is not None:
            _callable_option("on_state_change", on_state_change)
        if now is not None:
            _callable_option("now", now)
        self._is_failure = is_failure
        self._on_state_change = on_state_change
        self._now: Callable[[], float] = now if now is not None else _monotonic_ms

        self._state = _CLOSED
        self._failures = 0
        self._successes = 0
        self._in_flight = 0
        self._opened_at: float | None = None
        self._epoch = 0

    @property
    def state(self) -> str:
        """Current state: ``"closed"``, ``"open"`` or ``"half-open"``.

        Reading it applies the open to half-open time check.
        """
        self._check()
        return self._state

    def stats(self) -> dict[str, Any]:
        """Return a snapshot with keys ``state``, ``failures``, ``successes``, ``opened_at``."""
        self._check()
        return {
            "state": self._state,
            "failures": self._failures,
            "successes": self._successes,
            "opened_at": self._opened_at,
        }

    async def fire(self, *args: Any, **kwargs: Any) -> R:
        """Run the wrapped function through the breaker.

        Returns the function's result. Re-raises the function's own exception
        unchanged.

        Raises:
            CircuitOpenError: If the circuit is open or the half-open probe slots are full.
        """
        self._check()
        start_state = self._state
        if start_state == _OPEN:
            raise CircuitOpenError(self._retry_after())
        if start_state == _HALF_OPEN:
            if self._in_flight >= self._half_open_max_calls:
                raise CircuitOpenError(0)
            self._in_flight += 1
        epoch = self._epoch
        try:
            raw = self._fn(*args, **kwargs)
            if inspect.isawaitable(raw):
                raw = await raw
        except Exception as error:
            self._settle(epoch, start_state, error)
            raise
        except BaseException:
            self._release(epoch, start_state)
            raise
        self._settle(epoch, start_state, None)
        return cast(R, raw)

    def open(self) -> None:
        """Force the circuit open."""
        self._epoch += 1
        self._open_circuit()

    def close(self) -> None:
        """Force the circuit closed and clear all counters."""
        self._epoch += 1
        self._close_circuit()

    def reset(self) -> None:
        """Alias of :meth:`close`."""
        self.close()

    def _elapsed(self) -> float:
        opened_at = self._opened_at if self._opened_at is not None else 0
        return max(0.0, self._now() - opened_at)

    def _retry_after(self) -> int:
        return math.ceil(max(0.0, self._reset_timeout_ms - self._elapsed()))

    def _check(self) -> None:
        if self._state == _OPEN and self._elapsed() >= self._reset_timeout_ms:
            self._epoch += 1
            self._state = _HALF_OPEN
            self._successes = 0
            self._in_flight = 0
            self._notify(_OPEN, _HALF_OPEN)

    def _notify(self, old: str, new: str) -> None:
        if old == new or self._on_state_change is None:
            return
        with contextlib.suppress(Exception):
            self._on_state_change(old, new)

    def _open_circuit(self) -> None:
        old = self._state
        self._state = _OPEN
        self._opened_at = self._now()
        self._failures = 0
        self._successes = 0
        self._in_flight = 0
        if old != _OPEN:
            self._epoch += 1
        self._notify(old, _OPEN)

    def _close_circuit(self) -> None:
        old = self._state
        self._state = _CLOSED
        self._opened_at = None
        self._failures = 0
        self._successes = 0
        self._in_flight = 0
        if old != _CLOSED:
            self._epoch += 1
        self._notify(old, _CLOSED)

    def _counts(self, error: Exception) -> bool:
        if self._is_failure is None:
            return True
        try:
            return bool(self._is_failure(error))
        except Exception:
            return True

    def _release(self, epoch: int, start_state: str) -> None:
        """Free a probe slot for a call that ended neither as success nor failure."""
        if epoch == self._epoch and start_state == _HALF_OPEN:
            self._in_flight = max(0, self._in_flight - 1)

    def _settle(self, epoch: int, start_state: str, error: Exception | None) -> None:
        if epoch != self._epoch:
            return
        failure = error is not None and self._counts(error)
        if start_state == _HALF_OPEN:
            self._in_flight = max(0, self._in_flight - 1)
            if failure:
                self._open_circuit()
                return
            self._successes += 1
            if self._successes >= self._success_threshold:
                self._close_circuit()
            return
        if not failure:
            self._failures = 0
            return
        self._failures += 1
        if self._failures >= self._failure_threshold:
            self._open_circuit()
