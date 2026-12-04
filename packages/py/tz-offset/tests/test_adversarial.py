from __future__ import annotations

import time
import zoneinfo
from collections.abc import Iterator, Mapping
from dataclasses import FrozenInstanceError
from datetime import datetime, timezone

import pytest
from hsworks.tz_offset import (
    LocalTime,
    format_offset,
    from_local,
    get_offset,
    is_valid_time_zone,
    to_local,
)


def _tzdata_available() -> bool:
    try:
        zoneinfo.ZoneInfo("America/New_York")
    except zoneinfo.ZoneInfoNotFoundError:
        return False
    return True


requires_tzdata = pytest.mark.skipif(
    not _tzdata_available(),
    reason="system time zone database (tzdata) is not available",
)

MIN_INSTANT = -2_208_988_800_000
MAX_INSTANT = 7_258_118_400_000


def utc_ms(
    year: int,
    month: int,
    day: int,
    hour: int = 0,
    minute: int = 0,
    second: int = 0,
    millisecond: int = 0,
) -> int:
    epoch = datetime(1970, 1, 1, tzinfo=timezone.utc)
    delta = (
        datetime(year, month, day, hour, minute, second, millisecond * 1000, tzinfo=timezone.utc)
        - epoch
    )
    return delta.days * 86_400_000 + delta.seconds * 1000 + delta.microseconds // 1000


class CustomMapping(Mapping[str, int]):
    def __init__(self, data: dict[str, int]) -> None:
        self._data = data

    def __getitem__(self, key: str) -> int:
        return self._data[key]

    def __iter__(self) -> Iterator[str]:
        return iter(self._data)

    def __len__(self) -> int:
        return len(self._data)


def test_boundary_instants_and_negative_milliseconds() -> None:
    assert get_offset(MIN_INSTANT, "UTC") == 0
    assert get_offset(MAX_INSTANT - 1, "UTC") == 0

    assert to_local(MIN_INSTANT, "UTC") == LocalTime(
        year=1900,
        month=1,
        day=1,
        hour=0,
        minute=0,
        second=0,
        millisecond=0,
        weekday=1,
        offset_minutes=0,
    )
    assert to_local(MAX_INSTANT - 1, "UTC") == LocalTime(
        year=2199,
        month=12,
        day=31,
        hour=23,
        minute=59,
        second=59,
        millisecond=999,
        weekday=2,
        offset_minutes=0,
    )
    assert to_local(-1, "UTC") == LocalTime(
        year=1969,
        month=12,
        day=31,
        hour=23,
        minute=59,
        second=59,
        millisecond=999,
        weekday=3,
        offset_minutes=0,
    )


@requires_tzdata
def test_boundary_instants_named_zone() -> None:
    assert to_local(MIN_INSTANT, "America/New_York") == LocalTime(
        year=1899,
        month=12,
        day=31,
        hour=19,
        minute=0,
        second=0,
        millisecond=0,
        weekday=0,
        offset_minutes=-300,
    )
    assert to_local(-1, "America/New_York") == LocalTime(
        year=1969,
        month=12,
        day=31,
        hour=18,
        minute=59,
        second=59,
        millisecond=999,
        weekday=3,
        offset_minutes=-300,
    )


def test_instant_type_and_range_errors() -> None:
    for bad_val in (MIN_INSTANT - 1, MAX_INSTANT, 2**100, -(2**100)):
        with pytest.raises(ValueError):
            get_offset(bad_val, "UTC")
        with pytest.raises(ValueError):
            to_local(bad_val, "UTC")

    for bad_type in (None, "0", True, False, 1.5, 0.0, float("nan"), float("inf"), [], {}):
        with pytest.raises(TypeError):
            get_offset(bad_type, "UTC")  # type: ignore[arg-type]
        with pytest.raises(TypeError):
            to_local(bad_type, "UTC")  # type: ignore[arg-type]


def test_hostile_and_invalid_time_zones() -> None:
    invalid_names: list[object] = [
        None,
        0,
        True,
        {},
        [],
        "",
        " ",
        "  UTC",
        "UTC  ",
        "UTC\n",
        "America/New_York\n",
        "Europe/Paris\u0000",
        "../etc/passwd",
        "/etc/localtime",
        "+05:00",
        "-05:00",
        "+00:00",
        "0UTC",
        "GMT+5",
        "GMT-5",
        "UTC+1",
        "America/New York",
        "Europe/París",
        "Asia/東京",
        "Mars/Phobos",
        "A" * 65,
    ]

    for tz in invalid_names:
        assert is_valid_time_zone(tz) is False
        if isinstance(tz, str):
            with pytest.raises(ValueError):
                get_offset(0, tz)
            with pytest.raises(ValueError):
                to_local(0, tz)
            with pytest.raises(ValueError):
                from_local({"year": 2024, "month": 1, "day": 1}, tz)
        else:
            with pytest.raises(TypeError):
                get_offset(0, tz)  # type: ignore[arg-type]
            with pytest.raises(TypeError):
                to_local(0, tz)  # type: ignore[arg-type]
            with pytest.raises(TypeError):
                from_local({"year": 2024, "month": 1, "day": 1}, tz)  # type: ignore[arg-type]


