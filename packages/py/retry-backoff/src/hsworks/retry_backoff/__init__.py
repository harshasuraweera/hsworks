"""Retry functions with exponential backoff and jitter."""

from __future__ import annotations

import asyncio
import inspect
import math
import random as _random
import time
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from typing import Any, TypeVar

__all__ = ["RetryInfo", "compute_delay", "retry", "retry_sync"]

T = TypeVar("T")

_MAX_SAFE = 2**53 - 1
_MAX_DIRECT_STEPS = 1024
_JITTERS = ("none", "full", "equal")


@dataclass(frozen=True)
class RetryInfo:
    """Information passed to ``on_retry`` before each sleep."""

    error: BaseException
    attempt: int
    delay: int


@dataclass(frozen=True)
class _Delay:
    initial_delay: float
    factor: float
    max_delay: float
    jitter: str
    random: Callable[[], float]


def _to_float(name: str, value: object, minimum: float) -> float:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise TypeError(f"{name} must be a number")
    try:
        number = float(value)
    except OverflowError:
        raise ValueError(f"{name} must be a finite number >= {minimum:g}") from None
    if not math.isfinite(number) or number < minimum:
        raise ValueError(f"{name} must be a finite number >= {minimum:g}")
    return number


def _check_callable(name: str, value: Any) -> None:
    if value is not None and not callable(value):
        raise TypeError(f"{name} must be callable or None")


def _resolve_delay(
    initial_delay: Any, factor: Any, max_delay: Any, jitter: Any, random: Any
) -> _Delay:
    initial = _to_float("initial_delay", initial_delay, 0)
    fac = _to_float("factor", factor, 1)
    maximum = _to_float("max_delay", max_delay, 0)
    if not isinstance(jitter, str):
        raise TypeError("jitter must be a string")
    if jitter not in _JITTERS:
        raise ValueError("jitter must be 'none', 'full' or 'equal'")
    _check_callable("random", random)
    return _Delay(initial, fac, maximum, jitter, random if random is not None else _random.random)


def _resolve_retries(retries: object) -> int:
    if isinstance(retries, bool) or not isinstance(retries, (int, float)):
        raise TypeError("retries must be an integer")
    if isinstance(retries, float):
        if not math.isfinite(retries) or not retries.is_integer():
            raise ValueError("retries must be an integer from 0 to 2**53 - 1")
        retries = int(retries)
    if retries < 0 or retries > _MAX_SAFE:
        raise ValueError("retries must be an integer from 0 to 2**53 - 1")
    return int(retries)


def _delay_for(failed_attempt: int, c: _Delay) -> int:
    base = min(c.initial_delay, c.max_delay)
    steps = failed_attempt - 1
    if c.factor > 1 and 0 < base < c.max_delay:
        direct = min(steps, _MAX_DIRECT_STEPS)
        i = 0
        while i < direct and base < c.max_delay:
            base = min(base * c.factor, c.max_delay)
            i += 1
        if base < c.max_delay and steps > direct:
            try:
                grown = base * (c.factor ** (steps - direct))
            except OverflowError:
                grown = math.inf
            base = min(grown, c.max_delay)
    if c.jitter == "none":
        return math.floor(base)
    r = c.random()
    if isinstance(r, bool) or not isinstance(r, (int, float)):
        raise TypeError("random() must return a number")
    if not 0 <= r < 1:
        raise ValueError("random() must return a number in [0, 1)")
    value = r * base if c.jitter == "full" else base / 2 + r * (base / 2)
    return math.floor(value)


def compute_delay(
    failed_attempt: int,
    *,
    initial_delay: float = 100,
    factor: float = 2,
    max_delay: float = 30000,
    jitter: str = "full",
    random: Callable[[], float] | None = None,
) -> int:
    """Compute the delay in milliseconds to wait after a failed attempt.

    Args:
        failed_attempt: The attempt that failed, an integer from 1 to ``2**53 - 1``.
        initial_delay: Delay before the first retry in milliseconds (>= 0).
        factor: Multiplier applied per attempt (>= 1).
        max_delay: Upper bound for any delay in milliseconds (>= 0).
        jitter: ``"none"``, ``"full"`` or ``"equal"``.
        random: Callable returning a number in [0, 1). Defaults to ``random.random``.

    Returns:
        An integer number of milliseconds.

    Raises:
        TypeError: If an argument has the wrong type (``bool`` is rejected for numbers).
        ValueError: If a value is out of range, ``jitter`` is unknown, or ``random()``
            returns a number outside [0, 1).
    """
    if isinstance(failed_attempt, bool) or not isinstance(failed_attempt, int):
        raise TypeError("failed_attempt must be an integer")
    if failed_attempt < 1 or failed_attempt > _MAX_SAFE:
        raise ValueError("failed_attempt must be an integer from 1 to 2**53 - 1")
    config = _resolve_delay(initial_delay, factor, max_delay, jitter, random)
    return _delay_for(failed_attempt, config)


async def _maybe_await(value: Any) -> Any:
    if inspect.isawaitable(value):
        return await value
    return value


async def _default_sleep(ms: float) -> None:
    await asyncio.sleep(ms / 1000)


