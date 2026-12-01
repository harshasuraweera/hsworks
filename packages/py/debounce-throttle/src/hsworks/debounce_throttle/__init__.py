"""Debounce and throttle with leading, trailing and max-wait options.

Built on one exactly specified state machine (the well-known lodash
algorithm) and an injectable scheduler, so timing tests need no real waiting.
"""

from __future__ import annotations

import asyncio
import math
from typing import Any, Callable, Generic, Protocol, TypeVar

__all__ = ["Debounced", "Scheduler", "debounce", "throttle"]

R = TypeVar("R")


class Scheduler(Protocol):
    """Clock and timer source. Inject one to test timing without waiting."""

    def now(self) -> float:
        """Return the current time in milliseconds (monotonic)."""
        ...

    def set_timeout(self, callback: Callable[[], None], ms: float) -> object:
        """Run ``callback`` once after ``ms`` milliseconds and return a handle."""
        ...

    def clear_timeout(self, handle: object) -> None:
        """Cancel a timer created by ``set_timeout``."""
        ...


class _AsyncioScheduler:
    """Default scheduler backed by the running asyncio event loop."""

    @staticmethod
    def _loop() -> asyncio.AbstractEventLoop:
        try:
            return asyncio.get_running_loop()
        except RuntimeError:
            raise RuntimeError("debounce: no running event loop") from None

    def now(self) -> float:
        return float(self._loop().time() * 1000)

    def set_timeout(self, callback: Callable[[], None], ms: float) -> object:
        return self._loop().call_later(ms / 1000, callback)

    def clear_timeout(self, handle: object) -> None:
        handle.cancel()  # type: ignore[attr-defined]


_DEFAULT_SCHEDULER = _AsyncioScheduler()


def _check_duration(name: str, value: object) -> float:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise TypeError(f"{name} must be a number")
    try:
        number = float(value)
    except OverflowError:
        raise ValueError(f"{name} must be a finite number >= 0") from None
    if not math.isfinite(number) or number < 0:
        raise ValueError(f"{name} must be a finite number >= 0")
    return number


def _check_bool(name: str, value: object) -> bool:
    if not isinstance(value, bool):
        raise TypeError(f"{name} must be a bool")
    return value


def _check_callable(fn: object) -> None:
    if not callable(fn):
        raise TypeError("fn must be callable")


def _check_scheduler(scheduler: object) -> Scheduler:
    if scheduler is None:
        return _DEFAULT_SCHEDULER
    for method in ("now", "set_timeout", "clear_timeout"):
        if not callable(getattr(scheduler, method, None)):
            raise TypeError(f"scheduler.{method} must be callable")
    return scheduler  # type: ignore[return-value]


