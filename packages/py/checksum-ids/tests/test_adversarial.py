from __future__ import annotations

import time

import pytest
from hsworks.checksum_ids import (
    is_iban,
    is_isbn,
    is_isbn10,
    is_isbn13,
    is_luhn,
    luhn_check_digit,
)

IBAN_COUNTRIES: list[tuple[str, int]] = [
    ("AD", 24), ("AE", 23), ("AL", 28), ("AT", 20), ("AZ", 28), ("BA", 20),
    ("BE", 16), ("BG", 22), ("BH", 22), ("BI", 27), ("BR", 29), ("BY", 28),
    ("CH", 21), ("CR", 22), ("CY", 28), ("CZ", 24), ("DE", 22), ("DJ", 27),
    ("DK", 18), ("DO", 28), ("EE", 20), ("EG", 29), ("ES", 24), ("FI", 18),
    ("FK", 18), ("FO", 18), ("FR", 27), ("GB", 22), ("GE", 22), ("GI", 23),
    ("GL", 18), ("GR", 27), ("GT", 28), ("HN", 28), ("HR", 21), ("HU", 28),
    ("IE", 22), ("IL", 23), ("IQ", 23), ("IS", 26), ("IT", 27), ("JO", 30),
    ("KW", 30), ("KZ", 20), ("LB", 28), ("LC", 32), ("LI", 21), ("LT", 20),
    ("LU", 20), ("LV", 21), ("LY", 25), ("MC", 27), ("MD", 24), ("ME", 22),
    ("MK", 19), ("MN", 20), ("MR", 27), ("MT", 31), ("MU", 30), ("NL", 18),
    ("NO", 15), ("OM", 23), ("PK", 24), ("PL", 28), ("PS", 29), ("PT", 25),
    ("QA", 29), ("RO", 24), ("RS", 22), ("RU", 33), ("SA", 24), ("SC", 31),
    ("SD", 18), ("SE", 24), ("SI", 19), ("SK", 24), ("SM", 27), ("SO", 23),
    ("ST", 25), ("SV", 28), ("TL", 23), ("TN", 24), ("TR", 26), ("UA", 29),
    ("VA", 22), ("VG", 24), ("XK", 20), ("YE", 30),
]  # fmt: skip


def _make_iban(country: str, length: int) -> str:
    bban = "0" * (length - 4)
    rotated = f"{bban}{country}00"
    rem = 0
    for ch in rotated:
        code = ord(ch)
        rem = (rem * 10 + (code - 48)) % 97 if 48 <= code <= 57 else (rem * 100 + (code - 55)) % 97
    return f"{country}{98 - rem:02d}{bban}"


def test_empty_and_separator_only() -> None:
    for s in ("", " ", "-", "   ---   "):
        assert is_luhn(s) is False
        assert is_iban(s) is False
        assert is_isbn10(s) is False
        assert is_isbn13(s) is False
        assert is_isbn(s) is False


def test_unicode_digits_whitespace_and_combining_marks() -> None:
    # Full-width digits (accepted by str.isdigit, must be rejected here)
    assert is_luhn("７９９２７３９８７１３") is False
    assert is_isbn10("０３０６４０６１５２") is False
    assert is_isbn13("９７８０３０６４０６１５７") is False
    with pytest.raises(ValueError):
        luhn_check_digit("７９９２７３９８７１")

    # Arabic-Indic digits
    assert is_luhn("٧٩٩٢٧٣٩٨٧١٣") is False

    # Combining mark after a digit
    assert is_luhn("7992739871\u03013") is False
    assert is_isbn10("030640615\u03012") is False
    assert is_isbn13("978030640615\u03017") is False
    assert is_iban("GB82WEST1234569876543\u03012") is False

    # Non-space whitespace
    assert is_luhn("7992\t7398713") is False
    assert is_luhn("7992\n7398713") is False
    assert is_luhn("7992\u00a07398713") is False
    assert is_iban("GB82\tWEST12345698765432") is False
    assert is_iban("GB82\u00a0WEST12345698765432") is False
    assert is_isbn10("0\u2013306\u201340615\u20132") is False


