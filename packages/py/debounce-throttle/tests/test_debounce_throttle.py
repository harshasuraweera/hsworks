from __future__ import annotations

import asyncio
from typing import Any

import pytest
from _dt_fake import FakeScheduler
from hsworks.debounce_throttle import Debounced, debounce, throttle


def setup() -> tuple[FakeScheduler, list[tuple[float, str]], Any]:
    s = FakeScheduler()
    log: list[tuple[float, str]] = []

    def f(x: str) -> str:
        log.append((s.time, x))
        return x

    return s, log, f


def play(
    s: FakeScheduler, d: Debounced[str], calls: list[tuple[str, float]], end: float = 1000
) -> None:
    for arg, t in calls:
        s.advance_to(t)
        d(arg)
    s.advance_to(end)


# ---- shared test vectors ----


def test_debounce_trailing_only() -> None:
    s, log, f = setup()
    play(s, debounce(f, 100, scheduler=s), [("a", 0), ("b", 50)])
    assert log == [(150, "b")]


def test_leading_only() -> None:
    s, log, f = setup()
    d = debounce(f, 100, leading=True, trailing=False, scheduler=s)
    play(s, d, [("a", 0), ("b", 50), ("c", 200)])
    assert log == [(0, "a"), (200, "c")]


def test_leading_and_trailing() -> None:
    s, log, f = setup()
    play(s, debounce(f, 100, leading=True, scheduler=s), [("a", 0), ("b", 50)])
    assert log == [(0, "a"), (150, "b")]


def test_single_leading_call_has_no_trailing_repeat() -> None:
    s, log, f = setup()
    play(s, debounce(f, 100, leading=True, scheduler=s), [("a", 0)])
    assert log == [(0, "a")]


def test_throttle_default() -> None:
    s, log, f = setup()
    calls: list[tuple[str, float]] = [("a", 0), ("b", 30), ("c", 60), ("d", 90), ("e", 120)]
    play(s, throttle(f, 100, scheduler=s), calls)
    assert log == [(0, "a"), (100, "d"), (220, "e")]


def test_throttle_without_leading() -> None:
    s, log, f = setup()
    play(s, throttle(f, 100, leading=False, scheduler=s), [("a", 0), ("b", 50)])
    assert log == [(100, "b")]


def test_max_wait_caps_the_delay() -> None:
    s, log, f = setup()
    calls: list[tuple[str, float]] = [("a", 0), ("b", 50), ("c", 100), ("d", 150), ("e", 200)]
    play(s, debounce(f, 100, max_wait_ms=250, scheduler=s), calls)
    assert log == [(250, "e")]
    s2, log2, f2 = setup()
    play(s2, debounce(f2, 100, scheduler=s2), calls)
    assert log2 == [(300, "e")]


def test_cancel_drops_the_pending_call() -> None:
    s, log, f = setup()
    d = debounce(f, 100, scheduler=s)
    d("a")
    s.advance_to(10)
    d.cancel()
    assert d.pending() is False
    s.advance_to(500)
    assert log == []


def test_flush_invokes_immediately_and_later_timer_does_nothing() -> None:
    s, log, f = setup()
    d = debounce(f, 100, scheduler=s)
    d("a")
    s.advance_to(10)
    d.flush()
    assert d.pending() is False
    s.advance_to(500)
    assert log == [(10, "a")]


def test_pending_reflects_the_timer() -> None:
    s, _, f = setup()
    d = debounce(f, 100, scheduler=s)
    d("a")
    s.advance_to(50)
    assert d.pending() is True
    s.advance_to(100)
    assert d.pending() is False


def test_wait_zero_invokes_once_timers_run() -> None:
    s, log, f = setup()
    d = debounce(f, 0, scheduler=s)
    d("a")
    assert log == []
    s.advance_to(0)
    assert log == [(0, "a")]


def test_returns_the_most_recent_result() -> None:
    s, log, f = setup()
    d = debounce(f, 100, scheduler=s)
    assert d("a") is None
    s.advance_to(10)
    assert d.flush() == "a"
    s.advance_to(20)
    assert d("b") == "a"
    s.advance_to(500)
    assert log == [(10, "a"), (120, "b")]


# ---- edge cases ----


def test_max_wait_below_wait_is_raised() -> None:
    s, log, f = setup()
    play(s, debounce(f, 100, max_wait_ms=10, scheduler=s), [("a", 0), ("b", 50)])
    assert log == [(100, "b")]


