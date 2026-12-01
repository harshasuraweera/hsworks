# Spec: with_timeout(operation, ms, *, message=None, scheduler=None) -> T (async)
# Same vectors as packages/js/with-timeout/test/index.test.ts.
from __future__ import annotations

import asyncio
import math
from collections.abc import Awaitable, Callable
from typing import Any

import pytest
from hsworks.with_timeout import OperationTimeoutError, with_timeout


class FakeScheduler:
    def __init__(self) -> None:
        self.now = 0.0
        self.clears = 0
        self._seq = 0
        self.items: dict[int, tuple[float, Callable[[], None]]] = {}

    @property
    def count(self) -> int:
        return len(self.items)

    def set_timeout(self, callback: Callable[[], None], ms: float) -> object:
        self._seq += 1
        self.items[self._seq] = (self.now + ms, callback)
        return self._seq

    def clear_timeout(self, handle: object) -> None:
        self.clears += 1
        assert isinstance(handle, int)
        self.items.pop(handle, None)

    async def advance(self, ms: float) -> None:
        await flush()  # let freshly created tasks arm their timers first
        target = self.now + ms
        while True:
            due = sorted((v[0], k) for k, v in self.items.items() if v[0] <= target)
            if not due:
                break
            at, key = due[0]
            self.now = max(self.now, at)
            _, cb = self.items.pop(key)
            cb()
            await flush()
        self.now = target
        await flush()


async def flush() -> None:
    for _ in range(10):
        await asyncio.sleep(0)


def run(coro: Awaitable[Any]) -> Any:
    async def main() -> Any:
        return await coro

    return asyncio.run(main())


def test_pending_then_timeout_cancels_task() -> None:
    async def main() -> None:
        s = FakeScheduler()
        tasks: list[asyncio.Future[Any]] = []

        def op() -> Awaitable[str]:
            fut = asyncio.get_running_loop().create_future()
            tasks.append(fut)
            return fut

        t = asyncio.ensure_future(with_timeout(op, 100, scheduler=s))
        await s.advance(99)
        assert not t.done()
        assert s.count == 1
        await s.advance(1)
        with pytest.raises(OperationTimeoutError) as info:
            await t
        assert str(info.value) == "Operation timed out after 100ms"
        assert info.value.ms == 100
        assert tasks[0].cancelled()
        assert info.value.__cause__ is None
        assert info.value.__suppress_context__

    asyncio.run(main())


def test_resolves_first() -> None:
    async def main() -> None:
        s = FakeScheduler()
        gate = asyncio.get_running_loop().create_future()
        t = asyncio.ensure_future(with_timeout(lambda: gate, 100, scheduler=s))
        await s.advance(50)
        gate.set_result("x")
        await flush()
        assert t.result() == "x"
        assert s.count == 0
        assert s.clears == 1
        await s.advance(150)
        assert t.result() == "x"

    asyncio.run(main())


def test_error_propagates_same_object() -> None:
    boom = RuntimeError("boom")

    async def main() -> None:
        s = FakeScheduler()
        gate = asyncio.get_running_loop().create_future()
        t = asyncio.ensure_future(with_timeout(lambda: gate, 100, scheduler=s))
        await s.advance(20)
        gate.set_exception(boom)
        await flush()
        assert t.exception() is boom
        assert s.count == 0

    asyncio.run(main())


def test_awaitable_form_and_message() -> None:
    async def main() -> None:
        s = FakeScheduler()
        gate = asyncio.get_running_loop().create_future()
        t = asyncio.ensure_future(with_timeout(gate, 100, message="slow", scheduler=s))
        await s.advance(100)
        err = t.exception()
        assert isinstance(err, OperationTimeoutError)
        assert str(err) == "slow"
        assert gate.cancelled()

    asyncio.run(main())


def test_coroutine_and_non_native_awaitable() -> None:
    async def coro() -> int:
        return 5

    class Custom:
        def __await__(self) -> Any:
            return coro().__await__()

    assert run(with_timeout(coro(), 1000)) == 5
    assert run(with_timeout(Custom(), 1000)) == 5
    assert run(with_timeout(coro, 1000)) == 5