def test_iban_hyphens_and_non_ascii_case() -> None:
    assert is_iban("GB82-WEST-1234-5698-7654-32") is False
    assert is_iban("de89370400440532013000") is True
    # str.upper('ß') == 'SS' and str.upper('ı') == 'I' must not leak in
    assert is_iban("GB82WEßT12345698765432") is False
    assert is_iban("GB82WEST1234569876543ı") is False
    assert is_iban("DE893704004405320130000") is False
    assert is_iban("1282WEST12345698765432") is False
    assert is_iban("GBABWEST12345698765432") is False
    assert is_iban("GB82") is False


def test_iban_check_digits_00_01_99() -> None:
    assert is_iban("GB00000000000000000033") is True
    assert is_iban("GB01000000000000000015") is True
    assert is_iban("GB99000000000000000094") is True


def test_all_88_iban_countries() -> None:
    for country, length in IBAN_COUNTRIES:
        valid = _make_iban(country, length)
        assert is_iban(valid) is True
        assert is_iban(valid.lower()) is True
        assert is_iban(f"{valid}0") is False
        assert is_iban(valid[:-1]) is False


def test_luhn_boundaries_and_round_trip() -> None:
    assert is_luhn("0" * 64) is True
    assert is_luhn("0" * 65) is False
    assert luhn_check_digit("0" * 63) == "0"
    assert is_luhn("0" * 63 + "0") is True
    assert luhn_check_digit("0") == "0"
    assert luhn_check_digit("4539-5787 6362-148") == "6"
    assert is_luhn("4539-5787 6362-1486") is True
    with pytest.raises(ValueError):
        luhn_check_digit("1" * 64)


def test_isbn10_and_isbn13_rules() -> None:
    assert is_isbn10("X306406152") is False
    assert is_isbn10("0306X06152") is False
    assert is_isbn10("03064061521") is False
    assert is_isbn("080442957x") is True

    # 977 prefix passes mod-10 checksum (9*1 + 7*3 + 7*1 + 3*1 = 40) but must be False
    assert is_isbn13("9770000000003") is False
    assert is_isbn("9770000000003") is False
    assert is_isbn13("978030640615X") is False
    assert is_isbn13("97803064061570") is False
    assert is_isbn13("8780306406157") is False
    assert is_isbn13("9680306406157") is False


def test_hostile_length_and_100k_performance() -> None:
    padded_256 = " " * 245 + "79927398713"
    assert len(padded_256) == 256
    assert is_luhn(padded_256) is True

    padded_257 = " " * 246 + "79927398713"
    assert len(padded_257) == 257
    assert is_luhn(padded_257) is False

    hostile_digits = "1" * 120_000
    hostile_spaces = " " * 120_000 + "79927398713"
    start = time.perf_counter()
    for s in (hostile_digits, hostile_spaces):
        assert is_luhn(s) is False
        assert is_iban(s) is False
        assert is_isbn10(s) is False
        assert is_isbn13(s) is False
        assert is_isbn(s) is False
    with pytest.raises(ValueError):
        luhn_check_digit(hostile_digits)
    with pytest.raises(ValueError):
        luhn_check_digit(" " * 120_000)
    elapsed = time.perf_counter() - start
    assert elapsed < 1.0


@pytest.mark.parametrize("bad", [False, True, bytearray(b"00"), memoryview(b"00"), 0, 1.5])
def test_python_bool_bytes_rejected(bad: object) -> None:
    for fn in (is_luhn, is_iban, is_isbn10, is_isbn13, is_isbn):
        with pytest.raises(TypeError):
            fn(bad)  # type: ignore[arg-type]
    with pytest.raises(TypeError):
        luhn_check_digit(bad)  # type: ignore[arg-type]
