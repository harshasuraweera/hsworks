# Same vectors as packages/js/dedupe-by/test/index.test.ts.
from __future__ import annotations

import math
from typing import Any

import pytest
from hsworks.dedupe_by import dedupe_by, duplicates_by


def test_shared_spec_vectors() -> None:
    assert dedupe_by([1, 2, 1, 3, 2]) == [1, 2, 3]
    assert dedupe_by([1, 2, 1, 3, 2], keep="last") == [1, 3, 2]
    assert dedupe_by([1, "1", True, None]) == [1, "1", True, None]

    nan_result = dedupe_by([float("nan"), float("nan")])
    assert len(nan_result) == 1
    assert math.isnan(nan_result[0])

    assert dedupe_by([1, 1.0]) == [1]

    rows: list[dict[str, Any]] = [
        {"id": 1, "v": "a"},
        {"id": 2, "v": "b"},
        {"id": 1, "v": "c"},
    ]
    assert dedupe_by(rows, "id") == [{"id": 1, "v": "a"}, {"id": 2, "v": "b"}]
    assert dedupe_by(rows, "id", keep="last") == [{"id": 2, "v": "b"}, {"id": 1, "v": "c"}]

    assert dedupe_by(["A", "a", "B"], lambda s: s.lower()) == ["A", "B"]
    assert dedupe_by(["A", "a", "B"], lambda s: s.lower(), keep="last") == ["a", "B"]

    assert dedupe_by([{"id": 1}, {}, {"id": None}, {"id": ""}], "id") == [
        {"id": 1},
        {},
        {"id": ""},
    ]

    assert duplicates_by([1, 2, 1, 3, 2, 1]) == [1, 2, 1]
    assert dedupe_by([], "id") == []

    with pytest.raises(TypeError):
        dedupe_by([{"a": 1}])
    with pytest.raises(TypeError):
        dedupe_by([{"id": [1]}], "id")
    with pytest.raises(ValueError):
        dedupe_by([1], None, keep="middle")


def test_readme_examples() -> None:
    assert dedupe_by([1, 2, 1, 3, 2]) == [1, 2, 3]
    assert dedupe_by([1, 2, 1, 3, 2], keep="last") == [1, 3, 2]
    rows: list[dict[str, Any]] = [
        {"id": 1, "v": "a"},
        {"id": 2, "v": "b"},
        {"id": 1, "v": "c"},
    ]
    assert dedupe_by(rows, "id") == [{"id": 1, "v": "a"}, {"id": 2, "v": "b"}]
    assert dedupe_by(rows, "id", keep="last") == [{"id": 2, "v": "b"}, {"id": 1, "v": "c"}]
    assert dedupe_by(["A", "a", "B"], lambda s: s.lower()) == ["A", "B"]
    assert duplicates_by([1, 2, 1, 3, 2, 1]) == [1, 2, 1]
