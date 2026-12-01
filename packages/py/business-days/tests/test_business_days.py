from __future__ import annotations

from typing import Any

import pytest
from hsworks.business_days import add_business_days, business_days_between, is_business_day


@pytest.mark.parametrize(
    ("date", "kwargs", "expected"),
    [
        ("2024-01-05", {}, True),
        ("2024-01-06", {}, False),
        ("2024-01-05", {"holidays": ["2024-01-05"]}, False),
        ("2024-01-05", {"weekend": [5, 6]}, False),
        ("2024-01-07", {"weekend": [5, 6]}, True),
    ],
)
def test_is_business_day_vectors(date: str, kwargs: dict[str, Any], expected: bool) -> None:
    assert is_business_day(date, **kwargs) is expected


@pytest.mark.parametrize(
    ("date", "days", "kwargs", "expected"),
    [
        ("2024-01-05", 1, {}, "2024-01-08"),
        ("2024-01-05", 5, {}, "2024-01-12"),
        ("2024-01-06", 1, {}, "2024-01-08"),
        ("2024-01-06", -1, {}, "2024-01-05"),
        ("2024-01-06", 0, {}, "2024-01-06"),
        ("2024-01-08", -1, {}, "2024-01-05"),
        ("2024-01-10", -3, {}, "2024-01-05"),
        ("2024-01-04", 2, {"holidays": ["2024-01-05"]}, "2024-01-09"),
        ("2024-02-28", 2, {}, "2024-03-01"),
        ("2023-12-29", 1, {}, "2024-01-01"),
    ],
)
def test_add_business_days_vectors(
    date: str, days: int, kwargs: dict[str, Any], expected: str
) -> None:
    assert add_business_days(date, days, **kwargs) == expected


@pytest.mark.parametrize(
    ("start", "end", "kwargs", "expected"),
    [
        ("2024-01-01", "2024-01-08", {}, 5),
        ("2024-01-08", "2024-01-01", {}, -5),
        ("2024-01-06", "2024-01-08", {}, 0),
        ("2024-01-01", "2024-01-01", {}, 0),
        ("2024-01-01", "2024-01-08", {"holidays": ["2024-01-03"]}, 4),
        ("2024-01-01", "2024-01-08", {"weekend": [0]}, 6),
        ("2024-01-01", "2024-01-15", {}, 10),
    ],
)
def test_business_days_between_vectors(
    start: str, end: str, kwargs: dict[str, Any], expected: int
) -> None:
    assert business_days_between(start, end, **kwargs) == expected


def test_error_vectors() -> None:
    with pytest.raises(ValueError):
        is_business_day("2024-02-30")
    with pytest.raises(ValueError):
        add_business_days("2024-01-01", 1, weekend=[0, 1, 2, 3, 4, 5, 6])
    with pytest.raises(ValueError):
        add_business_days("9999-12-31", 1, weekend=[])


def test_readme_examples() -> None:
    assert is_business_day("2024-01-06") is False
    assert add_business_days("2024-01-05", 1) == "2024-01-08"
    assert add_business_days("2024-01-04", 2, holidays=["2024-01-05"]) == "2024-01-09"
    assert add_business_days("2024-01-10", -3) == "2024-01-05"
    assert business_days_between("2024-01-01", "2024-01-08") == 5
    assert business_days_between("2024-01-01", "2024-01-08", weekend=[0]) == 6


def test_holidays_on_weekends_and_duplicates() -> None:
    assert add_business_days("2024-01-05", 1, holidays=["2024-01-06", "2024-01-07"]) == "2024-01-08"
    assert (
        business_days_between("2024-01-05", "2024-01-09", holidays=["2024-01-06", "2024-01-07"])
        == 2
    )
    assert (
        add_business_days(
            "2024-01-05",
            1,
            weekend=[0, 0, 6, 6],
            holidays=["2024-01-08", "2024-01-08"],
        )
        == "2024-01-09"
    )


