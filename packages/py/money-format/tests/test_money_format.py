# Spec: specs/money-format.md
# Same vectors as packages/js/money-format/test/index.test.ts.
from __future__ import annotations

from typing import Any

import pytest
from hsworks.money_format import allocate, format_money, minor_unit_digits, parse_money

FORMAT_VECTORS: list[tuple[int, str, dict[str, str], str]] = [
    (123456, "USD", {"symbol": "$"}, "$1,234.56"),
    (-123456, "USD", {"symbol": "$"}, "-$1,234.56"),
    (-5, "USD", {}, "-0.05"),
    (0, "USD", {}, "0.00"),
    (100000, "USD", {}, "1,000.00"),
    (999, "USD", {}, "9.99"),
    (1234567, "JPY", {}, "1,234,567"),
    (-1, "JPY", {}, "-1"),
    (1234, "BHD", {}, "1.234"),
    (5, "CLF", {}, "0.0005"),
    (100, "USD", {"group": ""}, "1.00"),
    (12, "USD", {"group": ".", "decimal": ","}, "0,12"),
    (
        123456,
        "EUR",
        {"symbol": "€", "symbol_position": "suffix", "group": ".", "decimal": ","},
        "1.234,56 €",
    ),
    (1234567890123456789012, "USD", {}, "12,345,678,901,234,567,890.12"),
    (0, "JPY", {}, "0"),
    (123456, "USD", {"symbol": "$", "symbol_position": "suffix"}, "1,234.56 $"),
    (123456, "USD", {"symbol_position": "suffix"}, "1,234.56"),
    (123456789, "USD", {"group": " ", "decimal": "::"}, "1 234 567::89"),
    (123456789, "USD", {"group": "<>"}, "1<>234<>567.89"),
    (-100, "USD", {"symbol_position": "prefix", "symbol": "US$"}, "-US$1.00"),
    (100, "USD", {}, "1.00"),
    (100000, "USD", {"group": ""}, "1000.00"),
]

PARSE_VECTORS = [
    ("12.34", "USD", 1234),
    ("12", "USD", 1200),
    ("12.3", "USD", 1230),
    ("-0.05", "USD", -5),
    ("+5", "USD", 500),
    ("-0.00", "USD", 0),
    ("12", "JPY", 12),
    ("1.234", "BHD", 1234),
    ("0.0005", "CLF", 5),
    ("00012.5", "USD", 1250),
    ("123456789012345678901234567890.12", "USD", 12345678901234567890123456789012),
]

PARSE_ERRORS = [
    ("12.345", "USD"),
    ("12.0", "JPY"),
    ("1,234.00", "USD"),
    ("12.", "USD"),
    (".5", "USD"),
    (" 1", "USD"),
    ("1 ", "USD"),
    ("", "USD"),
    ("１２", "USD"),
    ("1e3", "USD"),
    ("--1", "USD"),
    ("1\n", "USD"),
]

ALLOCATE_VECTORS = [
    (100, [1, 1, 1], [34, 33, 33]),
    (5, [1, 1], [3, 2]),
    (5, [1, 2], [2, 3]),
    (100, [70, 30], [70, 30]),
    (101, [70, 30], [71, 30]),
    (1, [1, 1, 1], [1, 0, 0]),
    (-100, [1, 1, 1], [-34, -33, -33]),
    (0, [1, 2], [0, 0]),
    (10, [0, 1], [0, 10]),
    (10, [0, 1, 0], [0, 10, 0]),
    (7, [5], [7]),
    (2, [1, 1, 1, 1, 1], [1, 1, 0, 0, 0]),
    (
        10**30,
        [1, 1, 1],
        [
            333333333333333333333333333334,
            333333333333333333333333333333,
            333333333333333333333333333333,
        ],
    ),
    (-1, [0, 1, 1], [0, -1, 0]),
    (-7, [3, 4], [-3, -4]),
]


class TestMinorUnitDigits:
    @pytest.mark.parametrize(
        ("code", "digits"),
        [("JPY", 0), ("USD", 2), ("BHD", 3), ("CLF", 4), ("ISK", 0), ("ZAR", 2)],
    )
    def test_table(self, code: str, digits: int) -> None:
        assert minor_unit_digits(code) == digits

    @pytest.mark.parametrize(
        "code",
        ["usd", "XYZ", "", "USDX", "constructor", "__proto__", "toString", " USD"],
    )
    def test_unknown(self, code: str) -> None:
        with pytest.raises(ValueError):
            minor_unit_digits(code)

    @pytest.mark.parametrize("bad", [1, None, b"USD", ["USD"]])
    def test_non_string(self, bad: Any) -> None:
        with pytest.raises(TypeError):
            minor_unit_digits(bad)

    def test_message(self) -> None:
        with pytest.raises(ValueError, match='minorUnitDigits: unknown currency "XYZ"'):
            minor_unit_digits("XYZ")


