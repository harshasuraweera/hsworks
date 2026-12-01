"""Split sequences into chunks, windows and partitions."""

from __future__ import annotations

from collections.abc import Callable, Sequence
from itertools import islice
from typing import TypeVar

__all__ = ["chunk", "chunk_into", "partition", "windows"]

T = TypeVar("T")

_MAX_SAFE_INT = 2**53 - 1
_MAX_COUNT = 1_000_000


def _assert_sequence(items: Sequence[T], fn_name: str) -> None:
    if not isinstance(items, (list, tuple)):
        raise TypeError(
            f"{fn_name}: expected items to be a list or tuple, got {type(items).__name__}"
        )


def _assert_positive_int(value: object, name: str, max_val: int, fn_name: str) -> int:
    if isinstance(value, bool) or not isinstance(value, int):
        raise TypeError(f"{fn_name}: {name} must be an int, got {type(value).__name__}")
    if value < 1 or value > max_val:
        raise ValueError(f"{fn_name}: {name} must be an int between 1 and {max_val}")
    return value


def chunk(items: Sequence[T], size: int) -> list[list[T]]:
    """Split `items` into consecutive chunks of `size` elements.

    Only the final chunk may be shorter than `size`.

    Raises:
        TypeError: If `items` is not a list or tuple, or `size` is not an int (or is a bool).
        ValueError: If `size` is not between 1 and ``2**53 - 1``.
    """
    _assert_sequence(items, "chunk")
    chunk_size = _assert_positive_int(size, "size", _MAX_SAFE_INT, "chunk")

    n = len(items)
    if n == 0:
        return []

    if isinstance(items, list):
        return [items[i : i + chunk_size] for i in range(0, n, chunk_size)]
    return [list(items[i : i + chunk_size]) for i in range(0, n, chunk_size)]


def chunk_into(items: Sequence[T], count: int) -> list[list[T]]:
    """Split `items` into exactly `count` balanced chunks, preserving order.

    When ``len(items)`` is not divisible by `count`, the first ``len(items) % count``
    chunks receive one extra element. Trailing chunks are empty when ``len(items) < count``.

    Raises:
        TypeError: If `items` is not a list or tuple, or `count` is not an int (or is a bool).
        ValueError: If `count` is not between 1 and 1,000,000.
    """
    _assert_sequence(items, "chunk_into")
    num_chunks = _assert_positive_int(count, "count", _MAX_COUNT, "chunk_into")

    n = len(items)
    base, extra = divmod(n, num_chunks)

    result: list[list[T]] = []
    offset = 0
    for i in range(num_chunks):
        length = base + 1 if i < extra else base
        end = offset + length
        result.append(items[offset:end] if isinstance(items, list) else list(items[offset:end]))
        offset = end
    return result


def windows(
    items: Sequence[T],
    size: int,
    *,
    step: int = 1,
    partial: bool = False,
) -> list[list[T]]:
    """Generate sliding windows of `size` elements across `items`.

    Window ``k`` starts at index ``k * step``. By default only full windows of length
    `size` are returned; pass ``partial=True`` to include trailing shorter windows.

    Raises:
        TypeError: If `items` is not a list or tuple, `size` or `step` is not an int
            (or is a bool), or `partial` is not a bool.
        ValueError: If `size` or `step` is not between 1 and ``2**53 - 1``.
    """
    _assert_sequence(items, "windows")
    win_size = _assert_positive_int(size, "size", _MAX_SAFE_INT, "windows")
    win_step = _assert_positive_int(step, "step", _MAX_SAFE_INT, "windows")
    if not isinstance(partial, bool):
        raise TypeError(f"windows: partial must be a bool, got {type(partial).__name__}")

    n = len(items)
    if n == 0 or (not partial and win_size > n):
        return []

    result: list[list[T]] = []
    if partial:
        for start in range(0, n, win_step):
            end = n if win_size > n - start else start + win_size
            result.append(items[start:end] if isinstance(items, list) else list(items[start:end]))
    else:
        for start in range(0, n - win_size + 1, win_step):
            end = start + win_size
            result.append(items[start:end] if isinstance(items, list) else list(items[start:end]))
    return result


def partition(items: Sequence[T], predicate: Callable[[T], bool]) -> tuple[list[T], list[T]]:
    """Split `items` into ``(matching, non_matching)`` according to `predicate`.

    `predicate` is called once per element in order with only the element.

    Raises:
        TypeError: If `items` is not a list or tuple, `predicate` is not callable,
            or `predicate` returns a non-bool value.
    """
    _assert_sequence(items, "partition")
    if not callable(predicate):
        raise TypeError(f"partition: predicate must be callable, got {type(predicate).__name__}")

    matching: list[T] = []
    non_matching: list[T] = []
    for item in islice(items, len(items)):
        matched = predicate(item)
        if not isinstance(matched, bool):
            raise TypeError(
                f"partition: predicate must return a bool, got {type(matched).__name__}"
            )
        if matched:
            matching.append(item)
        else:
            non_matching.append(item)
    return matching, non_matching
