from __future__ import annotations

import math
import time
from collections import defaultdict
from types import SimpleNamespace
from typing import Any

import pytest
from hsworks.dedupe_by import dedupe_by, duplicates_by


class TestInputValidation:
    @pytest.mark.parametrize(
        "bad_items",
        [None, "abc", 123, True, {1, 2}, {"a": 1}, b"abc", range(3), (x for x in [1])],
    )
    def test_rejects_non_list_or_tuple_items(self, bad_items: Any) -> None:
        with pytest.raises(TypeError):
            dedupe_by(bad_items)
        with pytest.raises(TypeError):
            duplicates_by(bad_items)

    @pytest.mark.parametrize("bad_key", [123, True, {}, [], b"id", object()])
    def test_rejects_invalid_key_param(self, bad_key: Any) -> None:
        with pytest.raises(TypeError):
            dedupe_by([1], bad_key)
        with pytest.raises(TypeError):
            duplicates_by([1], bad_key)
        with pytest.raises(TypeError):
            dedupe_by([], bad_key)
        with pytest.raises(TypeError):
            duplicates_by([], bad_key)

    @pytest.mark.parametrize("bad_keep", ["middle", "", "FIRST", None, 123, True, []])
    def test_rejects_invalid_keep_with_value_error(self, bad_keep: Any) -> None:
        with pytest.raises(ValueError):
            dedupe_by([1], keep=bad_keep)
        with pytest.raises(ValueError):
            dedupe_by([], keep=bad_keep)

    def test_empty_input_never_calls_key_function(self) -> None:
        calls: list[Any] = []

        def fn(x: Any) -> str:
            calls.append(x)
            return "k"

        assert dedupe_by([], fn) == []
        assert dedupe_by((), fn, keep="last") == []
        assert duplicates_by([], fn) == []
        assert calls == []

    @pytest.mark.parametrize(
        "non_dict",
        [1, "str", True, None, [1], (1,), {1}, SimpleNamespace(id=1), object()],
    )
    def test_rejects_string_key_on_non_dict_items(self, non_dict: Any) -> None:
        with pytest.raises(TypeError):
            dedupe_by([non_dict], "id")
        with pytest.raises(TypeError):
            dedupe_by([non_dict], "id", keep="last")
        with pytest.raises(TypeError):
            duplicates_by([non_dict], "id")

    @pytest.mark.parametrize(
        "bad_val",
        [b"a", bytearray(b"a"), (1,), [1], {"a": 1}, {1}, 1 + 2j, object()],
    )
    def test_rejects_non_primitive_key_values(self, bad_val: Any) -> None:
        with pytest.raises(TypeError):
            dedupe_by([bad_val])
        with pytest.raises(TypeError):
            dedupe_by([{"k": bad_val}], "k")
        with pytest.raises(TypeError):
            dedupe_by([1], lambda _: bad_val)
        with pytest.raises(TypeError):
            duplicates_by([bad_val])

    def test_validates_all_keys_regardless_of_keep_mode(self) -> None:
        items: list[dict[str, Any]] = [{"id": 1}, {"id": 2}, {"id": [3]}]
        with pytest.raises(TypeError):
            dedupe_by(items, "id", keep="first")
        with pytest.raises(TypeError):
            dedupe_by(items, "id", keep="last")
        with pytest.raises(TypeError):
            duplicates_by(items, "id")


