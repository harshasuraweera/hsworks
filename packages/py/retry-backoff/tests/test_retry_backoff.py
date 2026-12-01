"""Spec: specs/retry-backoff.md. Same vectors as packages/js/retry-backoff/test/index.test.ts."""

from __future__ import annotations

import asyncio
from typing import Any

import pytest
from hsworks.retry_backoff import RetryInfo, compute_delay, retry, retry_sync


class E(Exception):
    def __init__(self, n: int) -> None:
        super().__init__(f"E{n}")
        self.n = n


def half() -> float:
    return 0.5


# (name, options, fail_first, sleeps, calls, expected 'ok' or attempt number of the rejecting E)
VECTORS: list[tuple[str, dict[str, Any], int, list[int], int, Any]] = [
    ("none", {"jitter": "none"}, 3, [100, 200, 400], 4, "ok"),
    ("full 0.5", {"jitter": "full", "random": half}, 3, [50, 100, 200], 4, "ok"),
    ("equal 0.5", {"jitter": "equal", "random": half}, 3, [75, 150, 300], 4, "ok"),
    ("full 0", {"jitter": "full", "random": lambda: 0}, 2, [0, 0], 3, "ok"),
    ("max_delay 250", {"jitter": "none", "max_delay": 250}, 3, [100, 200, 250], 4, "ok"),
    ("retries 2 exhausted", {"jitter": "none", "retries": 2}, 5, [100, 200], 3, 3),
    ("retries 0", {"retries": 0}, 1, [], 1, 1),
    ("factor 3", {"jitter": "none", "factor": 3, "initial_delay": 10}, 3, [10, 30, 90], 4, "ok"),
    ("should_retry false", {"jitter": "none", "should_retry": lambda e, n: False}, 1, [], 1, 1),
    ("should_retry n<2", {"jitter": "none", "should_retry": lambda e, n: n < 2}, 5, [100], 2, 2),
    (
        "max_delay below initial",
        {"jitter": "none", "max_delay": 30, "initial_delay": 100},
        3,
        [30, 30, 30],
        4,
        "ok",
    ),
    ("factor 1", {"jitter": "none", "factor": 1}, 3, [100, 100, 100], 4, "ok"),
    ("random 0.999999 full", {"jitter": "full", "random": lambda: 0.999999}, 1, [99], 2, "ok"),
]


class Outcome:
    def __init__(self) -> None:
        self.calls = 0
        self.sleeps: list[float] = []
        self.result: Any = None
        self.error: BaseException | None = None


def run(options: dict[str, Any], fail_first: int) -> Outcome:
    out = Outcome()

    async def fn(n: int) -> str:
        out.calls += 1
        if n <= fail_first:
            raise E(n)
        return "ok"

    async def sleep(ms: float) -> None:
        out.sleeps.append(ms)

    try:
        out.result = asyncio.run(retry(fn, sleep=sleep, **options))
    except Exception as exc:
        out.error = exc
    return out


@pytest.mark.parametrize(("name", "options", "fail_first", "sleeps", "calls", "expected"), VECTORS)
def test_vectors(
    name: str,
    options: dict[str, Any],
    fail_first: int,
    sleeps: list[int],
    calls: int,
    expected: Any,
) -> None:
    out = run(options, fail_first)
    assert out.sleeps == sleeps
    assert out.calls == calls
    if expected == "ok":
        assert out.result == "ok"
        assert out.error is None
    else:
        assert isinstance(out.error, E)
        assert out.error.n == expected


