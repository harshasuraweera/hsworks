from __future__ import annotations

import time
from typing import Any

import pytest
from hsworks.lru_lite import LRUCache

PARITY = "1,7,17,31,3,27|502:410357817"


def run_script(max_size: int, ops: int) -> str:
    state = 12345
    mask = 0x7FFFFFFF

    def nxt() -> int:
        nonlocal state
        state = (state * 1103515245 + 12345) & mask
        return state

    evicted: list[int] = []
    cache: LRUCache[int, int] = LRUCache(max_size, on_evict=lambda k, v: evicted.append(k))
    model: list[int] = []
    model_evicted: list[int] = []
    for i in range(ops):
        op = nxt() % 3
        key = nxt() % 40
        if op == 0:
            cache.set(key, i)
            if key in model:
                model.remove(key)
            model.insert(0, key)
            if len(model) > max_size:
                model_evicted.append(model.pop())
        elif op == 1:
            hit = cache.get(key) is not None
            assert hit == (key in model)
            if key in model:
                model.remove(key)
                model.insert(0, key)
        else:
            had = cache.delete(key)
            assert had == (key in model)
            if key in model:
                model.remove(key)
    assert cache.keys() == model
    assert evicted == model_evicted
    h = 2166136261
    for k in evicted:
        h = ((h ^ k) * 16777619) & 0xFFFFFFFF
    return ",".join(map(str, cache.keys())) + f"|{len(evicted)}:{h}"


def test_matches_javascript_output() -> None:
    assert run_script(6, 3000) == PARITY


def test_hostile_volume_is_linear() -> None:
    start = time.monotonic()
    cache: LRUCache[str, int] = LRUCache(1000)
    for i in range(200000):
        cache.set(f"k{i % 5000}", i)
    for i in range(200000):
        cache.get(f"k{i % 5000}")
    assert len(cache) == 1000
    assert time.monotonic() - start < 30


def test_large_cache_resize() -> None:
    count = 0

    def bump(k: int, v: int) -> None:
        nonlocal count
        count += 1

    small: LRUCache[int, int] = LRUCache(150000, on_evict=bump)
    for i in range(150000):
        small.set(i, i)
    small.resize(1)
    assert count == 149999
    assert small.keys() == [149999]


def test_hostile_string_keys() -> None:
    cache: LRUCache[str, Any] = LRUCache(10)
    hostile = ["__proto__", "constructor", "prototype", "toString", "hasOwnProperty", "valueOf"]
    for k in hostile:
        cache.set(k, {"polluted": True})
    for k in hostile:
        assert cache.get(k) == {"polluted": True}
    assert cache.keys() == list(reversed(hostile))


def test_safe_integer_boundaries() -> None:
    top = 2**53 - 1
    assert LRUCache(top).max_size == top
    for bad in (top + 1, 2**64, 10**400, -0.0, 1e300):
        with pytest.raises(ValueError):
            LRUCache(bad)
    cache: LRUCache[int, int] = LRUCache(top)
    cache.set(1, 1)
    with pytest.raises(ValueError):
        cache.resize(top + 2)
    assert cache.max_size == top


def test_on_evict_error_during_resize() -> None:
    def boom(k: int, v: int) -> None:
        raise RuntimeError("nope")

    cache: LRUCache[int, int] = LRUCache(5, on_evict=boom)
    for i in range(5):
        cache.set(i, i)
    with pytest.raises(RuntimeError, match="nope"):
        cache.resize(2)
    assert len(cache) == 2
    assert cache.keys() == [4, 3]
