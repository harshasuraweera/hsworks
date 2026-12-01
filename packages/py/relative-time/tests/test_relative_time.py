# Spec: relative_time(date, *, now=None, long=False, round=False, now_text="just now") -> str
# Same vectors as packages/js/relative-time/test/index.test.ts.
from __future__ import annotations

import time
from datetime import datetime, timezone
from typing import Any

import pytest
from hsworks.relative_time import relative_time

BASE_NOW = 1_704_067_200_000  # 2024-01-01T00:00:00.000Z

VECTORS: list[tuple[int, dict[str, Any], str]] = [
    (0, {}, "just now"),
    (-999, {}, "just now"),
    (-1_000, {}, "1s ago"),
    (-1_000, {"long": True}, "1 second ago"),
    (5_400_000, {}, "in 1h"),
    (5_400_000, {"round": True}, "in 2h"),
    (3_580_000, {}, "in 59m"),
    (3_580_000, {"round": True}, "in 1h"),
    (-259_200_000, {}, "3d ago"),
    (-259_200_000, {"long": True}, "3 days ago"),
    (-2_505_600_000, {}, "4w ago"),
    (-2_592_000_000, {"long": True}, "1 month ago"),
    (-31_449_600_000, {}, "12mo ago"),
    (31_536_000_000, {}, "in 1y"),
    (31_536_000_000, {"long": True}, "in 1 year"),
    (7_200_000, {"long": True}, "in 2 hours"),
    (561_600_000, {}, "in 6d"),
    (561_600_000, {"round": True}, "in 1w"),
    (85_000_000, {"round": True}, "in 1d"),
    (500, {"round": True}, "in 1s"),
    (499, {"round": True}, "just now"),
    (200, {"now_text": "now"}, "now"),
]


@pytest.mark.parametrize(("diff", "kwargs", "expected"), VECTORS)
def test_vectors(diff: int, kwargs: dict[str, Any], expected: str) -> None:
    assert relative_time(BASE_NOW + diff, now=BASE_NOW, **kwargs) == expected


def test_explicit_date_now_vector() -> None:
    assert relative_time(1_704_067_200_000, now=1_704_153_600_000) == "1d ago"


def test_readme_examples() -> None:
    a = datetime(2024, 1, 1, tzinfo=timezone.utc)
    b = datetime(2024, 1, 4, tzinfo=timezone.utc)
    assert relative_time(a, now=b) == "3d ago"
    assert relative_time(a, now=b, long=True) == "3 days ago"
    assert relative_time(1_704_326_400_000 + 5_400_000, now=1_704_326_400_000) == "in 1h"
    assert (
        relative_time(1_704_326_400_000 + 5_400_000, now=1_704_326_400_000, round=True) == "in 2h"
    )
    assert relative_time(1_704_326_400_200, now=1_704_326_400_000, now_text="now") == "now"


def test_defaults_now_to_current_time() -> None:
    target = time.time_ns() // 1_000_000 - 125_000
    assert relative_time(target) == "2m ago"


def test_unicode_and_empty_now_text() -> None:
    assert relative_time(BASE_NOW + 100, now=BASE_NOW, now_text="") == ""
    assert relative_time(BASE_NOW - 100, now=BASE_NOW, now_text="à l'instant") == "à l'instant"


@pytest.mark.parametrize(
    ("args", "error"),
    [
        (("2024-01-01", {}), TypeError),
        ((None, {}), TypeError),
        ((True, {}), TypeError),
        ((BASE_NOW, {"now": "bad"}), TypeError),
        ((BASE_NOW, {"now": False}), TypeError),
        ((BASE_NOW, {"long": 1}), TypeError),
        ((BASE_NOW, {"round": "yes"}), TypeError),
        ((BASE_NOW, {"now_text": 123}), TypeError),
        ((datetime(2024, 1, 1), {}), ValueError),
        ((BASE_NOW, {"now": datetime(2024, 1, 1)}), ValueError),
        ((float("nan"), {"now": BASE_NOW}), ValueError),
        ((float("inf"), {"now": BASE_NOW}), ValueError),
        ((8_640_000_000_000_001, {"now": 0}), ValueError),
        ((-8_640_000_000_000_000, {"now": 8_640_000_000_000_000}), ValueError),
    ],
)
def test_invalid_inputs(args: tuple[Any, dict[str, Any]], error: type[Exception]) -> None:
    date_val, kwargs = args
    with pytest.raises(error):
        relative_time(date_val, **kwargs)
