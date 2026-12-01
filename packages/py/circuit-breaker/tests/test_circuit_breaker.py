"""Spec: specs/circuit-breaker.md. Same vectors as the JS test/index.test.ts."""

from __future__ import annotations

import asyncio
from typing import Any, Callable

import pytest
from hsworks.circuit_breaker import CircuitBreaker, CircuitOpenError


class Boom(Exception):
    def __init__(self, code: int = 500) -> None:
        super().__init__(f"boom {code}")
        self.code = code


class Ctx:
    def __init__(self, impl: Callable[..., Any] | None = None, **options: Any) -> None:
        self.t = 0.0
        self.events: list[str] = []
        self.calls = 0
        self.impl: Callable[..., Any] = impl or (lambda *a, **k: "ok")
        opts: dict[str, Any] = {
            "failure_threshold": 3,
            "reset_timeout_ms": 1000,
            "now": lambda: self.t,
            "on_state_change": lambda a, b: self.events.append(f"{a}->{b}"),
        }
        opts.update(options)
        self.breaker: CircuitBreaker[Any] = CircuitBreaker(self._fn, **opts)

    def _fn(self, *args: Any, **kwargs: Any) -> Any:
        self.calls += 1
        return self.impl(*args, **kwargs)


async def rejecting(*_a: Any, **_k: Any) -> Any:
    raise Boom()


def failing(*_a: Any, **_k: Any) -> Any:
    raise Boom()


async def fail_times(breaker: CircuitBreaker[Any], n: int) -> None:
    for _ in range(n):
        with pytest.raises(Boom):
            await breaker.fire()


async def open_it(ctx: Ctx) -> None:
    ctx.impl = rejecting
    await fail_times(ctx.breaker, 3)


async def err_of(coro: Any) -> BaseException:
    try:
        await coro
    except BaseException as exc:
        return exc
    raise AssertionError("expected an exception")


def pending(ctx: Ctx) -> asyncio.Future[Any]:
    fut: asyncio.Future[Any] = asyncio.get_running_loop().create_future()
    ctx.impl = lambda *a, **k: fut
    return fut


async def tick() -> None:
    for _ in range(3):
        await asyncio.sleep(0)


# ---------------------------------------------------------------- test vectors


async def test_three_failures_open_the_circuit() -> None:
    ctx = Ctx(rejecting)
    await fail_times(ctx.breaker, 3)
    assert ctx.breaker.state == "open"
    assert ctx.events == ["closed->open"]


async def test_fourth_call_rejected_with_retry_after() -> None:
    ctx = Ctx()
    await open_it(ctx)
    err = await err_of(ctx.breaker.fire())
    assert isinstance(err, CircuitOpenError)
    assert err.retry_after_ms == 1000
    assert str(err) == "Circuit is open; retry in 1000ms"
    assert isinstance(err, Exception)
    assert ctx.calls == 3


async def test_call_at_999() -> None:
    ctx = Ctx()
    await open_it(ctx)
    ctx.t = 999
    err = await err_of(ctx.breaker.fire())
    assert isinstance(err, CircuitOpenError)
    assert err.retry_after_ms == 1


async def test_state_at_1000_is_half_open() -> None:
    ctx = Ctx()
    await open_it(ctx)
    ctx.t = 1000
    assert ctx.breaker.state == "half-open"
    assert ctx.events == ["closed->open", "open->half-open"]


async def test_successful_probe_closes() -> None:
    ctx = Ctx()
    await open_it(ctx)
    ctx.t = 1000
    ctx.impl = lambda: "ok"
    assert await ctx.breaker.fire() == "ok"
    assert ctx.breaker.state == "closed"
    assert ctx.events == ["closed->open", "open->half-open", "half-open->closed"]
    assert ctx.breaker.stats() == {
        "state": "closed",
        "failures": 0,
        "successes": 0,
        "opened_at": None,
    }


async def test_failed_probe_reopens() -> None:
    ctx = Ctx()
    await open_it(ctx)
    ctx.t = 1000
    with pytest.raises(Boom):
        await ctx.breaker.fire()
    assert ctx.breaker.state == "open"
    assert ctx.breaker.stats()["opened_at"] == 1000
    ctx.t = 1500
    err = await err_of(ctx.breaker.fire())
    assert isinstance(err, CircuitOpenError)
    assert err.retry_after_ms == 500


async def test_success_resets_consecutive_failures() -> None:
    ctx = Ctx()
    ctx.impl = rejecting
    await fail_times(ctx.breaker, 2)
    ctx.impl = lambda: "ok"
    await ctx.breaker.fire()
    ctx.impl = rejecting
    await fail_times(ctx.breaker, 2)
    assert ctx.breaker.state == "closed"
    assert ctx.breaker.stats()["failures"] == 2
    await fail_times(ctx.breaker, 1)
    assert ctx.breaker.state == "open"


