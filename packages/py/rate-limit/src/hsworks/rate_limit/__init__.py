"""Token bucket and sliding window rate limiters with injectable time and sleep."""

from __future__ import annotations

import asyncio
import math
import time
from collections.abc import Awaitable
from dataclasses import dataclass
from typing import Any, Callable

__all__ = ["RateLimitResult", "SlidingWindow", "TokenBucket"]

_MAX_LIMIT = 1_000_000
_MAX_SAFE = 2**53 - 1

NowFn = Callable[[], float]
SleepFn = Callable[[float], Awaitable[None]]


@dataclass(frozen=True)
class RateLimitResult:
    """Outcome of a consume attempt.

    Attributes:
        allowed: Whether the requested units were granted.
        remaining: Whole units still available after the attempt.
        retry_after_ms: Milliseconds to wait before the same request can
            succeed; 0 when allowed.
    """

    allowed: bool
    remaining: int
    retry_after_ms: int


def _number(value: object, name: str) -> float:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise TypeError(f"{name} must be a number")
    if isinstance(value, int) and abs(value) > _MAX_SAFE:
        raise ValueError(f"{name} must be within the safe integer range")
    return float(value)


def _integer(value: object, name: str) -> int:
    number = _number(value, name)
    if not math.isfinite(number) or not number.is_integer() or abs(number) > _MAX_SAFE:
        raise ValueError(f"{name} must be a safe integer")
    return int(number)


def _positive_integer(value: object, name: str) -> int:
    number = _integer(value, name)
    if number < 1:
        raise ValueError(f"{name} must be a positive safe integer")
    return number


def _positive_finite(value: object, name: str) -> float:
    number = _number(value, name)
    if not math.isfinite(number) or number <= 0:
        raise ValueError(f"{name} must be a positive finite number")
    return number


def _callable(value: Any, name: str) -> None:
    if value is not None and not callable(value):
        raise TypeError(f"{name} must be a function")


def _count(value: object, maximum: int, name: str) -> int:
    n = _integer(value, "n")
    if n < 1 or n > maximum:
        raise ValueError(f"n must be an integer from 1 to {name} ({maximum})")
    return n


def _retry(ms: float) -> int:
    # At least 1 for a denied call so a retry loop cannot spin; capped at a safe integer.
    if ms >= _MAX_SAFE:
        return _MAX_SAFE
    return max(math.ceil(ms), 1)


def _default_now() -> float:
    return time.monotonic() * 1000


async def _default_sleep(ms: float) -> None:
    await asyncio.sleep(ms / 1000)


class _Clock:
    """A monotonic view of a caller supplied clock: going backwards stands still."""

    def __init__(self, read: NowFn) -> None:
        self._read = read
        self._last = self._sample()

    def _sample(self) -> float:
        t = _number(self._read(), "now()")
        if not math.isfinite(t):
            raise ValueError("now() must return a finite number")
        return t

    def peek(self) -> float:
        return self._last

    def tick(self) -> float:
        t = self._sample()
        if t > self._last:
            self._last = t
        return self._last


class _Gate:
    """FIFO queue: only the caller holding the lock touches the limiter."""

    def __init__(self) -> None:
        self._lock: asyncio.Lock | None = None
        self._loop: asyncio.AbstractEventLoop | None = None

    def _get_lock(self) -> asyncio.Lock:
        loop = asyncio.get_running_loop()
        if self._lock is None or self._loop is not loop:
            self._lock = asyncio.Lock()
            self._loop = loop
        return self._lock

    async def run(
        self,
        attempt: Callable[[], RateLimitResult],
        sleep: SleepFn,
    ) -> RateLimitResult:
        async with self._get_lock():
            while True:
                result = attempt()
                if result.allowed:
                    return result
                await sleep(result.retry_after_ms)