def test_works_again_after_cancel() -> None:
    s, log, f = setup()
    d = debounce(f, 100, leading=True, scheduler=s)
    d("a")
    d.cancel()
    d("b")
    s.advance_to(500)
    assert log == [(0, "a"), (0, "b")]


def test_cancel_without_pending_is_safe() -> None:
    s, _, f = setup()
    d = debounce(f, 100, scheduler=s)
    d.cancel()
    assert d.pending() is False


def test_flush_with_nothing_pending_returns_last_result() -> None:
    s, log, f = setup()
    d = debounce(f, 100, scheduler=s)
    assert d.flush() is None
    d("a")
    s.advance_to(100)
    assert d.flush() == "a"
    assert len(log) == 1


def test_flush_after_leading_only_call_does_not_repeat() -> None:
    s, log, f = setup()
    d = debounce(f, 100, leading=True, scheduler=s)
    d("a")
    assert d.flush() == "a"
    assert log == [(0, "a")]
    assert d.pending() is False


def test_never_invokes_with_leading_and_trailing_false() -> None:
    s, log, f = setup()
    d = debounce(f, 100, leading=False, trailing=False, scheduler=s)
    d("a")
    d.flush()
    d("b")
    s.advance_to(1000)
    assert log == []


def test_throwing_leading_call_propagates_and_stays_consistent() -> None:
    s = FakeScheduler()
    state = {"boom": True}
    calls: list[str] = []

    def f(x: str) -> str:
        calls.append(x)
        if state["boom"]:
            raise RuntimeError("boom")
        return x

    d = debounce(f, 100, leading=True, scheduler=s)
    with pytest.raises(RuntimeError, match="boom"):
        d("a")
    assert d.pending() is True
    state["boom"] = False
    s.advance_to(100)
    assert calls == ["a"]
    assert d("b") == "b"
    s.advance_to(300)
    assert calls == ["a", "b"]


def test_throwing_trailing_call_propagates_from_scheduler_callback() -> None:
    s = FakeScheduler()

    def f() -> None:
        raise RuntimeError("late")

    d = debounce(f, 100, scheduler=s)
    d()
    with pytest.raises(RuntimeError, match="late"):
        s.advance_to(100)
    assert d.pending() is False


def test_reentrant_call_from_inside_fn() -> None:
    s = FakeScheduler()
    seen: list[int] = []

    def f(n: int) -> None:
        seen.append(n)
        if n < 3:
            d(n + 1)

    d = debounce(f, 100, scheduler=s)
    d(1)
    s.advance_to(1000)
    assert seen == [1, 2, 3]


def test_backwards_clock_invokes_only_when_maxing() -> None:
    s = FakeScheduler()
    seen: list[str] = []
    d = debounce(seen.append, 100, leading=True, max_wait_ms=1000, scheduler=s)
    s.advance_to(500)
    d("a")
    s.time = 100
    d("b")
    assert seen == ["a", "b"]
    s2 = FakeScheduler()
    seen2: list[str] = []
    d2 = debounce(seen2.append, 100, leading=True, scheduler=s2)
    s2.advance_to(500)
    d2("a")
    s2.time = 100
    d2("b")
    assert seen2 == ["a"]
    d2.flush()
    assert seen2 == ["a", "b"]


def test_many_calls_keep_one_timer() -> None:
    s, _, f = setup()
    d = debounce(f, 100, scheduler=s)
    for _ in range(1000):
        d("x")
    assert s.timer_count == 1


def test_last_call_args_and_kwargs_win() -> None:
    s = FakeScheduler()
    seen: list[tuple[Any, ...]] = []

    def f(*args: Any, **kwargs: Any) -> None:
        seen.append((args, kwargs))

    d = debounce(f, 100, scheduler=s)
    d(1, 2, a=1)
    d(3, b=2)
    s.advance_to(100)
    assert seen == [((3,), {"b": 2})]


def test_rearms_with_max_wait_when_woken_early() -> None:
    s, log, f = setup()
    d = debounce(f, 100, max_wait_ms=120, scheduler=s)
    d("a")
    s.advance_to(60)
    d("b")
    s.advance_to(1000)
    assert log == [(120, "b")]


def test_maxing_call_with_timer_set_invokes_immediately() -> None:
    s, log, f = setup()
    d = debounce(f, 100, max_wait_ms=100, scheduler=s)
    d("a")
    s.time = 100
    d("b")
    assert log == [(100, "b")]
    assert s.timer_count == 1


