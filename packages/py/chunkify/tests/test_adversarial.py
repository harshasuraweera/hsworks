from __future__ import annotations

import time
from typing import Any

import pytest
from hsworks.chunkify import chunk, chunk_into, partition, windows


class CustomError(Exception):
    pass


def test_max_safe_int_and_count_boundaries() -> None:
    max_safe = 2**53 - 1
    assert chunk([1, 2, 3], max_safe) == [[1, 2, 3]]
    assert windows([1, 2, 3], max_safe) == []
    assert windows([1, 2, 3], max_safe, partial=True) == [[1, 2, 3], [2, 3], [3]]
    assert windows([1, 2, 3], 2, step=max_safe, partial=True) == [[1, 2]]
    assert windows([1, 2, 3], max_safe, step=max_safe, partial=True) == [[1, 2, 3]]

    with pytest.raises(ValueError):
        chunk([1], max_safe + 1)
    with pytest.raises(ValueError):
        windows([1], max_safe + 1)
    with pytest.raises(ValueError):
        windows([1], 1, step=max_safe + 1)

    res = chunk_into([1, 2], 1_000_000)
    assert len(res) == 1_000_000
    assert res[0] == [1]
    assert res[1] == [2]
    assert res[2] == []
    assert res[-1] == []
    with pytest.raises(ValueError):
        chunk_into([1, 2], 1_000_001)


def test_never_mutates_input_and_always_returns_fresh_lists() -> None:
    items = [1, 2, 3, 4]
    c = chunk(items, 4)
    assert c[0] is not items
    c[0].append(99)
    assert items == [1, 2, 3, 4]

    w = windows(items, 4)
    assert w[0] is not items

    m, nm = partition(items, lambda _: True)
    assert m is not items
    assert nm == []

    # Tuple inputs produce list outputs
    tup = (1, 2, 3)
    assert type(chunk(tup, 2)[0]) is list
    assert type(chunk_into(tup, 2)[0]) is list
    assert type(windows(tup, 2)[0]) is list
    pm, pnm = partition(tup, lambda x: x > 1)
    assert type(pm) is list
    assert type(pnm) is list


def test_preserves_element_references_and_handles_special_values() -> None:
    sentinel_a = {"k": "a"}
    sentinel_b = [1, 2]
    items: list[Any] = [sentinel_a, None, sentinel_b, "__proto__", "constructor"]
    c = chunk(items, 2)
    assert c[0][0] is sentinel_a
    assert c[0][1] is None
    assert c[1][0] is sentinel_b

    w = windows(items, 2, step=2, partial=True)
    assert w[0][0] is sentinel_a
    assert w[2] == ["constructor"]


def test_partition_predicate_contract() -> None:
    seen_args: list[tuple[Any, ...]] = []

    def check(*args: Any) -> bool:
        seen_args.append(args)
        return args[0] == "b"

    res = partition(["a", "b", "c"], check)
    assert seen_args == [("a",), ("b",), ("c",)]
    assert res == (["b"], ["a", "c"])

    def boom(x: int) -> bool:
        if x == 2:
            raise CustomError("boom")
        return True

    with pytest.raises(CustomError):
        partition([1, 2, 3], boom)

    for bad in (0, 1, "", "true", [], {}, None, object()):
        with pytest.raises(TypeError):
            partition([1], lambda _, val=bad: val)  # type: ignore[arg-type, return-value]


def test_partition_with_mutating_predicate() -> None:
    items = [1, 2, 3]
    calls = 0

    def append_pred(x: int) -> bool:
        nonlocal calls
        calls += 1
        items.append(x + 10)
        return x % 2 == 0

    yes, no = partition(items, append_pred)
    assert calls == 3
    assert yes == [2]
    assert no == [1, 3]

    items_pop = [1, 2, 3, 4]

    def pop_pred(x: int) -> bool:
        if items_pop:
            items_pop.pop()
        return x % 2 == 1

    yes2, no2 = partition(items_pop, pop_pred)
    assert yes2 == [1]
    assert no2 == [2]


def test_large_input_performance() -> None:
    big = list(range(1_000_000))
    t0 = time.monotonic()

    c = chunk(big, 100)
    assert len(c) == 10_000
    assert len(c[-1]) == 100

    ci = chunk_into(big, 7)
    assert len(ci) == 7
    assert len(ci[0]) == 142_858
    assert len(ci[6]) == 142_857

    w = windows(big, 100, step=100)
    assert len(w) == 10_000

    evens, odds = partition(big, lambda x: (x & 1) == 0)
    assert len(evens) == 500_000
    assert len(odds) == 500_000

    elapsed = time.monotonic() - t0
    assert elapsed < 2.0


def test_cross_language_parity_vectors() -> None:
    assert chunk([1, 2, 3, 4, 5, 6], 4) == [[1, 2, 3, 4], [5, 6]]
    assert chunk_into([1, 2, 3, 4, 5], 2) == [[1, 2, 3], [4, 5]]
    assert windows([1, 2, 3, 4, 5], 3, step=3, partial=False) == [[1, 2, 3]]
    assert windows([1, 2, 3, 4, 5], 3, step=3, partial=True) == [[1, 2, 3], [4, 5]]
    assert windows([1, 2, 3, 4, 5], 2, step=4, partial=False) == [[1, 2]]
    assert windows([1, 2, 3, 4, 5], 2, step=4, partial=True) == [[1, 2], [5]]
    assert partition([0, 1, 2, 3, 4], lambda n: n > 2) == ([3, 4], [0, 1, 2])
