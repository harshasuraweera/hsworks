# Adversarial tests for parse_duration. Parity vectors mirror
# packages/js/parse-duration/test/adversarial.test.ts and must stay identical.
from __future__ import annotations

import math
import random
import time
from fractions import Fraction
from typing import Any

import pytest
from hsworks.humanize_duration import humanize_duration
from hsworks.parse_duration import parse_duration

# (input, result in ms, result in h, result in mo); errors are normalised to "ERR_TYPE"
# (TypeError) or "ERR_VALUE" (ValueError).
VECTORS: list[tuple[str, Any, Any, Any]] = [
    ("1h30m", 5400000, 1.5, 0.0020833333333333333),
    ("1h 30m", 5400000, 1.5, 0.0020833333333333333),
    ("3 hours, 15 minutes", 11700000, 3.25, 0.0045138888888888885),
    ("1h,30m", 5400000, 1.5, 0.0020833333333333333),
    ("1h ,30m", 5400000, 1.5, 0.0020833333333333333),
    ("PT1H30M", 5400000, 1.5, 0.0020833333333333333),
    ("-5m", -300000, -0.08333333333333333, -0.00011574074074074075),
    ("+5m", 300000, 0.08333333333333333, 0.00011574074074074075),
    ("- 5m", -300000, -0.08333333333333333, -0.00011574074074074075),
    ("1y 2mo", 36720000000, 10200, 14.166666666666666),
    ("1y2mo3w4d5h6m7s8ms", 38898367008, 10805.101946666668, 15.007086037037038),
    ("500", 500, 0.0001388888888888889, 1.9290123456790122e-07),
    ("0", 0, 0, 0),
    ("-0", 0, 0, 0),
    ("+0", 0, 0, 0),
    (".5s", 500, 0.0001388888888888889, 1.9290123456790122e-07),
    ("5.", "ERR_VALUE", "ERR_VALUE", "ERR_VALUE"),
    ("1.5.5h", "ERR_VALUE", "ERR_VALUE", "ERR_VALUE"),
    ("1,5h", "ERR_VALUE", "ERR_VALUE", "ERR_VALUE"),
    ("1h30", "ERR_VALUE", "ERR_VALUE", "ERR_VALUE"),
    ("1h 30", "ERR_VALUE", "ERR_VALUE", "ERR_VALUE"),
    ("h", "ERR_VALUE", "ERR_VALUE", "ERR_VALUE"),
    ("1h,", "ERR_VALUE", "ERR_VALUE", "ERR_VALUE"),
    ("1h,,30m", "ERR_VALUE", "ERR_VALUE", "ERR_VALUE"),
    (", 1h", "ERR_VALUE", "ERR_VALUE", "ERR_VALUE"),
    ("1H30M", 5400000, 1.5, 0.0020833333333333333),
    ("1 HOURS", 3600000, 1, 0.001388888888888889),
    ("1hour30minutes", 5400000, 1.5, 0.0020833333333333333),
    ("1M", 60000, 0.016666666666666666, 2.3148148148148147e-05),
    ("1Mo", 2592000000, 720, 1),
    ("1MO", 2592000000, 720, 1),
    ("1 month", 2592000000, 720, 1),
    ("1msec", 1, 2.7777777777777776e-07, 3.858024691358025e-10),
    ("1 µs", "ERR_VALUE", "ERR_VALUE", "ERR_VALUE"),
    ("1us", "ERR_VALUE", "ERR_VALUE", "ERR_VALUE"),
    ("2d12h", 216000000, 60, 0.08333333333333333),
    ("1wk 2d", 777600000, 216, 0.3),
    ("1h 1h", "ERR_VALUE", "ERR_VALUE", "ERR_VALUE"),
    ("1h 60m", 7200000, 2, 0.002777777777777778),
    ("60m 1h", 7200000, 2, 0.002777777777777778),
    ("--5m", "ERR_VALUE", "ERR_VALUE", "ERR_VALUE"),
    ("+-5m", "ERR_VALUE", "ERR_VALUE", "ERR_VALUE"),
    ("5m-", "ERR_VALUE", "ERR_VALUE", "ERR_VALUE"),
    ("5 3m", "ERR_VALUE", "ERR_VALUE", "ERR_VALUE"),
    ("5\tm", 300000, 0.08333333333333333, 0.00011574074074074075),
    ("5\nm", 300000, 0.08333333333333333, 0.00011574074074074075),
    ("\n5m\n", 300000, 0.08333333333333333, 0.00011574074074074075),
    ("  5m  ", 300000, 0.08333333333333333, 0.00011574074074074075),
    ("5\xa0m", "ERR_VALUE", "ERR_VALUE", "ERR_VALUE"),
    ("5m\xa0", "ERR_VALUE", "ERR_VALUE", "ERR_VALUE"),
    ("５m", "ERR_VALUE", "ERR_VALUE", "ERR_VALUE"),
    ("5分", "ERR_VALUE", "ERR_VALUE", "ERR_VALUE"),
    ("1e3", "ERR_VALUE", "ERR_VALUE", "ERR_VALUE"),
    ("0x10", "ERR_VALUE", "ERR_VALUE", "ERR_VALUE"),
    ("1_000", "ERR_VALUE", "ERR_VALUE", "ERR_VALUE"),
    ("1,000", "ERR_VALUE", "ERR_VALUE", "ERR_VALUE"),
    ("0.1s", 100, 2.777777777777778e-05, 3.858024691358025e-08),
    ("0.3s", 300, 8.333333333333333e-05, 1.1574074074074074e-07),
    ("1.7m", 102000, 0.028333333333333332, 3.935185185185185e-05),
    ("1.1h", 3960000, 1.1, 0.0015277777777777779),
    ("0.0001ms", 0.0001, 2.7777777777777777e-11, 3.858024691358025e-14),
    ("-0.0001ms", -0.0001, -2.7777777777777777e-11, -3.858024691358025e-14),
    ("0.99999999999999999ms", 0.999999999999, 2.777777777775e-07, 3.8580246913541665e-10),
    ("1.0000000000005ms", 1, 2.7777777777777776e-07, 3.858024691358025e-10),
    ("27.05h", 97380000, 27.05, 0.03756944444444445),
    ("6517.6571m", 391059426, 108.62761833333333, 0.15087169212962964),
    ("9007199254740991", 9007199254740991, 2501999792.9836087, 3474999.712477234),
    ("9007199254740992", "ERR_VALUE", "ERR_VALUE", "ERR_VALUE"),
    ("9007199254740991.5ms", "ERR_VALUE", "ERR_VALUE", "ERR_VALUE"),
    ("-9007199254740991", -9007199254740991, -2501999792.9836087, -3474999.712477234),
    ("-9007199254740992", "ERR_VALUE", "ERR_VALUE", "ERR_VALUE"),
    ("104249991d", 9007199222400000, 2501999784, 3474999.7),
    ("104249992d", "ERR_VALUE", "ERR_VALUE", "ERR_VALUE"),
    ("285616y", 9007186176000000, 2501996160, 3474994.6666666665),
    ("285617y", "ERR_VALUE", "ERR_VALUE", "ERR_VALUE"),
    ("0000000000000000000000000000001ms", 1, 2.7777777777777776e-07, 3.858024691358025e-10),
    ("99999999999999999ms", "ERR_VALUE", "ERR_VALUE", "ERR_VALUE"),
    ("0.1y", 3153600000, 876, 1.2166666666666666),
    ("PT", "ERR_VALUE", "ERR_VALUE", "ERR_VALUE"),
    ("P", "ERR_VALUE", "ERR_VALUE", "ERR_VALUE"),
    ("PT0S", 0, 0, 0),
    ("P0D", 0, 0, 0),
    ("P1D", 86400000, 24, 0.03333333333333333),
    ("PT1H", 3600000, 1, 0.001388888888888889),
    ("P1W", 604800000, 168, 0.23333333333333334),
    ("P1M", 2592000000, 720, 1),
    ("PT1M", 60000, 0.016666666666666666, 2.3148148148148147e-05),
    ("P1Y2M3DT4H5M6.5S", 36993906500, 10276.08513888889, 14.272340470679012),
    ("P1Y2M3W4DT5H6M7S", 38898367000, 10805.101944444445, 15.007086033950618),
    ("P1.5D", 129600000, 36, 0.05),
    ("P1,5D", 129600000, 36, 0.05),
    ("PT.5S", 500, 0.0001388888888888889, 1.9290123456790122e-07),
    ("PT5.S", "ERR_VALUE", "ERR_VALUE", "ERR_VALUE"),
    ("P1DT", "ERR_VALUE", "ERR_VALUE", "ERR_VALUE"),
    ("P1DT1H1H", "ERR_VALUE", "ERR_VALUE", "ERR_VALUE"),
    ("PT1M1H", "ERR_VALUE", "ERR_VALUE", "ERR_VALUE"),
    ("P1D1Y", "ERR_VALUE", "ERR_VALUE", "ERR_VALUE"),
    ("PT1H30", "ERR_VALUE", "ERR_VALUE", "ERR_VALUE"),
    ("p1d", 86400000, 24, 0.03333333333333333),
    ("pt1h", 3600000, 1, 0.001388888888888889),
    ("P-1D", "ERR_VALUE", "ERR_VALUE", "ERR_VALUE"),
    ("-P1D", -86400000, -24, -0.03333333333333333),
    ("+P1D", 86400000, 24, 0.03333333333333333),
    ("P1D ", "ERR_VALUE", "ERR_VALUE", "ERR_VALUE"),
    ("P 1D", "ERR_VALUE", "ERR_VALUE", "ERR_VALUE"),
    ("P1Dx", "ERR_VALUE", "ERR_VALUE", "ERR_VALUE"),
    ("P99999999999999999Y", "ERR_VALUE", "ERR_VALUE", "ERR_VALUE"),
    ("P1.1Y", 34689600000, 9636, 13.383333333333333),
    ("PT1,5H", 5400000, 1.5, 0.0020833333333333333),
    ("P0.0000000000001D", 0, 0, 0),
    ("Pt", "ERR_VALUE", "ERR_VALUE", "ERR_VALUE"),
    ("P1T1H", "ERR_VALUE", "ERR_VALUE", "ERR_VALUE"),
    ("PT1HT1M", "ERR_VALUE", "ERR_VALUE", "ERR_VALUE"),
    ("P1Y1M1W1DT1H1M1S", 34822861000, 9673.016944444444, 13.43474575617284),
    ("1 hours 1 hour", "ERR_VALUE", "ERR_VALUE", "ERR_VALUE"),
    ("1d1D", "ERR_VALUE", "ERR_VALUE", "ERR_VALUE"),
    (" ", "ERR_VALUE", "ERR_VALUE", "ERR_VALUE"),
    ("", "ERR_VALUE", "ERR_VALUE", "ERR_VALUE"),
    ("\t", "ERR_VALUE", "ERR_VALUE", "ERR_VALUE"),
    ("abc", "ERR_VALUE", "ERR_VALUE", "ERR_VALUE"),
    ("1abc", "ERR_VALUE", "ERR_VALUE", "ERR_VALUE"),
    ("h1", "ERR_VALUE", "ERR_VALUE", "ERR_VALUE"),
    ("1 h1", "ERR_VALUE", "ERR_VALUE", "ERR_VALUE"),
    ("1ms1s", 1001, 0.00027805555555555553, 3.8618827160493825e-07),
    ("1m1mo", 2592060000, 720.0166666666667, 1.000023148148148),
    ("1mo1m", 2592060000, 720.0166666666667, 1.000023148148148),
    ("1ns", "ERR_VALUE", "ERR_VALUE", "ERR_VALUE"),
    ("😀", "ERR_VALUE", "ERR_VALUE", "ERR_VALUE"),
    ("1h😀", "ERR_VALUE", "ERR_VALUE", "ERR_VALUE"),
    ("1😀h", "ERR_VALUE", "ERR_VALUE", "ERR_VALUE"),
    ("１h", "ERR_VALUE", "ERR_VALUE", "ERR_VALUE"),
    ("٣h", "ERR_VALUE", "ERR_VALUE", "ERR_VALUE"),
    ("1.1h1.1m", 4026000, 1.1183333333333334, 0.0015532407407407407),
    ("0.5mo0.5w", 1598400000, 444, 0.6166666666666667),
]

