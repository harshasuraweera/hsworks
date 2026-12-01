"""Memoize functions with time-to-live expiry and max size."""

from __future__ import annotations

import asyncio
import inspect
import math
import time
from collections.abc import Awaitable
from typing import Any, Callable, Generic, TypeVar

__all__ = ["Memoized", "MemoizedAsync", "memoize", "memoize_async"]

R = TypeVar("R")

_MAX_SAFE = 2**53 - 1


def _default_now() -> float:
    return time.monotonic() * 1000


def _encode_number(n: int | float) -> str:
    if isinstance(n, int):
        if abs(n) > _MAX_SAFE:
            raise TypeError("memoize: integers beyond +/-(2**53 - 1) are not supported")
        return str(n)
    if math.isnan(n):
        return "NaN"
    if math.isinf(n):
        return "Infinity" if n > 0 else "-Infinity"
    if n.is_integer():
        return str(int(n))
    return repr(n)


def _encode_item(v: object, what: str) -> str:
    if isinstance(v, str):
        return f"s{len(v)}:{v}"
    if isinstance(v, bool):
        return "b1" if v else "b0"
    if isinstance(v, (int, float)):
        return f"n{_encode_number(v)};"
    if v is None:
        return "z"
    raise TypeError(
        f"memoize: {what} must be a str, number, bool or None; pass a custom key option"
    )


class _Entry:
    __slots__ = ("stored_at", "value")

    def __init__(self, value: Any, stored_at: float) -> None:
        self.value = value
        self.stored_at = stored_at


class _Core:
    def __init__(
        self,
        name: str,
        fn: Callable[..., Any],
        ttl_ms: float,
        max_size: float,
        key: Callable[..., object] | None,
        refresh_on_get: bool,
        now: Callable[[], float] | None,
    ) -> None:
        if not callable(fn):
            raise TypeError(f"{name}: fn must be callable")
        if isinstance(ttl_ms, bool) or not isinstance(ttl_ms, (int, float)):
            raise TypeError(f"{name}: ttl_ms must be a number")
        try:
            ttl = float(ttl_ms)
        except OverflowError:
            ttl = math.inf if ttl_ms > 0 else -math.inf
        if math.isnan(ttl) or ttl < 0:
            raise ValueError(f"{name}: ttl_ms must be >= 0")
        self.ttl = ttl
        if isinstance(max_size, bool) or not isinstance(max_size, (int, float)):
            raise TypeError(f"{name}: max_size must be a number")
        if max_size != math.inf and not (
            (isinstance(max_size, int) or max_size.is_integer()) and 1 <= max_size <= _MAX_SAFE
        ):
            raise ValueError(f"{name}: max_size must be a positive integer or math.inf")
        self.max_size = max_size
        if key is not None and not callable(key):
            raise TypeError(f"{name}: key must be callable")
        if now is not None and not callable(now):
            raise TypeError(f"{name}: now must be callable")
        if not isinstance(refresh_on_get, bool):
            raise TypeError(f"{name}: refresh_on_get must be a bool")
        self.fn = fn
        self.key = key
        self.refresh = refresh_on_get
        self.clock: Callable[[], float] = now if now is not None else _default_now
        self.cache: dict[str, _Entry] = {}

    def key_of(self, args: tuple[Any, ...], kwargs: dict[str, Any]) -> str:
        if self.key is not None:
            return _encode_item(self.key(*args, **kwargs), "custom key result")
        out = [f"{len(args)}#"]
        for i, a in enumerate(args):
            out.append(_encode_item(a, f"argument {i}"))
        for name in sorted(kwargs):
            out.append(f"k{len(name)}:{name}")
            out.append(_encode_item(kwargs[name], f"argument {name!r}"))
        return "".join(out)

    def expired(self, e: _Entry, t: float) -> bool:
        return self.ttl == 0 or t - e.stored_at >= self.ttl

    def lookup(self, k: str, t: float) -> _Entry | None:
        hit = self.cache.get(k)
        if hit is None:
            return None
        if self.expired(hit, t):
            del self.cache[k]
            return None
        if self.refresh:
            hit.stored_at = t
        del self.cache[k]
        self.cache[k] = hit
        return hit

    def store(self, k: str, value: Any, t: float) -> _Entry:
        entry = _Entry(value, t)
        self.cache.pop(k, None)
        self.cache[k] = entry
        if len(self.cache) > self.max_size:
            del self.cache[next(iter(self.cache))]
        return entry

    def delete(self, args: tuple[Any, ...], kwargs: dict[str, Any]) -> bool:
        return self.cache.pop(self.key_of(args, kwargs), None) is not None

    def has(self, args: tuple[Any, ...], kwargs: dict[str, Any]) -> bool:
        t = self.clock()
        e = self.cache.get(self.key_of(args, kwargs))
        return e is not None and not self.expired(e, t)

    def size(self) -> int:
        t = self.clock()
        for k in [k for k, e in self.cache.items() if self.expired(e, t)]:
            del self.cache[k]
        return len(self.cache)


