# Adversarial tests for humanize_duration. Parity vectors mirror
# packages/js/humanize-duration/test/adversarial.test.ts and must stay identical.
from __future__ import annotations

import sys
from datetime import timedelta
from decimal import Decimal
from fractions import Fraction
from typing import Any

import pytest
from hsworks.humanize_duration import humanize_duration as hd

MIN = 60_000
HOUR = 3_600_000
DAY = 86_400_000


def test_readme_examples() -> None:
    assert hd(7500000) == "2h 5m"
    assert hd(7500000, long=True) == "2 hours, 5 minutes"
    assert hd(36979200000, largest=2) == "1y 2mo"
    assert hd(59600, round=True) == "1m"
    assert hd(timedelta(hours=2, minutes=5)) == "2h 5m"


def test_zero_in_every_style() -> None:
    assert hd(0) == "0s"
    assert hd(-0.0) == "0s"
    assert hd(0, long=True) == "0 seconds"
    assert hd(0, units=["ms"]) == "0ms"
    assert hd(0, units=["ms"], long=True) == "0 milliseconds"
    assert hd(0, units=["y", "w"]) == "0w"


def test_unit_boundaries() -> None:
    assert hd(1) == "1ms"
    assert hd(999) == "999ms"
    assert hd(1000) == "1s"
    assert hd(MIN) == "1m"
    assert hd(DAY) == "1d"
    assert hd(7 * DAY) == "1w"
    assert hd(30 * DAY) == "1mo"
    assert hd(365 * DAY) == "1y"
    assert hd(365 * DAY - 1000) == "12mo 4d 23h 59m 59s"


def test_singular_and_plural() -> None:
    assert hd(1, long=True) == "1 millisecond"
    assert hd(2, long=True) == "2 milliseconds"
    assert hd(HOUR + 1000, long=True) == "1 hour, 1 second"


def test_negative_and_fractional() -> None:
    assert hd(-7500000) == "-2h 5m"
    assert hd(-1, long=True) == "-1 millisecond"
    assert hd(0.5) == "0ms"
    assert hd(1.5, units=["ms"]) == "1ms"
    assert hd(-0.4, round=True) == "0ms"


def test_rounding_halves_up_with_carry() -> None:
    assert hd(0.5, round=True) == "1ms"
    assert hd(999.4, round=True) == "999ms"
    assert hd(999.5, round=True) == "1s"
    assert hd(HOUR - 500, round=True) == "1h"
    assert hd(DAY - 500, round=True) == "1d"
    assert hd(1500, units=["s"], round=True) == "2s"
    assert hd(1500, units=["s"]) == "1s"
    assert hd(400, units=["s"]) == "0s"
    assert hd(-400, units=["s"], round=True) == "0s"
    assert hd(-5 * HOUR - 30 * MIN, round=True, largest=1) == "-6h"


def test_largest() -> None:
    assert hd(90061001, largest=2) == "1d 1h"
    assert hd(90061001, largest=1) == "1d"
    assert hd(7200000, largest=5) == "2h"
    assert hd(HOUR + 29 * MIN, round=True, largest=1) == "1h"
    assert hd(HOUR + 30 * MIN, round=True, largest=1) == "2h"
    assert hd(HOUR + 59 * MIN + 40_000, round=True, largest=2) == "2h"


def test_units_order_duplicates_and_skips() -> None:
    assert hd(3661000, units=["s", "m", "s"]) == "61m 1s"
    assert hd(3661000, units=["m", "s"]) == "61m 1s"
    assert hd(90061001, units=["ms"]) == "90061001ms"
    assert hd(6 * DAY, units=["w"]) == "0w"
    assert hd(3.5 * DAY, units=["w"], round=True) == "1w"
    assert hd(90061001, largest=2, units=["d", "ms"]) == "1d 3661001ms"
    assert hd(3661000, units=iter(["m", "s"])) == "61m 1s"
    assert hd(3661000, units=("m", "s")) == "61m 1s"


def test_delimiters() -> None:
    assert hd(90061001, delimiter="") == "1d1h1m1s"
    assert (
        hd(90061001, long=True, delimiter=" and ") == "1 day and 1 hour and 1 minute and 1 second"
    )
    assert hd(90061001, delimiter="😀") == "1d😀1h😀1m😀1s"


