from __future__ import annotations

import time
from datetime import date, datetime, timedelta, timezone, tzinfo
from typing import Any
from zoneinfo import ZoneInfo

import pytest
from hsworks.relative_time import relative_time

BASE = 1_704_067_200_000


class _NullOffsetTz(tzinfo):
    def utcoffset(self, dt: datetime | None) -> timedelta | None:
        return None

    def dst(self, dt: datetime | None) -> timedelta | None:
        return None

    def tzname(self, dt: datetime | None) -> str | None:
        return "NULL"


@pytest.mark.parametrize(
    ("diff", "round_mode", "expected"),
    [
        (999, False, "just now"),
        (-999, False, "just now"),
        (1_000, False, "in 1s"),
        (-1_000, False, "1s ago"),
        (499, True, "just now"),
        (-499, True, "just now"),
        (500, True, "in 1s"),
        (-500, True, "1s ago"),
        (1_499, True, "in 1s"),
        (1_500, True, "in 2s"),
        (59_999, False, "in 59s"),
        (60_000, False, "in 1m"),
        (59_499, True, "in 59s"),
        (59_500, True, "in 1m"),
        (3_599_999, False, "in 59m"),
        (3_600_000, False, "in 1h"),
        (3_569_999, True, "in 59m"),
        (3_570_000, True, "in 1h"),
        (-3_570_000, True, "1h ago"),
        (86_399_999, False, "in 23h"),
        (86_400_000, False, "in 1d"),
        (84_599_999, True, "in 23h"),
        (84_600_000, True, "in 1d"),
        (604_799_999, False, "in 6d"),
        (604_800_000, False, "in 1w"),
        (561_599_999, True, "in 6d"),
        (561_600_000, True, "in 1w"),
        (2_591_999_999, False, "in 4w"),
        (2_591_999_999, True, "in 4w"),
        (2_592_000_000, False, "in 1mo"),
        (31_535_999_999, False, "in 12mo"),
        (31_535_999_999, True, "in 12mo"),
        (31_536_000_000, False, "in 1y"),
    ],
)
def test_unit_thresholds(diff: int, round_mode: bool, expected: str) -> None:
    assert relative_time(BASE + diff, now=BASE, round=round_mode) == expected


def test_fractional_ms_flooring() -> None:
    assert relative_time(1_000.9, now=0.1) == "in 1s"
    assert relative_time(999.9, now=0.0) == "just now"
    assert relative_time(999.9, now=-0.1) == "in 1s"
    assert relative_time(-0.1, now=0) == "just now"
    assert relative_time(-1_000.1, now=-0.9) == "1s ago"
    assert relative_time(-1_000.1, now=0) == "1s ago"
    assert relative_time(-0.0, now=-0.0) == "just now"


def test_exact_integer_division_near_max_safe() -> None:
    date_val = 4_503_592_858_000_000
    now_val = -4_503_592_857_999_999
    assert relative_time(date_val, now=now_val) == "in 285615y"
    assert relative_time(date_val, now=now_val, round=True) == "in 285616y"
    assert relative_time(now_val, now=date_val) == "285615y ago"

    max_date = 4_503_599_627_370_496
    min_now = -4_503_599_627_370_495
    assert relative_time(max_date, now=min_now) == "in 285616y"
    assert relative_time(max_date, now=min_now, long=True) == "in 285616 years"

    with pytest.raises(ValueError):
        relative_time(max_date, now=min_now - 1)
    with pytest.raises(ValueError):
        relative_time(min_now - 1, now=max_date)


def test_extreme_epoch_bounds() -> None:
    max_ms = 8_640_000_000_000_000
    assert relative_time(max_ms, now=max_ms - 1_000) == "in 1s"
    assert relative_time(-max_ms, now=-max_ms + 1_000) == "1s ago"
    with pytest.raises(ValueError):
        relative_time(max_ms + 1, now=max_ms)
    with pytest.raises(ValueError):
        relative_time(-max_ms - 1, now=-max_ms)
    with pytest.raises(ValueError):
        relative_time(10**400, now=0)
    with pytest.raises(ValueError):
        relative_time(-(10**400), now=0)


def test_datetime_microseconds_offsets_and_dst() -> None:
    # Microseconds floor to ms before subtraction
    d1 = datetime(2024, 1, 1, 0, 0, 0, 999_999, tzinfo=timezone.utc)
    d0 = datetime(2024, 1, 1, 0, 0, 0, 0, tzinfo=timezone.utc)
    assert relative_time(d1, now=d0) == "just now"

    d2 = datetime(2024, 1, 1, 0, 0, 1, 0, tzinfo=timezone.utc)
    d_sub = datetime(2024, 1, 1, 0, 0, 0, 999, tzinfo=timezone.utc)
    assert relative_time(d2, now=d_sub) == "in 1s"

    # Pre-epoch negative microseconds floor properly (-1 us -> -1 ms)
    pre_1us = datetime(1969, 12, 31, 23, 59, 59, 999_999, tzinfo=timezone.utc)
    assert relative_time(pre_1us, now=0) == "just now"
    pre_1s = datetime(1969, 12, 31, 23, 59, 59, 0, tzinfo=timezone.utc)
    assert relative_time(pre_1s, now=0) == "1s ago"

    # Fixed offsets representing identical instant
    ist = timezone(timedelta(hours=5, minutes=30))
    edt = timezone(timedelta(hours=-4))
    a = datetime(2024, 6, 1, 12, 0, 0, tzinfo=timezone.utc)
    b = datetime(2024, 6, 1, 17, 30, 0, tzinfo=ist)
    c = datetime(2024, 6, 1, 8, 0, 1, tzinfo=edt)
    assert relative_time(a, now=b) == "just now"
    assert relative_time(c, now=b) == "in 1s"

    # DST spring-forward day in America/New_York is 23 elapsed hours
    ny = ZoneInfo("America/New_York")
    before_dst = datetime(2024, 3, 10, 0, 0, 0, tzinfo=ny)
    after_dst = datetime(2024, 3, 11, 0, 0, 0, tzinfo=ny)
    assert relative_time(after_dst, now=before_dst) == "in 23h"


@pytest.mark.parametrize(
    ("bad_date", "bad_kwargs", "error"),
    [
        (date(2024, 1, 1), {}, TypeError),
        (object(), {}, TypeError),
        ([], {}, TypeError),
        (BASE, {"now": date(2024, 1, 1)}, TypeError),
        (BASE, {"long": None}, TypeError),
        (BASE, {"round": None}, TypeError),
        (BASE, {"now_text": None}, TypeError),
        (datetime(2024, 1, 1, tzinfo=_NullOffsetTz()), {}, ValueError),
        (float("-inf"), {}, ValueError),
        (BASE, {"now": float("nan")}, ValueError),
    ],
)
def test_more_invalid_inputs(
    bad_date: Any, bad_kwargs: dict[str, Any], error: type[Exception]
) -> None:
    with pytest.raises(error):
        relative_time(bad_date, **bad_kwargs)


def test_huge_now_text_linear() -> None:
    huge = "x" * 200_000
    t0 = time.perf_counter()
    out = relative_time(BASE + 100, now=BASE, now_text=huge)
    elapsed = time.perf_counter() - t0
    assert len(out) == 200_000
    assert elapsed < 0.1