MAX = 2**53 - 1
ALL_UNITS = ["y", "mo", "w", "d", "h", "m", "s", "ms"]
ALIASES = {
    "ms": ["ms", "msec", "msecs", "millisecond", "milliseconds"],
    "s": ["s", "sec", "secs", "second", "seconds"],
    "m": ["m", "min", "mins", "minute", "minutes"],
    "h": ["h", "hr", "hrs", "hour", "hours"],
    "d": ["d", "day", "days"],
    "w": ["w", "wk", "wks", "week", "weeks"],
    "mo": ["mo", "mos", "month", "months"],
    "y": ["y", "yr", "yrs", "year", "years"],
}
SIZE = {
    "ms": 1,
    "s": 1000,
    "m": 60_000,
    "h": 3_600_000,
    "d": 86_400_000,
    "w": 604_800_000,
    "mo": 2_592_000_000,
    "y": 31_536_000_000,
}


def attempt(*args: Any, **kwargs: Any) -> Any:
    try:
        return parse_duration(*args, **kwargs)
    except TypeError:
        return "ERR_TYPE"
    except ValueError:
        return "ERR_VALUE"


def test_readme_examples() -> None:
    assert parse_duration("1h30m") == 5400000
    assert parse_duration("3 hours, 15 minutes") == 11700000
    assert parse_duration("PT1H30M") == 5400000
    assert parse_duration("90m", unit="h") == 1.5
    assert parse_duration("-5m") == -300000
    assert parse_duration("1y 2mo", unit="d") == 425


