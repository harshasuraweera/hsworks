from __future__ import annotations

import time
from typing import Any

import pytest
from hsworks.circuit_breaker import CircuitBreaker, CircuitOpenError


async def test_120k_sequential_calls_generous_time() -> None:
    start = time.monotonic()
    breaker = CircuitBreaker(lambda n: n, failure_threshold=3)
    total = 0
    for _ in range(120_000):
        total += await breaker.fire(1)
    assert total == 120_000
    assert time.monotonic() - start < 60


async def test_120k_rejections_while_open() -> None:
    start = time.monotonic()
    calls = 0

    def boom() -> None:
        nonlocal calls
        calls += 1
        raise RuntimeError("x")

    breaker = CircuitBreaker(boom, failure_threshold=1, reset_timeout_ms=1e9)
    with pytest.raises(RuntimeError):
        await breaker.fire()
    rejected = 0
    for _ in range(120_000):
        try:
            await breaker.fire()
        except CircuitOpenError:
            rejected += 1
    assert rejected == 120_000
    assert calls == 1
    assert time.monotonic() - start < 60


async def test_huge_argument() -> None:
    breaker = CircuitBreaker(len)
    assert await breaker.fire("x" * 200_000) == 200_000


def test_safe_integer_parity() -> None:
    CircuitBreaker(len, failure_threshold=2**53 - 1)
    with pytest.raises(ValueError):
        CircuitBreaker(len, failure_threshold=2**53)
    with pytest.raises(ValueError):
        CircuitBreaker(len, success_threshold=10**300)


def test_no_unexpected_exception_types_from_validation() -> None:
    weird: list[Any] = [object(), b"1", 1j, [], (), float("nan"), 10**400, -(10**400)]
    for bad in weird:
        with pytest.raises((TypeError, ValueError)):
            CircuitBreaker(len, failure_threshold=bad)
        with pytest.raises((TypeError, ValueError)):
            CircuitBreaker(len, reset_timeout_ms=bad)


async def test_js_parity_event_trace() -> None:
    t = 0.0
    events: list[str] = []
    fail = True

    async def fn() -> int:
        if fail:
            raise RuntimeError("x")
        return 1

    breaker = CircuitBreaker(
        fn,
        failure_threshold=2,
        reset_timeout_ms=100,
        success_threshold=2,
        now=lambda: t,
        on_state_change=lambda a, b: events.append(f"{a}->{b}"),
    )
    for _ in range(2):
        with pytest.raises(RuntimeError):
            await breaker.fire()
    t = 100.0
    fail = False
    await breaker.fire()
    await breaker.fire()
    assert ",".join(events) == "closed->open,open->half-open,half-open->closed"
    assert breaker.stats() == {"state": "closed", "failures": 0, "successes": 0, "opened_at": None}
