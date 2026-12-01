"""Spec: specs/memo-ttl.md. Same vectors as packages/js/memo-ttl/test/index.test.ts."""

from __future__ import annotations

import asyncio
import math
from typing import Any, Callable

import pytest
from hsworks.memo_ttl import memoize, memoize_async


class Setup:
    def __init__(self, **opts: Any) -> None:
        self.t = 0.0
        self.calls = 0

        def fn(*args: Any, **kwargs: Any) -> str:
            self.calls += 1
            return f"r{self.calls}:{len(args)}"

        self.f = memoize(fn, now=lambda: self.t, **opts)


def test_ttl_1000() -> None:
    s = Setup(ttl_ms=1000)
    out = []
    for t in (0, 999, 1000):
        s.t = t
        s.f(1)
        out.append(s.calls)
    assert out == [1, 1, 2]


def test_max_size_2_evicts_lru() -> None:
    s = Setup(max_size=2)
    seen = []
    for n in (1, 2, 1, 3, 1, 2, 3):
        s.f(n)
        seen.append(s.calls)
    assert seen == [1, 2, 2, 3, 3, 4, 5]


@pytest.mark.parametrize(("refresh", "expected"), [(True, [1, 1, 1]), (False, [1, 1, 2])])
def test_refresh_on_get(refresh: bool, expected: list[int]) -> None:
    s = Setup(ttl_ms=1000, refresh_on_get=refresh)
    out = []
    for t in (0, 600, 1500):
        s.t = t
        s.f(1)
        out.append(s.calls)
    assert out == expected


def test_custom_key() -> None:
    s = Setup(key=lambda a, b: a)
    first = s.f(1, 2)
    assert s.f(1, 3) == first
    assert s.calls == 1


def test_default_key_types() -> None:
    s = Setup()
    for v in (1, "1", True, 1.0, math.nan, math.nan):
        s.f(v)
    assert s.calls == 4


def test_infinities_and_floats() -> None:
    s = Setup()
    for v in (math.inf, -math.inf, 0.1, 0.1, 1e21):
        s.f(v)
    assert s.calls == 4


def test_true_is_not_one_and_false_is_not_zero() -> None:
    s = Setup()
    for v in (1, True, 0, False, 0.0, -0.0):
        s.f(v)
    assert s.calls == 4


def test_argument_count_is_part_of_key() -> None:
    s = Setup()
    s.f()
    s.f(None)
    assert s.calls == 2
    s.f(None)
    assert s.calls == 2


def test_keyword_arguments_sorted_and_distinct() -> None:
    s = Setup()
    s.f(1, a=1, b=2)
    s.f(1, b=2, a=1)
    assert s.calls == 1
    s.f(1, a=1, b=3)
    s.f(1, 1, 2)
    s.f(1, a="x")
    assert s.calls == 4
    assert s.f.has(1, b=2, a=1)
    assert s.f.delete(1, b=2, a=1)
    assert not s.f.has(1, a=1, b=2)


@pytest.mark.parametrize("bad", [{}, [], (), lambda: 1, object(), b"x", {1}])
def test_unsupported_arguments(bad: object) -> None:
    s = Setup()
    with pytest.raises(TypeError):
        s.f(bad)
    with pytest.raises(TypeError):
        s.f(k=bad)
    assert s.calls == 0


def test_unsafe_integers_rejected_like_js() -> None:
    s = Setup()
    s.f(2**53 - 1)
    s.f(-(2**53 - 1))
    for n in (2**53, -(2**53), 10**400):
        with pytest.raises(TypeError):
            s.f(n)
    s.f(float(2**60))
    s.f(1e300)
    assert s.calls == 4


def test_sync_throw_not_cached() -> None:
    calls = 0

    def fn(n: int) -> str:
        nonlocal calls
        calls += 1
        if calls == 1:
            raise ValueError("once")
        return "ok"

    f = memoize(fn)
    with pytest.raises(ValueError):
        f(1)
    assert f(1) == "ok"
    assert calls == 2


def test_delete() -> None:
    s = Setup()
    s.f(1)
    assert s.f.delete(1) is True
    assert s.f.delete(1) is False


def test_size_and_has_ttl_100() -> None:
    s = Setup(ttl_ms=100)
    s.t = 0
    s.f(1)
    s.t = 50
    s.f(2)
    s.t = 120
    assert s.f.has(1) is False
    assert s.f.size == 1
    assert s.f.has(2) is True


def test_ttl_zero_never_serves() -> None:
    s = Setup(ttl_ms=0)
    s.f(1)
    s.f(1)
    assert s.calls == 2
    assert s.f.size == 0
    assert not s.f.has(1)


