"""Same vectors as packages/js/promise-pool/test/index.test.ts."""

from __future__ import annotations

import asyncio
import math
from collections.abc import Iterator
from typing import Any

import pytest
from hsworks.promise_pool import Settled, promise_pool, promise_pool_settled


async def flush() -> None:
    for _ in range(10):
        await asyncio.sleep(0)


class Harness:
    def __init__(self, count: int) -> None:
        loop = asyncio.get_running_loop()
        self.d: dict[int, asyncio.Future[str]] = {
            i: loop.create_future() for i in range(1, count + 1)
        }
        self.started: list[int] = []
        self.cancelled: list[int] = []
        self.current = 0
        self.max = 0

    async def worker(self, item: int, index: int) -> str:
        self.started.append(item)
        self.current += 1
        self.max = max(self.max, self.current)
        try:
            return await self.d[item]
        except asyncio.CancelledError:
            self.cancelled.append(item)
            raise
        finally:
            self.current -= 1


def test_ordering_and_concurrency() -> None:
    async def main() -> None:
        h = Harness(4)
        t = asyncio.ensure_future(promise_pool([1, 2, 3, 4], h.worker, concurrency=2))
        await flush()
        assert h.started == [1, 2]
        h.d[2].set_result("r2")
        await flush()
        assert h.started == [1, 2, 3]
        h.d[1].set_result("r1")
        await flush()
        assert h.started == [1, 2, 3, 4]
        h.d[4].set_result("r4")
        h.d[3].set_result("r3")
        assert await t == ["r1", "r2", "r3", "r4"]
        assert h.max == 2

    asyncio.run(main())


def test_empty_input() -> None:
    calls: list[int] = []

    def w(x: int, i: int) -> None:
        calls.append(x)

    assert asyncio.run(promise_pool([], w)) == []
    assert asyncio.run(promise_pool_settled([], w)) == []
    assert calls == []


def test_single_and_large_concurrency() -> None:
    assert asyncio.run(promise_pool([5], lambda x, i: x * 2)) == [10]
    assert asyncio.run(promise_pool([1, 2], lambda x, i: x + 1, concurrency=50)) == [2, 3]


def test_infinite_concurrency() -> None:
    async def main() -> None:
        h = Harness(3)
        t = asyncio.ensure_future(promise_pool([1, 2, 3], h.worker, concurrency=math.inf))
        await flush()
        assert h.started == [1, 2, 3]
        for i in (1, 2, 3):
            h.d[i].set_result(f"r{i}")
        assert await t == ["r1", "r2", "r3"]

    asyncio.run(main())


def test_default_concurrency_is_four() -> None:
    async def main() -> None:
        h = Harness(6)
        t = asyncio.ensure_future(promise_pool([1, 2, 3, 4, 5, 6], h.worker))
        await flush()
        assert h.started == [1, 2, 3, 4]
        for i in range(1, 7):
            h.d[i].set_result("x")
        await t

    asyncio.run(main())


def test_lazy_generator_and_set() -> None:
    async def main() -> None:
        log: list[str] = []

        def gen() -> Iterator[int]:
            for i in range(1, 4):
                log.append(f"pull{i}")
                yield i

        loop = asyncio.get_running_loop()
        gates = [loop.create_future() for _ in range(3)]

        async def w(n: int, i: int) -> int:
            log.append(f"start{n}")
            result: int = await gates[n - 1]
            return result

        t = asyncio.ensure_future(promise_pool(gen(), w, concurrency=1))
        await flush()
        assert log == ["pull1", "start1"]
        gates[0].set_result(10)
        await flush()
        assert log == ["pull1", "start1", "pull2", "start2"]
        gates[1].set_result(20)
        await flush()
        gates[2].set_result(30)
        assert await t == [10, 20, 30]
        assert await promise_pool({1, 2, 3}, lambda x, i: x * x) == [1, 4, 9]

    asyncio.run(main())


def test_worker_receives_item_and_index() -> None:
    calls: list[tuple[str, int]] = []

    def w(item: str, index: int) -> None:
        calls.append((item, index))

    asyncio.run(promise_pool(["a", "b"], w))
    assert calls == [("a", 0), ("b", 1)]