class Debounced(Generic[R]):
    """A debounced or throttled callable. Create it with :func:`debounce` or :func:`throttle`.

    Calling it returns the result of the most recent invocation of ``fn``,
    or ``None`` before the first one. ``cancel``, ``flush`` and ``pending``
    control the pending invocation.
    """

    def __init__(
        self,
        fn: Callable[..., R],
        wait: float,
        leading: bool,
        trailing: bool,
        max_wait: float | None,
        scheduler: Scheduler,
    ) -> None:
        self._fn = fn
        self._wait = wait
        self._leading = leading
        self._trailing = trailing
        self._maxing = max_wait is not None
        self._max_wait = max(max_wait, wait) if max_wait is not None else 0.0
        self._scheduler = scheduler
        self._last_args: tuple[tuple[Any, ...], dict[str, Any]] | None = None
        self._last_call_time: float | None = None
        self._last_invoke_time: float = 0
        self._timer_set = False
        self._timer_handle: object = None
        self._result: R | None = None

    def _start_timer(self, ms: float) -> None:
        self._timer_handle = self._scheduler.set_timeout(self._timer_expired, ms)
        self._timer_set = True

    def _invoke(self, time: float) -> R | None:
        assert self._last_args is not None
        args, kwargs = self._last_args
        self._last_args = None
        self._last_invoke_time = time
        self._result = self._fn(*args, **kwargs)
        return self._result

    def _leading_edge(self, time: float) -> R | None:
        self._last_invoke_time = time
        self._start_timer(self._wait)
        return self._invoke(time) if self._leading else self._result

    def _remaining_wait(self, time: float) -> float:
        assert self._last_call_time is not None
        waiting = self._wait - (time - self._last_call_time)
        if self._maxing:
            return min(waiting, self._max_wait - (time - self._last_invoke_time))
        return waiting

    def _should_invoke(self, time: float) -> bool:
        if self._last_call_time is None:
            return True
        since_call = time - self._last_call_time
        return (
            since_call >= self._wait
            or since_call < 0
            or (self._maxing and time - self._last_invoke_time >= self._max_wait)
        )

    def _trailing_edge(self, time: float) -> R | None:
        self._timer_set = False
        self._timer_handle = None
        if self._trailing and self._last_args is not None:
            return self._invoke(time)
        self._last_args = None
        return self._result

    def _timer_expired(self) -> None:
        time = self._scheduler.now()
        if self._should_invoke(time):
            self._trailing_edge(time)
        else:
            self._start_timer(self._remaining_wait(time))

    def __call__(self, *args: Any, **kwargs: Any) -> R | None:
        """Schedule an invocation and return the most recent result."""
        time = self._scheduler.now()
        is_invoking = self._should_invoke(time)
        self._last_args = (args, kwargs)
        self._last_call_time = time
        if is_invoking:
            if not self._timer_set:
                return self._leading_edge(time)
            if self._maxing:
                self._scheduler.clear_timeout(self._timer_handle)
                self._start_timer(self._wait)
                return self._invoke(time)
        if not self._timer_set:
            self._start_timer(self._wait)
        return self._result

    def cancel(self) -> None:
        """Drop any pending invocation and reset all state."""
        if self._timer_set:
            self._scheduler.clear_timeout(self._timer_handle)
        self._last_invoke_time = 0
        self._last_args = None
        self._last_call_time = None
        self._timer_set = False
        self._timer_handle = None

    def flush(self) -> R | None:
        """Run a pending trailing invocation now and return the latest result."""
        if not self._timer_set:
            return self._result
        self._scheduler.clear_timeout(self._timer_handle)
        return self._trailing_edge(self._scheduler.now())

    def pending(self) -> bool:
        """Return whether a timer is currently waiting."""
        return self._timer_set


def debounce(
    fn: Callable[..., R],
    wait_ms: float,
    *,
    leading: bool = False,
    trailing: bool = True,
    max_wait_ms: float | None = None,
    scheduler: Scheduler | None = None,
) -> Debounced[R]:
    """Delay calls to ``fn`` until ``wait_ms`` milliseconds after the last call.

    Only the arguments (positional and keyword) of the last call are used.
    With the default scheduler the returned callable must be called while an
    asyncio event loop is running. ``fn`` runs synchronously; a returned
    coroutine is returned as is and not awaited.

    Raises:
        TypeError: ``fn`` is not callable, ``wait_ms`` or ``max_wait_ms`` is
            not a number (``bool`` is rejected), ``leading`` or ``trailing`` is
            not a ``bool``, or ``scheduler`` lacks a method.
        ValueError: ``wait_ms`` or ``max_wait_ms`` is negative, NaN, infinite
            or too large for a float.
        RuntimeError: (when calling) the default scheduler is used and no
            asyncio loop is running.
    """
    _check_callable(fn)
    wait = _check_duration("wait_ms", wait_ms)
    lead = _check_bool("leading", leading)
    trail = _check_bool("trailing", trailing)
    max_wait = None if max_wait_ms is None else _check_duration("max_wait_ms", max_wait_ms)
    return Debounced(fn, wait, lead, trail, max_wait, _check_scheduler(scheduler))


def throttle(
    fn: Callable[..., R],
    wait_ms: float,
    *,
    leading: bool = True,
    trailing: bool = True,
    scheduler: Scheduler | None = None,
) -> Debounced[R]:
    """Call ``fn`` at most once per ``wait_ms`` milliseconds.

    Equivalent to :func:`debounce` with ``max_wait_ms=wait_ms`` and
    ``leading`` and ``trailing`` both true by default.

    Raises:
        TypeError: ``fn`` is not callable, ``wait_ms`` is not a number
            (``bool`` is rejected), ``leading`` or ``trailing`` is not a
            ``bool``, or ``scheduler`` lacks a method.
        ValueError: ``wait_ms`` is negative, NaN, infinite or too large for a float.
        RuntimeError: (when calling) the default scheduler is used and no
            asyncio loop is running.
    """
    _check_callable(fn)
    wait = _check_duration("wait_ms", wait_ms)
    lead = _check_bool("leading", leading)
    trail = _check_bool("trailing", trailing)
    return Debounced(fn, wait, lead, trail, wait, _check_scheduler(scheduler))
