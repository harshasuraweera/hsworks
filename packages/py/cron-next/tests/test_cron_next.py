# Shared test vectors and README tests for cron-next.
# Mirrored in packages/js/cron-next/test/index.test.ts.
from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

import pytest
from hsworks.cron_next import CronSchedule, matches, next_run, parse_cron, prev_run


def utc(
    year: int,
    month: int,
    day: int,
    hour: int = 0,
    minute: int = 0,
    second: int = 0,
    ms: int = 0,
) -> int:
    dt = datetime(year, month, day, hour, minute, second, ms * 1000, tzinfo=timezone.utc)
    return round(dt.timestamp() * 1000)


NEXT_VECTORS: list[tuple[str, int, int, int | None]] = [
    ("*/15 * * * *", utc(2024, 1, 1, 0, 0, 0), 0, utc(2024, 1, 1, 0, 15, 0)),
    ("*/15 * * * *", utc(2024, 1, 1, 0, 7, 30), 0, utc(2024, 1, 1, 0, 15, 0)),
    ("*/15 * * * *", utc(2024, 1, 1, 0, 45, 0), 0, utc(2024, 1, 1, 1, 0, 0)),
    ("* * * * *", utc(2024, 1, 1, 0, 0, 59, 999), 0, utc(2024, 1, 1, 0, 1, 0)),
    ("0 9 * * 1-5", utc(2024, 1, 5, 9, 0, 0), 0, utc(2024, 1, 8, 9, 0, 0)),
    ("30 2 29 2 *", utc(2024, 3, 1, 0, 0, 0), 0, utc(2028, 2, 29, 2, 30, 0)),
    ("0 0 13 * 5", utc(2024, 1, 1, 0, 0, 0), 0, utc(2024, 1, 5, 0, 0, 0)),
    ("0 0 13 * 5", utc(2024, 1, 12, 0, 0, 0), 0, utc(2024, 1, 13, 0, 0, 0)),
    ("0 0 13 * 5", utc(2024, 1, 13, 0, 0, 0), 0, utc(2024, 1, 19, 0, 0, 0)),
    ("0 0 */2 * 1", utc(2024, 1, 1, 0, 0, 0), 0, utc(2024, 1, 15, 0, 0, 0)),
    ("0 12 * JAN-MAR MON", utc(2024, 1, 1, 0, 0, 0), 0, utc(2024, 1, 1, 12, 0, 0)),
    ("@daily", utc(2024, 1, 1, 12, 0, 0), 0, utc(2024, 1, 2, 0, 0, 0)),
    ("@weekly", utc(2024, 1, 1, 0, 0, 0), 0, utc(2024, 1, 7, 0, 0, 0)),
    ("@yearly", utc(2024, 1, 1, 0, 0, 0), 0, utc(2025, 1, 1, 0, 0, 0)),
    ("0 9 * * *", utc(2024, 1, 1, 0, 0, 0), 330, utc(2024, 1, 1, 3, 30, 0)),
    ("0 9 * * *", utc(2024, 1, 1, 0, 0, 0), -300, utc(2024, 1, 1, 14, 0, 0)),
    ("0 0 30 2 *", utc(2024, 1, 1, 0, 0, 0), 0, None),
]


@pytest.mark.parametrize(("expr", "after", "offset_minutes", "expected"), NEXT_VECTORS)
def test_next_run_vectors(expr: str, after: int, offset_minutes: int, expected: int | None) -> None:
    assert next_run(expr, after, offset_minutes=offset_minutes) == expected


def test_prev_run_vectors() -> None:
    assert prev_run("0 * * * *", utc(2024, 1, 1, 10, 30, 0)) == utc(2024, 1, 1, 10, 0, 0)
    assert prev_run("0 * * * *", utc(2024, 1, 1, 10, 0, 0)) == utc(2024, 1, 1, 9, 0, 0)


def test_matches_vectors() -> None:
    assert matches("0 0 * * 7", utc(2024, 1, 7, 0, 0, 30)) is True
    assert matches("0 0 * * 0", utc(2024, 1, 8, 0, 0, 0)) is False


