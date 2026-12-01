# Shared test vectors matching specs/chunkify.md and packages/js/chunkify/test/index.test.ts.
from __future__ import annotations

from typing import Any

import pytest
from hsworks.chunkify import chunk, chunk_into, partition, windows


def is_even(n: int) -> bool:
    return n % 2 == 0


CHUNK_VECTORS: list[tuple[list[int] | tuple[int, ...], int, list[list[int]]]] = [
    ([1, 2, 3, 4, 5], 2, [[1, 2], [3, 4], [5]]),
    ([], 3, []),
    ([1, 2], 5, [[1, 2]]),
    ([1, 2, 3], 1, [[1], [2], [3]]),
    ([1, 2, 3], 3, [[1, 2, 3]]),
    ((1, 2, 3, 4, 5), 2, [[1, 2], [3, 4], [5]]),
]


@pytest.mark.parametrize(("items", "size", "expected"), CHUNK_VECTORS)
def test_chunk_vectors(
    items: list[int] | tuple[int, ...], size: int, expected: list[list[int]]
) -> None:
    assert chunk(items, size) == expected


CHUNK_INTO_VECTORS: list[tuple[list[int] | tuple[int, ...], int, list[list[int]]]] = [
    ([1, 2, 3, 4, 5, 6, 7], 3, [[1, 2, 3], [4, 5], [6, 7]]),
    ([1, 2], 4, [[1], [2], [], []]),
    ([], 2, [[], []]),
    ([], 3, [[], [], []]),
    ([1, 2, 3, 4], 1, [[1, 2, 3, 4]]),
    ([1, 2, 3, 4], 4, [[1], [2], [3], [4]]),
    ((1, 2, 3, 4, 5, 6, 7), 3, [[1, 2, 3], [4, 5], [6, 7]]),
]


@pytest.mark.parametrize(("items", "count", "expected"), CHUNK_INTO_VECTORS)
def test_chunk_into_vectors(
    items: list[int] | tuple[int, ...], count: int, expected: list[list[int]]
) -> None:
    assert chunk_into(items, count) == expected


WINDOWS_VECTORS: list[tuple[list[int] | tuple[int, ...], int, dict[str, Any], list[list[int]]]] = [
    ([1, 2, 3, 4], 2, {}, [[1, 2], [2, 3], [3, 4]]),
    ([1, 2, 3, 4, 5], 3, {"step": 2}, [[1, 2, 3], [3, 4, 5]]),
    ([1, 2, 3], 2, {"step": 2, "partial": True}, [[1, 2], [3]]),
    ([1, 2, 3], 2, {"partial": True}, [[1, 2], [2, 3], [3]]),
    ([1, 2, 3, 4, 5], 1, {"step": 2}, [[1], [3], [5]]),
    ([1], 3, {}, []),
    ([], 2, {}, []),
    ([], 2, {"partial": True}, []),
    ([1, 2, 3], 5, {"partial": True}, [[1, 2, 3], [2, 3], [3]]),
    ([1, 2, 3, 4, 5], 2, {"step": 3}, [[1, 2], [4, 5]]),
    ((1, 2, 3, 4), 2, {}, [[1, 2], [2, 3], [3, 4]]),
]


@pytest.mark.parametrize(("items", "size", "kwargs", "expected"), WINDOWS_VECTORS)
def test_windows_vectors(
    items: list[int] | tuple[int, ...],
    size: int,
    kwargs: dict[str, Any],
    expected: list[list[int]],
) -> None:
    assert windows(items, size, **kwargs) == expected


def test_partition_vectors() -> None:
    assert partition([1, 2, 3, 4, 5], is_even) == ([2, 4], [1, 3, 5])
    assert partition([], is_even) == ([], [])
    assert partition((1, 2, 3, 4, 5), is_even) == ([2, 4], [1, 3, 5])


