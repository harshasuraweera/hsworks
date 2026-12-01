# Adversarial and parity tests for cron-next.
# Parity vectors are mirrored in packages/js/cron-next/test/adversarial.test.ts.
from __future__ import annotations

import math
import time
from datetime import datetime, timezone
from typing import Any

import pytest
from hsworks.cron_next import CronSchedule, matches, next_run, parse_cron, prev_run

MAX_INSTANT = 8_640_000_000_000_000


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


VALID_EDGE_EXPRESSIONS: list[
    tuple[
        str,
        tuple[int, ...],
        tuple[int, ...],
        tuple[int, ...],
        tuple[int, ...],
        tuple[int, ...],
        bool,
        bool,
    ]
] = [
    ("05 00 01 01 07", (5,), (0,), (1,), (1,), (0,), True, True),
    (
        "  \t 0 \t 12 \t * \t jan-DEC/3 \t 5-7/2 \t ",
        (0,),
        (12,),
        tuple(range(1, 32)),
        (1, 4, 7, 10),
        (0, 5),
        False,
        True,
    ),
    ("*/99 */99 */99 */99 */99", (0,), (0,), (1,), (1,), (0,), False, False),
    (
        "0 0 *,5 * *,0",
        (0,),
        (0,),
        tuple(range(1, 32)),
        tuple(range(1, 13)),
        tuple(range(0, 7)),
        False,
        False,
    ),
    (
        "0 0 1,* * 0,*",
        (0,),
        (0,),
        tuple(range(1, 32)),
        tuple(range(1, 13)),
        tuple(range(0, 7)),
        True,
        True,
    ),
    ("0 0 1 1 7-7", (0,), (0,), (1,), (1,), (0,), True, True),
    ("0 0 1 1 0-7", (0,), (0,), (1,), (1,), (0, 1, 2, 3, 4, 5, 6), True, True),
    ("0 0 1 1 SUN-SAT", (0,), (0,), (1,), (1,), (0, 1, 2, 3, 4, 5, 6), True, True),
]


@pytest.mark.parametrize(
    (
        "expr",
        "minutes",
        "hours",
        "days_of_month",
        "months",
        "days_of_week",
        "dom_restricted",
        "dow_restricted",
    ),
    VALID_EDGE_EXPRESSIONS,
)
def test_valid_edge_expressions(
    expr: str,
    minutes: tuple[int, ...],
    hours: tuple[int, ...],
    days_of_month: tuple[int, ...],
    months: tuple[int, ...],
    days_of_week: tuple[int, ...],
    dom_restricted: bool,
    dow_restricted: bool,
) -> None:
    assert parse_cron(expr) == CronSchedule(
        minutes=minutes,
        hours=hours,
        days_of_month=days_of_month,
        months=months,
        days_of_week=days_of_week,
        dom_restricted=dom_restricted,
        dow_restricted=dow_restricted,
    )


INVALID_SYNTAX_EXPRESSIONS = [
    "",
    "   ",
    "\t\t",
    "\n* * * * *",
    "* * * * *\n",
    "* *\n* * *",
    "* *\r* * *",
    "* *\v* * *",
    "* *\f* * *",
    "* *\u00a0* * *",
    "* *\u2003* * *",
    "* *\u200b* * *",
    "@daily\n",
    "@daily extra",
    "@ daily",
    "@",
    "@unknown",
    "@reboot",
    "@ſ",
    "* * * *",
    "* * * * * *",
    "* * * * * * *",
    "1,,2 * * * *",
    ",1 * * * *",
    "1, * * * *",
    "005 * * * *",
    "* * 00 * *",
    "* * * 00 *",
    "* * 32 * *",
    "* * * 13 *",
    "* 24 * * *",
    "60 * * * *",
    "* * * * 8",
    "*/0 * * * *",
    "*/00 * * * *",
    "*/100 * * * *",
    "1-5/0 * * * *",
    "1-5/100 * * * *",
    "*/ * * * *",
    "/5 * * * *",
    "*/2/3 * * * *",
    "1-5/2/3 * * * *",
    "1/5 * * * *",
    "* * * JAN/2 *",
    "* * * * MON/2",
    "5-1 * * * *",
    "22-2 * * * *",
    "* * * DEC-JAN *",
    "* * * * MON-SUN",
    "* * * * 7-SUN",
    "-5 * * * *",
    "5- * * * *",
    "1-2-3 * * * *",
    "+5 * * * *",
    "a * * * *",
    "１ * * * *",
    "* * * JA\u004e\u0301 *",
    "* * * KAN *",
    "* * * * ſun",
    "* * * İAN *",
    "? * * * *",
    "* * ? * *",
    "* * L * *",
    "* * 15W * *",
    "* * * * 1#2",
    "H * * * *",
    "__proto__ * * * *",
    "constructor * * * *",
    "prototype * * * *",
    "* * * toString *",
    "* * * * valueOf",
]