def test_360_days_is_12_months() -> None:
    # Spec question: mo is 30 days and y is 365 days, so 360 days stays '12mo'.
    assert hd(360 * DAY) == "12mo"


def test_timedelta_inputs() -> None:
    assert hd(timedelta(0)) == "0s"
    assert hd(timedelta(milliseconds=1)) == "1ms"
    assert hd(timedelta(microseconds=1)) == "0ms"
    assert hd(timedelta(microseconds=500), round=True) == "1ms"
    assert hd(-timedelta(hours=2, minutes=5)) == "-2h 5m"
    assert hd(timedelta(days=365)) == "1y"
    assert hd(timedelta(days=1, seconds=1), long=True) == "1 day, 1 second"


def test_large_values() -> None:
    assert hd(1e15) == "31709y 9mo 2w 5d 1h 46m 40s"
    assert hd(2**53 - 1) == "285616y 5mo 1d 8h 59m"
    assert hd(-(10**15), largest=1) == "-31709y"
    assert hd(10**15) == "31709y 9mo 2w 5d 1h 46m 40s"


def test_float_max_is_rejected() -> None:
    with pytest.raises(ValueError):
        hd(sys.float_info.max)
    with pytest.raises(ValueError):
        hd(-sys.float_info.max)


@pytest.mark.parametrize("bad", ["5", None, True, False, {}, [1], Decimal(1), Fraction(1), 1j])
def test_ms_wrong_types(bad: Any) -> None:
    with pytest.raises(TypeError):
        hd(bad)


@pytest.mark.parametrize("bad", [float("nan"), float("inf"), float("-inf"), 10**400, -(10**400)])
def test_ms_non_finite(bad: Any) -> None:
    with pytest.raises(ValueError):
        hd(bad)


@pytest.mark.parametrize("bad", ["2", True, 2.0, [1], {}])
def test_largest_wrong_type(bad: Any) -> None:
    with pytest.raises(TypeError):
        hd(1, largest=bad)


@pytest.mark.parametrize("bad", [0, -1])
def test_largest_out_of_range(bad: int) -> None:
    with pytest.raises(ValueError):
        hd(1, largest=bad)


def test_units_validation() -> None:
    for bad in ("h", 5):
        with pytest.raises(TypeError):
            hd(1, units=bad)  # type: ignore[arg-type]
    with pytest.raises(TypeError):
        hd(1, units=[1])  # type: ignore[list-item]
    with pytest.raises(TypeError):
        hd(1, units=[None])  # type: ignore[list-item]
    with pytest.raises(ValueError):
        hd(1, units=[])
    for u in ("x", "H", "sec", "", "ms "):
        with pytest.raises(ValueError):
            hd(1, units=[u])


@pytest.mark.parametrize("bad", [1, [","], {}, b","])
def test_delimiter_wrong_type(bad: Any) -> None:
    with pytest.raises(TypeError):
        hd(1, delimiter=bad)


PARITY: list[tuple[float, dict[str, Any], str]] = [
    (31104000000, {}, "12mo"),
    (31786000000, {"largest": 2}, "1y 2d"),
    (3720000, {"units": ["h"], "round": True}, "1h"),
    (59999.5, {"round": True}, "1m"),
    (59999.5, {"round": True, "units": ["m", "s", "ms"]}, "1m"),
    (86399500, {"round": True}, "1d"),
    (1e15, {"long": True, "largest": 3}, "31709 years, 9 months, 2 weeks"),
    (-90061001, {"units": ["d", "s"], "round": True}, "-1d 3661s"),
    (123456789, {"long": True}, "1 day, 10 hours, 17 minutes, 36 seconds"),
    (123456789, {"units": ["h", "m", "s", "ms"]}, "34h 17m 36s 789ms"),
    (0.1 + 0.2, {}, "0ms"),
    (1000.9999, {"units": ["s", "ms"]}, "1s"),
]


@pytest.mark.parametrize(("ms", "opts", "expected"), PARITY)
def test_parity_vectors(ms: float, opts: dict[str, Any], expected: str) -> None:
    assert hd(ms, **opts) == expected


def test_huge_timedelta_is_rejected() -> None:
    with pytest.raises(ValueError):
        hd(timedelta.max)
    with pytest.raises(ValueError):
        hd(timedelta.min)
