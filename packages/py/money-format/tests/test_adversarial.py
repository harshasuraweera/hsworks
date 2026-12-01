# Attempts to break money-format. Time bounds are generous absolute limits.
# JS/Python parity expectations mirror packages/js/money-format/test/adversarial.test.ts.
from __future__ import annotations

import time

import pytest
from hsworks.money_format import allocate, format_money, minor_unit_digits, parse_money

BOUND_S = 20.0


def repunit(digit: int, count: int) -> int:
    """The integer written as `count` copies of `digit` (avoids the str-to-int digit limit)."""
    return digit * (10**count - 1) // 9


class TestHostileInput:
    def test_rejects_200k_parse_text_quickly(self) -> None:
        start = time.monotonic()
        for text in ("9" * 200000, "9" * 100000 + "." + "9" * 100000):
            with pytest.raises(ValueError):
                parse_money(text, "USD")
        assert time.monotonic() - start < BOUND_S

    def test_near_miss_text(self) -> None:
        start = time.monotonic()
        with pytest.raises(ValueError):
            parse_money("1" * 999 + "x", "USD")
        with pytest.raises(ValueError):
            parse_money("1" * 500 + "." + "1" * 498 + ".", "USD")
        assert time.monotonic() - start < BOUND_S

    def test_formats_100k_digit_amount(self) -> None:
        start = time.monotonic()
        text = format_money(repunit(7, 100002), "USD")
        assert time.monotonic() - start < BOUND_S
        whole, minor = text.split(".")
        assert minor == "77"
        assert whole.replace(",", "") == "7" * 100000
        assert len(whole) == 100000 + 33333

    def test_huge_separator(self) -> None:
        group = "x" * 100000
        start = time.monotonic()
        text = format_money(123456789, "JPY", group=group)
        assert time.monotonic() - start < BOUND_S
        assert text == "123" + group + "456" + group + "789"

    def test_allocate_huge_amount_over_1000_ratios(self) -> None:
        amount = 10**5000 + 1
        start = time.monotonic()
        parts = allocate(amount, [1] * 1000)
        assert time.monotonic() - start < BOUND_S
        assert sum(parts) == amount

    def test_equal_remainders_are_deterministic(self) -> None:
        a = allocate(999, [1] * 1000)
        assert a == allocate(999, [1] * 1000)
        assert a[:999] == [1] * 999
        assert a[999] == 0


class TestPrototypeLikeNames:
    @pytest.mark.parametrize(
        "code", ["__proto__", "constructor", "prototype", "hasOwnProperty", "toString", "valueOf"]
    )
    def test_unknown_currency(self, code: str) -> None:
        with pytest.raises(ValueError):
            minor_unit_digits(code)
        with pytest.raises(ValueError):
            format_money(1, code)
        with pytest.raises(ValueError):
            parse_money("1", code)


class TestIntegerParity:
    def test_big_ints_match_js_bigint(self) -> None:
        assert format_money(2**53, "JPY") == "9,007,199,254,740,992"
        assert allocate(2**64, [2**60, 2**60]) == [2**63, 2**63]

    def test_bool_and_float_are_rejected(self) -> None:
        with pytest.raises(TypeError):
            format_money(True, "USD")  # type: ignore[arg-type]
        with pytest.raises(TypeError):
            format_money(2.0, "USD")  # type: ignore[arg-type]
        with pytest.raises(TypeError):
            allocate(1, [1.0])  # type: ignore[list-item]
        with pytest.raises(TypeError):
            allocate(1, [True])  # type: ignore[list-item]

    def test_huge_ratios(self) -> None:
        big = 2**53 - 1
        assert sum(allocate(2**53 - 1, [big, big, big])) == 2**53 - 1


class TestParity:
    def test_shared_expectations(self) -> None:
        assert format_money(10**30 + 5, "USD") == "10,000,000,000,000,000,000,000,000,000.05"
        assert format_money(-(10**21), "JPY", group=" ") == "-1 000 000 000 000 000 000 000"
        assert format_money(7, "CLF", symbol="UF", symbol_position="suffix") == "0.0007 UF"
        assert parse_money("-99999999999999999999.99", "USD") == -9999999999999999999999
        assert allocate(10**20 + 1, [1, 2, 3, 0, 4]) == [
            10000000000000000000,
            20000000000000000000,
            30000000000000000000,
            0,
            40000000000000000001,
        ]
        assert allocate(-1000, [3, 3, 3, 1]) == [-300, -300, -300, -100]
        assert allocate(10, [1, 1, 1, 1, 1, 1, 1]) == [2, 2, 2, 1, 1, 1, 1]
