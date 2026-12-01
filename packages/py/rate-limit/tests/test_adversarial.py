# Adversarial checks. Time bounds are absolute and generous (well over 10x headroom).
from __future__ import annotations

import asyncio
import dataclasses
import time

import pytest
from hsworks.rate_limit import RateLimitResult, SlidingWindow, TokenBucket

# Same scenario and expected checksum as test/adversarial.test.ts.
PARITY_DIGEST = 951897681


def parity_digest() -> int:
    seed = 12345

    def rnd() -> int:
        nonlocal seed
        seed = (seed * 48271) % 2147483647
        return seed

    t = [0]
    bucket = TokenBucket(7, 2.5, initial=3, now=lambda: t[0])
    win = SlidingWindow(5, 1000.25, now=lambda: t[0])
    h = 7

    def fold(r: RateLimitResult) -> None:
        nonlocal h
        h = (h * 31 + (3 if r.allowed else 0) + r.remaining * 7 + r.retry_after_ms) % 1000000007

    for _ in range(4000):
        r = rnd()
        t[0] += (r % 400) - 50
        n = 1 + ((r // 256) % 4)
        op = (r // 65536) % 3
        if r % 97 == 0:
            bucket.reset()
            win.reset()
        if op != 1:
            fold(bucket.try_consume(n))
        if op != 0:
            fold(win.try_consume(n))
    return h


def test_many_calls_linear_time() -> None:
    t = [0.0]
    bucket = TokenBucket(1000, 500, now=lambda: t[0])
    win = SlidingWindow(1_000_000, 1000, now=lambda: t[0])
    start = time.monotonic()
    for i in range(300_000):
        t[0] += 0.5
        bucket.try_consume(1 + (i % 7))
        win.try_consume(1 + (i % 3))
    assert time.monotonic() - start < 60


def test_repeated_max_denied_calls() -> None:
    win = SlidingWindow(100_000, 1e9, now=lambda: 0)
    win.try_consume(100_000)
    start = time.monotonic()
    for _ in range(100_000):
        r = win.try_consume(100_000)
        assert not r.allowed and r.retry_after_ms == 10**9
    assert time.monotonic() - start < 60


def test_many_queued_acquirers_in_order() -> None:
    async def main() -> None:
        t = [0]

        async def sleep(ms: float) -> None:
            t[0] += int(ms)

        bucket = TokenBucket(1, 1, initial=0, now=lambda: t[0], sleep=sleep)
        order: list[int] = []

        async def go(i: int) -> None:
            await bucket.acquire()
            order.append(i)

        await asyncio.gather(*(go(i) for i in range(100_000)))
        assert order == list(range(100_000))

    start = time.monotonic()
    asyncio.run(main())
    assert time.monotonic() - start < 120


def test_cancelling_many_queued_callers() -> None:
    async def main() -> None:
        t = [0]
        gate = asyncio.Event()

        async def sleep(ms: float) -> None:
            await gate.wait()
            t[0] += int(ms)

        bucket = TokenBucket(1, 1, initial=0, now=lambda: t[0], sleep=sleep)
        doomed = [asyncio.ensure_future(bucket.acquire()) for _ in range(20_000)]
        survivor = asyncio.ensure_future(bucket.acquire())
        await asyncio.sleep(0.01)
        for task in doomed:
            task.cancel()
        gate.set()
        results = await asyncio.gather(*doomed, return_exceptions=True)
        assert all(isinstance(r, asyncio.CancelledError) for r in results)
        assert (await asyncio.wait_for(survivor, 60)).allowed

    asyncio.run(main())


def test_safe_integer_parity() -> None:
    safe = 2**53 - 1
    bucket = TokenBucket(safe, 1, now=lambda: 0)
    assert bucket.try_consume(safe) == RateLimitResult(True, 0, 0)
    with pytest.raises(ValueError):
        bucket.try_consume(safe + 1)
    with pytest.raises(ValueError):
        TokenBucket(safe + 1, 1)
    with pytest.raises(ValueError):
        SlidingWindow(safe, 1)
    with pytest.raises(ValueError):
        bucket.try_consume(float(2**53))


def test_huge_retry_clamped_without_overflow_error() -> None:
    bucket = TokenBucket(2**53 - 1, 1e-300, initial=0, now=lambda: 0)
    r = bucket.try_consume(2**53 - 1)
    assert r.retry_after_ms == 2**53 - 1
    assert r.remaining == 0


def test_results_are_frozen() -> None:
    r = TokenBucket(1, 1, now=lambda: 0).try_consume()
    with pytest.raises(dataclasses.FrozenInstanceError):
        r.allowed = False  # type: ignore[misc]


def test_js_python_parity() -> None:
    assert parity_digest() == PARITY_DIGEST