@pytest.mark.parametrize(("name", "options", "fail_first", "sleeps", "calls", "expected"), VECTORS)
def test_vectors_sync(
    name: str,
    options: dict[str, Any],
    fail_first: int,
    sleeps: list[int],
    calls: int,
    expected: Any,
) -> None:
    seen: list[float] = []
    count = [0]

    def fn(n: int) -> str:
        count[0] += 1
        if n <= fail_first:
            raise E(n)
        return "ok"

    try:
        result: Any = retry_sync(fn, sleep=seen.append, **options)
        error: BaseException | None = None
    except Exception as exc:
        result, error = None, exc
    assert seen == sleeps
    assert count[0] == calls
    if expected == "ok":
        assert result == "ok"
    else:
        assert isinstance(error, E) and error.n == expected


def test_on_retry_collector() -> None:
    infos: list[RetryInfo] = []
    out = run({"jitter": "none", "on_retry": infos.append}, 2)
    assert out.result == "ok"
    assert [(i.attempt, i.delay) for i in infos] == [(1, 100), (2, 200)]
    assert isinstance(infos[0].error, E) and infos[0].error.n == 1


def test_async_hooks_are_awaited() -> None:
    order: list[str] = []

    async def should(e: BaseException, n: int) -> bool:
        order.append("should")
        return True

    async def hook(info: RetryInfo) -> None:
        order.append("hook")

    out = run({"jitter": "none", "should_retry": should, "on_retry": hook}, 1)
    assert out.result == "ok"
    assert order == ["should", "hook"]


def test_sync_hooks_in_retry_sync() -> None:
    infos: list[RetryInfo] = []

    def fn(n: int) -> int:
        if n < 3:
            raise ValueError("x")
        return n

    assert retry_sync(fn, jitter="none", sleep=lambda ms: None, on_retry=infos.append) == 3
    assert [i.delay for i in infos] == [100, 200]


def test_compute_delay_vectors() -> None:
    assert compute_delay(1, jitter="none") == 100
    assert compute_delay(40, jitter="none") == 30000
    assert compute_delay(1, jitter="none", initial_delay=50, max_delay=20) == 20


def test_compute_delay_parity_vectors() -> None:
    cases: list[tuple[int, dict[str, Any], Any]] = [
        (1, {"jitter": "equal", "random": lambda: 1 / 3, "initial_delay": 7, "factor": 1.5}, 4),
        (5, {"jitter": "equal", "random": lambda: 0.999999, "initial_delay": 7, "factor": 1.5}, 35),
        (
            9,
            {
                "jitter": "full",
                "random": lambda: 0.123456789,
                "initial_delay": 13,
                "factor": 1.7,
                "max_delay": 5000,
            },
            111,
        ),
        (2**53 - 1, {"jitter": "none", "factor": 1.0000000001}, 30000),
        (
            3000,
            {"jitter": "none", "initial_delay": 1, "factor": 1.01, "max_delay": 1e9},
            1_000_000_000,
        ),
        (2000, {"jitter": "none", "initial_delay": 1, "factor": 1.001, "max_delay": 1e9}, 7),
        (
            10,
            {
                "jitter": "full",
                "random": half,
                "initial_delay": 0.5,
                "factor": 1,
                "max_delay": 1000,
            },
            0,
        ),
        (
            7,
            {"jitter": "none", "initial_delay": 1e300, "factor": 10, "max_delay": 1e308},
            9.999999999999999e305,
        ),
    ]
    for n, options, expected in cases:
        assert float(compute_delay(n, **options)) == float(expected)


def test_passes_attempt_and_returns_sync_values() -> None:
    seen: list[int] = []

    def fn(n: int) -> int:
        seen.append(n)
        if n < 3:
            raise RuntimeError("x")
        return n * 10

    async def sleep(ms: float) -> None:
        return None

    assert asyncio.run(retry(fn, sleep=sleep)) == 30
    assert seen == [1, 2, 3]


def test_same_error_object() -> None:
    err = RuntimeError("boom")

    def fn(n: int) -> None:
        raise err

    with pytest.raises(RuntimeError) as info:
        retry_sync(fn, retries=1, sleep=lambda ms: None, jitter="none")
    assert info.value is err