class TokenBucket:
    """Token bucket: holds up to ``capacity`` tokens, refilled at ``refill_per_second``.

    Args:
        capacity: Maximum tokens held; a positive safe integer.
        refill_per_second: Tokens added per second; a positive finite number.
        initial: Starting tokens in ``[0, capacity]``. Defaults to ``capacity``.
        now: Clock in milliseconds. Defaults to ``time.monotonic() * 1000``.
        sleep: Awaitable sleep in milliseconds. Defaults to ``asyncio.sleep(ms / 1000)``.

    Raises:
        TypeError: If an argument has the wrong type (``bool`` is rejected).
        ValueError: If ``capacity`` or ``refill_per_second`` is not positive, or
            ``initial`` is outside ``[0, capacity]``.
    """

    def __init__(
        self,
        capacity: int,
        refill_per_second: float,
        *,
        initial: float | None = None,
        now: NowFn | None = None,
        sleep: SleepFn | None = None,
    ) -> None:
        self._capacity = _positive_integer(capacity, "capacity")
        self._rate = _positive_finite(refill_per_second, "refill_per_second")
        if initial is None:
            self._initial = float(self._capacity)
        else:
            start = _number(initial, "initial")
            if not 0 <= start <= self._capacity:
                raise ValueError("initial must be a number from 0 to capacity")
            self._initial = start
        _callable(now, "now")
        _callable(sleep, "sleep")
        self._sleep: SleepFn = sleep if sleep is not None else _default_sleep
        self._clock = _Clock(now if now is not None else _default_now)
        self._gate = _Gate()
        self._tokens = self._initial
        self._last = self._clock.peek()

    def try_consume(self, n: int = 1) -> RateLimitResult:
        """Take ``n`` tokens if available, without waiting.

        Args:
            n: Whole tokens to take, from 1 to ``capacity``.

        Raises:
            TypeError: If ``n`` is not a number.
            ValueError: If ``n`` is not an integer from 1 to ``capacity``.
        """
        count = _count(n, self._capacity, "capacity")
        t = self._clock.tick()
        if t > self._last:
            self._tokens = min(
                float(self._capacity), self._tokens + (t - self._last) * self._rate / 1000
            )
            self._last = t
        if self._tokens >= count:
            self._tokens -= count
            return RateLimitResult(True, math.floor(self._tokens), 0)
        return RateLimitResult(
            False,
            math.floor(self._tokens),
            _retry((count - self._tokens) * 1000 / self._rate),
        )

    async def acquire(self, n: int = 1) -> RateLimitResult:
        """Wait, first come first served, until ``n`` tokens are taken.

        Cancelling the awaiting task raises ``asyncio.CancelledError``, leaves
        the queue and consumes nothing.

        Raises:
            TypeError: If ``n`` is not a number.
            ValueError: If ``n`` is not an integer from 1 to ``capacity``.
        """
        count = _count(n, self._capacity, "capacity")
        return await self._gate.run(lambda: self.try_consume(count), self._sleep)

    def reset(self) -> None:
        """Restore the initial token count and restart refill from the current time."""
        self._tokens = self._initial
        self._last = self._clock.tick()


class SlidingWindow:
    """Sliding window log: at most ``limit`` units in any span of ``window_ms``.

    Args:
        limit: Units allowed per window; a positive integer, at most 1,000,000.
        window_ms: Window length in milliseconds; a positive finite number.
        now: Clock in milliseconds. Defaults to ``time.monotonic() * 1000``.
        sleep: Awaitable sleep in milliseconds. Defaults to ``asyncio.sleep(ms / 1000)``.

    Raises:
        TypeError: If an argument has the wrong type (``bool`` is rejected).
        ValueError: If ``limit`` is not an integer from 1 to 1,000,000 or
            ``window_ms`` is not positive and finite.
    """

    def __init__(
        self,
        limit: int,
        window_ms: float,
        *,
        now: NowFn | None = None,
        sleep: SleepFn | None = None,
    ) -> None:
        self._limit = _positive_integer(limit, "limit")
        if self._limit > _MAX_LIMIT:
            raise ValueError(f"limit must be at most {_MAX_LIMIT}")
        self._window = _positive_finite(window_ms, "window_ms")
        _callable(now, "now")
        _callable(sleep, "sleep")
        self._sleep: SleepFn = sleep if sleep is not None else _default_sleep
        self._clock = _Clock(now if now is not None else _default_now)
        self._gate = _Gate()
        self._entries: list[float] = []
        self._head = 0

    def try_consume(self, n: int = 1) -> RateLimitResult:
        """Record ``n`` units if the window has room, without waiting.

        Args:
            n: Units to record, from 1 to ``limit``.

        Raises:
            TypeError: If ``n`` is not a number.
            ValueError: If ``n`` is not an integer from 1 to ``limit``.
        """
        count = _count(n, self._limit, "limit")
        t = self._clock.tick()
        cutoff = t - self._window
        entries = self._entries
        head = self._head
        size = len(entries)
        while head < size and entries[head] <= cutoff:
            head += 1
        if head >= 4096 and head * 2 >= size:
            del entries[:head]
            head = 0
        self._head = head
        used = len(entries) - head
        if used + count <= self._limit:
            entries.extend([t] * count)
            return RateLimitResult(True, self._limit - used - count, 0)
        k = used + count - self._limit
        expires = entries[head + k - 1] + self._window - t
        return RateLimitResult(False, self._limit - used, _retry(expires))

    async def acquire(self, n: int = 1) -> RateLimitResult:
        """Wait, first come first served, until ``n`` units are recorded.

        Cancelling the awaiting task raises ``asyncio.CancelledError``, leaves
        the queue and consumes nothing.

        Raises:
            TypeError: If ``n`` is not a number.
            ValueError: If ``n`` is not an integer from 1 to ``limit``.
        """
        count = _count(n, self._limit, "limit")
        return await self._gate.run(lambda: self.try_consume(count), self._sleep)

    def reset(self) -> None:
        """Clear every recorded unit."""
        self._entries = []
        self._head = 0
