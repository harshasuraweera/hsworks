# Same vectors as packages/js/lru-lite/test/index.test.ts.
from __future__ import annotations

from typing import Any

import pytest
from hsworks.lru_lite import LRUCache


def make(max_size: int = 2) -> tuple[LRUCache[str, int], list[tuple[str, int]]]:
    evicted: list[tuple[str, int]] = []
    return LRUCache(max_size, on_evict=lambda k, v: evicted.append((k, v))), evicted


def test_maxsize_2_scenario() -> None:
    cache, evicted = make()
    cache.set("a", 1).set("b", 2)
    assert cache.keys() == ["b", "a"]
    assert len(cache) == 2
    assert cache.get("a") == 1
    assert cache.keys() == ["a", "b"]
    cache.set("c", 3)
    assert evicted == [("b", 2)]
    assert cache.keys() == ["c", "a"]
    assert cache.has("b") is False
    assert cache.peek("a") == 1
    assert cache.keys() == ["c", "a"]
    cache.set("a", 9)
    assert len(evicted) == 1
    assert cache.keys() == ["a", "c"]
    assert cache.get("a") == 9
    assert cache.delete("c") is True
    assert cache.delete("c") is False
    assert len(evicted) == 1


def test_miss_has_no_side_effects() -> None:
    cache, _ = make()
    cache.set("a", 1).set("b", 2)
    assert cache.get("z") is None
    assert cache.get("z", 7) == 7
    assert cache.peek("z") is None
    assert cache.peek("z", 7) == 7
    assert cache.keys() == ["b", "a"]


def test_max_size_one() -> None:
    cache, evicted = make(1)
    cache.set("a", 1).set("b", 2)
    assert evicted == [("a", 1)]
    assert cache.keys() == ["b"]


def test_resize_smaller_evicts_lru_first() -> None:
    cache, evicted = make(3)
    cache.set("a", 1).set("b", 2).set("c", 3)
    cache.resize(1)
    assert evicted == [("a", 1), ("b", 2)]
    assert cache.keys() == ["c"]
    assert cache.max_size == 1


def test_resize_larger_delays_eviction() -> None:
    cache, evicted = make(3)
    cache.set("a", 1).set("b", 2).set("c", 3)
    cache.resize(5)
    cache.set("d", 4).set("e", 5)
    assert evicted == []
    cache.set("f", 6)
    assert evicted == [("a", 1)]
    assert len(cache) == 5
    assert cache.keys() == ["f", "e", "d", "c", "b"]


def test_proto_is_ordinary_key() -> None:
    cache: LRUCache[str, int] = LRUCache(5)
    cache.set("__proto__", 1).set("constructor", 2).set("prototype", 3)
    assert cache.get("__proto__") == 1
    assert cache.get("constructor") == 2
    assert cache.get("prototype") == 3


def test_none_values() -> None:
    cache: LRUCache[str, Any] = LRUCache(2)
    cache.set("k", None)
    assert cache.has("k") is True
    assert cache.get("k", "dflt") is None
    assert cache.peek("k", "dflt") is None


def test_clear_no_callbacks() -> None:
    cache, evicted = make()
    cache.set("a", 1).set("b", 2)
    cache.clear()
    assert len(cache) == 0
    assert cache.keys() == []
    assert evicted == []


def test_on_evict_error_propagates_consistently() -> None:
    def boom(k: str, v: int) -> None:
        raise RuntimeError("boom")

    cache: LRUCache[str, int] = LRUCache(2, on_evict=boom)
    cache.set("a", 1).set("b", 2).get("a")
    with pytest.raises(RuntimeError, match="boom"):
        cache.set("c", 3)
    assert cache.keys() == ["c", "a"]


def test_100000_inserts() -> None:
    cache: LRUCache[int, int] = LRUCache(100)
    for i in range(100000):
        cache.set(i, i)
    assert len(cache) == 100
    keys = cache.keys()
    assert keys[0] == 99999
    assert keys[99] == 99900


@pytest.mark.parametrize("n", [0, -1, 1.5, float("nan"), float("inf"), 2**53, 1e300])
def test_range_errors(n: Any) -> None:
    with pytest.raises(ValueError):
        LRUCache(n)
    with pytest.raises(ValueError):
        LRUCache(1).resize(n)


@pytest.mark.parametrize("v", ["3", None, True, False, {}])
def test_type_errors(v: Any) -> None:
    with pytest.raises(TypeError):
        LRUCache(v)
    with pytest.raises(TypeError):
        LRUCache(1).resize(v)


def test_largest_safe_integer_and_integral_float() -> None:
    assert LRUCache(2**53 - 1).max_size == 2**53 - 1
    assert LRUCache(3.0).max_size == 3


def test_bad_on_evict() -> None:
    with pytest.raises(TypeError):
        LRUCache(1, on_evict="x")  # type: ignore[arg-type]
    assert LRUCache(1, on_evict=None).max_size == 1


def test_replace_lru_key_promotes() -> None:
    cache, evicted = make()
    cache.set("a", 1).set("b", 2).set("a", 5)
    assert cache.keys() == ["a", "b"]
    assert evicted == []


def test_delete_lru_then_set() -> None:
    cache, evicted = make()
    cache.set("a", 1).set("b", 2)
    cache.delete("a")
    cache.set("c", 3)
    assert evicted == []
    assert cache.keys() == ["c", "b"]


def test_callback_can_read_cache() -> None:
    seen: list[Any] = []
    cache: LRUCache[str, int]

    def cb(k: str, v: int) -> None:
        seen.extend([cache.keys(), cache.has(k), len(cache)])

    cache = LRUCache(2, on_evict=cb)
    cache.set("a", 1).set("b", 2).set("c", 3)
    assert seen == [["c", "b"], False, 2]


def test_dict_key_semantics() -> None:
    cache: LRUCache[Any, str] = LRUCache(5)
    cache.set(1, "a")
    assert cache.get(True) == "a"
    assert cache.get(1.0) == "a"
    cache.set(True, "b")
    assert cache.keys() == [1]
    with pytest.raises(TypeError):
        cache.set([1], "x")
    with pytest.raises(TypeError):
        cache.get([1])
    with pytest.raises(TypeError):
        cache.has([1])
    with pytest.raises(TypeError):
        cache.delete([1])


def test_snapshots_and_dunders() -> None:
    cache: LRUCache[str, int] = LRUCache(3)
    cache["a"] = 1
    cache["b"] = 2
    assert cache["a"] == 1
    assert "a" in cache
    assert "z" not in cache
    assert list(cache) == ["a", "b"]
    assert cache.values() == [1, 2]
    assert cache.entries() == [("a", 1), ("b", 2)]
    keys = cache.keys()
    keys.append("zzz")
    assert cache.keys() == ["a", "b"]
    with pytest.raises(KeyError):
        cache["z"]
    del cache["a"]
    with pytest.raises(KeyError):
        del cache["a"]
    cache["n"] = None  # type: ignore[assignment]
    assert cache["n"] is None


def test_readme_example() -> None:
    log: list[Any] = []
    cache: LRUCache[str, int] = LRUCache(2, on_evict=lambda k, v: log.append(("evicted", k, v)))
    cache.set("a", 1)
    cache.set("b", 2)
    cache.get("a")
    cache.set("c", 3)
    assert log == [("evicted", "b", 2)]
    assert cache.keys() == ["c", "a"]
    assert cache.entries() == [("c", 3), ("a", 1)]
    assert cache.values() == [3, 1]
    cache.resize(1)
    assert cache.keys() == ["c"]