def test_non_promise_none_and_nested_awaitables() -> None:
    assert asyncio.run(promise_pool([1, 2], lambda x, i: x)) == [1, 2]
    assert asyncio.run(promise_pool([1], lambda x, i: None)) == [None]

    async def main() -> None:
        async def inner() -> int:
            return 1

        async def outer(x: int, i: int) -> Any:
            return inner  # a function result is not called or unwrapped

        out = await promise_pool([1], outer)
        assert out == [inner]

    asyncio.run(main())


def test_sync_worker_may_return_future() -> None:
    async def main() -> None:
        loop = asyncio.get_running_loop()

        def w(x: int, i: int) -> asyncio.Future[int]:
            f: asyncio.Future[int] = loop.create_future()
            loop.call_soon(f.set_result, x + 1)
            return f

        assert await promise_pool([1, 2], w) == [2, 3]

    asyncio.run(main())


def test_100000_items_concurrency_10() -> None:
    async def w(x: int, i: int) -> int:
        return x + 1

    out = asyncio.run(promise_pool(range(100_000), w, concurrency=10))
    assert len(out) == 100_000
    assert out[99_999] == 100_000


def test_fail_fast_sync_raise_concurrency_one() -> None:
    started: list[int] = []
    err = RuntimeError("boom")

    def w(x: int, i: int) -> int:
        started.append(x)
        if x == 2:
            raise err
        return x

    with pytest.raises(RuntimeError) as info:
        asyncio.run(promise_pool([1, 2, 3], w, concurrency=1))
    assert info.value is err
    assert started == [1, 2]


def test_fail_fast_cancels_running_and_never_starts_third() -> None:
    async def main() -> None:
        h = Harness(3)
        t = asyncio.ensure_future(promise_pool([1, 2, 3], h.worker, concurrency=2))
        await flush()
        err = ValueError("fail")
        h.d[2].set_exception(err)
        with pytest.raises(ValueError) as info:
            await t
        assert info.value is err
        assert h.started == [1, 2]
        assert h.cancelled == [1]

    asyncio.run(main())


def test_same_error_object_from_two_workers() -> None:
    err = KeyError("same")

    def w(x: int, i: int) -> None:
        raise err

    with pytest.raises(KeyError) as info:
        asyncio.run(promise_pool([1, 2], w, concurrency=2))
    assert info.value is err


def test_iterator_error_on_third_pull() -> None:
    err = RuntimeError("iter")
    started: list[int] = []

    def gen() -> Iterator[int]:
        yield 1
        yield 2
        raise err

    def w(x: int, i: int) -> int:
        started.append(x)
        return x

    with pytest.raises(RuntimeError) as info:
        asyncio.run(promise_pool(gen(), w, concurrency=1))
    assert info.value is err
    assert started == [1, 2]

    with pytest.raises(RuntimeError):
        asyncio.run(promise_pool_settled(gen(), w))


def test_iter_method_raising() -> None:
    class Bad:
        def __iter__(self) -> Iterator[int]:
            raise RuntimeError("no iterator")

    with pytest.raises(RuntimeError):
        asyncio.run(promise_pool(Bad(), lambda x, i: x))  # type: ignore[arg-type]


def test_settled_collects_everything() -> None:
    err = RuntimeError("E")
    started: list[int] = []

    async def w(x: int, i: int) -> str:
        started.append(x)
        if x == 2:
            raise err
        return f"r{x}"

    out = asyncio.run(promise_pool_settled([1, 2, 3], w, concurrency=1))
    assert out == [
        Settled("fulfilled", value="r1"),
        Settled("rejected", reason=err),
        Settled("fulfilled", value="r3"),
    ]
    assert started == [1, 2, 3]


def test_settled_sync_raise() -> None:
    err = ValueError("sync")

    def w(x: int, i: int) -> int:
        if x == 1:
            raise err
        return x

    out = asyncio.run(promise_pool_settled([1, 2], w))
    assert out[0].status == "rejected" and out[0].reason is err
    assert out[1] == Settled("fulfilled", value=2)