def test_non_error_style_exceptions() -> None:
    class Odd(Exception):
        pass

    def fn(n: int) -> None:
        raise Odd()

    with pytest.raises(Odd):
        retry_sync(fn, retries=0)


def test_should_retry_and_on_retry_errors_propagate() -> None:
    boom = ValueError("hook")

    def always(n: int) -> None:
        raise RuntimeError("a")

    def bad(e: BaseException, n: int) -> bool:
        raise boom

    def bad_hook(info: RetryInfo) -> None:
        raise boom

    with pytest.raises(ValueError) as a:
        retry_sync(always, should_retry=bad)
    assert a.value is boom
    with pytest.raises(ValueError) as b:
        retry_sync(always, on_retry=bad_hook, sleep=lambda ms: None)
    assert b.value is boom

    async def go() -> None:
        async def sleep(ms: float) -> None:
            return None

        await retry(always, on_retry=bad_hook, sleep=sleep)

    with pytest.raises(ValueError):
        asyncio.run(go())


def test_sleep_zero_is_called() -> None:
    sleeps: list[float] = []

    def fn(n: int) -> None:
        if n < 2:
            raise RuntimeError("x")

    retry_sync(fn, initial_delay=0, sleep=sleeps.append)
    assert sleeps == [0]


def test_random_drawn_once_per_delay() -> None:
    draws = [0]

    def rnd() -> float:
        draws[0] += 1
        return 0.5

    run({"jitter": "full", "random": rnd}, 3)
    assert draws[0] == 3
    draws[0] = 0
    run({"jitter": "none", "random": rnd}, 3)
    assert draws[0] == 0


def test_huge_retries_and_factor_do_not_overflow() -> None:
    out = run({"jitter": "none", "retries": 2**53 - 1, "factor": 1e300}, 6)
    assert out.sleeps == [100, 30000, 30000, 30000, 30000, 30000]


def test_readme_example() -> None:
    calls = [0]

    async def fetch_json(attempt: int) -> dict[str, bool]:
        calls[0] += 1
        if calls[0] < 3:
            raise ConnectionError("network")
        return {"ok": True}

    sleeps: list[float] = []

    async def sleep(ms: float) -> None:
        sleeps.append(ms)

    data = asyncio.run(
        retry(fetch_json, retries=4, initial_delay=200, jitter="full", sleep=sleep, random=half)
    )
    assert data == {"ok": True}
    assert sleeps == [100, 200]

    state = [0]

    def flaky(attempt: int) -> str:
        state[0] += 1
        if state[0] < 2:
            raise ConnectionError("x")
        return "value"

    assert retry_sync(flaky, retries=2, jitter="none", sleep=lambda ms: None) == "value"


def test_default_sleeps_really_wait() -> None:
    def fn(n: int) -> str:
        if n < 2:
            raise RuntimeError("x")
        return "done"

    assert retry_sync(fn, initial_delay=1, jitter="none") == "done"
    assert asyncio.run(retry(fn, initial_delay=1, jitter="none")) == "done"


def test_sync_fn_result_not_awaitable() -> None:
    assert asyncio.run(retry(lambda n: 5)) == 5


def test_cancellation_is_not_retried() -> None:
    async def scenario() -> tuple[int, bool]:
        calls = [0]
        started = asyncio.Event()
        seen_by_should_retry = [False]

        def fn(n: int) -> None:
            calls[0] += 1
            raise RuntimeError("x")

        def should(e: BaseException, n: int) -> bool:
            seen_by_should_retry[0] = isinstance(e, asyncio.CancelledError)
            return True

        async def sleep(ms: float) -> None:
            started.set()
            await asyncio.Event().wait()

        task = asyncio.ensure_future(retry(fn, sleep=sleep, should_retry=should))
        await started.wait()
        task.cancel()
        with pytest.raises(asyncio.CancelledError):
            await task
        return calls[0], seen_by_should_retry[0]

    assert asyncio.run(scenario()) == (1, False)


