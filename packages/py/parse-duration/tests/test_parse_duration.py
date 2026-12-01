# Spec: parse_duration(text, *, unit="ms") -> int | float
# Same vectors as packages/js/parse-duration/test/index.test.ts.
# ValueError for empty/malformed/ambiguous input and for |ms| > 9007199254740991 or an unknown
# unit; TypeError for a non-string text or unit. Exact results are int, others float.
from __future__ import annotations

import time
from typing import Any

import pytest
from hsworks.parse_duration import parse_duration

VECTORS: list[tuple[str, float]] = [
    ("1h30m", 5400000),
    ("1h 30m", 5400000),
    ("90s", 90000),
    ("1.5h", 5400000),
    ("1.5 hrs", 5400000),
    ("2 days", 172800000),
    ("3 hours, 15 minutes", 11700000),
    ("1h,30m", 5400000),
    ("1y 2mo", 36720000000),
    ("-5m", -300000),
    ("+2h", 7200000),
    ("-1h30m", -5400000),
    ("500ms", 500),
    ("500", 500),
    ("0", 0),
    ("-0", 0),
    ("  5s  ", 5000),
    ("1W", 604800000),
    ("1 Hour", 3600000),
    ("1MO", 2592000000),
    ("1m 1mo", 2592060000),
    ("1min 1sec 1msec", 61001),
    ("2wk 3d", 1468800000),
    ("1.1h", 3960000),
    ("0.5ms", 0.5),
    ("0.1s", 100),
    (".5s", 500),
    ("5 m", 300000),
    ("1d\n2h", 93600000),
    ("0.1234567890123ms", 0.123456789012),
    ("0" * 50 + "7ms", 7),
    ("PT1H30M", 5400000),
    ("P1DT2H", 93600000),
    ("P2W", 1209600000),
    ("P1M", 2592000000),
    ("PT1M", 60000),
    ("P1Y2M3DT4H5M6.5S", 36993906500),
    ("-PT1H", -3600000),
    ("pt1,5h", 5400000),
    ("PT0.5S", 500),
    ("PT0S", 0),
    ("P0D", 0),
    ("9007199254740991", 9007199254740991),
    ("285616y", 285616 * 31536000000),
]

SYNTAX_ERRORS = [
    "",
    "   ",
    "-",
    "+",
    "abc",
    "h",
    "5x",
    "5 °",
    "5ｍ",
    "１h",
    "1 h",
    "1h 30",
    "1h,",
    ",1h",
    "1h,,30m",
    "1h 1h",
    "1 2h",
    "5 5",
    "1.h",
    "1..5h",
    "1.5.5h",
    "--5m",
    "1h-30m",
    "1e3",
    "1_000ms",
    "0x10",
    "Infinity",
    "NaN",
    "P",
    "PT",
    "P1DT",
    "P1",
    "PT1",
    "P1H",
    "PT1D",
    "P1M1Y",
    "P1Y1Y",
    "P1Y2",
    "P1.",
    "P 1D",
    "PT1H T",
    "P1DTT1H",
    "+P",
    "PX",
]


@pytest.mark.parametrize(("text", "expected"), VECTORS)
def test_vectors(text: str, expected: float) -> None:
    value = parse_duration(text)
    assert value == expected
    assert str(value) != "-0.0"
    if float(expected).is_integer():
        assert isinstance(value, int)


def test_readme_examples() -> None:
    assert parse_duration("1h30m") == 5400000
    assert parse_duration("3 hours, 15 minutes") == 11700000
    assert parse_duration("PT1H30M") == 5400000
    assert parse_duration("90m", unit="h") == 1.5
    assert parse_duration("-5m") == -300000
    assert parse_duration("1y 2mo", unit="d") == 425


def test_unit_sizes_match_humanize_duration() -> None:
    assert parse_duration("1y") == 365 * 86400000
    assert parse_duration("1mo") == 30 * 86400000
    assert parse_duration("1w") == 7 * 86400000


