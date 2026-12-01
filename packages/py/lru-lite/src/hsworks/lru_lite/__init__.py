"""A small, fast least-recently-used cache."""

from __future__ import annotations

import math
from collections import OrderedDict
from collections.abc import Iterator
from typing import Any, Callable, Generic, TypeVar

__all__ = ["LRUCache"]

K = TypeVar("K")
V = TypeVar("V")

_MAX_SAFE = 2**53 - 1
_MISSING: Any = object()


def _check_max_size(max_size: object) -> int:
    if isinstance(max_size, bool) or not isinstance(max_size, (int, float)):
        raise TypeError("max_size must be an int")
    if isinstance(max_size, float):
        if not math.isfinite(max_size) or not max_size.is_integer():
            raise ValueError("max_size must be a positive integer no greater than 2**53 - 1")
        max_size = int(max_size)
    if max_size < 1 or max_size > _MAX_SAFE:
        raise ValueError("max_size must be a positive integer no greater than 2**53 - 1")
    return max_size


class LRUCache(Generic[K, V]):
    """A least-recently-used cache with a fixed maximum size and O(1) operations.

    Keys follow ``dict`` semantics (``hash`` and ``==``), so ``1``, ``1.0`` and
    ``True`` are the same key. ``keys``, ``values`` and ``entries`` return
    snapshots, most recently used first.

    Raises:
        TypeError: If ``max_size`` is not an int (or is a bool), or ``on_evict`` is not callable.
        ValueError: If ``max_size`` is not a positive integer no greater than ``2**53 - 1``.
    """

    def __init__(
        self,
        max_size: int,
        *,
        on_evict: Callable[[K, V], None] | None = None,
    ) -> None:
        self._max_size = _check_max_size(max_size)
        if on_evict is not None and not callable(on_evict):
            raise TypeError("on_evict must be callable")
        self._on_evict = on_evict
        # Least recently used entry first.
        self._data: OrderedDict[K, V] = OrderedDict()

    @property
    def max_size(self) -> int:
        """Maximum number of entries."""
        return self._max_size

    def get(self, key: K, default: V | None = None) -> V | None:
        """Return the value for ``key`` and mark it most recently used, or ``default`` on a miss.

        Raises:
            TypeError: If ``key`` is unhashable.
        """
        value = self._data.get(key, _MISSING)
        if value is _MISSING:
            return default
        self._data.move_to_end(key)
        return value  # type: ignore[no-any-return]

    def peek(self, key: K, default: V | None = None) -> V | None:
        """Return the value for ``key`` without changing recency, or ``default`` on a miss.

        Raises:
            TypeError: If ``key`` is unhashable.
        """
        return self._data.get(key, default)

    def has(self, key: K) -> bool:
        """Return whether ``key`` is present, without changing recency.

        Raises:
            TypeError: If ``key`` is unhashable.
        """
        return key in self._data

    def set(self, key: K, value: V) -> LRUCache[K, V]:
        """Store ``value`` under ``key`` as the most recently used entry.

        If the cache then exceeds its maximum size, the least recently used entry
        is removed and passed to ``on_evict``. Replacing an existing key never
        evicts. An exception from ``on_evict`` propagates after the cache is
        already consistent.

        Raises:
            TypeError: If ``key`` is unhashable.
        """
        data = self._data
        if key in data:
            data[key] = value
            data.move_to_end(key)
            return self
        data[key] = value
        if len(data) > self._max_size:
            self._evict(len(data) - self._max_size)
        return self

    def delete(self, key: K) -> bool:
        """Remove ``key`` without calling ``on_evict``. Return whether it existed.

        Raises:
            TypeError: If ``key`` is unhashable.
        """
        if key in self._data:
            del self._data[key]
            return True
        return False

    def clear(self) -> None:
        """Remove every entry without calling ``on_evict``."""
        self._data.clear()

    def resize(self, max_size: int) -> None:
        """Change the maximum size, evicting from the least recently used end if it shrinks.

        Raises:
            TypeError: If ``max_size`` is not an int (or is a bool).
            ValueError: If ``max_size`` is not a positive integer no greater than ``2**53 - 1``.
        """
        self._max_size = _check_max_size(max_size)
        if len(self._data) > self._max_size:
            self._evict(len(self._data) - self._max_size)

    def keys(self) -> list[K]:
        """Return a snapshot of the keys, most recently used first."""
        return list(reversed(self._data))

    def values(self) -> list[V]:
        """Return a snapshot of the values, most recently used first."""
        return [self._data[k] for k in reversed(self._data)]

    def entries(self) -> list[tuple[K, V]]:
        """Return a snapshot of ``(key, value)`` pairs, most recently used first."""
        return [(k, self._data[k]) for k in reversed(self._data)]

    def __len__(self) -> int:
        return len(self._data)

    def __contains__(self, key: object) -> bool:
        return key in self._data

    def __getitem__(self, key: K) -> V:
        value = self.get(key, _MISSING)
        if value is _MISSING:
            raise KeyError(key)
        return value  # type: ignore[return-value]

    def __setitem__(self, key: K, value: V) -> None:
        self.set(key, value)

    def __delitem__(self, key: K) -> None:
        if not self.delete(key):
            raise KeyError(key)

    def __iter__(self) -> Iterator[K]:
        return iter(self.keys())

    def _evict(self, count: int) -> None:
        removed = [self._data.popitem(last=False) for _ in range(count)]
        if self._on_evict is not None:
            for key, value in removed:
                self._on_evict(key, value)