def test_readme_other_forms() -> None:
    assert parse_duration("1h 30m") == 5400000
    assert parse_duration("1.5h") == 5400000
    assert parse_duration(".5s") == 500
    assert parse_duration("-1h30m") == -5400000
    assert parse_duration("500") == 500
    assert parse_duration("P1DT2H") == 93_600_000
    assert parse_duration("P2W") == 1_209_600_000
    assert parse_duration("P1Y2M3DT4H5M6.5S") == 36_993_906_500
    assert parse_duration("P1,5D") == 129_600_000
    assert parse_duration("p1dt1h") == 90_000_000
    assert parse_duration("1.1h") == 3_960_000
    assert parse_duration("1.1234567890129s") == 1123.456789012


def test_error_messages_name_part_and_index() -> None:
    with pytest.raises(ValueError, match=r'parse_duration: unknown unit "x" at index 4 in "1h 5x"'):
        parse_duration("1h 5x")
    with pytest.raises(ValueError):
        parse_duration("1h 2h")
    with pytest.raises(ValueError):
        parse_duration("1h 30")


def test_error_message_counts_code_points_and_shows_the_character() -> None:
    with pytest.raises(ValueError, match=r'unexpected character "😀" at index 0'):
        parse_duration("😀1h")
    with pytest.raises(ValueError, match=r'at index 3 in "1h 😀"'):
        parse_duration("1h 😀")
    with pytest.raises(ValueError, match=r'in "x{40}\.\.\."'):
        parse_duration("x" * 50)