async def test_half_open_pending_probe_rejects_second_call() -> None:
    ctx = Ctx()
    await open_it(ctx)
    ctx.t = 1000
    fut = pending(ctx)
    probe = asyncio.ensure_future(ctx.breaker.fire())
    await tick()
    err = await err_of(ctx.breaker.fire())
    assert isinstance(err, CircuitOpenError)
    assert err.retry_after_ms == 0
    assert ctx.calls == 4
    fut.set_result("done")
    assert await probe == "done"


async def test_half_open_max_calls_two() -> None:
    ctx = Ctx(half_open_max_calls=2)
    await open_it(ctx)
    ctx.t = 1000
    fut = pending(ctx)
    a = asyncio.ensure_future(ctx.breaker.fire())
    b = asyncio.ensure_future(ctx.breaker.fire())
    await tick()
    err = await err_of(ctx.breaker.fire())
    assert isinstance(err, CircuitOpenError)
    assert ctx.calls == 5
    fut.set_result(1)
    await asyncio.gather(a, b)


async def test_success_threshold_two() -> None:
    ctx = Ctx(success_threshold=2)
    await open_it(ctx)
    ctx.t = 1000
    ctx.impl = lambda: "ok"
    await ctx.breaker.fire()
    assert ctx.breaker.state == "half-open"
    assert ctx.breaker.stats()["successes"] == 1
    await ctx.breaker.fire()
    assert ctx.breaker.state == "closed"


async def test_is_failure_false_keeps_closed() -> None:
    ctx = Ctx(is_failure=lambda e: getattr(e, "code", 0) >= 500)

    async def not_found(*_a: Any, **_k: Any) -> Any:
        raise Boom(404)

    ctx.impl = not_found
    for _ in range(5):
        with pytest.raises(Boom) as info:
            await ctx.breaker.fire()
        assert info.value.code == 404
        assert ctx.breaker.stats()["failures"] == 0
    assert ctx.breaker.state == "closed"


async def test_open_then_call_and_close_then_call() -> None:
    ctx = Ctx()
    ctx.breaker.open()
    err = await err_of(ctx.breaker.fire())
    assert isinstance(err, CircuitOpenError)
    assert err.retry_after_ms == 1000
    ctx.breaker.close()
    assert await ctx.breaker.fire() == "ok"


def test_failure_threshold_zero_raises() -> None:
    with pytest.raises(ValueError):
        CircuitBreaker(lambda: 1, failure_threshold=0)


async def test_cancelled_probe_releases_slot_and_keeps_state() -> None:
    ctx = Ctx()
    await open_it(ctx)
    ctx.t = 1000
    pending(ctx)
    task = asyncio.ensure_future(ctx.breaker.fire())
    await tick()
    assert ctx.breaker._in_flight == 1
    task.cancel()
    with pytest.raises(asyncio.CancelledError):
        await task
    assert ctx.breaker._in_flight == 0
    assert ctx.breaker.state == "half-open"
    assert ctx.breaker.stats()["successes"] == 0
    ctx.impl = lambda: "ok"
    assert await ctx.breaker.fire() == "ok"
    assert ctx.breaker.state == "closed"


async def test_cancelled_call_in_closed_state_is_neutral() -> None:
    ctx = Ctx(failure_threshold=2)
    ctx.impl = rejecting
    await fail_times(ctx.breaker, 1)
    pending(ctx)
    task = asyncio.ensure_future(ctx.breaker.fire())
    await tick()
    task.cancel()
    with pytest.raises(asyncio.CancelledError):
        await task
    assert ctx.breaker.stats()["failures"] == 1


async def test_keyboard_interrupt_is_not_a_failure() -> None:
    ctx = Ctx(failure_threshold=1)

    def interrupt() -> Any:
        raise KeyboardInterrupt

    ctx.impl = interrupt
    with pytest.raises(KeyboardInterrupt):
        await ctx.breaker.fire()
    assert ctx.breaker.state == "closed"


# ------------------------------------------------------------------ edge cases


async def test_failure_threshold_one() -> None:
    ctx = Ctx(rejecting, failure_threshold=1)
    await fail_times(ctx.breaker, 1)
    assert ctx.breaker.state == "open"


async def test_reset_timeout_zero() -> None:
    ctx = Ctx(rejecting, reset_timeout_ms=0, failure_threshold=1)
    await fail_times(ctx.breaker, 1)
    assert ctx.breaker.state == "half-open"


