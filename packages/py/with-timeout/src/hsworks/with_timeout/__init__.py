"""Wrap async operations with a timeout and cancellation."""

from __future__ import annotations

import asyncio
import inspect
import math
import re
from collections.abc import Awaitable
from decimal import Decimal
from typing import Any, Callable, Protocol, TypeVar

__all__ = ["OperationTimeoutError", "Scheduler", "with_timeout"]

T = TypeVar("T")

_MAX_SAFE_INTEGER = 2**53 - 1


class Scheduler(Protocol):
    """A pluggable timer. The default uses ``loop.call_later``."""

    def set_timeout(self, callback: Callable[[], None], ms: float) -> object:
        """Call ``callback`` after ``ms`` milliseconds and return a handle."""
        ...

    def clear_timeout(self, handle: object) -> None:
        """Cancel the timer behind ``handle``."""
        ...


def _format_ms(ms: float) -> str:
    if isinstance(ms, int) or float(ms).is_integer():
        return str(int(ms))
    # Match JavaScript's Number-to-string form: plain decimals down to 1e-6.
    digits = repr(float(ms))
    decimal = Decimal(digits)
    if decimal.adjusted() >= -6:
        return format(decimal, "f")
    return re.sub(r"e([+-])0*(\d)", r"e\1\2", digits)


class OperationTimeoutError(TimeoutError):
    """Raised when the timer wins the race. ``ms`` holds the timeout."""

    ms: float

    def __init__(self, ms: float, message: str | None = None) -> None:
        text = message if message is not None else f"Operation timed out after {_format_ms(ms)}ms"
        super().__init__(text)
        self.ms = ms


class _LoopScheduler:
    def __init__(self, loop: asyncio.AbstractEventLoop) -> None:
        self._loop = loop

    def set_timeout(self, callback: Callable[[], None], ms: float) -> object:
        return self._loop.call_later(ms / 1000, callback)

    def clear_timeout(self, handle: object) -> None:
        if isinstance(handle, asyncio.TimerHandle):
            handle.cancel()


def _validate(operation: object, ms: object, message: object, scheduler: object) -> None:
    if not callable(operation) and not inspect.isawaitable(operation):
        raise TypeError("operation must be an awaitable or a callable returning one")
    if isinstance(ms, bool) or not isinstance(ms, (int, float)):
        raise TypeError("ms must be a number")
    if ms != ms or ms < 0:  # NaN is the only value not equal to itself
        raise ValueError("ms must be a non-negative number")
    if isinstance(ms, int) and ms > _MAX_SAFE_INTEGER:
        raise ValueError("integer ms must not exceed 2**53 - 1")
    if message is not None and not isinstance(message, str):
        raise TypeError("message must be a string")
    if scheduler is not None and not (
        callable(getattr(scheduler, "set_timeout", None))
        and callable(getattr(scheduler, "clear_timeout", None))
    ):
        raise TypeError("scheduler must have set_timeout and clear_timeout methods")


async def _stop(task: asyncio.Future[Any]) -> None:
    task.cancel()
    await asyncio.wait({task})
    if not task.cancelled():
        task.exception()  # mark as retrieved so asyncio does not log it


async def with_timeout(
    operation: Awaitable[T] | Callable[[], Awaitable[T]],
    ms: float,
    *,
    message: str | None = None,
    scheduler: Scheduler | None = None,
) -> T:
    """Race ``operation`` against a timer, cancelling it on timeout.

    ``operation`` is an awaitable or a callable returning one (called with no arguments). It is
    wrapped in a task, which is cancelled when the timer wins. ``ms`` is from 0 up to ``math.inf``
    (no timer is created). Errors from the operation propagate unchanged. If the task running
    ``with_timeout`` is cancelled, the inner task is cancelled too.

    Raises:
        TypeError: invalid ``operation``, non-numeric or ``bool`` ``ms``, non-string ``message``,
            or a ``scheduler`` missing methods.
        ValueError: ``ms`` is negative, ``NaN`` or an int above ``2**53 - 1``.
        OperationTimeoutError: the timer won (a ``TimeoutError`` subclass).
    """
    _validate(operation, ms, message, scheduler)
    loop = asyncio.get_running_loop()
    sched: Scheduler = scheduler if scheduler is not None else _LoopScheduler(loop)
    awaitable = operation() if callable(operation) else operation
    task: asyncio.Future[T] = asyncio.ensure_future(awaitable)
    fired: asyncio.Future[Any] = loop.create_future()

    def on_fire() -> None:
        if not task.done() and not fired.done():
            fired.set_result(None)

    handle: object = None
    armed = False
    try:
        if ms != math.inf:
            handle = sched.set_timeout(on_fire, ms)
            armed = True
        await asyncio.wait({task, fired}, return_when=asyncio.FIRST_COMPLETED)
    except BaseException:
        if armed:
            sched.clear_timeout(handle)
        await _stop(task)
        raise
    if fired.done():
        await _stop(task)
        raise OperationTimeoutError(ms, message) from None
    if armed:
        sched.clear_timeout(handle)
    return task.result()