def test_readme_examples() -> None:
    assert chunk([1, 2, 3, 4, 5], 2) == [[1, 2], [3, 4], [5]]
    assert chunk_into([1, 2, 3, 4, 5, 6, 7], 3) == [[1, 2, 3], [4, 5], [6, 7]]
    assert windows([1, 2, 3, 4], 2) == [[1, 2], [2, 3], [3, 4]]
    assert windows([1, 2, 3], 2, step=2, partial=True) == [[1, 2], [3]]
    assert partition([1, 2, 3, 4, 5], lambda n: n % 2 == 0) == ([2, 4], [1, 3, 5])


def test_unicode_and_nested_elements() -> None:
    assert chunk(["😀", "é", "a\u0301"], 2) == [["😀", "é"], ["a\u0301"]]
    nested = [[1, 2], [3, 4], [5, 6]]
    result = chunk(nested, 2)
    assert result == [[[1, 2], [3, 4]], [[5, 6]]]
    assert result[0][0] is nested[0]


@pytest.mark.parametrize(
    ("items", "size", "exc"),
    [
        ("abc", 2, TypeError),
        (b"abc", 2, TypeError),
        ({1, 2, 3}, 2, TypeError),
        ({"a": 1}, 2, TypeError),
        (range(5), 2, TypeError),
        ((x for x in range(3)), 2, TypeError),
        (None, 2, TypeError),
        ([1, 2], True, TypeError),
        ([1, 2], False, TypeError),
        ([1, 2], 2.0, TypeError),
        ([1, 2], 1.5, TypeError),
        ([1, 2], float("nan"), TypeError),
        ([1, 2], float("inf"), TypeError),
        ([1, 2], "2", TypeError),
        ([1, 2], 0, ValueError),
        ([1, 2], -1, ValueError),
        ([1, 2], 2**53, ValueError),
    ],
)
def test_chunk_errors(items: Any, size: Any, exc: type[Exception]) -> None:
    with pytest.raises(exc):
        chunk(items, size)


@pytest.mark.parametrize(
    ("items", "count", "exc"),
    [
        ("abc", 2, TypeError),
        ([1, 2], True, TypeError),
        ([1, 2], 2.0, TypeError),
        ([1, 2], 0, ValueError),
        ([1, 2], -1, ValueError),
        ([1, 2], 1_000_001, ValueError),
    ],
)
def test_chunk_into_errors(items: Any, count: Any, exc: type[Exception]) -> None:
    with pytest.raises(exc):
        chunk_into(items, count)


@pytest.mark.parametrize(
    ("items", "size", "kwargs", "exc"),
    [
        ("abc", 2, {}, TypeError),
        ([1, 2], True, {}, TypeError),
        ([1, 2], 2.0, {}, TypeError),
        ([1, 2], 0, {}, ValueError),
        ([1, 2], 2, {"step": True}, TypeError),
        ([1, 2], 2, {"step": 1.0}, TypeError),
        ([1, 2], 2, {"step": 0}, ValueError),
        ([1, 2], 2, {"step": 2**53}, ValueError),
        ([1, 2], 2, {"partial": 1}, TypeError),
        ([1, 2], 2, {"partial": "true"}, TypeError),
        ([1, 2], 2, {"partial": None}, TypeError),
    ],
)
def test_windows_errors(
    items: Any, size: Any, kwargs: dict[str, Any], exc: type[Exception]
) -> None:
    with pytest.raises(exc):
        windows(items, size, **kwargs)


def test_partition_errors() -> None:
    with pytest.raises(TypeError):
        partition("abc", lambda x: True)  # type: ignore[arg-type]
    with pytest.raises(TypeError):
        partition([1, 2], "not callable")  # type: ignore[arg-type]
    with pytest.raises(TypeError):
        partition([1, 2], lambda x: 1)  # type: ignore[arg-type, return-value]
    with pytest.raises(TypeError):
        partition([1, 2], lambda x: "yes")  # type: ignore[arg-type, return-value]
    with pytest.raises(TypeError):
        partition([1, 2], lambda x: None)  # type: ignore[arg-type, return-value]
