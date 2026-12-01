"""Run async tasks with a concurrency limit and ordered results."""

from __future__ import annotations

import asyncio
import inspect
import math
from collections import deque
from collections.abc import Awaitable, Callable, Iterable
from dataclasses import dataclass
from typing import Any, Generic, TypeVar, cast

__all__ = ["Settled", "promise_pool", "promise_pool_settled"]

T = TypeVar("T")
R = TypeVar("R")

_DEFAULT_CONCURRENCY = 4
_MAX_SAFE_INTEGER = 2**53 - 1


@dataclass(frozen=True)
class Settled(Generic[R]):
    """Outcome of one item in :func:`promise_pool_settled`.

    ``status`` is ``"fulfilled"`` (``value`` holds the result) or ``"rejected"``
    (``reason`` holds the exception).
    """

    status: str
    value: R | None = None
    reason: BaseException | None = None


def _validate(items: Any, worker: object, concurrency: object) -> float:
    if isinstance(items, (str, bytes, bytearray)):
        raise TypeError("items must be an iterable that is not a string or bytes")
    try:
        iter(items)
    except TypeError:
        raise TypeError("items must be an iterable that is not a string or bytes") from None
    if not callable(worker):
        raise TypeError("worker must be callable")
    if isinstance(concurrency, bool) or not isinstance(concurrency, (int, float)):
        raise TypeError("concurrency must be a positive integer or math.inf")
    if isinstance(concurrency, float):
        if concurrency != math.inf:
            raise ValueError("concurrency must be a positive integer or math.inf")
        return concurrency
    if concurrency < 1 or concurrency > _MAX_SAFE_INTEGER:
        raise ValueError("concurrency must be a positive integer or math.inf")
    return concurrency


async def _invoke(worker: Callable[[Any, int], Any], item: Any, index: int) -> Any:
    result = worker(item, index)
    if inspect.isawaitable(result):
        return await result
    return result


async def _cancel_all(tasks: dict[asyncio.Future[Any], int]) -> None:
    if not tasks:
        return
    for task in tasks:
        task.cancel()
    await asyncio.gather(*tasks, return_exceptions=True)


async def _run(
    items: Iterable[Any],
    worker: Callable[[Any, int], Any],
    concurrency: float,
    settled: bool,
) -> list[Any]:
    iterator = iter(items)
    loop = asyncio.get_running_loop()
    running: dict[asyncio.Future[Any], int] = {}
    finished: deque[asyncio.Future[Any]] = deque()
    waiter: list[asyncio.Future[None] | None] = [None]
    outcomes: dict[int, Any] = {}
    next_index = 0
    exhausted = False

    def on_done(task: asyncio.Future[Any]) -> None:
        finished.append(task)
        pending = waiter[0]
        if pending is not None and not pending.done():
            pending.set_result(None)

    try:
        while True:
            while not exhausted and len(running) < concurrency:
                try:
                    item = next(iterator)
                except StopIteration:
                    exhausted = True
                    break
                task = asyncio.ensure_future(_invoke(worker, item, next_index))
                running[task] = next_index
                next_index += 1
                task.add_done_callback(on_done)
            if not running:
                break
            while not finished:
                wake = loop.create_future()
                waiter[0] = wake
                await wake
            done = finished.popleft()
            index = running.pop(done)
            if done.cancelled():
                raise asyncio.CancelledError()
            error = done.exception()
            if error is None:
                value = done.result()
                outcomes[index] = Settled("fulfilled", value=value) if settled else value
            elif isinstance(error, Exception) and settled:
                outcomes[index] = Settled("rejected", reason=error)
            else:
                raise error
    finally:
        waiter[0] = None
        await _cancel_all(running)
    return [outcomes[i] for i in range(next_index)]


async def promise_pool(
    items: Iterable[T],
    worker: Callable[[T, int], R | Awaitable[R]],
    *,
    concurrency: float = _DEFAULT_CONCURRENCY,
) -> list[R]:
    """Run ``worker(item, index)`` over ``items`` with at most ``concurrency`` running at once.

    Items are pulled lazily, one per free slot, and results are returned in input
    order. The first exception raised by a worker (or by the iterator) stops the
    pool: no further item starts, running workers are cancelled and awaited, and
    that exception is raised. ``worker`` may be sync (called inline, blocking the
    loop) or async.

    Args:
        items: Iterable of items; not ``str``, ``bytes`` or ``bytearray``.
        worker: ``worker(item, index)`` where ``index`` is the zero-based pull order.
        concurrency: Positive int up to ``2**53 - 1``, or ``math.inf``. Default 4.

    Returns:
        The results in input order.

    Raises:
        TypeError: ``items`` is not an iterable (or is a string/bytes), ``worker``
            is not callable, or ``concurrency`` is not a number (``bool`` included).
        ValueError: ``concurrency`` is zero, negative, fractional, NaN, a finite float
            or above ``2**53 - 1``.
        asyncio.CancelledError: The task running the pool was cancelled.
        Exception: The first worker or iterator exception, unchanged.
    """
    limit = _validate(items, worker, concurrency)
    return cast("list[R]", await _run(items, worker, limit, False))


async def promise_pool_settled(
    items: Iterable[T],
    worker: Callable[[T, int], R | Awaitable[R]],
    *,
    concurrency: float = _DEFAULT_CONCURRENCY,
) -> list[Settled[R]]:
    """Like :func:`promise_pool`, but return one :class:`Settled` per item.

    Every item is attempted. Worker ``Exception`` instances are captured as
    ``Settled("rejected", reason=...)``; iterator errors and cancellation still
    propagate.

    Args:
        items: Iterable of items; not ``str``, ``bytes`` or ``bytearray``.
        worker: ``worker(item, index)``.
        concurrency: Positive int up to ``2**53 - 1``, or ``math.inf``. Default 4.

    Returns:
        One outcome per item, in input order.

    Raises:
        TypeError: Same conditions as :func:`promise_pool`.
        ValueError: Same conditions as :func:`promise_pool`.
        asyncio.CancelledError: The task running the pool was cancelled.
        Exception: An exception raised by the iterator.
    """
    limit = _validate(items, worker, concurrency)
    return cast("list[Settled[R]]", await _run(items, worker, limit, True))