def test_hostile_long_timezone_linear_time() -> None:
    hostile = "America/" + ("a" * 200_000)
    start = time.perf_counter()
    for _ in range(1000):
        assert is_valid_time_zone(hostile) is False
    assert (time.perf_counter() - start) < 0.2
    with pytest.raises(ValueError):
        get_offset(0, hostile)


@requires_tzdata
def test_etc_gmt_posix_signs() -> None:
    assert is_valid_time_zone("Etc/GMT+5") is True
    assert is_valid_time_zone("Etc/GMT-5") is True
    assert get_offset(0, "Etc/GMT+5") == -300
    assert get_offset(0, "Etc/GMT-5") == 300


def test_localtime_immutability() -> None:
    local = to_local(utc_ms(2024, 6, 15, 12, 34, 56, 789), "UTC")
    with pytest.raises(FrozenInstanceError):
        local.hour = 0  # type: ignore[misc]


@pytest.mark.parametrize("tz", ["UTC", "Asia/Kolkata", "Pacific/Chatham", "Pacific/Auckland"])
def test_roundtrip(tz: str) -> None:
    if tz != "UTC" and not _tzdata_available():
        pytest.skip("system time zone database (tzdata) is not available")

    instants = [
        MIN_INSTANT,
        -1,
        0,
        utc_ms(2024, 1, 15, 12, 34, 56, 789),
        utc_ms(2024, 3, 10, 6, 59, 59, 999),
        utc_ms(2024, 3, 10, 7, 0, 0, 0),
        utc_ms(2024, 6, 15, 12, 0, 0, 123),
        MAX_INSTANT - 1,
    ]
    for instant in instants:
        lt = to_local(instant, tz)
        assert from_local(lt, tz, disambiguation="reject") == instant


@requires_tzdata
def test_gap_overlap_boundaries_and_lord_howe() -> None:
    gap_start = {"year": 2024, "month": 3, "day": 10, "hour": 2, "minute": 0}
    with pytest.raises(ValueError):
        from_local(gap_start, "America/New_York", disambiguation="reject")
    assert from_local(gap_start, "America/New_York", disambiguation="compatible") == utc_ms(
        2024, 3, 10, 7, 0
    )
    assert from_local(gap_start, "America/New_York", disambiguation="earlier") == utc_ms(
        2024, 3, 10, 6, 0
    )

    overlap_start = {"year": 2024, "month": 11, "day": 3, "hour": 1, "minute": 0}
    assert from_local(overlap_start, "America/New_York", disambiguation="earlier") == utc_ms(
        2024, 11, 3, 5, 0
    )
    assert from_local(overlap_start, "America/New_York", disambiguation="later") == utc_ms(
        2024, 11, 3, 6, 0
    )

    after_overlap = {"year": 2024, "month": 11, "day": 3, "hour": 2, "minute": 0}
    assert from_local(after_overlap, "America/New_York", disambiguation="reject") == utc_ms(
        2024, 11, 3, 7, 0
    )

    lord_howe_overlap = {"year": 2024, "month": 4, "day": 7, "hour": 1, "minute": 45}
    assert from_local(lord_howe_overlap, "Australia/Lord_Howe", disambiguation="earlier") == utc_ms(
        2024, 4, 6, 14, 45
    )
    assert from_local(lord_howe_overlap, "Australia/Lord_Howe", disambiguation="later") == utc_ms(
        2024, 4, 6, 15, 15
    )


def test_from_local_calendar_and_mapping_validation() -> None:
    assert from_local(CustomMapping({"year": 2024, "month": 2, "day": 29}), "UTC") == utc_ms(
        2024, 2, 29
    )
    assert from_local({"year": 2000, "month": 2, "day": 29}, "UTC") == utc_ms(2000, 2, 29)
    assert from_local({"year": 2024, "month": 1, "day": 1, "weekday": 99}, "UTC") == utc_ms(
        2024, 1, 1
    )

    for bad_date in (
        {"year": 2023, "month": 2, "day": 29},
        {"year": 2100, "month": 2, "day": 29},
        {"year": 2024, "month": 4, "day": 31},
        {"year": 2024, "month": 0, "day": 1},
        {"year": 2024, "month": 13, "day": 1},
        {"year": 2024, "month": 1, "day": 0},
        {"year": 2024, "month": 1, "day": 32},
        {"year": 2024, "month": 1, "day": 1, "hour": 24},
        {"year": 2024, "month": 1, "day": 1, "minute": 60},
        {"year": 2024, "month": 1, "day": 1, "second": 60},
        {"year": 2024, "month": 1, "day": 1, "millisecond": 1000},
        {"year": 2024, "month": 1, "day": 1, "hour": -1},
        {"year": 0, "month": 1, "day": 1},
        {"year": 10000, "month": 1, "day": 1},
        {"year": 2**100, "month": 1, "day": 1},
        {"year": 1, "month": 1, "day": 1},
        {"year": 9999, "month": 12, "day": 31},
        {"year": 2200, "month": 1, "day": 1},
    ):
        with pytest.raises(ValueError):
            from_local(bad_date, "UTC")

    for bad_parts in (None, "2024-01-01", [2024, 1, 1], 42):
        with pytest.raises(TypeError):
            from_local(bad_parts, "UTC")  # type: ignore[arg-type]
    _check_mapping_types()