def test_clear() -> None:
    s = Setup()
    s.f(1)
    s.f.clear()
    assert s.f.size == 0
    s.f(1)
    assert s.calls == 2


def test_option_validation() -> None:
    def fn(x: int) -> int:
        return x

    for bad_ttl in (-1, math.nan, -math.inf):
        with pytest.raises(ValueError):
            memoize(fn, ttl_ms=bad_ttl)
    for bad_size in (0, 1.5, -2, math.nan, 2**60, -math.inf):
        with pytest.raises(ValueError):
            memoize(fn, max_size=bad_size)
    with pytest.raises(TypeError):
        memoize(1)  # type: ignore[arg-type]
    with pytest.raises(TypeError):
        memoize_async(None)  # type: ignore[arg-type]
    with pytest.raises(TypeError):
        memoize(fn, ttl_ms="1")  # type: ignore[arg-type]
    with pytest.raises(TypeError):
        memoize(fn, ttl_ms=True)
    with pytest.raises(TypeError):
        memoize(fn, max_size="1")  # type: ignore[arg-type]
    with pytest.raises(TypeError):
        memoize(fn, max_size=True)
    with pytest.raises(TypeError):
        memoize(fn, key=1)  # type: ignore[arg-type]
    with pytest.raises(TypeError):
        memoize(fn, now=1)  # type: ignore[arg-type]
    with pytest.raises(TypeError):
        memoize(fn, refresh_on_get=1)  # type: ignore[arg-type]
    memoize(fn, ttl_ms=math.inf, max_size=math.inf)
    memoize(fn, ttl_ms=10**400, max_size=3.0)


def test_caches_none_results() -> None:
    calls = 0

    def fn(n: int) -> None:
        nonlocal calls
        calls += 1

    f = memoize(fn)
    assert f(1) is None
    assert f(1) is None
    assert calls == 1


def test_max_size_1() -> None:
    s = Setup(max_size=1)
    s.f(1)
    s.f(2)
    s.f(1)
    assert s.calls == 3
    assert s.f.size == 1


def test_clock_going_backwards() -> None:
    s = Setup(ttl_ms=100)
    s.t = 1000
    s.f(1)
    s.t = 10
    s.f(1)
    assert s.calls == 1


def test_clock_read_once_per_operation() -> None:
    reads = 0

    def clock() -> float:
        nonlocal reads
        reads += 1
        return 0.0

    f = memoize(lambda n: n, now=clock)
    f(1)
    f(1)
    assert reads == 2
    f.has(1)
    assert reads == 3
    assert f.size == 1
    assert reads == 4


def test_has_does_not_change_recency_or_age() -> None:
    s = Setup(max_size=2, ttl_ms=100, refresh_on_get=True)
    s.f(1)
    s.f(2)
    s.t = 50
    assert s.f.has(1)
    s.f(3)
    assert not s.f.has(1)
    s.t = 100
    assert not s.f.has(2)


def test_proto_string_and_unicode_arguments() -> None:
    s = Setup()
    for v in ("__proto__", "constructor", "", "é", "é", "\U0001f389"):
        s.f(v)
        s.f(v)
    assert s.calls == 6


def test_default_now_is_monotonic() -> None:
    f = memoize(lambda n: n, ttl_ms=60_000)
    assert f(1) == 1
    assert f.has(1)


def test_custom_key_results() -> None:
    s = Setup(key=lambda v: v)
    for v in ("a", "a", None, 1, True, math.nan):
        s.f(v)
    assert s.calls == 5
    with pytest.raises(TypeError):
        s.f({})


def test_memoize_rejects_coroutine_functions() -> None:
    async def afn(n: int) -> int:
        return n

    f = memoize(afn)
    with pytest.raises(TypeError, match="use memoize_async"):
        f(1)
    assert f.size == 0


# memoize_async


def test_async_shares_one_call() -> None:
    calls = 0

    async def fetch(n: int) -> int:
        nonlocal calls
        calls += 1
        await asyncio.sleep(0)
        return n * 2

    async def main() -> tuple[int, int, int]:
        f = memoize_async(fetch, ttl_ms=60_000, max_size=10)
        a, b = await asyncio.gather(f(1), f(1))
        return a, b, await f(1)

    assert asyncio.run(main()) == (2, 2, 2)
    assert calls == 1


def test_async_rejection_not_cached() -> None:
    calls = 0

    async def fetch(n: int) -> str:
        nonlocal calls
        calls += 1
        if calls == 1:
            raise RuntimeError("boom")
        return "ok"

    async def main() -> str:
        f = memoize_async(fetch)
        with pytest.raises(RuntimeError):
            await f(1)
        await asyncio.sleep(0)
        assert f.size == 0
        return await f(1)

    assert asyncio.run(main()) == "ok"
    assert calls == 2


