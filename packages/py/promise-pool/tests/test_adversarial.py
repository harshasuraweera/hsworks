"""Adversarial inputs. Same scenarios as packages/js/promise-pool/test/adversarial.test.ts."""

from __future__ import annotations

import asyncio
import time
from typing import Any

import pytest
from hsworks.promise_pool import Settled, promise_pool, promise_pool_settled

BIG = 100_000
GENEROUS_SECONDS = 120.0


def test_big_mixed_sync_and_async_linear_time() -> None:
    async def w(x: int, i: int) -> int:
        return x

    def mixed(x: int, i: int) -> Any:
        return x if x % 2 == 0 else w(x, i)

    start = time.monotonic()
    out = asyncio.run(promise_pool(range(BIG), mixed, concurrency=7))
    assert len(out) == BIG
    assert out[BIG - 1] == BIG - 1
    assert time.monotonic() - start < GENEROUS_SECONDS


def test_big_failures_settled() -> None:
    def w(x: int, i: int) -> int:
        raise ValueError(x)

    start = time.monotonic()
    out = asyncio.run(promise_pool_settled(range(BIG), w, concurrency=3))
    assert len(out) == BIG
    last = out[BIG - 1]
    assert last.status == "rejected" and isinstance(last.reason, ValueError)
    assert last.reason.args == (BIG - 1,)
    assert time.monotonic() - start < GENEROUS_SECONDS


def test_infinite_concurrency_100000() -> None:
    import math

    async def w(x: int, i: int) -> int:
        return x

    out = asyncio.run(promise_pool(range(100_000), w, concurrency=math.inf))
    assert out[99_999] == 99_999


def test_hostile_keys_are_plain_data() -> None:
    items = ["__proto__", "constructor", "prototype", {"__proto__": {"polluted": True}}]
    assert asyncio.run(promise_pool(items, lambda x, i: x)) == items


def test_safe_integer_boundary() -> None:
    assert asyncio.run(promise_pool([1], lambda x, i: x, concurrency=2**53 - 1)) == [1]
    with pytest.raises(ValueError):
        asyncio.run(promise_pool([1], lambda x, i: x, concurrency=2**53))
    with pytest.raises(ValueError):
        asyncio.run(promise_pool([1], lambda x, i: x, concurrency=10**400))
    with pytest.raises(ValueError):
        asyncio.run(promise_pool([1], lambda x, i: x, concurrency=1e308))


def test_parity_constants() -> None:
    async def w(i: int, index: int) -> int:
        for _ in range(i % 5):
            await asyncio.sleep(0)
        return (i * 7919) % 1013

    out = asyncio.run(promise_pool(range(50), w, concurrency=6))
    assert out[:8] == [0, 828, 643, 458, 273, 88, 916, 731]
    assert sum(out) == 25612

    def s(i: int, index: int) -> int:
        if i % 3 == 0:
            raise ValueError(f"bad {i}")
        return i * i

    settled = asyncio.run(promise_pool_settled([1, 2, 3, 4, 5, 6], s, concurrency=2))
    flat = [x.value if x.status == "fulfilled" else str(x.reason) for x in settled]
    assert flat == [1, 4, "bad 3", 16, 25, "bad 6"]
    assert all(isinstance(x, Settled) for x in settled)