class TestTypeAwarenessAndNumbers:
    def test_distinguishes_bool_int_str_none(self) -> None:
        items = [1, 1.0, 0, -0.0, False, True, "1", "0", "True", None]
        assert dedupe_by(items) == [1, 0, False, True, "1", "0", "True", None]
        assert duplicates_by(items) == [1.0, -0.0]

    def test_zero_and_negative_zero(self) -> None:
        res_first = dedupe_by([0.0, -0.0])
        assert len(res_first) == 1
        assert math.copysign(1.0, res_first[0]) > 0

        res_neg = dedupe_by([-0.0, 0.0])
        assert len(res_neg) == 1
        assert math.copysign(1.0, res_neg[0]) < 0

        res_last = dedupe_by([0.0, -0.0], keep="last")
        assert len(res_last) == 1
        assert math.copysign(1.0, res_last[0]) < 0

        dups = duplicates_by([0.0, -0.0])
        assert len(dups) == 1
        assert math.copysign(1.0, dups[0]) < 0

    def test_nan_and_infinities(self) -> None:
        nans = dedupe_by([float("nan"), float("-nan"), math.nan])
        assert len(nans) == 1
        assert math.isnan(nans[0])
        assert len(duplicates_by([float("nan"), float("nan")])) == 1

        infs = dedupe_by([float("inf"), float("-inf"), float("inf")])
        assert infs == [float("inf"), float("-inf")]

    def test_safe_integer_boundaries(self) -> None:
        max_safe = (1 << 53) - 1
        min_safe = -max_safe
        assert dedupe_by([max_safe, float(max_safe), min_safe, float(min_safe)]) == [
            max_safe,
            min_safe,
        ]

        for unsafe in (1 << 53, -(1 << 53), 10**50, -(10**50)):
            with pytest.raises(ValueError):
                dedupe_by([unsafe])
            with pytest.raises(ValueError):
                dedupe_by([{"k": unsafe}], "k")
            with pytest.raises(ValueError):
                dedupe_by([1], lambda _, u=unsafe: u)
            with pytest.raises(ValueError):
                duplicates_by([unsafe])

    def test_tag_prefix_strings_do_not_collide(self) -> None:
        items = ["n", "nan", "b:True", "num:1.0", "s:1", None, float("nan"), True, 1, "1"]
        res = dedupe_by(items)
        assert len(res) == len(items)


class TestDictAndUnicodeSemantics:
    def test_literal_dots_and_defaultdict(self) -> None:
        items: list[dict[str, Any]] = [
            {"a.b": 1, "a": {"b": 10}},
            {"a.b": 2, "a": {"b": 10}},
            {"a.b": 1, "a": {"b": 20}},
        ]
        assert dedupe_by(items, "a.b") == [items[0], items[1]]

        dd: defaultdict[str, list[int]] = defaultdict(list)
        assert dedupe_by([dd, {}], "missing") == [dd]
        assert "missing" not in dd

    def test_unicode_no_normalization_or_case_folding(self) -> None:
        nfc = "\u00e9"
        nfd = "e\u0301"
        assert dedupe_by([nfc, nfd, nfc]) == [nfc, nfd]
        items = ["ſ", "s", "K", "\u212a", "🎉", "🎉", "👨\u200d👩\u200d👧", "👨\u200d👩\u200d👧"]
        assert dedupe_by(items) == ["ſ", "s", "K", "\u212a", "🎉", "👨\u200d👩\u200d👧"]

    def test_tuple_input_preserves_references_and_call_order(self) -> None:
        o1 = {"id": 1}
        o2 = {"id": 2}
        o3 = {"id": 1}
        tup = (o1, o2, o3)

        first = dedupe_by(tup, "id")
        assert isinstance(first, list)
        assert first[0] is o1
        assert first[1] is o2

        last = dedupe_by(tup, "id", keep="last")
        assert last[0] is o2
        assert last[1] is o3

        dups = duplicates_by(tup, "id")
        assert dups[0] is o3

        seen_calls: list[int] = []

        def track(x: int) -> int:
            seen_calls.append(x)
            return x

        assert dedupe_by((10, 20, 10, 30), track, keep="last") == [20, 10, 30]
        assert seen_calls == [10, 20, 10, 30]


class TestLinearScale:
    def test_million_items_linear_time(self) -> None:
        items = [i % 500_000 for i in range(1_000_000)]
        start = time.monotonic()
        first = dedupe_by(items)
        last = dedupe_by(items, keep="last")
        dups = duplicates_by(items)
        elapsed = time.monotonic() - start

        assert len(first) == 500_000
        assert len(last) == 500_000
        assert len(dups) == 500_000
        assert elapsed < 10.0