def test_start_on_holiday_and_empty_weekend() -> None:
    assert add_business_days("2024-01-03", 0, holidays=["2024-01-03"]) == "2024-01-03"
    assert add_business_days("2024-01-03", 1, holidays=["2024-01-03"]) == "2024-01-04"
    assert add_business_days("2024-01-03", -1, holidays=["2024-01-03"]) == "2024-01-02"
    assert is_business_day("2024-01-06", weekend=[]) is True
    assert add_business_days("2024-01-05", 2, weekend=[]) == "2024-01-07"


def test_iterables_supported_and_not_mutated() -> None:
    weekend_list = [0, 6]
    holidays_list = ["2024-01-05"]
    assert add_business_days("2024-01-04", 1, weekend=weekend_list, holidays=holidays_list) == (
        "2024-01-08"
    )
    assert weekend_list == [0, 6]
    assert holidays_list == ["2024-01-05"]

    assert is_business_day("2024-01-05", weekend=frozenset({5, 6})) is False
    assert is_business_day("2024-01-05", holidays=(d for d in ["2024-01-05"])) is False


def test_leap_years_and_boundaries() -> None:
    assert is_business_day("2024-02-29") is True
    assert is_business_day("2000-02-29") is True
    with pytest.raises(ValueError):
        is_business_day("2023-02-29")
    with pytest.raises(ValueError):
        is_business_day("1900-02-29")
    assert add_business_days("1899-12-29", 1) == "1900-01-01"
    assert add_business_days("1999-12-31", 1) == "2000-01-03"
    assert add_business_days("0001-01-01", 1, weekend=[]) == "0001-01-02"
    assert add_business_days("9999-12-31", -1, weekend=[]) == "9999-12-30"


@pytest.mark.parametrize(
    "bad_date",
    [
        "2024-01-01 ",
        " 2024-01-01",
        "2024-01-01\n",
        "2024-1-1",
        "20240101",
        "２０２４-01-01",
        "0000-01-01",
        "2024-00-01",
        "2024-13-01",
        "2024-01-00",
        "2024-04-31",
        "2024/01/01",
        "",
    ],
)
def test_bad_date_formats(bad_date: str) -> None:
    with pytest.raises(ValueError):
        is_business_day(bad_date)


@pytest.mark.parametrize(
    ("fn", "args", "kwargs", "error"),
    [
        (is_business_day, (123,), {}, TypeError),
        (is_business_day, (None,), {}, TypeError),
        (business_days_between, ("2024-01-01", None), {}, TypeError),
        (add_business_days, ("2024-01-01", "1"), {}, TypeError),
        (add_business_days, ("2024-01-01", True), {}, TypeError),
        (add_business_days, ("2024-01-01", 1.5), {}, TypeError),
        (add_business_days, ("2024-01-01", 1.0), {}, TypeError),
        (add_business_days, ("2024-01-01", 1_000_001), {}, ValueError),
        (add_business_days, ("2024-01-01", -1_000_001), {}, ValueError),
        (is_business_day, ("2024-01-01",), {"weekend": "06"}, TypeError),
        (is_business_day, ("2024-01-01",), {"weekend": 123}, TypeError),
        (is_business_day, ("2024-01-01",), {"weekend": [True]}, TypeError),
        (is_business_day, ("2024-01-01",), {"weekend": [1.5]}, TypeError),
        (is_business_day, ("2024-01-01",), {"weekend": [-1]}, ValueError),
        (is_business_day, ("2024-01-01",), {"weekend": [7]}, ValueError),
        (is_business_day, ("2024-01-01",), {"holidays": "2024-01-01"}, TypeError),
        (is_business_day, ("2024-01-01",), {"holidays": [123]}, TypeError),
        (is_business_day, ("2024-01-01",), {"holidays": ["2024-02-30"]}, ValueError),
    ],
)
def test_invalid_types_and_ranges(
    fn: Any, args: tuple[Any, ...], kwargs: dict[str, Any], error: type[Exception]
) -> None:
    with pytest.raises(error):
        fn(*args, **kwargs)