def test_async_sync_raise_not_cached() -> None:
    calls = 0

    def fetch(n: int) -> Any:
        nonlocal calls
        calls += 1
        raise ValueError("sync")

    async def main() -> None:
        f = memoize_async(fetch)
        for _ in range(2):
            with pytest.raises(ValueError):
                await f(1)

    asyncio.run(main())
    assert calls == 2


def test_async_cancelled_caller_does_not_cancel_task() -> None:
    calls = 0

    async def fetch(n: int) -> int:
        nonlocal calls
        calls += 1
        await asyncio.sleep(0.01)
        return n

    async def main() -> int:
        f = memoize_async(fetch)
        t1 = asyncio.ensure_future(f(1))
        t2 = asyncio.ensure_future(f(1))
        await asyncio.sleep(0)
        await asyncio.sleep(0)
        t1.cancel()
        with pytest.raises(asyncio.CancelledError):
            await t1
        return await t2

    assert asyncio.run(main()) == 1
    assert calls == 1


def test_async_cancelled_task_is_removed() -> None:
    gate: list[asyncio.Future[int]] = []

    async def fetch(n: int) -> int:
        fut: asyncio.Future[int] = asyncio.get_running_loop().create_future()
        gate.append(fut)
        return await fut

    async def main() -> None:
        f = memoize_async(fetch)
        caller = asyncio.ensure_future(f(1))
        await asyncio.sleep(0)
        await asyncio.sleep(0)
        assert f.has(1)
        entry = next(iter(f._core.cache.values()))
        entry.value.cancel()
        with pytest.raises(asyncio.CancelledError):
            await caller
        await asyncio.sleep(0)
        assert not f.has(1)

    asyncio.run(main())


def test_async_late_failure_does_not_delete_newer_entry() -> None:
    gates: list[asyncio.Future[str]] = []

    async def fetch(n: int) -> str:
        fut: asyncio.Future[str] = asyncio.get_running_loop().create_future()
        gates.append(fut)
        return await fut

    async def main() -> None:
        f = memoize_async(fetch, max_size=1)
        c1 = asyncio.ensure_future(f(1))
        await asyncio.sleep(0)
        await asyncio.sleep(0)
        c2 = asyncio.ensure_future(f(2))  # evicts key 1
        await asyncio.sleep(0)
        await asyncio.sleep(0)
        c3 = asyncio.ensure_future(f(1))  # new entry for key 1
        await asyncio.sleep(0)
        await asyncio.sleep(0)
        assert len(gates) == 3
        gates[0].set_exception(RuntimeError("late"))
        with pytest.raises(RuntimeError):
            await c1
        await asyncio.sleep(0)
        assert f.has(1)
        gates[1].set_result("two")
        gates[2].set_result("one")
        assert await c2 == "two"
        assert await c3 == "one"

    asyncio.run(main())


def test_async_ttl_delete_clear_and_size() -> None:
    t = 0.0
    calls = 0

    async def fetch(n: int, *, extra: int = 0) -> int:
        nonlocal calls
        calls += 1
        return n + extra

    async def main() -> None:
        nonlocal t
        f = memoize_async(fetch, ttl_ms=100, now=lambda: t)
        assert await f(1, extra=1) == 2
        assert await f(1, extra=1) == 2
        assert calls == 1
        assert f.has(1, extra=1)
        t = 100
        assert f.size == 0
        assert await f(1, extra=1) == 2
        assert calls == 2
        assert f.delete(1, extra=1)
        f.clear()
        assert f.size == 0

    asyncio.run(main())


# README examples


def test_readme_examples() -> None:
    loads = 0

    def load_config() -> dict[str, int]:
        nonlocal loads
        loads += 1
        return {"a": 1}

    get_config = memoize(load_config, ttl_ms=5000, max_size=100)
    assert get_config() is get_config()
    assert loads == 1

    fetches = 0

    async def fetch_user(user_id: int) -> dict[str, int]:
        nonlocal fetches
        fetches += 1
        return {"id": user_id}

    get_user = memoize_async(fetch_user, ttl_ms=60_000)

    async def main() -> None:
        assert await get_user(7) is await get_user(7)
        assert get_user.delete(7) is True
        get_user.clear()
        assert get_user.size == 0

    asyncio.run(main())
    assert fetches == 1

    calls: list[int] = []
    compute: Callable[..., int] = lambda a, b: calls.append(a) or a  # noqa: E731
    f = memoize(compute, ttl_ms=1000, key=lambda a, b: a)
    assert f(1, 2) == f(1, 3)
    assert calls == [1]