class Memoized(Generic[R]):
    """A memoized synchronous function with cache control methods."""

    def __init__(self, core: _Core) -> None:
        self._core = core

    def __call__(self, *args: Any, **kwargs: Any) -> R:
        c = self._core
        t = c.clock()
        k = c.key_of(args, kwargs)
        hit = c.lookup(k, t)
        if hit is not None:
            cached: R = hit.value
            return cached
        value: R = c.fn(*args, **kwargs)
        if inspect.iscoroutine(value):
            value.close()
            raise TypeError("memoize: coroutine function; use memoize_async")
        c.store(k, value, t)
        return value

    def delete(self, *args: Any, **kwargs: Any) -> bool:
        """Remove the entry for these arguments. Return whether one existed."""
        return self._core.delete(args, kwargs)

    def has(self, *args: Any, **kwargs: Any) -> bool:
        """Return whether an unexpired entry exists for these arguments."""
        return self._core.has(args, kwargs)

    def clear(self) -> None:
        """Remove every entry."""
        self._core.cache.clear()

    @property
    def size(self) -> int:
        """Number of unexpired entries (expired ones are removed)."""
        return self._core.size()


class MemoizedAsync(Generic[R]):
    """A memoized coroutine function with cache control methods."""

    def __init__(self, core: _Core) -> None:
        self._core = core

    async def __call__(self, *args: Any, **kwargs: Any) -> R:
        c = self._core
        t = c.clock()
        k = c.key_of(args, kwargs)
        hit = c.lookup(k, t)
        if hit is not None:
            task: asyncio.Future[R] = hit.value
        else:
            task = asyncio.ensure_future(c.fn(*args, **kwargs))
            entry = c.store(k, task, t)

            def _done(f: asyncio.Future[R]) -> None:
                failed = f.cancelled() or f.exception() is not None
                if failed and c.cache.get(k) is entry:
                    del c.cache[k]

            task.add_done_callback(_done)
        return await asyncio.shield(task)

    def delete(self, *args: Any, **kwargs: Any) -> bool:
        """Remove the entry for these arguments. Return whether one existed."""
        return self._core.delete(args, kwargs)

    def has(self, *args: Any, **kwargs: Any) -> bool:
        """Return whether an unexpired entry exists for these arguments."""
        return self._core.has(args, kwargs)

    def clear(self) -> None:
        """Remove every entry."""
        self._core.cache.clear()

    @property
    def size(self) -> int:
        """Number of unexpired entries (expired ones are removed)."""
        return self._core.size()


def memoize(
    fn: Callable[..., R],
    *,
    ttl_ms: float = math.inf,
    max_size: float = math.inf,
    key: Callable[..., object] | None = None,
    refresh_on_get: bool = False,
    now: Callable[[], float] | None = None,
) -> Memoized[R]:
    """Memoize ``fn`` with a TTL, optional LRU size limit and injectable clock.

    Default keys are built from ``str``, number, ``bool`` and ``None`` arguments
    (keyword arguments sorted by name). ``1``, ``'1'`` and ``True`` are different keys.

    Args:
        fn: Function to memoize.
        ttl_ms: Time to live in milliseconds; ``0`` never serves a cached value.
        max_size: Maximum entry count, a positive integer or ``math.inf``.
        key: Custom key function returning a str, number, bool or ``None``.
        refresh_on_get: A hit renews the age of the entry.
        now: Clock returning milliseconds; defaults to ``time.monotonic() * 1000``.

    Returns:
        A callable with ``delete``, ``has``, ``clear`` and ``size``.

    Raises:
        TypeError: Wrong option type, an unsupported argument type without a custom
            key, or ``fn`` returned a coroutine (use ``memoize_async``).
        ValueError: ``ttl_ms`` negative or NaN, or ``max_size`` not a positive integer.
    """
    return Memoized(_Core("memoize", fn, ttl_ms, max_size, key, refresh_on_get, now))


def memoize_async(
    fn: Callable[..., Awaitable[R]],
    *,
    ttl_ms: float = math.inf,
    max_size: float = math.inf,
    key: Callable[..., object] | None = None,
    refresh_on_get: bool = False,
    now: Callable[[], float] | None = None,
) -> MemoizedAsync[R]:
    """Memoize an ``async def`` function; concurrent callers share one task.

    Takes the same options and raises the same errors as :func:`memoize`.
    A cancelled caller does not cancel the shared task. Failed or cancelled
    tasks are removed from the cache.

    Returns:
        A callable returning an awaitable, with ``delete``, ``has``, ``clear`` and ``size``.
    """
    return MemoizedAsync(_Core("memoize_async", fn, ttl_ms, max_size, key, refresh_on_get, now))