def test_every_documented_unit_name() -> None:
    for unit, names in ALIASES.items():
        for name in names:
            assert parse_duration(f"2{name}") == 2 * SIZE[unit], name
            assert parse_duration(f"2 {name.upper()}") == 2 * SIZE[unit], name
    assert parse_duration("1m") == 60_000
    assert parse_duration("1mo") == 2_592_000_000


def test_max_safe_integer_boundary() -> None:
    assert parse_duration("9007199254740991") == MAX
    assert parse_duration("-9007199254740991ms") == -MAX
    for s in [
        "9007199254740992",
        "-9007199254740992",
        "9007199254740991.5ms",
        "104249992d",
        "285617y",
        "P99999999999999999Y",
    ]:
        with pytest.raises(ValueError):
            parse_duration(s)
    assert parse_duration("104249991d") == 9_007_199_222_400_000


def test_zero_is_a_plain_zero() -> None:
    for s in ["0", "-0", "+0", "0.0s", "-0h", "PT0S", "-P0D", "-0.0000000000001h"]:
        result = parse_duration(s)
        assert result == 0
        assert math.copysign(1, result) == 1, s
    assert math.copysign(1, parse_duration("-0s", unit="h")) == 1


def test_fraction_digits_beyond_twelfth_are_truncated() -> None:
    assert parse_duration("1.0000000000005ms") == 1
    assert parse_duration("0.99999999999999999ms") == 0.999999999999
    assert parse_duration("0.0000000000001h") == 0
    assert parse_duration("0." + "0" * 1_000_000 + "1h") == 0