def test_parse_cron_vectors() -> None:
    s1 = parse_cron("*/20 1 * * 7")
    assert s1 == CronSchedule(
        minutes=(0, 20, 40),
        hours=(1,),
        days_of_month=tuple(range(1, 32)),
        months=tuple(range(1, 13)),
        days_of_week=(0,),
        dom_restricted=False,
        dow_restricted=True,
    )

    s2 = parse_cron("0 0 1,15 jan,JUL mon-fri")
    assert s2 == CronSchedule(
        minutes=(0,),
        hours=(0,),
        days_of_month=(1, 15),
        months=(1, 7),
        days_of_week=(1, 2, 3, 4, 5),
        dom_restricted=True,
        dow_restricted=True,
    )


@pytest.mark.parametrize(
    "expr",
    [
        "* * * *",
        "60 * * * *",
        "5-1 * * * *",
        "*/0 * * * *",
        "1/5 * * * *",
        "? * * * *",
        "@reboot",
        "jan * * * *",
    ],
)
def test_invalid_vectors(expr: str) -> None:
    with pytest.raises(ValueError):
        parse_cron(expr)


def test_readme_examples() -> None:
    t = 1704067650000
    assert next_run("*/15 * * * *", t) == 1704068100000
    assert prev_run("0 * * * *", t) == 1704067200000
    assert next_run("0 9 * * *", t, offset_minutes=330) == 1704079800000
    assert matches("0 0 * * 7", 1704585600000) is True
    assert parse_cron("*/20 1 * * 7").minutes == (0, 20, 40)


def test_macros() -> None:
    assert parse_cron("@yearly") == parse_cron("0 0 1 1 *")
    assert parse_cron("@ANNUALLY") == parse_cron("0 0 1 1 *")
    assert parse_cron("@monthly") == parse_cron("0 0 1 * *")
    assert parse_cron("@weekly") == parse_cron("0 0 * * 0")
    assert parse_cron("@daily") == parse_cron("0 0 * * *")
    assert parse_cron("@Midnight") == parse_cron("0 0 * * *")
    assert parse_cron("  \t@HOURLY\t  ") == parse_cron("0 * * * *")


def test_31_day_months_and_2100_non_leap() -> None:
    assert next_run("0 0 31 * *", utc(2024, 3, 31, 0, 0, 0)) == utc(2024, 5, 31, 0, 0, 0)
    assert next_run("0 0 29 2 *", utc(2100, 2, 28, 0, 0, 0)) == utc(2104, 2, 29, 0, 0, 0)
    assert next_run("0 0 1 3 *", utc(2100, 2, 28, 0, 0, 0)) == utc(2100, 3, 1, 0, 0, 0)
    assert prev_run("0 0 28 2 *", utc(2100, 3, 1, 0, 0, 0)) == utc(2100, 2, 28, 0, 0, 0)


def test_negative_timestamps_before_1970() -> None:
    assert next_run("0 0 1 1 *", utc(1969, 12, 31, 23, 59, 0)) == 0
    assert next_run("0 0 1 1 *", utc(1960, 6, 15, 12, 30, 0)) == utc(1961, 1, 1, 0, 0, 0)
    assert prev_run("0 0 1 1 *", 0) == utc(1969, 1, 1, 0, 0, 0)
    assert matches("59 23 31 12 *", -1) is True


def test_3000_day_window() -> None:
    first = utc(2015, 2, 1, 0, 0, 0)
    second = utc(2026, 2, 1, 0, 0, 0)
    assert next_run("0 0 */30 2 0", second - 3000 * 86_400_000) == second
    assert next_run("0 0 */30 2 0", second - 3001 * 86_400_000) is None
    assert prev_run("0 0 */30 2 0", first + 3000 * 86_400_000) == first
    assert prev_run("0 0 */30 2 0", first + 3001 * 86_400_000) is None


def test_names_mixed_and_stepped_ranges() -> None:
    s: Any = parse_cron("0 0 * jan,3-5 1,wed-fri,MON-FRI/2")
    assert s.months == (1, 3, 4, 5)
    assert s.days_of_week == (1, 3, 4, 5)


def test_prev_run_midnight_and_sub_ms() -> None:
    assert prev_run("* * * * *", utc(2024, 1, 1, 0, 0, 0)) == utc(2023, 12, 31, 23, 59, 0)
    assert prev_run("* * * * *", utc(2024, 1, 1, 0, 0, 0, 1)) == utc(2024, 1, 1, 0, 0, 0)
    assert next_run("* * * * *", utc(2024, 1, 1, 23, 59, 30)) == utc(2024, 1, 2, 0, 0, 0)
    assert prev_run("30 23 * * *", utc(2024, 1, 2, 0, 0, 0)) == utc(2024, 1, 1, 23, 30, 0)