def test_fractional_ms_message() -> None:
    async def main() -> None:
        s = FakeScheduler()
        t = asyncio.ensure_future(
            with_timeout(asyncio.get_running_loop().create_future(), 1.5, scheduler=s)
        )
        await s.advance(2)
        assert str(t.exception()) == "Operation timed out after 1.5ms"

    asyncio.run(main())


def test_message_formatting_helper() -> None:
    assert str(OperationTimeoutError(100)) == "Operation timed out after 100ms"
    assert str(OperationTimeoutError(100.0)) == "Operation timed out after 100ms"
    assert str(OperationTimeoutError(1e-7)) == "Operation timed out after 1e-7ms"
    assert str(OperationTimeoutError(0.00001)) == "Operation timed out after 0.00001ms"
    assert str(OperationTimeoutError(1e21)) == "Operation timed out after 1000000000000000000000ms"
    assert str(OperationTimeoutError(5, "m")) == "m"


def test_infinity_creates_no_timer() -> None:
    async def main() -> None:
        s = FakeScheduler()

        async def op() -> int:
            return 3

        assert await with_timeout(op, math.inf, scheduler=s) == 3
        assert s.count == 0
        assert s.clears == 0

    asyncio.run(main())


@pytest.mark.parametrize("ms", [-1, math.nan, -math.inf, -0.5, 2**53])
def test_invalid_ms_value(ms: float) -> None:
    async def op() -> int:
        return 1

    with pytest.raises(ValueError):
        run(with_timeout(op, ms))


@pytest.mark.parametrize("ms", ["5", None, True, False, [1]])
def test_invalid_ms_type(ms: Any) -> None:
    async def op() -> int:
        return 1

    with pytest.raises(TypeError):
        run(with_timeout(op, ms))


def test_invalid_arguments() -> None:
    async def op() -> int:
        return 1

    bad: Any = with_timeout
    with pytest.raises(TypeError):
        run(bad(5, 10))
    with pytest.raises(TypeError):
        run(bad(None, 10))
    with pytest.raises(TypeError):
        run(bad(op, 10, message=5))
    with pytest.raises(TypeError):
        run(bad(op, 10, scheduler=object()))
    with pytest.raises(TypeError):
        run(bad(lambda: 5, 10))  # callable returning a non-awaitable


def test_sync_call_error_propagates() -> None:
    def op() -> Awaitable[int]:
        raise KeyError("sync")

    with pytest.raises(KeyError):
        run(with_timeout(op, 10))


def test_ms_zero_times_out_on_next_turn() -> None:
    async def main() -> None:
        s = FakeScheduler()
        t = asyncio.ensure_future(
            with_timeout(asyncio.get_running_loop().create_future(), 0, scheduler=s)
        )
        await flush()
        assert s.count == 1
        await s.advance(0)
        err = t.exception()
        assert isinstance(err, OperationTimeoutError)
        assert err.ms == 0

    asyncio.run(main())


def test_settled_operation_wins_over_zero() -> None:
    async def main() -> None:
        s = FakeScheduler()
        fut = asyncio.get_running_loop().create_future()
        fut.set_result("v")
        t = asyncio.ensure_future(with_timeout(fut, 0, scheduler=s))
        await flush()
        assert t.result() == "v"
        await s.advance(0)
        assert t.result() == "v"

    asyncio.run(main())


def test_outer_cancel_cancels_inner_and_clears_timer() -> None:
    async def main() -> None:
        s = FakeScheduler()
        inner = asyncio.get_running_loop().create_future()
        t = asyncio.ensure_future(with_timeout(inner, 100, scheduler=s))
        await flush()
        assert s.count == 1
        t.cancel()
        with pytest.raises(asyncio.CancelledError):
            await t
        assert inner.cancelled()
        assert s.count == 0

    asyncio.run(main())