class TestFormatMoney:
    @pytest.mark.parametrize(("amount", "currency", "options", "expected"), FORMAT_VECTORS)
    def test_vectors(
        self, amount: int, currency: str, options: dict[str, str], expected: str
    ) -> None:
        assert format_money(amount, currency, **options) == expected

    def test_readme_examples(self) -> None:
        assert format_money(123456, "USD", symbol="$") == "$1,234.56"
        assert format_money(1234567, "JPY") == "1,234,567"
        assert (
            format_money(
                123456, "EUR", symbol="€", symbol_position="suffix", group=".", decimal=","
            )
            == "1.234,56 €"
        )
        assert format_money(5, "BHD") == "0.005"

    def test_safe_integer_extremes(self) -> None:
        assert format_money(2**53 - 1, "JPY") == "9,007,199,254,740,991"
        assert format_money(-(2**53 - 1), "USD") == "-90,071,992,547,409.91"

    def test_unknown_currency(self) -> None:
        with pytest.raises(ValueError):
            format_money(100, "usd")
        with pytest.raises(ValueError, match='formatMoney: unknown currency "XYZ"'):
            format_money(100, "XYZ")

    def test_wrong_types(self) -> None:
        bad: Any
        for bad in ("1", None, True, False, 1.0, 1.5, [1]):
            with pytest.raises(TypeError):
                format_money(bad, "USD")
        with pytest.raises(TypeError):
            format_money(1, 5)  # type: ignore[arg-type]
        for key in ("symbol", "group", "decimal", "symbol_position"):
            for value in (5, None):
                with pytest.raises(TypeError):
                    format_money(1, "USD", **{key: value})  # type: ignore[arg-type]

    def test_invalid_options(self) -> None:
        with pytest.raises(ValueError):
            format_money(1, "USD", symbol_position="middle")
        with pytest.raises(ValueError):
            format_money(1, "USD", decimal="")
        with pytest.raises(ValueError):
            format_money(1, "USD", group=".")
        with pytest.raises(ValueError):
            format_money(1, "USD", group=",", decimal=",")
        with pytest.raises(ValueError):
            format_money(12, "USD", decimal=",")
        with pytest.raises(ValueError):
            format_money(1, "USD", group="1")
        with pytest.raises(ValueError):
            format_money(1, "USD", decimal="a9")

    def test_very_large_amount(self) -> None:
        text = format_money(10**10000 + 5, "USD", group="")
        assert len(text) == 10002
        assert text.startswith("1000") and text.endswith("0.05")


class TestParseMoney:
    @pytest.mark.parametrize(("text", "currency", "expected"), PARSE_VECTORS)
    def test_vectors(self, text: str, currency: str, expected: int) -> None:
        assert parse_money(text, currency) == expected

    def test_readme_example(self) -> None:
        assert parse_money("-12.5", "USD") == -1250

    @pytest.mark.parametrize(("text", "currency"), PARSE_ERRORS)
    def test_errors(self, text: str, currency: str) -> None:
        with pytest.raises(ValueError, match=r"^parseMoney: "):
            parse_money(text, currency)

    def test_too_long_and_bad_currency(self) -> None:
        with pytest.raises(ValueError, match="longer than 1000"):
            parse_money("1" * 1001, "USD")
        with pytest.raises(ValueError):
            parse_money("1", "usd")

    def test_exactly_1000_characters(self) -> None:
        assert parse_money("1" * 1000, "JPY") == int("1" * 1000)

    def test_wrong_types(self) -> None:
        with pytest.raises(TypeError):
            parse_money(12, "USD")  # type: ignore[arg-type]
        with pytest.raises(TypeError):
            parse_money(None, "USD")  # type: ignore[arg-type]
        with pytest.raises(TypeError):
            parse_money("12", 5)  # type: ignore[arg-type]

    def test_round_trip(self) -> None:
        for amount in (0, 1, -1, 99, 100, -123456, 10**40 + 7):
            assert parse_money(format_money(amount, "USD", group=""), "USD") == amount


class TestAllocate:
    @pytest.mark.parametrize(("amount", "ratios", "expected"), ALLOCATE_VECTORS)
    def test_vectors(self, amount: int, ratios: list[int], expected: list[int]) -> None:
        assert allocate(amount, ratios) == expected

    def test_readme_examples(self) -> None:
        assert allocate(100, [1, 1, 1]) == [34, 33, 33]
        assert allocate(101, (70, 30)) == [71, 30]

    def test_invalid_ratios(self) -> None:
        for ratios in ([], [0, 0], [-1, 2], [1] * 1001):
            with pytest.raises(ValueError):
                allocate(10, ratios)

    def test_wrong_types(self) -> None:
        bad: Any
        for bad in ("10", None, True, 1.5):
            with pytest.raises(TypeError):
                allocate(bad, [1])
        for bad in ("ab", None, {1: 1}, 5, b"\x01"):
            with pytest.raises(TypeError):
                allocate(10, bad)
        for bad in (["1"], [None], [True], [1.0], [1.5]):
            with pytest.raises(TypeError):
                allocate(10, bad)

    def test_1000_ratios(self) -> None:
        parts = allocate(12345, [1] * 1000)
        assert len(parts) == 1000
        assert sum(parts) == 12345
        assert parts[:345] == [13] * 345
        assert parts[345:] == [12] * 655

    def test_tie_break_and_largest_remainder(self) -> None:
        assert allocate(10, [1, 1, 1]) == [4, 3, 3]
        assert allocate(8, [1, 2, 3]) == [1, 3, 4]

    def test_sums_exactly(self) -> None:
        for amount in range(-50, 51):
            for ratios in ([1], [1, 2], [3, 0, 5], [1, 1, 1, 1], [7, 11, 13]):
                parts = allocate(amount, ratios)
                assert sum(parts) == amount
                for part, ratio in zip(parts, ratios):
                    if ratio == 0:
                        assert part == 0