async def test_clock_going_backwards() -> None:
    ctx = Ctx()
    ctx.t = 5000
    await open_it(ctx)
    ctx.t = 1000
    assert ctx.breaker.state == "open"
    err = await err_of(ctx.breaker.fire())
    assert isinstance(err, CircuitOpenError)
    assert err.retry_after_ms == 1000


async def test_retry_after_rounds_up() -> None:
    ctx = Ctx(reset_timeout_ms=1000.5)
    await open_it(ctx)
    ctx.t = 0.25
    err = await err_of(ctx.breaker.fire())
    assert isinstance(err, CircuitOpenError)
    assert err.retry_after_ms == 1001
    assert isinstance(err.retry_after_ms, int)


async def test_sync_function_result_returned_as_is() -> None:
    ctx = Ctx(lambda: 42)
    assert await ctx.breaker.fire() == 42


async def test_sync_throw_is_a_failure() -> None:
    ctx = Ctx(failing)
    with pytest.raises(Boom):
        await ctx.breaker.fire()
    assert ctx.breaker.stats()["failures"] == 1


async def test_args_and_kwargs_forwarded() -> None:
    seen: list[Any] = []

    def fn(a: int, b: str = "") -> int:
        seen.append((a, b))
        return a

    breaker = CircuitBreaker(fn)
    assert await breaker.fire(1, b="x") == 1
    assert seen == [(1, "x")]


async def test_probe_settling_after_forced_open_is_ignored() -> None:
    ctx = Ctx()
    await open_it(ctx)
    ctx.t = 1000
    fut = pending(ctx)
    probe = asyncio.ensure_future(ctx.breaker.fire())
    await tick()
    ctx.breaker.open()
    fut.set_result("late")
    await probe
    assert ctx.breaker.state == "open"
    assert ctx.events[-1] == "half-open->open"


async def test_probe_settling_after_forced_close_is_ignored() -> None:
    ctx = Ctx(failure_threshold=1)
    ctx.impl = rejecting
    await fail_times(ctx.breaker, 1)
    ctx.t = 1000
    fut = pending(ctx)
    probe = asyncio.ensure_future(ctx.breaker.fire())
    await tick()
    ctx.breaker.close()
    fut.set_exception(Boom())
    with pytest.raises(Boom):
        await probe
    assert ctx.breaker.state == "closed"
    assert ctx.breaker.stats()["failures"] == 0


async def test_stale_probe_from_earlier_epoch() -> None:
    ctx = Ctx()
    await open_it(ctx)
    ctx.t = 1000
    fut = pending(ctx)
    stale = asyncio.ensure_future(ctx.breaker.fire())
    await tick()
    ctx.breaker.open()
    ctx.t = 2000
    assert ctx.breaker.state == "half-open"
    fut2 = pending(ctx)
    fresh = asyncio.ensure_future(ctx.breaker.fire())
    await tick()
    fut.set_result(1)
    await stale
    assert ctx.breaker.state == "half-open"
    err = await err_of(ctx.breaker.fire())
    assert isinstance(err, CircuitOpenError)
    fut2.set_result(2)
    await fresh
    assert ctx.breaker.state == "closed"


async def test_open_on_open_refreshes_without_event() -> None:
    ctx = Ctx()
    ctx.breaker.open()
    ctx.t = 500
    ctx.breaker.open()
    assert ctx.breaker.stats()["opened_at"] == 500
    assert ctx.events == ["closed->open"]


async def test_close_on_closed_and_reset_alias() -> None:
    ctx = Ctx(rejecting)
    await fail_times(ctx.breaker, 2)
    ctx.breaker.reset()
    assert ctx.breaker.stats()["failures"] == 0
    assert ctx.events == []
    ctx.breaker.open()
    ctx.breaker.reset()
    assert ctx.events == ["closed->open", "open->closed"]


async def test_throwing_observer_is_swallowed() -> None:
    def bad(_a: str, _b: str) -> None:
        raise RuntimeError("observer")

    ctx = Ctx(rejecting, on_state_change=bad)
    await fail_times(ctx.breaker, 3)
    assert ctx.breaker.state == "open"


async def test_throwing_is_failure_counts_as_failure() -> None:
    def bad(_e: BaseException) -> bool:
        raise RuntimeError("predicate")

    ctx = Ctx(rejecting, failure_threshold=1, is_failure=bad)
    await fail_times(ctx.breaker, 1)
    assert ctx.breaker.state == "open"


async def test_default_clock_and_no_observer() -> None:
    async def double(x: int) -> int:
        return x * 2

    breaker = CircuitBreaker(double)
    assert await breaker.fire(2) == 4
    assert breaker.stats() == {"state": "closed", "failures": 0, "successes": 0, "opened_at": None}
    breaker.open()
    opened_at = breaker.stats()["opened_at"]
    assert opened_at is not None and opened_at > 0
    assert breaker.state == "open"