def _default_sleep_sync(ms: float) -> None:
    time.sleep(ms / 1000)


async def retry(
    fn: Callable[[int], T | Awaitable[T]],
    *,
    retries: int = 3,
    initial_delay: float = 100,
    factor: float = 2,
    max_delay: float = 30000,
    jitter: str = "full",
    should_retry: Callable[[BaseException, int], Any] | None = None,
    on_retry: Callable[[RetryInfo], Any] | None = None,
    sleep: Callable[[float], Awaitable[None]] | None = None,
    random: Callable[[], float] | None = None,
) -> T:
    """Call ``fn`` until it succeeds, retrying failures with exponential backoff.

    Args:
        fn: Called with the attempt number (starting at 1). May be sync or async.
        retries: Retries after the first call (up to ``retries + 1`` calls).
        initial_delay: Delay before the first retry in milliseconds.
        factor: Multiplier applied per attempt (>= 1).
        max_delay: Upper bound for any delay in milliseconds.
        jitter: ``"none"``, ``"full"`` or ``"equal"``.
        should_retry: ``(error, attempt)`` returning truthy to retry; sync or async.
        on_retry: Called with a ``RetryInfo`` before each sleep; sync or async.
        sleep: Async callable receiving milliseconds. Defaults to ``asyncio.sleep``.
        random: Callable returning a number in [0, 1). Defaults to ``random.random``.

    Returns:
        The value ``fn`` returned (awaited if awaitable) on the first success.

    Raises:
        TypeError: If ``fn`` is not callable or an option has the wrong type.
        ValueError: If an option is out of range or ``random()`` is outside [0, 1).
        Exception: The last error, unchanged, when all attempts fail or
            ``should_retry`` is falsy; errors from hooks propagate.
        asyncio.CancelledError: On task cancellation. It is never retried, and
            ``BaseException`` subclasses other than ``Exception`` propagate unchanged.
    """
    if not callable(fn):
        raise TypeError("fn must be callable")
    max_retries = _resolve_retries(retries)
    config = _resolve_delay(initial_delay, factor, max_delay, jitter, random)
    _check_callable("should_retry", should_retry)
    _check_callable("on_retry", on_retry)
    _check_callable("sleep", sleep)
    do_sleep = sleep if sleep is not None else _default_sleep

    attempt = 1
    while True:
        try:
            result: T = await _maybe_await(fn(attempt))
            return result
        except Exception as exc:
            error = exc
        if attempt > max_retries:
            raise error
        if should_retry is not None and not await _maybe_await(should_retry(error, attempt)):
            raise error
        delay = _delay_for(attempt, config)
        if on_retry is not None:
            await _maybe_await(on_retry(RetryInfo(error, attempt, delay)))
        await do_sleep(delay)
        attempt += 1


def retry_sync(
    fn: Callable[[int], T],
    *,
    retries: int = 3,
    initial_delay: float = 100,
    factor: float = 2,
    max_delay: float = 30000,
    jitter: str = "full",
    should_retry: Callable[[BaseException, int], Any] | None = None,
    on_retry: Callable[[RetryInfo], Any] | None = None,
    sleep: Callable[[float], None] | None = None,
    random: Callable[[], float] | None = None,
) -> T:
    """Synchronous variant of :func:`retry` with a blocking sleep and no cancellation.

    Args:
        fn: Called with the attempt number (starting at 1).
        retries: Retries after the first call (up to ``retries + 1`` calls).
        initial_delay: Delay before the first retry in milliseconds.
        factor: Multiplier applied per attempt (>= 1).
        max_delay: Upper bound for any delay in milliseconds.
        jitter: ``"none"``, ``"full"`` or ``"equal"``.
        should_retry: Sync ``(error, attempt)`` returning truthy to retry.
        on_retry: Sync callable receiving a ``RetryInfo`` before each sleep.
        sleep: Blocking callable receiving milliseconds. Defaults to ``time.sleep``.
        random: Callable returning a number in [0, 1). Defaults to ``random.random``.

    Returns:
        The value ``fn`` returned on the first success.

    Raises:
        TypeError: If ``fn`` is not callable or an option has the wrong type.
        ValueError: If an option is out of range or ``random()`` is outside [0, 1).
        Exception: The last error, unchanged, when all attempts fail or
            ``should_retry`` is falsy; errors from hooks propagate.
    """
    if not callable(fn):
        raise TypeError("fn must be callable")
    max_retries = _resolve_retries(retries)
    config = _resolve_delay(initial_delay, factor, max_delay, jitter, random)
    _check_callable("should_retry", should_retry)
    _check_callable("on_retry", on_retry)
    _check_callable("sleep", sleep)
    do_sleep = sleep if sleep is not None else _default_sleep_sync

    attempt = 1
    while True:
        try:
            return fn(attempt)
        except Exception as exc:
            error = exc
        if attempt > max_retries:
            raise error
        if should_retry is not None and not should_retry(error, attempt):
            raise error
        delay = _delay_for(attempt, config)
        if on_retry is not None:
            on_retry(RetryInfo(error, attempt, delay))
        do_sleep(delay)
        attempt += 1