def test_every_output_unit() -> None:
    for unit in ALL_UNITS:
        assert parse_duration("1y", unit=unit) == 31_536_000_000 / SIZE[unit]
        assert parse_duration("1ms", unit=unit) == 1 / SIZE[unit]
    assert parse_duration("1mo", unit="w") == 30 / 7


def test_result_types() -> None:
    assert isinstance(parse_duration("1h"), int)
    assert isinstance(parse_duration("90m", unit="h"), float)
    assert isinstance(parse_duration("2h", unit="h"), int)
    assert isinstance(parse_duration("0.0001ms"), float)


def test_ascii_whitespace_separators() -> None:
    assert parse_duration("1h\f30m") == 5_400_000
    assert parse_duration("\v1h\v") == 3_600_000
    assert parse_duration("1\t\n\r h") == 3_600_000


MALFORMED = (
    "",
    " ",
    "\t",
    "abc",
    "h",
    "h1",
    "1abc",
    "1us",
    "1ns",
    "1e3",
    "0x10",
    "1_000",
    "1,000",
    "5.",
    "1.5.5h",
    "1h30",
    "1 h1",
    "1h,",
    "1h,,30m",
    ", 1h",
    "--5m",
    "+-5m",
    "5m-",
    "5 3m",
    "1h 1h",
    "1d1D",
    "1 hours 1 hour",
    "P",
    "PT",
    "P1DT",
    "PT5.S",
    "PT1H30",
    "P1D1Y",
    "PT1M1H",
    "P1T1H",
    "PT1HT1M",
    "P-1D",
    "P1D ",
    "P 1D",
    "P1Dx",
    "P1E3D",
)


@pytest.mark.parametrize("bad", MALFORMED)
def test_malformed_input_raises_value_error(bad: str) -> None:
    with pytest.raises(ValueError):
        parse_duration(bad)


@pytest.mark.parametrize("ws", [" ", " ", "　", "\u0085", "﻿", "​"])
def test_non_ascii_whitespace_is_rejected(ws: str) -> None:
    with pytest.raises(ValueError):
        parse_duration(f"1h{ws}30m")
    with pytest.raises(ValueError):
        parse_duration(f"{ws}1h")


@pytest.mark.parametrize(
    "s", ["５m", "٣h", "1ｍ", "5分", "1 µs", "1h😀", "😀1h", "1😀h", "K", "1ſ"]
)
def test_non_ascii_digits_and_letters_are_rejected(s: str) -> None:
    with pytest.raises(ValueError):
        parse_duration(s)


def test_python_attribute_names_are_not_units() -> None:
    for s in ["1constructor", "1toString", "1hasOwnProperty", "1__class__"]:
        with pytest.raises(ValueError):
            parse_duration(s)
    for unit in ["constructor", "__proto__", "toString", "H", "MS", "hours", ""]:
        with pytest.raises(ValueError):
            parse_duration("1h", unit=unit)


