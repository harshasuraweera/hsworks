from __future__ import annotations

import zoneinfo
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


@requires_tzdata
def test_get_offset_shared_vectors() -> None:
    jan = utc_ms(2024, 1, 15, 12)
    jul = utc_ms(2024, 7, 15, 12)

    assert get_offset(jan, "America/New_York") == -300
    assert get_offset(jul, "America/New_York") == -240
    assert get_offset(jan, "Asia/Kolkata") == 330
    assert get_offset(jan, "Asia/Kathmandu") == 345
    assert get_offset(jan, "Europe/London") == 0
    assert get_offset(jul, "Europe/London") == 60
    assert get_offset(jan, "Australia/Sydney") == 660
    assert get_offset(jul, "Australia/Sydney") == 600
    assert get_offset(jan, "Australia/Lord_Howe") == 660
    assert get_offset(jul, "Australia/Lord_Howe") == 630
    assert get_offset(jan, "Pacific/Chatham") == 825
    assert get_offset(jul, "Pacific/Chatham") == 765
    assert get_offset(jan, "America/St_Johns") == -210
    assert get_offset(0, "UTC") == 0


@requires_tzdata
def test_transition_exact_millisecond() -> None:
    assert get_offset(utc_ms(2024, 3, 10, 6, 59, 59, 999), "America/New_York") == -300
    assert get_offset(utc_ms(2024, 3, 10, 7, 0, 0, 0), "America/New_York") == -240


@requires_tzdata
def test_to_local_shared_vectors() -> None:
    assert to_local(utc_ms(2024, 3, 10, 7, 0, 0, 0), "America/New_York") == LocalTime(
        year=2024,
        month=3,
        day=10,
        hour=3,
        minute=0,
        second=0,
        millisecond=0,
        weekday=0,
        offset_minutes=-240,
    )
    assert to_local(utc_ms(2024, 3, 10, 6, 59, 59, 999), "America/New_York") == LocalTime(
        year=2024,
        month=3,
        day=10,
        hour=1,
        minute=59,
        second=59,
        millisecond=999,
        weekday=0,
        offset_minutes=-300,
    )


@requires_tzdata
def test_from_local_unambiguous() -> None:
    assert from_local(
        {"year": 2024, "month": 6, "day": 1, "hour": 12, "minute": 0},
        "America/New_York",
    ) == utc_ms(2024, 6, 1, 16, 0)
    assert from_local(
        {"year": 2024, "month": 1, "day": 1, "hour": 0, "minute": 0},
        "Asia/Kolkata",
    ) == utc_ms(2023, 12, 31, 18, 30)


@requires_tzdata
def test_from_local_northern_gap() -> None:
    gap = {"year": 2024, "month": 3, "day": 10, "hour": 2, "minute": 30}
    assert from_local(gap, "America/New_York") == utc_ms(2024, 3, 10, 7, 30)
    assert from_local(gap, "America/New_York", disambiguation="compatible") == utc_ms(
        2024, 3, 10, 7, 30
    )
    assert from_local(gap, "America/New_York", disambiguation="later") == utc_ms(2024, 3, 10, 7, 30)
    assert from_local(gap, "America/New_York", disambiguation="earlier") == utc_ms(
        2024, 3, 10, 6, 30
    )
    with pytest.raises(ValueError):
        from_local(gap, "America/New_York", disambiguation="reject")


@requires_tzdata
def test_from_local_northern_overlap() -> None:
    overlap = {"year": 2024, "month": 11, "day": 3, "hour": 1, "minute": 30}
    assert from_local(overlap, "America/New_York") == utc_ms(2024, 11, 3, 5, 30)
    assert from_local(overlap, "America/New_York", disambiguation="compatible") == utc_ms(
        2024, 11, 3, 5, 30
    )
    assert from_local(overlap, "America/New_York", disambiguation="earlier") == utc_ms(
        2024, 11, 3, 5, 30
    )
    assert from_local(overlap, "America/New_York", disambiguation="later") == utc_ms(
        2024, 11, 3, 6, 30
    )
    with pytest.raises(ValueError):
        from_local(overlap, "America/New_York", disambiguation="reject")


@requires_tzdata
def test_from_local_southern_hemisphere() -> None:
    overlap = {"year": 2024, "month": 4, "day": 7, "hour": 2, "minute": 30}
    assert from_local(overlap, "Australia/Sydney") == utc_ms(2024, 4, 6, 15, 30)
    assert from_local(overlap, "Australia/Sydney", disambiguation="later") == utc_ms(
        2024, 4, 6, 16, 30
    )

    gap = {"year": 2024, "month": 10, "day": 6, "hour": 2, "minute": 30}
    assert from_local(gap, "Australia/Sydney") == utc_ms(2024, 10, 5, 16, 30)
    assert from_local(gap, "Australia/Sydney", disambiguation="earlier") == utc_ms(
        2024, 10, 5, 15, 30
    )


def test_get_offset_utc() -> None:
    assert get_offset(0, "UTC") == 0


def test_format_offset_shared_vectors() -> None:
    assert format_offset(330) == "+05:30"
    assert format_offset(-210) == "-03:30"
    assert format_offset(0) == "+00:00"
    assert format_offset(-5) == "-00:05"
    assert format_offset(0, colon=False) == "+0000"


@requires_tzdata
def test_is_valid_time_zone_known_zone() -> None:
    assert is_valid_time_zone("Europe/Paris") is True


def test_is_valid_time_zone_shared_vectors() -> None:
    assert is_valid_time_zone("UTC") is True
    assert is_valid_time_zone("Mars/Phobos") is False
    assert is_valid_time_zone("") is False
    assert is_valid_time_zone("+05:00") is False
    assert is_valid_time_zone(42) is False


def test_errors_shared_vectors() -> None:
    with pytest.raises(ValueError):
        get_offset(0, "Mars/Phobos")
    with pytest.raises(ValueError):
        get_offset(-2_208_988_800_001, "UTC")
    with pytest.raises(ValueError):
        get_offset(7_258_118_400_000, "UTC")
    with pytest.raises(ValueError):
        from_local({"year": 2024, "month": 2, "day": 30}, "UTC")


@requires_tzdata
def test_readme_examples() -> None:
    assert is_valid_time_zone("Europe/Paris") is True
    assert get_offset(1721044800000, "America/New_York") == -240
    assert format_offset(330) == "+05:30"
    assert to_local(1710054000000, "America/New_York") == LocalTime(
        year=2024,
        month=3,
        day=10,
        hour=3,
        minute=0,
        second=0,
        millisecond=0,
        weekday=0,
        offset_minutes=-240,
    )
    assert (
        from_local(
            {"year": 2024, "month": 11, "day": 3, "hour": 1, "minute": 30},
            "America/New_York",
            disambiguation="earlier",
        )
        == 1730611800000
    )
