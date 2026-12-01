from __future__ import annotations

import time
from typing import Any

from hsworks.memo_ttl import memoize


def test_huge_string_argument_is_linear() -> None:
    f = memoize(len)
    big = "a" * 1_000_000
    start = time.perf_counter()
    assert f(big) == 1_000_000
    assert f(big) == 1_000_000
    assert f.has(big)
    assert time.perf_counter() - start < 20


def test_many_arguments() -> None:
    f = memoize(lambda *a: len(a))
    args = list(range(100_000))
    start = time.perf_counter()
    assert f(*args) == 100_000
    assert f(*args) == 100_000
    assert time.perf_counter() - start < 20


def test_many_distinct_keys_bounded_by_max_size() -> None:
    calls = 0

    def fn(n: int) -> int:
        nonlocal calls
        calls += 1
        return n

    f = memoize(fn, max_size=100)
    start = time.perf_counter()
    for i in range(100_000):
        f(i)
    assert calls == 100_000
    assert f.size == 100
    assert f.has(99_999)
    assert not f.has(0)
    assert time.perf_counter() - start < 20


def test_no_naive_join_collisions() -> None:
    calls = 0

    def fn(*a: str) -> int:
        nonlocal calls
        calls += 1
        return calls

    f = memoize(fn)
    f("a,b")
    f("a", "b")
    f("a:b")
    f("s1:a", "s1:b")
    f("", "ab")
    f("a", "b")
    assert calls == 5


def test_prototype_names_are_plain_keys() -> None:
    f = memoize(lambda k: k, key=lambda k: k)
    assert f("__proto__") == "__proto__"
    assert f.delete("__proto__")


def test_safe_integer_extremes() -> None:
    calls = 0

    def fn(n: Any) -> int:
        nonlocal calls
        calls += 1
        return calls

    f = memoize(fn)
    f(2**53 - 1)
    f(2**53 - 2)
    f(-(2**53 - 1))
    f(2**53 - 1)
    f(9007199254740991.0)
    assert calls == 3


def test_parity_script_matches_js() -> None:
    t = 0.0
    n = 0

    def fn(a: Any, b: Any = None) -> int:
        nonlocal n
        n += 1
        return n

    f = memoize(fn, ttl_ms=100, max_size=3, now=lambda: t)
    out: list[int] = []
    out += [f(1), f("1"), f(True), f(1.0), f(float("nan")), f(float("nan"))]
    t = 50
    out += [f(1, None), f(None), f(None)]
    t = 150
    out += [f(1), f.size]
    assert out == [1, 2, 3, 1, 4, 4, 5, 6, 6, 7, 1]