def test_cancellation_inside_fn_and_base_exceptions_propagate() -> None:
    async def inside_fn() -> None:
        async def fn(n: int) -> None:
            raise asyncio.CancelledError()

        await retry(fn)

    with pytest.raises(asyncio.CancelledError):
        asyncio.run(inside_fn())

    def interrupt(n: int) -> None:
        raise KeyboardInterrupt()

    with pytest.raises(KeyboardInterrupt):
        retry_sync(interrupt)

    async def interrupt_async() -> None:
        await retry(interrupt)

    with pytest.raises(KeyboardInterrupt):
        asyncio.run(interrupt_async())


def test_type_errors() -> None:
    def ok(n: int) -> int:
        return 1

    bad_kwargs: list[dict[str, Any]] = [
        {"retries": "3"},
        {"retries": True},
        {"retries": None},
        {"initial_delay": "1"},
        {"initial_delay": True},
        {"factor": None},
        {"max_delay": False},
        {"jitter": 1},
        {"jitter": None},
        {"should_retry": "x"},
        {"on_retry": 1},
        {"sleep": {}},
        {"random": 1},
    ]
    for kwargs in bad_kwargs:
        with pytest.raises(TypeError):
            retry_sync(ok, **kwargs)
        with pytest.raises(TypeError):
            asyncio.run(retry(ok, **kwargs))
    with pytest.raises(TypeError):
        retry_sync("x")  # type: ignore[arg-type]
    with pytest.raises(TypeError):
        asyncio.run(retry(None))  # type: ignore[arg-type]


def test_value_errors() -> None:
    def ok(n: int) -> int:
        return 1

    bad_kwargs: list[dict[str, Any]] = [
        {"retries": -1},
        {"retries": 1.5},
        {"retries": 2**53},
        {"retries": float("nan")},
        {"retries": float("inf")},
        {"initial_delay": -1},
        {"initial_delay": float("inf")},
        {"initial_delay": 10**400},
        {"max_delay": -1},
        {"max_delay": float("nan")},
        {"factor": 0.5},
        {"factor": float("inf")},
        {"jitter": "bogus"},
        {"jitter": "FULL"},
    ]
    for kwargs in bad_kwargs:
        with pytest.raises(ValueError):
            retry_sync(ok, **kwargs)
        with pytest.raises(ValueError):
            asyncio.run(retry(ok, **kwargs))


def test_integral_float_retries_accepted() -> None:
    assert retry_sync(lambda n: 1, retries=2.0) == 1
    assert retry_sync(lambda n: 1, retries=2**53 - 1) == 1


def test_random_out_of_range_is_value_error() -> None:
    for value in (1, -0.1, 2, float("nan")):
        out = run({"jitter": "full", "random": lambda v=value: v}, 1)  # type: ignore[misc]
        assert isinstance(out.error, ValueError)
        assert out.calls == 1


def test_random_non_number_is_type_error() -> None:
    with pytest.raises(TypeError):
        compute_delay(1, random=lambda: "0.5")  # type: ignore[arg-type, return-value]
    with pytest.raises(TypeError):
        compute_delay(1, random=lambda: True)


def test_compute_delay_validation() -> None:
    with pytest.raises(TypeError):
        compute_delay("1")  # type: ignore[arg-type]
    with pytest.raises(TypeError):
        compute_delay(True)
    with pytest.raises(TypeError):
        compute_delay(1.5)  # type: ignore[arg-type]
    for n in (0, -1, 2**53):
        with pytest.raises(ValueError):
            compute_delay(n)
    with pytest.raises(ValueError):
        compute_delay(1, jitter="nope")
    with pytest.raises(ValueError):
        compute_delay(1, factor=0)


def test_compute_delay_defaults_within_bounds() -> None:
    d = compute_delay(3)
    assert isinstance(d, int)
    assert 0 <= d < 400