async def test_half_open_failure_reopens_once() -> None:
    ctx = Ctx(half_open_max_calls=2)
    await open_it(ctx)
    ctx.t = 1000
    futs = [asyncio.get_running_loop().create_future() for _ in range(2)]
    ctx.impl = lambda: futs.pop(0)
    first, second = futs[0], futs[1]
    a = asyncio.ensure_future(ctx.breaker.fire())
    b = asyncio.ensure_future(ctx.breaker.fire())
    await tick()
    first.set_exception(Boom())
    with pytest.raises(Boom):
        await a
    second.set_result("late")
    await b
    assert ctx.breaker.state == "open"
    assert ctx.events.count("half-open->open") == 1


# ------------------------------------------------------------------ validation


def fn() -> int:
    return 1


def test_fn_must_be_callable() -> None:
    with pytest.raises(TypeError):
        CircuitBreaker(None)  # type: ignore[arg-type]
    with pytest.raises(TypeError):
        CircuitBreaker("x")  # type: ignore[arg-type]


@pytest.mark.parametrize(
    "name", ["failure_threshold", "reset_timeout_ms", "half_open_max_calls", "success_threshold"]
)
@pytest.mark.parametrize("bad", ["5", None, True, False, [], {}])
def test_wrong_number_types(name: str, bad: Any) -> None:
    with pytest.raises(TypeError):
        CircuitBreaker(fn, **{name: bad})


@pytest.mark.parametrize("name", ["is_failure", "on_state_change", "now"])
@pytest.mark.parametrize("bad", [1, "x", []])
def test_wrong_callable_types(name: str, bad: Any) -> None:
    with pytest.raises(TypeError):
        CircuitBreaker(fn, **{name: bad})


@pytest.mark.parametrize("name", ["failure_threshold", "half_open_max_calls", "success_threshold"])
@pytest.mark.parametrize("bad", [0, -1, 1.5, float("nan"), float("inf"), 2**53, 10**400])
def test_out_of_range_integers(name: str, bad: Any) -> None:
    with pytest.raises(ValueError):
        CircuitBreaker(fn, **{name: bad})


@pytest.mark.parametrize("name", ["failure_threshold", "half_open_max_calls", "success_threshold"])
def test_integer_boundaries_accepted(name: str) -> None:
    CircuitBreaker(fn, **{name: 2**53 - 1})
    CircuitBreaker(fn, **{name: 3.0})


@pytest.mark.parametrize("bad", [-1, float("nan"), float("inf"), 10**400])
def test_invalid_reset_timeout(bad: Any) -> None:
    with pytest.raises(ValueError):
        CircuitBreaker(fn, reset_timeout_ms=bad)


def test_valid_reset_timeouts() -> None:
    CircuitBreaker(fn, reset_timeout_ms=0)
    CircuitBreaker(fn, reset_timeout_ms=0.5)


# ------------------------------------------------------------- README examples


async def test_readme_usage_example() -> None:
    async def call_api(id: int) -> dict[str, int]:
        return {"id": id}

    breaker = CircuitBreaker(call_api, failure_threshold=5, reset_timeout_ms=30_000)
    data = await breaker.fire(7)
    assert data == {"id": 7}
    assert breaker.state == "closed"


async def test_readme_open_circuit_example() -> None:
    t = 0.0

    async def down() -> None:
        raise RuntimeError("down")

    breaker = CircuitBreaker(down, failure_threshold=1, reset_timeout_ms=30_000, now=lambda: t)
    with pytest.raises(RuntimeError):
        await breaker.fire()
    t = 10_000.0
    retry = -1
    try:
        await breaker.fire()
    except CircuitOpenError as e:
        retry = e.retry_after_ms
    assert retry == 20_000


async def test_readme_is_failure_example() -> None:
    class HttpError(Exception):
        status = 404

    async def lookup() -> None:
        raise HttpError

    breaker = CircuitBreaker(
        lookup, failure_threshold=2, is_failure=lambda e: getattr(e, "status", 500) >= 500
    )
    for _ in range(2):
        with pytest.raises(HttpError):
            await breaker.fire()
    assert breaker.state == "closed"


async def test_readme_on_state_change_example() -> None:
    log: list[str] = []

    async def ok() -> int:
        return 1

    breaker = CircuitBreaker(ok, on_state_change=lambda a, b: log.append(f"{a} -> {b}"))
    breaker.open()
    breaker.reset()
    assert log == ["closed -> open", "open -> closed"]
