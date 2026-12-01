"""Adversarial tests: hostile input, safe-integer parity, cross-language parity."""

from __future__ import annotations

import asyncio
import time

import pytest
from hsworks.retry_backoff import compute_delay, retry, retry_sync

# Generous absolute bound for linear-time checks.
LIMIT_S = 20.0


def test_100k_failures_in_linear_time() -> None:
    start = time.monotonic()
    calls = [0]
    sleeps: list[float] = []

    def fn(n: int) -> None:
        calls[0] += 1
        raise RuntimeError("x")

    with pytest.raises(RuntimeError):
        retry_sync(fn, retries=100_000, jitter="none", sleep=sleeps.append)
    assert calls[0] == 100_001
    assert len(sleeps) == 100_000
    assert all(s <= 30000 for s in sleeps)
    assert time.monotonic() - start < LIMIT_S


def test_async_100k_failures() -> None:
    start = time.monotonic()
    calls = [0]

    async def fn(n: int) -> None:
        calls[0] += 1
        raise RuntimeError("x")

    async def sleep(ms: float) -> None:
        return None

    with pytest.raises(RuntimeError):
        asyncio.run(retry(fn, retries=100_000, jitter="none", sleep=sleep))
    assert calls[0] == 100_001
    assert time.monotonic() - start < LIMIT_S


def test_huge_exception_message_passes_through() -> None:
    huge = "x" * 1_000_000

    def fn(n: int) -> None:
        raise RuntimeError(huge)

    with pytest.raises(RuntimeError) as info:
        retry_sync(fn, retries=0)
    assert str(info.value) == huge


def test_compute_delay_at_largest_attempt_is_fast() -> None:
    start = time.monotonic()
    top = 2**53 - 1
    assert compute_delay(top, jitter="none", factor=1.0000000001) == 30000
    assert compute_delay(top, jitter="none", factor=1) == 100
    assert compute_delay(top, jitter="none", factor=1.7976931348623157e308) == 30000
    assert compute_delay(top, jitter="none", initial_delay=0) == 0
    assert time.monotonic() - start < LIMIT_S


def test_extreme_options_never_leak_unexpected_exceptions() -> None:
    extremes: list[float] = [0, 1e-300, 0.5, 1, 1e300, 1.7976931348623157e308]
    for initial in extremes:
        for maximum in extremes:
            for jitter in ("none", "full", "equal"):
                for n in (1, 2, 50, 5000):
                    d = compute_delay(
                        n,
                        initial_delay=initial,
                        max_delay=maximum,
                        jitter=jitter,
                        factor=1e10,
                        random=lambda: 0.999,
                    )
                    assert isinstance(d, int)
                    assert 0 <= d <= maximum


def test_big_ints_do_not_raise_overflow_error() -> None:
    for kwargs in (
        {"initial_delay": 10**400},
        {"max_delay": 10**400},
        {"factor": 10**400},
    ):
        with pytest.raises(ValueError):
            compute_delay(1, **kwargs)


def test_safe_integer_boundaries() -> None:
    assert retry_sync(lambda n: 1, retries=2**53 - 1) == 1
    with pytest.raises(ValueError):
        retry_sync(lambda n: 1, retries=2**53)
    with pytest.raises(ValueError):
        compute_delay(2**53)
    compute_delay(2**53 - 1, jitter="none")


def test_shared_output_table() -> None:
    table: list[tuple[int, int, float, str, float, int]] = [
        # attempt, initial_delay, factor, jitter, random, expected (max_delay 30000)
        (1, 100, 2, "none", 0, 100),
        (2, 100, 2, "equal", 0.25, 125),
        (3, 100, 2, "full", 0.75, 300),
        (4, 250, 1.5, "equal", 0.5, 632),
        (20, 100, 2, "full", 0.999999, 29999),
        (6, 3, 7.5, "none", 0, 30000),
    ]
    for n, initial, factor, jitter, r, expected in table:
        assert (
            compute_delay(
                n, initial_delay=initial, factor=factor, jitter=jitter, random=lambda r=r: r
            )
            == expected  # type: ignore[misc]
        )