def test_returned_coroutine_is_returned_not_awaited() -> None:
    s = FakeScheduler()

    async def work() -> int:
        return 1

    d = debounce(work, 10, leading=True, scheduler=s)
    coro = d()
    assert asyncio.iscoroutine(coro)
    assert asyncio.run(coro) == 1  # type: ignore[arg-type]


# ---- validation ----


def noop() -> int:
    return 1


@pytest.mark.parametrize("bad", [None, 1, "x", [], {}])
def test_rejects_bad_fn(bad: Any) -> None:
    with pytest.raises(TypeError):
        debounce(bad, 1)
    with pytest.raises(TypeError):
        throttle(bad, 1)


@pytest.mark.parametrize("bad", ["1", None, True, False, [1], 1j])
def test_rejects_bad_wait_types(bad: Any) -> None:
    with pytest.raises(TypeError):
        debounce(noop, bad)
    with pytest.raises(TypeError):
        throttle(noop, bad)


@pytest.mark.parametrize(
    "bad", [-1, -0.5, float("nan"), float("inf"), float("-inf"), 10**400, -(10**400)]
)
def test_rejects_bad_wait_ranges(bad: Any) -> None:
    with pytest.raises(ValueError):
        debounce(noop, bad)
    with pytest.raises(ValueError):
        throttle(noop, bad)


def test_accepts_zero_and_negative_zero() -> None:
    debounce(noop, 0)
    debounce(noop, -0.0)


def test_rejects_bad_max_wait() -> None:
    for bad in (-1, float("nan"), float("inf"), 10**400):
        with pytest.raises(ValueError):
            debounce(noop, 1, max_wait_ms=bad)
    for bad2 in ("5", True):
        with pytest.raises(TypeError):
            debounce(noop, 1, max_wait_ms=bad2)  # type: ignore[arg-type]


def test_rejects_bad_flags() -> None:
    for bad in (1, 0, None, "y"):
        with pytest.raises(TypeError):
            debounce(noop, 1, leading=bad)  # type: ignore[arg-type]
        with pytest.raises(TypeError):
            debounce(noop, 1, trailing=bad)  # type: ignore[arg-type]
        with pytest.raises(TypeError):
            throttle(noop, 1, leading=bad)  # type: ignore[arg-type]
        with pytest.raises(TypeError):
            throttle(noop, 1, trailing=bad)  # type: ignore[arg-type]


def test_rejects_bad_schedulers() -> None:
    for bad in (5, object(), "x"):
        with pytest.raises(TypeError):
            debounce(noop, 1, scheduler=bad)  # type: ignore[arg-type]
    for missing in ("now", "set_timeout", "clear_timeout"):
        members = {
            "now": lambda self: 0,
            "set_timeout": lambda self, c, m: 0,
            "clear_timeout": lambda self, h: None,
        }
        del members[missing]
        partial = type("Partial", (), members)()
        with pytest.raises(TypeError):
            throttle(noop, 1, scheduler=partial)


# ---- default asyncio scheduler ----


def test_default_scheduler_requires_running_loop() -> None:
    d = debounce(noop, 10)
    with pytest.raises(RuntimeError, match="debounce: no running event loop"):
        d()
    assert d.pending() is False
    d.cancel()


def test_default_scheduler_set_timeout_requires_running_loop() -> None:
    from hsworks.debounce_throttle import _DEFAULT_SCHEDULER

    with pytest.raises(RuntimeError, match="no running event loop"):
        _DEFAULT_SCHEDULER.set_timeout(noop, 1)


def test_default_scheduler_debounces_on_asyncio() -> None:
    seen: list[str] = []

    async def main() -> None:
        d = debounce(seen.append, 30)
        d("a")
        d("b")
        assert d.pending() is True
        await asyncio.sleep(0.5)
        assert d.pending() is False
        return None

    asyncio.run(main())
    assert seen == ["b"]


def test_default_scheduler_cancel_and_flush() -> None:
    seen: list[str] = []

    async def main() -> None:
        d = debounce(seen.append, 20)
        d("a")
        d.cancel()
        await asyncio.sleep(0.3)
        assert seen == []
        d("b")
        d.flush()
        assert seen == ["b"]
        await asyncio.sleep(0.3)
        assert seen == ["b"]

    asyncio.run(main())


def test_default_scheduler_rearms_for_throttle() -> None:
    seen: list[int] = []

    async def main() -> None:
        t = throttle(seen.append, 50)
        for i in range(5):
            t(i)
            await asyncio.sleep(0.01)
        await asyncio.sleep(0.5)

    asyncio.run(main())
    assert seen[0] == 0
    assert seen[-1] == 4
