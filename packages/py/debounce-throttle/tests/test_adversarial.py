from __future__ import annotations

import time
from typing import Any

import pytest
from _dt_fake import FakeScheduler
from hsworks.debounce_throttle import debounce, throttle

BOUND_S = 20.0  # generous absolute bound, far above the expected cost


def test_300k_calls_one_timer_linear() -> None:
    s = FakeScheduler()
    count = [0]

    def f() -> int:
        count[0] += 1
        return count[0]

    d = debounce(f, 100, max_wait_ms=1000, scheduler=s)
    start = time.perf_counter()
    for i in range(300_000):
        s.advance_to(i % 7)
        d()
        s.time = i % 7
    assert s.timer_count <= 1
    s.advance_to(10_000_000)
    assert time.perf_counter() - start < BOUND_S
    assert count[0] > 0


def test_throttle_200k_calls_advancing_time() -> None:
    s = FakeScheduler()
    count = [0]

    def f() -> None:
        count[0] += 1

    t = throttle(f, 10, scheduler=s)
    start = time.perf_counter()
    for i in range(200_000):
        s.advance_to(i)
        t()
    s.advance_to(300_000)
    assert time.perf_counter() - start < BOUND_S
    assert 10_000 < count[0] <= 200_000 // 10 + 2


def test_100k_cancel_flush_cycles() -> None:
    s = FakeScheduler()
    d = debounce(lambda x: x, 5, scheduler=s)
    for i in range(100_000):
        d(i)
        if i % 2:
            d.cancel()
        else:
            d.flush()
    assert s.timer_count == 0
    assert d.pending() is False


def test_100k_arguments_pass_through() -> None:
    s = FakeScheduler()
    seen = [0]

    def f(*a: Any) -> None:
        seen[0] = len(a)

    d = debounce(f, 1, scheduler=s)
    d(*range(100_000))
    s.advance_to(10)
    assert seen[0] == 100_000


def test_huge_finite_waits_accepted_without_overflow() -> None:
    s = FakeScheduler()
    big = 1.7976931348623157e308
    d = debounce(lambda: 1, big, max_wait_ms=big, scheduler=s)
    d()
    assert d.pending() is True
    assert s.last_ms == big
    d.cancel()


def test_integers_beyond_float_range_raise_value_error_not_overflow() -> None:
    for bad in (10**400, 2**2000, -(10**400)):
        with pytest.raises(ValueError):
            debounce(lambda: 1, bad)
        with pytest.raises(ValueError):
            debounce(lambda: 1, 1, max_wait_ms=bad)


def test_exact_arithmetic_at_the_safe_integer_limit() -> None:
    s = FakeScheduler()
    seen: list[int] = []
    d = debounce(seen.append, 5, scheduler=s)
    s.time = 2**53 - 1 - 10
    d(1)
    s.advance_to(2**53 - 1 - 5)
    assert seen == [1]


def test_wait_of_2_pow_53_is_valid() -> None:
    debounce(lambda: 1, 2**53)
    debounce(lambda: 1, 2**53 + 2)


def checksum(kind: int) -> str:
    s = FakeScheduler()
    count = 0
    h = 0

    def f(arg: int) -> int:
        nonlocal count, h
        count += 1
        h = (h * 31 + int(s.time) * 1000 + arg) % 1000003
        return arg

    if kind == 0:
        d = debounce(f, 50, scheduler=s)
    elif kind == 1:
        d = debounce(f, 40, leading=True, max_wait_ms=120, scheduler=s)
    elif kind == 2:
        d = throttle(f, 60, scheduler=s)
    else:
        d = throttle(f, 70, leading=False, scheduler=s)
    x = 12345

    def nxt() -> int:
        nonlocal x
        x = (x * 48271) % 2147483647
        return x

    t = 0
    returned = 0
    for step in range(3000):
        t += nxt() % 90
        s.advance_to(t)
        r = nxt() % 100
        if r < 85:
            v = d(step)
            returned = (returned + (-1 if v is None else v)) % 1000003
        elif r < 92:
            v = d.flush()
            returned = (returned + (-1 if v is None else v)) % 1000003
        elif r < 96:
            d.cancel()
        else:
            returned = (returned + (1 if d.pending() else 0)) % 1000003
    s.advance_to(t + 100000)
    return f"{count}:{h}:{returned}"


def test_matches_the_javascript_implementation() -> None:
    expected = [
        "1287:540984:123786",
        "2141:876384:128195",
        "2021:114310:127836",
        "1280:576319:124916",
    ]
    assert [checksum(k) for k in range(4)] == expected