def test_timeout_is_timeout_error_subclass() -> None:
    assert issubclass(OperationTimeoutError, TimeoutError)
    with pytest.raises(TimeoutError):
        run(with_timeout(asyncio.sleep(10), 1))


def test_default_scheduler_cancels_and_cleans_up() -> None:
    cancelled: list[bool] = []

    async def op() -> None:
        try:
            await asyncio.sleep(10)
        except asyncio.CancelledError:
            cancelled.append(True)
            raise

    with pytest.raises(OperationTimeoutError):
        run(with_timeout(op, 5))
    assert cancelled == [True]

    async def main() -> None:
        assert await with_timeout(asyncio.sleep(0, "ok"), 5000) == "ok"

    asyncio.run(main())


def test_suppressing_cancel_still_raises_after_inner_ends() -> None:
    async def main() -> None:
        s = FakeScheduler()
        release = asyncio.get_running_loop().create_future()
        finished: list[str] = []

        async def stubborn() -> str:
            try:
                await asyncio.sleep(3600)
            except asyncio.CancelledError:
                await release
                finished.append("done")
                return "late"
            return "never"

        t = asyncio.ensure_future(with_timeout(stubborn, 10, scheduler=s))
        await s.advance(10)
        assert not t.done()
        release.set_result(None)
        await flush()
        assert finished == ["done"]
        assert isinstance(t.exception(), OperationTimeoutError)

    asyncio.run(main())


def test_operation_error_during_cancel_is_swallowed() -> None:
    async def main() -> None:
        s = FakeScheduler()

        async def op() -> None:
            try:
                await asyncio.sleep(3600)
            except asyncio.CancelledError:
                raise ValueError("cleanup failed") from None

        t = asyncio.ensure_future(with_timeout(op, 10, scheduler=s))
        await s.advance(10)
        assert isinstance(t.exception(), OperationTimeoutError)

    asyncio.run(main())


def test_operation_cancelled_externally_propagates() -> None:
    async def main() -> None:
        inner = asyncio.get_running_loop().create_future()
        s = FakeScheduler()
        t = asyncio.ensure_future(with_timeout(inner, 100, scheduler=s))
        await flush()
        inner.cancel()
        await flush()
        assert t.cancelled()
        assert s.count == 0

    asyncio.run(main())


def test_scheduler_failure_cancels_task() -> None:
    class Broken:
        def set_timeout(self, callback: Callable[[], None], ms: float) -> object:
            raise RuntimeError("no timers")

        def clear_timeout(self, handle: object) -> None:  # pragma: no cover - never armed
            raise AssertionError

    async def main() -> None:
        fut = asyncio.get_running_loop().create_future()
        with pytest.raises(RuntimeError):
            await with_timeout(fut, 10, scheduler=Broken())
        assert fut.cancelled()

    asyncio.run(main())


def test_loop_scheduler_ignores_foreign_handle() -> None:
    from hsworks.with_timeout import _LoopScheduler

    async def main() -> None:
        _LoopScheduler(asyncio.get_running_loop()).clear_timeout(object())

    asyncio.run(main())


def test_readme_examples() -> None:
    async def fetch() -> str:
        return "body"

    async def main() -> None:
        assert await with_timeout(lambda: fetch(), 2000) == "body"
        res = await with_timeout(fetch(), 500, message="db query too slow")
        assert res == "body"

        async def slow() -> None:
            await asyncio.sleep(10)

        with pytest.raises(OperationTimeoutError) as info:
            await with_timeout(slow(), 5, message="db query too slow")
        assert info.value.ms == 5
        assert str(info.value) == "db query too slow"

    asyncio.run(main())


def test_readme_timeout_error_attribute() -> None:
    async def slow() -> None:
        await asyncio.sleep(10)

    async def main() -> None:
        try:
            await with_timeout(lambda: slow(), 5)
        except TimeoutError as e:
            assert e.ms == 5  # type: ignore[attr-defined]
        else:  # pragma: no cover
            raise AssertionError("expected a timeout")

    asyncio.run(main())
