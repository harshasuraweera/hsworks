# Spec: specs/rate-limit.md. Same vectors as packages/js/rate-limit/test/index.test.ts.
from __future__ import annotations

import asyncio
import time
from collections.abc import Awaitable
from typing import Any, Callable, TypeVar

import pytest
from hsworks.rate_limit import RateLimitResult, SlidingWindow, TokenBucket

T = TypeVar("T")


def run(coro: Awaitable[T]) -> T:
    return asyncio.run(coro)  # type: ignore[arg-type]


class Fake:
    def __init__(self, start: float = 0) -> None:
        self.t: float = start
        self.sleeps: list[float] = []

    def now(self) -> float:
        return self.t

    async def sleep(self, ms: float) -> None:
        self.sleeps.append(ms)
        self.t += ms


def ok(remaining: int) -> RateLimitResult:
    return RateLimitResult(True, remaining, 0)


def no(remaining: int, retry: int) -> RateLimitResult:
    return RateLimitResult(False, remaining, retry)


def test_bucket_vectors() -> None:
    c = Fake()
    b = TokenBucket(5, 1, now=c.now)
    for remaining in (4, 3, 2, 1, 0):
        assert b.try_consume() == ok(remaining)
    assert b.try_consume() == no(0, 1000)
    c.t = 500
    assert b.try_consume() == no(0, 500)
    c.t = 1000
    assert b.try_consume() == ok(0)
    c.t = 100000
    assert b.try_consume() == ok(4)


def test_bucket_initial_zero() -> None:
    c = Fake()
    b = TokenBucket(10, 2, initial=0, now=c.now)
    c.t = 250
    assert b.try_consume() == no(0, 250)
    c.t = 500
    assert b.try_consume() == ok(0)


def test_bucket_rejects_n_above_capacity() -> None:
    b = TokenBucket(3, 1, now=Fake().now)
    with pytest.raises(ValueError):
        b.try_consume(4)
    assert b.try_consume(3) == ok(0)


def test_bucket_acquire_sleeps() -> None:
    c = Fake()
    b = TokenBucket(1, 1, initial=0, now=c.now, sleep=c.sleep)
    assert run(b.acquire()) == ok(0)
    assert c.sleeps == [1000]


def test_bucket_concurrent_acquire_in_order() -> None:
    c = Fake()
    b = TokenBucket(1, 1, initial=0, now=c.now, sleep=c.sleep)
    order: list[int] = []

    async def go(i: int) -> RateLimitResult:
        r = await b.acquire()
        order.append(i)
        return r

    async def main() -> list[RateLimitResult]:
        return list(await asyncio.gather(go(1), go(2)))

    assert run(main()) == [ok(0), ok(0)]
    assert c.sleeps == [1000, 1000]
    assert order == [1, 2]


def test_window_vectors() -> None:
    c = Fake()
    w = SlidingWindow(3, 1000, now=c.now)
    for t, remaining in ((0, 2), (100, 1), (200, 0)):
        c.t = t
        assert w.try_consume() == ok(remaining)
    c.t = 300
    assert w.try_consume() == no(0, 700)
    c.t = 1000
    assert w.try_consume() == ok(0)
    c.t = 1050
    assert w.try_consume() == no(0, 50)
    c.t = 1100
    assert w.try_consume() == ok(0)


def test_window_multiple_units() -> None:
    c = Fake()
    w = SlidingWindow(3, 1000, now=c.now)
    assert w.try_consume(2) == ok(1)
    c.t = 10
    assert w.try_consume(2) == no(1, 990)
    with pytest.raises(ValueError):
        w.try_consume(4)


def test_window_acquire() -> None:
    c = Fake()
    w = SlidingWindow(1, 1000, now=c.now, sleep=c.sleep)
    assert run(w.acquire()) == ok(0)
    assert run(w.acquire()) == ok(0)
    assert c.sleeps == [1000]


def test_clock_backwards() -> None:
    c = Fake()
    b = TokenBucket(5, 1, initial=0, now=c.now)
    c.t = 500
    assert b.try_consume() == no(0, 500)
    c.t = 400
    assert b.try_consume() == no(0, 500)
    w = SlidingWindow(1, 1000, now=c.now)
    c.t = 500
    assert w.try_consume() == ok(0)
    c.t = 400
    assert w.try_consume() == no(0, 1000)


def test_shared_clock() -> None:
    c = Fake()
    a = TokenBucket(1, 1, now=c.now)
    b = TokenBucket(1, 1, now=c.now)
    assert a.try_consume().allowed and b.try_consume().allowed
    assert not a.try_consume().allowed
    c.t = 1000
    assert a.try_consume().allowed and b.try_consume().allowed


def test_bad_clock_values() -> None:
    with pytest.raises(TypeError):
        TokenBucket(1, 1, now=lambda: "x")  # type: ignore[arg-type,return-value]
    with pytest.raises(ValueError):
        TokenBucket(1, 1, now=lambda: float("nan"))
    t = [0.0]
    w = SlidingWindow(1, 10, now=lambda: t[0])
    t[0] = float("inf")
    with pytest.raises(ValueError):
        w.try_consume()


