from __future__ import annotations

import datetime as dt
import time
from collections.abc import Iterable

import pytest
from hsworks.business_days import add_business_days, business_days_between, is_business_day


def _naive_add_business_days(
    date_str: str,
    days: int,
    *,
    weekend: Iterable[int] = (0, 6),
    holidays: Iterable[str] = (),
) -> str:
    if days == 0:
        return date_str
    weekend_tuple = tuple(weekend)
    holidays_tuple = tuple(holidays)
    cur = dt.date.fromisoformat(date_str)
    delta = dt.timedelta(days=1 if days > 0 else -1)
    rem = abs(days)
    while rem > 0:
        cur += delta
        iso = cur.isoformat()
        if is_business_day(iso, weekend=weekend_tuple, holidays=holidays_tuple):
            rem -= 1
    return cur.isoformat()


def test_100k_holidays_performance() -> None:
    start = dt.date(2000, 1, 1)
    holidays = [(start + dt.timedelta(days=i)).isoformat() for i in range(100_000)]

    t0 = time.monotonic()
    assert is_business_day("2050-06-15", holidays=holidays) is False
    assert add_business_days("1999-12-30", 5, holidays=holidays) == "2273-10-21"
    assert business_days_between("2024-01-01", "2024-01-10", holidays=holidays) == 0
    elapsed = time.monotonic() - t0
    assert elapsed < 3.0


def test_hostile_long_date_strings_fast_reject() -> None:
    hostile = "2024-01-01" + "x" * 200_000
    t0 = time.monotonic()
    with pytest.raises(ValueError):
        is_business_day(hostile)
    with pytest.raises(ValueError):
        add_business_days(hostile, 1)
    with pytest.raises(ValueError):
        business_days_between("2024-01-01", hostile)
    assert time.monotonic() - t0 < 0.2


def test_binary_search_threshold_matches_naive_stepping() -> None:
    holidays = (
        "2024-01-01",
        "2024-01-06",
        "2024-02-19",
        "2024-02-29",
        "2024-05-27",
        "2024-06-19",
        "2024-07-04",
        "2024-09-02",
        "2024-11-11",
        "2024-11-28",
        "2024-12-25",
        "2025-01-01",
    )
    configs: list[tuple[tuple[int, ...], tuple[str, ...]]] = [
        ((0, 6), ()),
        ((0, 6), holidays),
        ((5, 6), holidays),
        ((), holidays),
        ((0, 1, 2, 3, 4, 5), holidays),
    ]
    for weekend, hols in configs:
        for n in (99, 100, 101, 102, 250, -99, -100, -101, -102, -250):
            assert add_business_days(
                "2024-06-01", n, weekend=weekend, holidays=hols
            ) == _naive_add_business_days("2024-06-01", n, weekend=weekend, holidays=hols)


def test_max_offset_and_full_calendar_span() -> None:
    assert add_business_days("0001-01-01", 1_000_000, weekend=[]) == "2738-11-29"
    assert add_business_days("2738-11-29", -1_000_000, weekend=[]) == "0001-01-01"

    fwd = add_business_days("2000-01-03", 1_000_000)
    assert add_business_days(fwd, -1_000_000) == "2000-01-03"
    assert business_days_between("2000-01-03", fwd) == 1_000_000
    assert business_days_between(fwd, "2000-01-03") == -1_000_000

    assert business_days_between("0001-01-01", "9999-12-31", weekend=[]) == 3_652_058


def test_roundtrip_and_antisymmetry() -> None:
    holidays = ("2024-03-01", "2024-03-04")
    dates = ("2024-02-26", "2024-02-29", "2024-03-05", "2024-03-11")
    for a in dates:
        for b in dates:
            diff = business_days_between(a, b, weekend=(0, 6), holidays=holidays)
            assert add_business_days(a, diff, weekend=(0, 6), holidays=holidays) == b
            assert business_days_between(b, a, weekend=(0, 6), holidays=holidays) == -diff


def test_number_parity_huge_ints_rejected() -> None:
    with pytest.raises(ValueError):
        add_business_days("2024-01-01", 2**53)
    with pytest.raises(ValueError):
        add_business_days("2024-01-01", -(2**53))
    with pytest.raises(ValueError):
        add_business_days("2024-01-01", 2**100)


def test_out_of_range_results_at_boundaries() -> None:
    with pytest.raises(ValueError):
        add_business_days("0001-01-01", -1)
    with pytest.raises(ValueError):
        add_business_days("9999-12-31", 1)
    with pytest.raises(ValueError):
        add_business_days("0001-01-02", -1, holidays=["0001-01-01"])
    with pytest.raises(ValueError):
        add_business_days("9999-12-30", 1, holidays=["9999-12-31"])
    with pytest.raises(ValueError):
        add_business_days("9999-12-01", 500)
    with pytest.raises(ValueError):
        add_business_days("0001-02-01", -500)


def test_options_validated_even_on_zero_offset_or_equal_dates() -> None:
    with pytest.raises(ValueError):
        add_business_days("2024-01-06", 0, weekend=[0, 1, 2, 3, 4, 5, 6])
    with pytest.raises(ValueError):
        add_business_days("2024-01-06", 0, holidays=["bad"])
    with pytest.raises(ValueError):
        business_days_between("2024-01-01", "2024-01-01", holidays=["bad"])
