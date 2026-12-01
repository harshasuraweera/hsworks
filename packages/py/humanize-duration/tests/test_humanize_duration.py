# Spec: humanize_duration(ms, *, largest=None, units=None, long=False, delimiter=None,
#   round=False) -> str
# ms is a number or datetime.timedelta. Units: y (365d), mo (30d), w, d, h, m, s, ms.
# Default units y..s; ms only when 0 < |ms| < 1000 or requested.
# Short "2h 5m" (delimiter " "), long "2 hours, 5 minutes" (delimiter ", "). 0 -> "0s".
# Negative -> leading "-".
# largest = max non-zero units shown; round rounds the smallest shown unit (with carry).
# Errors: TypeError (wrong types), ValueError (NaN/inf, unknown unit, empty units, largest < 1).
# Same vectors as packages/js/humanize-duration/test/index.test.ts.
from __future__ import annotations

from datetime import timedelta
from typing import Any

import pytest
from hsworks.humanize_duration import humanize_duration

VECTORS: list[tuple[float, dict[str, Any], str]] = [
    (0, {}, "0s"),
    (0, {"long": True}, "0 seconds"),
    (1000, {}, "1s"),
    (7500000, {}, "2h 5m"),
    (7500000, {"long": True}, "2 hours, 5 minutes"),
    (3600000, {"long": True}, "1 hour"),
    (500, {}, "500ms"),
    (1, {"long": True}, "1 millisecond"),
    (0.4, {}, "0ms"),
    (1500, {}, "1s"),
    (1500, {"units": ["s", "ms"]}, "1s 500ms"),
    (1500.5, {"units": ["ms"]}, "1500ms"),
    (36720000000, {}, "1y 2mo"),
    (36979200000, {}, "1y 2mo 3d"),
    (36979200000, {"largest": 2}, "1y 2mo"),
    (36979200000, {"largest": 1}, "1y"),
    (604800000, {}, "1w"),
    (59600, {}, "59s"),
    (59600, {"round": True}, "1m"),
    (3599500, {"round": True}, "1h"),
    (4840000, {"largest": 2}, "1h 20m"),
    (4840000, {"largest": 2, "round": True}, "1h 21m"),
    (863940000, {"units": ["d", "h", "m"], "largest": 2, "round": True}, "10d"),
    (999.7, {"round": True}, "1s"),
    (-7500000, {}, "-2h 5m"),
    (-0.1, {}, "0ms"),
    (7500000, {"delimiter": ", "}, "2h, 5m"),
    (7500000, {"long": True, "delimiter": " and "}, "2 hours and 5 minutes"),
    (7500000, {"units": ["m", "h"]}, "2h 5m"),
    (7500000, {"units": ["m"]}, "125m"),
    (1000, {"units": ["h"]}, "0h"),
    (1000, {"units": ["h"], "long": True}, "0 hours"),
    (
        90061001,
        {"units": ["d", "h", "m", "s", "ms"], "long": True},
        "1 day, 1 hour, 1 minute, 1 second, 1 millisecond",
    ),
    (10**15, {"units": ["d"]}, "11574074d"),
    (2**53 - 1, {"units": ["d"]}, "104249991d"),
    (-(2**53 - 1), {"units": ["d"]}, "-104249991d"),
]


@pytest.mark.parametrize(("ms", "options", "expected"), VECTORS)
def test_vectors(ms: float, options: dict[str, Any], expected: str) -> None:
    assert humanize_duration(ms, **options) == expected


def test_readme_examples() -> None:
    assert humanize_duration(7500000) == "2h 5m"
    assert humanize_duration(7500000, long=True) == "2 hours, 5 minutes"
    assert humanize_duration(36979200000, largest=2) == "1y 2mo"
    assert humanize_duration(59600, round=True) == "1m"
    assert humanize_duration(timedelta(hours=2, minutes=5)) == "2h 5m"


def test_timedelta() -> None:
    assert humanize_duration(timedelta(0)) == "0s"
    assert humanize_duration(timedelta(milliseconds=250)) == "250ms"
    assert humanize_duration(-timedelta(days=1, seconds=1)) == "-1d 1s"


def test_units_tuple_and_generator() -> None:
    assert humanize_duration(7500000, units=("h", "m")) == "2h 5m"
    assert humanize_duration(7500000, units=(u for u in "hm")) == "2h 5m"


@pytest.mark.parametrize("bad", ["1", None, True, {}, [1]])
def test_wrong_type_ms(bad: Any) -> None:
    with pytest.raises(TypeError):
        humanize_duration(bad)


def test_wrong_option_types() -> None:
    with pytest.raises(TypeError):
        humanize_duration(1, largest="2")  # type: ignore[arg-type]
    with pytest.raises(TypeError):
        humanize_duration(1, largest=True)
    with pytest.raises(TypeError):
        humanize_duration(1, delimiter=1)  # type: ignore[arg-type]
    with pytest.raises(TypeError):
        humanize_duration(1, units="s")
    with pytest.raises(TypeError):
        humanize_duration(1, units=5)  # type: ignore[arg-type]
    with pytest.raises(TypeError):
        humanize_duration(1, units=[1])  # type: ignore[list-item]


@pytest.mark.parametrize(
    "bad", [float("nan"), float("inf"), float("-inf"), 10**400, 2**53, -(2**53), 2.0**53]
)
def test_non_finite(bad: float) -> None:
    with pytest.raises(ValueError):
        humanize_duration(bad)


def test_invalid_values() -> None:
    with pytest.raises(ValueError):
        humanize_duration(1, units=["x"])
    with pytest.raises(ValueError):
        humanize_duration(1, units=[])
    for bad in (0, -1):
        with pytest.raises(ValueError):
            humanize_duration(1, largest=bad)