def test_outer_cancellation_cancels_workers() -> None:
    async def main() -> None:
        h = Harness(4)
        t = asyncio.ensure_future(promise_pool([1, 2, 3, 4], h.worker, concurrency=2))
        await flush()
        t.cancel()
        with pytest.raises(asyncio.CancelledError):
            await t
        assert sorted(h.cancelled) == [1, 2]
        assert h.started == [1, 2]

    asyncio.run(main())


def test_outer_cancellation_settled() -> None:
    async def main() -> None:
        h = Harness(2)
        t = asyncio.ensure_future(promise_pool_settled([1, 2], h.worker))
        await flush()
        t.cancel()
        with pytest.raises(asyncio.CancelledError):
            await t
        assert sorted(h.cancelled) == [1, 2]

    asyncio.run(main())


def test_worker_cancelling_itself_propagates_cancelled_error() -> None:
    async def w(x: int, i: int) -> int:
        raise asyncio.CancelledError()

    with pytest.raises(asyncio.CancelledError):
        asyncio.run(promise_pool_settled([1], w))


def test_base_exception_propagates_even_when_settled() -> None:
    class Stop(BaseException):
        pass

    async def w(x: int, i: int) -> int:
        raise Stop()

    async def main() -> None:
        with pytest.raises(Stop):
            await promise_pool_settled([1], w)

    asyncio.run(main())


@pytest.mark.parametrize("c", [0, 1.5, math.nan, -1, -math.inf, 2**53, 4.0, 10**30])
def test_bad_concurrency_value(c: Any) -> None:
    with pytest.raises(ValueError):
        asyncio.run(promise_pool([1], lambda x, i: x, concurrency=c))
    with pytest.raises(ValueError):
        asyncio.run(promise_pool_settled([1], lambda x, i: x, concurrency=c))


def test_max_safe_integer_accepted() -> None:
    assert asyncio.run(promise_pool([1], lambda x, i: x, concurrency=2**53 - 1)) == [1]


@pytest.mark.parametrize("c", [True, False, "2", None])
def test_bad_concurrency_type(c: Any) -> None:
    with pytest.raises(TypeError):
        asyncio.run(promise_pool([1], lambda x, i: x, concurrency=c))


@pytest.mark.parametrize("items", ["abc", b"abc", bytearray(b"abc"), None, 5, object()])
def test_bad_items(items: Any) -> None:
    with pytest.raises(TypeError):
        asyncio.run(promise_pool(items, lambda x, i: x))
    with pytest.raises(TypeError):
        asyncio.run(promise_pool_settled(items, lambda x, i: x))


def test_bad_worker() -> None:
    with pytest.raises(TypeError):
        asyncio.run(promise_pool([1], None))  # type: ignore[arg-type]


def test_settled_is_frozen() -> None:
    s: Settled[int] = Settled("fulfilled", value=1)
    with pytest.raises(AttributeError):
        s.status = "rejected"  # type: ignore[misc]


def test_readme_examples() -> None:
    async def fetch_text(url: str, index: int) -> str:
        return f"page:{url}"

    async def load_one(i: int, index: int) -> int:
        if i == 2:
            raise RuntimeError("missing")
        return i * 10

    async def main() -> None:
        pages = await promise_pool(["a", "b", "c", "d"], fetch_text, concurrency=3)
        assert pages == ["page:a", "page:b", "page:c", "page:d"]
        outcomes = await promise_pool_settled([1, 2, 3], load_one, concurrency=5)
        assert [o.status for o in outcomes] == ["fulfilled", "rejected", "fulfilled"]
        assert outcomes[0] == Settled("fulfilled", value=10)
        assert isinstance(outcomes[1].reason, RuntimeError)

    asyncio.run(main())


def test_cancel_example() -> None:
    async def main() -> None:
        async def never(x: int, i: int) -> None:
            await asyncio.Event().wait()

        task = asyncio.ensure_future(promise_pool([1, 2], never))
        await asyncio.sleep(0)
        task.cancel()
        with pytest.raises(asyncio.CancelledError):
            await task

    asyncio.run(main())