@requires_tzdata
def test_from_local_range_edges_named_zones() -> None:
    assert (
        from_local({"year": 1899, "month": 12, "day": 31, "hour": 19}, "America/New_York")
        == MIN_INSTANT
    )
    with pytest.raises(ValueError):
        from_local(
            {
                "year": 1899,
                "month": 12,
                "day": 31,
                "hour": 18,
                "minute": 59,
                "second": 59,
                "millisecond": 999,
            },
            "America/New_York",
        )
    assert from_local({"year": 2200, "month": 1, "day": 1, "hour": 0}, "Asia/Tokyo") == utc_ms(
        2199, 12, 31, 15
    )
    with pytest.raises(ValueError):
        from_local({"year": 2199, "month": 12, "day": 31, "hour": 19}, "America/New_York")


def _check_mapping_types() -> None:
    for bad_mapping in (
        {"month": 1, "day": 1},
        {"year": 2024, "day": 1},
        {"year": 2024, "month": 1},
        {"year": True, "month": 1, "day": 1},
        {"year": 2024.0, "month": 1, "day": 1},
        {"year": 2024, "month": 1, "day": 1, "hour": None},
        {"year": 2024, "month": 1, "day": 1, "millisecond": "0"},
    ):
        with pytest.raises(TypeError):
            from_local(bad_mapping, "UTC")  # type: ignore[arg-type]

    bad_lt = LocalTime(
        year=True,  # type: ignore[arg-type]
        month=1,
        day=1,
        hour=0,
        minute=0,
        second=0,
        millisecond=0,
        weekday=0,
        offset_minutes=0,
    )
    with pytest.raises(TypeError):
        from_local(bad_lt, "UTC")

    with pytest.raises(TypeError):
        from_local({"year": 2024, "month": 1, "day": 1}, "UTC", disambiguation=None)  # type: ignore[arg-type]
    with pytest.raises(ValueError):
        from_local({"year": 2024, "month": 1, "day": 1}, "UTC", disambiguation="nearest")


def test_format_offset_adversarial() -> None:
    assert format_offset(1439) == "+23:59"
    assert format_offset(-1439) == "-23:59"
    assert format_offset(1439, colon=False) == "+2359"
    assert format_offset(-1439, colon=False) == "-2359"
    assert format_offset(-5, colon=False) == "-0005"

    for bad_val in (1440, -1440, 2**100, -(2**100)):
        with pytest.raises(ValueError):
            format_offset(bad_val)

    for bad_type in (None, "330", True, False, 1.5, 0.0):
        with pytest.raises(TypeError):
            format_offset(bad_type)  # type: ignore[arg-type]

    with pytest.raises(TypeError):
        format_offset(0, colon="false")  # type: ignore[arg-type]


def _raise_not_found(key: str) -> None:
    raise zoneinfo.ZoneInfoNotFoundError(key)


def test_unavailable_tz_database(monkeypatch: pytest.MonkeyPatch) -> None:
    orig_tzpath = zoneinfo.TZPATH
    zoneinfo.reset_tzpath(to=[])
    zoneinfo.ZoneInfo.clear_cache()
    monkeypatch.setattr(zoneinfo, "available_timezones", set)
    monkeypatch.setattr(zoneinfo._common, "load_tzdata", _raise_not_found)
    try:
        assert is_valid_time_zone("UTC") is True
        assert get_offset(0, "UTC") == 0
        assert to_local(0, "UTC").year == 1970
        assert from_local({"year": 2024, "month": 1, "day": 1}, "UTC") == utc_ms(2024, 1, 1)

        assert is_valid_time_zone("America/New_York") is False
        with pytest.raises(ValueError, match="unavailable"):
            get_offset(0, "America/New_York")
    finally:
        zoneinfo.reset_tzpath(to=orig_tzpath)
        zoneinfo.ZoneInfo.clear_cache()