@pytest.mark.parametrize(
    "bad", [None, 5, 1.5, True, b"1h", bytearray(b"1h"), {}, [], ["1h"], object()]
)
def test_non_string_input_raises_type_error(bad: Any) -> None:
    with pytest.raises(TypeError):
        parse_duration(bad)


@pytest.mark.parametrize("unit", [None, 5, True, b"h", {}, [], ("h",)])
def test_non_string_unit_raises_type_error(unit: Any) -> None:
    with pytest.raises(TypeError):
        parse_duration("1h", unit=unit)


def test_unit_is_keyword_only() -> None:
    with pytest.raises(TypeError):
        parse_duration("1h", "h")  # type: ignore[misc]


def test_str_subclass_is_accepted() -> None:
    class S(str):
        pass

    assert parse_duration(S("1h")) == 3_600_000


def test_correctly_rounded_fractional_conversion() -> None:
    assert parse_duration("27.05h", unit="d") == float(Fraction(2705, 100) / 24)


def test_exact_results_when_representable() -> None:
    assert parse_duration("0.1s") == 100
    assert parse_duration("0.3s") == 300
    assert parse_duration("1.7m") == 102_000
    assert parse_duration("1.1h") == 3_960_000
    assert parse_duration("90m", unit="h") == 1.5
    assert parse_duration("1h", unit="mo") == 1 / 720


def test_huge_inputs_are_linear() -> None:
    with pytest.raises(ValueError):
        parse_duration("9" * 1_000_000 + "h")
    assert parse_duration("0" * 1_000_000 + "1h") == 3_600_000
    assert parse_duration(" " * 1_000_000 + "1h" + " " * 1_000_000) == 3_600_000
    with pytest.raises(ValueError):
        parse_duration("1" + "h" * 1_000_000)
    with pytest.raises(ValueError):
        parse_duration("P" + "1" * 1_000_000 + "D")
    with pytest.raises(ValueError):
        parse_duration("1h," * 300_000)


def test_scaling() -> None:
    parse_duration("0" * 100_000 + "1h")
    start = time.perf_counter()
    parse_duration("0" * 250_000 + "1h")
    small = time.perf_counter() - start
    start = time.perf_counter()
    parse_duration("0" * 1_000_000 + "1h")
    large = time.perf_counter() - start
    assert large < small * 10 + 0.05


def test_round_trip_with_humanize_duration() -> None:
    rnd = random.Random(42)
    values = [0, 1, 999, 1000, 59_999, 60_000, 3_600_000, 86_400_000, 604_800_000, 2_592_000_000]
    values += [31_536_000_000, MAX, 31_536_000_001]
    values += [int(rnd.random() ** 4 * MAX) for _ in range(400)]
    for ms in values:
        for v in (ms, -ms):
            for long in (False, True):
                text = humanize_duration(v, units=ALL_UNITS, long=long)
                assert parse_duration(text) == v, (text, v)


def test_round_trip_with_default_humanize_units() -> None:
    assert parse_duration(humanize_duration(7_500_000)) == 7_500_000
    assert parse_duration(humanize_duration(7_500_000, long=True)) == 7_500_000
    assert parse_duration(humanize_duration(36_979_200_000, largest=2)) == 36_720_000_000
    assert parse_duration(humanize_duration(59_600, round=True)) == 60_000
    assert parse_duration(humanize_duration(1_234_567)) == 1_234_000
    assert parse_duration(humanize_duration(500)) == 500


def test_round_trip_delimiters() -> None:
    assert parse_duration(humanize_duration(5_400_000, delimiter=",")) == 5_400_000
    with pytest.raises(ValueError):
        parse_duration(humanize_duration(5_400_000, delimiter=" and "))


@pytest.mark.parametrize(("text", "ms", "h", "mo"), VECTORS)
def test_parity_vectors(text: str, ms: Any, h: Any, mo: Any) -> None:
    assert attempt(text) == ms
    assert attempt(text, unit="h") == h
    assert attempt(text, unit="mo") == mo