@pytest.mark.parametrize("expr", INVALID_SYNTAX_EXPRESSIONS)
def test_invalid_syntax(expr: str) -> None:
    with pytest.raises(ValueError):
        parse_cron(expr)


def test_max_instant_boundaries() -> None:
    assert next_run("* * * * *", MAX_INSTANT) is None
    assert next_run("* * * * *", MAX_INSTANT - 60_000) == MAX_INSTANT
    assert next_run("* * * * *", MAX_INSTANT - 59_999) == MAX_INSTANT
    assert next_run("* * * * *", MAX_INSTANT - 1) == MAX_INSTANT
    assert next_run("1 0 * * *", MAX_INSTANT - 60_000) is None
    assert prev_run("* * * * *", -MAX_INSTANT) is None
    assert prev_run("* * * * *", -MAX_INSTANT + 60_000) == -MAX_INSTANT
    assert prev_run("* * * * *", -MAX_INSTANT + 1) == -MAX_INSTANT

    assert matches("0 0 * * *", MAX_INSTANT) is True
    assert matches("30 0 * * *", MAX_INSTANT, offset_minutes=30) is True
    assert prev_run("0 * * * *", MAX_INSTANT, offset_minutes=30) == MAX_INSTANT - 30 * 60_000
    assert next_run("0 * * * *", -MAX_INSTANT, offset_minutes=30) == -MAX_INSTANT + 30 * 60_000
    assert prev_run("0 * * * *", -MAX_INSTANT, offset_minutes=-30) is None
    assert next_run("0 * * * *", MAX_INSTANT, offset_minutes=30) is None


def test_large_offsets_across_boundaries() -> None:
    assert matches("1 0 31 12 0", utc(2024, 1, 1, 0, 0, 0), offset_minutes=-1439) is True
    assert matches("59 23 1 1 1", utc(2024, 1, 1, 0, 0, 0), offset_minutes=1439) is True
    assert next_run("0 0 2 1 *", utc(2024, 1, 1, 0, 0, 0), offset_minutes=1439) == utc(
        2024, 1, 1, 0, 1, 0
    )
    assert prev_run("0 0 31 12 *", utc(2024, 1, 1, 0, 0, 0), offset_minutes=-1439) == utc(
        2023, 12, 31, 23, 59, 0
    )


def test_century_leap_boundary_2096_to_2104() -> None:
    assert next_run("0 0 29 2 *", utc(2096, 2, 29, 0, 0, 0)) == utc(2104, 2, 29, 0, 0, 0)
    assert prev_run("0 0 29 2 *", utc(2104, 2, 29, 0, 0, 0)) == utc(2096, 2, 29, 0, 0, 0)


def test_zero_and_epoch_boundaries() -> None:
    assert next_run("* * * * *", 0) == 60_000
    assert prev_run("* * * * *", 0) == -60_000
    assert matches("* * * * *", 0) is True
    assert next_run("* * * * *", -1) == 0
    assert prev_run("* * * * *", 1) == 0
    assert next_run("0 * * * *", 0, offset_minutes=0) == 3_600_000


def test_hostile_100k_inputs_linear_time() -> None:
    t0 = time.monotonic()
    with pytest.raises(ValueError):
        parse_cron("*" * 100_000 + " * * * *")
    with pytest.raises(ValueError):
        parse_cron("1," * 50_000 + " * * * *")
    with pytest.raises(ValueError):
        parse_cron(" " * 120_000)
    valid_long = parse_cron("1," * 50_000 + "2 * * * *")
    assert valid_long.minutes == (1, 2)
    elapsed = time.monotonic() - t0
    assert elapsed < 1.0


def test_type_and_range_errors() -> None:
    bad_expr: list[Any] = [123, None, True, b"* * * * *"]
    for expr in bad_expr:
        with pytest.raises(TypeError):
            parse_cron(expr)

    bad_instants: list[Any] = ["0", True, False, None, 1.5, math.nan, math.inf, {}]
    for val in bad_instants:
        with pytest.raises(TypeError):
            next_run("* * * * *", val)
        with pytest.raises(TypeError):
            prev_run("* * * * *", val)
        with pytest.raises(TypeError):
            matches("* * * * *", val)

    bad_offsets: list[Any] = [None, True, False, "60", 1.5, math.nan]
    for off in bad_offsets:
        with pytest.raises(TypeError):
            next_run("* * * * *", 0, offset_minutes=off)

    for out_of_range in [MAX_INSTANT + 1, -MAX_INSTANT - 1, 2**60, -(2**60)]:
        with pytest.raises(ValueError):
            next_run("* * * * *", out_of_range)
        with pytest.raises(ValueError):
            prev_run("* * * * *", out_of_range)
        with pytest.raises(ValueError):
            matches("* * * * *", out_of_range)

    for bad_off in [1440, -1440, 10_000]:
        with pytest.raises(ValueError):
            next_run("* * * * *", 0, offset_minutes=bad_off)