def test_default_clock(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(time, "monotonic", lambda: 5.0)
    b = TokenBucket(2, 1)
    assert b.try_consume() == ok(1)


def test_bucket_reset_and_initial() -> None:
    c = Fake()
    b = TokenBucket(1, 1, now=c.now)
    assert b.try_consume() == ok(0)
    assert b.try_consume() == no(0, 1000)
    b.reset()
    assert b.try_consume() == ok(0)
    half = TokenBucket(4, 1, initial=2.5, now=c.now)
    assert half.try_consume() == ok(1)
    assert half.try_consume(2) == no(1, 500)
    c.t = 100
    half.reset()
    assert half.try_consume(2) == ok(0)


def test_retry_beyond_timer_limit_and_clamp() -> None:
    c = Fake()
    slow = TokenBucket(1, 1e-6, initial=0, now=c.now)
    assert slow.try_consume().retry_after_ms == 10**9
    glacial = TokenBucket(1, 5e-324, initial=0, now=c.now)
    assert glacial.try_consume() == no(0, 2**53 - 1)


def test_enormous_refill_and_underflow() -> None:
    c = Fake()
    b = TokenBucket(3, 1e308, now=c.now)
    b.try_consume(3)
    c.t = 1e300
    assert b.try_consume() == ok(2)
    u = TokenBucket(1, 1e308, initial=0, now=Fake().now)
    assert u.try_consume().retry_after_ms == 1


def test_window_reset() -> None:
    w = SlidingWindow(2, 1000, now=Fake().now)
    w.try_consume(2)
    assert not w.try_consume().allowed
    w.reset()
    assert w.try_consume() == ok(1)


def test_million_entry_window() -> None:
    c = Fake()
    w = SlidingWindow(1_000_000, 1000, now=c.now)
    assert w.try_consume(1_000_000) == ok(0)
    assert w.try_consume() == no(0, 1000)
    c.t = 1000
    assert w.try_consume(600_000) == ok(400_000)
    c.t = 1500
    assert w.try_consume(400_000) == ok(0)
    c.t = 1999
    assert w.try_consume(600_000) == no(0, 1)
    c.t = 2000
    assert w.try_consume(600_000) == ok(0)
    c.t = 2500
    assert w.try_consume(1_000_000) == no(400_000, 500)


def test_compaction_keeps_counts_exact() -> None:
    c = Fake()
    w = SlidingWindow(10000, 10, now=c.now)
    for i in range(30000):
        c.t = i
        r = w.try_consume()
        assert r.allowed
        assert r.remaining == 10000 - min(i + 1, 10)


def test_abort_queued_while_others_complete() -> None:
    async def main() -> None:
        c = Fake()
        gate = asyncio.Event()
        calls = [0]

        async def sleep(ms: float) -> None:
            c.sleeps.append(ms)
            calls[0] += 1
            if calls[0] == 1:
                await gate.wait()
            c.t += ms

        b = TokenBucket(1, 1, initial=0, now=c.now, sleep=sleep)
        order: list[str] = []

        async def go(name: str) -> RateLimitResult:
            r = await b.acquire()
            order.append(name)
            return r

        t1 = asyncio.ensure_future(go("a1"))
        t2 = asyncio.ensure_future(go("a2"))
        t3 = asyncio.ensure_future(go("a3"))
        await asyncio.sleep(0.01)
        t2.cancel()
        await asyncio.sleep(0.01)
        gate.set()
        assert await t1 == ok(0)
        assert await t3 == ok(0)
        with pytest.raises(asyncio.CancelledError):
            await t2
        assert order == ["a1", "a3"]
        assert c.sleeps == [1000, 1000]

    run(main())


def test_cancel_head_releases_lock_and_consumes_nothing() -> None:
    async def main() -> None:
        c = Fake()
        started = asyncio.Event()
        calls = [0]

        async def sleep(ms: float) -> None:
            calls[0] += 1
            if calls[0] == 1:
                started.set()
                await asyncio.sleep(3600)
            c.t += ms

        b = TokenBucket(1, 1, initial=0, now=c.now, sleep=sleep)
        head = asyncio.ensure_future(b.acquire())
        await started.wait()
        head.cancel()
        with pytest.raises(asyncio.CancelledError):
            await head
        assert await asyncio.wait_for(b.acquire(), 5) == ok(0)

    run(main())


def test_grant_stands_after_task_finishes() -> None:
    async def main() -> None:
        b = TokenBucket(2, 1, now=Fake().now)
        task = asyncio.ensure_future(b.acquire())
        result = await task
        task.cancel()
        assert result == ok(1)
        assert b.try_consume() == ok(0)

    run(main())


def test_failing_sleep_releases_queue() -> None:
    async def main() -> None:
        c = Fake()
        state = [True]

        async def sleep(ms: float) -> None:
            if state[0]:
                state[0] = False
                raise RuntimeError("boom")
            c.t += ms

        b = TokenBucket(1, 1, initial=0, now=c.now, sleep=sleep)
        first = asyncio.ensure_future(b.acquire())
        second = asyncio.ensure_future(b.acquire())
        with pytest.raises(RuntimeError):
            await first
        assert await second == ok(0)

    run(main())


def test_lock_follows_event_loop() -> None:
    c = Fake()
    b = TokenBucket(5, 1, now=c.now, sleep=c.sleep)
    assert run(b.acquire()).allowed
    assert run(b.acquire()).allowed


def test_default_sleep() -> None:
    async def main() -> None:
        fast = TokenBucket(1, 1000, initial=0)
        assert (await fast.acquire()).allowed
        slow = TokenBucket(1, 0.001, initial=0)
        task = asyncio.ensure_future(slow.acquire())
        await asyncio.sleep(0.02)
        task.cancel()
        with pytest.raises(asyncio.CancelledError):
            await task

    run(main())


def bad_args(
    factory: Callable[[Any], Any], good: Any, key: str, values: list[Any], exc: Any
) -> None:
    for v in values:
        with pytest.raises(exc):
            factory({**good, key: v})


def make_bucket(kw: Any) -> Any:
    return TokenBucket(**kw)


def test_bucket_type_errors() -> None:
    good: Any = {"capacity": 5, "refill_per_second": 1}
    bad_args(make_bucket, good, "capacity", ["5", True, None, 5 + 0j], TypeError)
    bad_args(make_bucket, good, "refill_per_second", ["1", None, False], TypeError)
    bad_args(make_bucket, good, "initial", ["1", True], TypeError)
    bad_args(make_bucket, good, "now", [5, "x"], TypeError)
    bad_args(make_bucket, good, "sleep", [5, "x"], TypeError)


def test_bucket_value_errors() -> None:
    good: Any = {"capacity": 5, "refill_per_second": 1}
    nan, inf = float("nan"), float("inf")
    bad_args(make_bucket, good, "capacity", [0, -1, 1.5, nan, inf, 2**53, 10**400], ValueError)
    bad_args(make_bucket, good, "refill_per_second", [0, -1, nan, inf, 10**400], ValueError)
    bad_args(make_bucket, good, "initial", [-1, 5.5, nan, inf], ValueError)


def test_window_errors() -> None:
    nan, inf = float("nan"), float("inf")
    for limit in ("1", None, True):
        with pytest.raises(TypeError):
            SlidingWindow(limit, 1)  # type: ignore[arg-type]
    for window in ("1", None):
        with pytest.raises(TypeError):
            SlidingWindow(1, window)  # type: ignore[arg-type]
    with pytest.raises(TypeError):
        SlidingWindow(1, 1, sleep=1)  # type: ignore[arg-type]
    with pytest.raises(TypeError):
        SlidingWindow(1, 1, now=1)  # type: ignore[arg-type]
    for limit_value in (0, 1.5, 1_000_001, nan):
        with pytest.raises(ValueError):
            SlidingWindow(limit_value, 1)  # type: ignore[arg-type]
    for window_value in (0, -5, nan, inf):
        with pytest.raises(ValueError):
            SlidingWindow(1, window_value)


def test_n_validation() -> None:
    nan, inf = float("nan"), float("inf")
    b = TokenBucket(5, 1, now=Fake().now)
    w = SlidingWindow(5, 100, now=Fake().now)
    for lim in (b, w):
        for n in (0, -1, 1.5, 6, nan, inf, 2**53, 10**400):
            with pytest.raises(ValueError):
                lim.try_consume(n)  # type: ignore[arg-type]
            with pytest.raises(ValueError):
                run(lim.acquire(n))  # type: ignore[arg-type]
        for bad in ("1", None, True, {}):
            with pytest.raises(TypeError):
                lim.try_consume(bad)  # type: ignore[arg-type]
            with pytest.raises(TypeError):
                run(lim.acquire(bad))  # type: ignore[arg-type]
    assert b.try_consume(2.0) == ok(3)


def test_readme_example() -> None:
    async def main() -> None:
        bucket = TokenBucket(capacity=5, refill_per_second=1)
        assert bucket.try_consume() == RateLimitResult(allowed=True, remaining=4, retry_after_ms=0)
        assert (await bucket.acquire()).allowed
        win = SlidingWindow(limit=100, window_ms=60_000)
        assert win.try_consume(2) == RateLimitResult(True, 98, 0)
        c = Fake()
        timed = TokenBucket(2, 1, now=c.now)
        timed.try_consume(2)
        assert timed.try_consume() == RateLimitResult(False, 0, 1000)
        waited = SlidingWindow(1, 50, now=c.now, sleep=c.sleep)
        waited.try_consume()
        assert (await waited.acquire()).allowed
        assert c.sleeps == [50]

    run(main())