def test_aliases() -> None:
    aliases = {
        "ms": ["ms", "msec", "msecs", "millisecond", "milliseconds"],
        "s": ["s", "sec", "secs", "second", "seconds"],
        "m": ["m", "min", "mins", "minute", "minutes"],
        "h": ["h", "hr", "hrs", "hour", "hours"],
        "d": ["d", "day", "days"],
        "w": ["w", "wk", "wks", "week", "weeks"],
        "mo": ["mo", "mos", "month", "months"],
        "y": ["y", "yr", "yrs", "year", "years"],
    }
    for unit, names in aliases.items():
        one = parse_duration(f"1{unit}")
        for name in names:
            assert parse_duration(f"1{name}") == one
            assert parse_duration(f"1 {name.upper()}") == one


def test_unit_conversion() -> None:
    assert parse_duration("1d", unit="h") == 24
    assert parse_duration("1500ms", unit="s") == 1.5
    assert parse_duration("1y", unit="d") == 365
    assert parse_duration("1y", unit="y") == 1
    assert parse_duration("2", unit="ms") == 2
    assert parse_duration("-90m", unit="h") == -1.5
    assert parse_duration("0", unit="h") == 0
    assert parse_duration("1mo", unit="w") == pytest.approx(30 / 7, rel=1e-12)
    assert parse_duration("1s", unit="mo") == pytest.approx(1 / 2592000, rel=1e-12)


@pytest.mark.parametrize("text", SYNTAX_ERRORS)
def test_syntax_errors(text: str) -> None:
    with pytest.raises(ValueError):
        parse_duration(text)


def test_error_messages_point_at_bad_part() -> None:
    with pytest.raises(ValueError, match=r'unknown unit "x" at index 4'):
        parse_duration("1h 5x")
    with pytest.raises(ValueError, match=r"missing unit at index 5"):
        parse_duration("1h 30")
    with pytest.raises(ValueError, match=r'duplicate unit "h" at index 4'):
        parse_duration("1h 1h")
    with pytest.raises(ValueError, match=r"empty input"):
        parse_duration("")
    with pytest.raises(ValueError, match=r'designator "D" at index 3'):
        parse_duration("PT1D")


def test_long_input_is_truncated_in_messages() -> None:
    with pytest.raises(ValueError) as info:
        parse_duration("x" + "y" * 5000)
    assert len(str(info.value)) < 200


@pytest.mark.parametrize("bad", [5, None, {}, [], True, b"1s", 1.5])
def test_type_errors(bad: Any) -> None:
    with pytest.raises(TypeError):
        parse_duration(bad)


def test_bad_unit_type() -> None:
    with pytest.raises(TypeError):
        parse_duration("1s", unit=5)  # type: ignore[arg-type]


@pytest.mark.parametrize(
    "text",
    [
        "9007199254740992",
        "-9007199254740992ms",
        "285617y",
        "1" * 1000,
        "9" * 100000,
        "P300000Y",
    ],
)
def test_range_errors(text: str) -> None:
    with pytest.raises(ValueError, match="exceeds"):
        parse_duration(text)


def test_unknown_output_unit() -> None:
    with pytest.raises(ValueError, match="unknown unit"):
        parse_duration("1s", unit="x")
    with pytest.raises(ValueError, match="unknown unit"):
        parse_duration("1s", unit="toString")
    with pytest.raises(ValueError):
        parse_duration("1toString")


def test_syntax_errors_come_before_range_errors() -> None:
    with pytest.raises(ValueError, match="unexpected character"):
        parse_duration("9" * 30 + "h bogus")


def test_linear_time_on_hostile_input() -> None:
    n = 300_000
    hostile = [
        "1" * n + "x",
        " " * n,
        "1h," * (n // 3) + "x",
        "1," * (n // 2),
        "P" + "1Y" * (n // 2),
        "PT" + "1" * n,
        "1." + "0" * n + "h x",
        "a" * n,
        "-" * n,
    ]
    start = time.monotonic()
    for text in hostile:
        with pytest.raises(ValueError):
            parse_duration(text)
    assert parse_duration(" " * n + "1h") == 3600000
    assert parse_duration("0" * n + "ms") == 0
    assert parse_duration("0." + "0" * n + "1ms") == 0
    assert time.monotonic() - start < 15
