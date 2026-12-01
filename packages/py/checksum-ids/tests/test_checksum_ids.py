# Spec: specs/checksum-ids.md
# Same vectors as packages/js/checksum-ids/test/index.test.ts.
from __future__ import annotations

import pytest
from hsworks.checksum_ids import (
    is_iban,
    is_isbn,
    is_isbn10,
    is_isbn13,
    is_luhn,
    luhn_check_digit,
)

LUHN_VECTORS = [
    ("79927398713", True),
    ("79927398710", False),
    ("4539 5787 6362 1486", True),
    ("4111-1111-1111-1111", True),
    ("1234567812345670", True),
    ("1234567812345671", False),
    ("00", True),
    ("7", False),
]

LUHN_CHECK_DIGIT_VECTORS = [
    ("7992739871", "3"),
    ("411111111111111", "1"),
]

IBAN_VECTORS = [
    ("GB82WEST12345698765432", True),
    ("gb82 west 1234 5698 7654 32", True),
    ("GB82WEST12345698765433", False),
    ("DE89370400440532013000", True),
    ("FR1420041010050500013M02606", True),
    ("NL91ABNA0417164300", True),
    ("NO9386011117947", True),
    ("DE8937040044053201300", False),
    ("XX82WEST12345698765432", False),
]

ISBN10_VECTORS = [
    ("0306406152", True),
    ("080442957X", True),
    ("080442957x", True),
    ("0306406153", False),
    ("0-19-852663-6", True),
]

ISBN13_VECTORS = [
    ("9780306406157", True),
    ("978-0-306-40615-7", True),
    ("9780306406158", False),
    ("9791090636071", True),
]

ISBN_VECTORS = [
    ("9783161484100", True),
    ("030640615", False),
    ("080442957X", True),
]


@pytest.mark.parametrize(("value", "expected"), LUHN_VECTORS)
def test_luhn_vectors(value: str, expected: bool) -> None:
    assert is_luhn(value) is expected


@pytest.mark.parametrize(("payload", "expected"), LUHN_CHECK_DIGIT_VECTORS)
def test_luhn_check_digit_vectors(payload: str, expected: str) -> None:
    assert luhn_check_digit(payload) == expected


@pytest.mark.parametrize(("value", "expected"), IBAN_VECTORS)
def test_iban_vectors(value: str, expected: bool) -> None:
    assert is_iban(value) is expected


@pytest.mark.parametrize(("value", "expected"), ISBN10_VECTORS)
def test_isbn10_vectors(value: str, expected: bool) -> None:
    assert is_isbn10(value) is expected


@pytest.mark.parametrize(("value", "expected"), ISBN13_VECTORS)
def test_isbn13_vectors(value: str, expected: bool) -> None:
    assert is_isbn13(value) is expected


@pytest.mark.parametrize(("value", "expected"), ISBN_VECTORS)
def test_isbn_vectors(value: str, expected: bool) -> None:
    assert is_isbn(value) is expected


def test_readme_examples() -> None:
    assert is_luhn("4539 5787 6362 1486") is True
    assert luhn_check_digit("7992739871") == "3"
    assert is_iban("GB82 WEST 1234 5698 7654 32") is True
    assert is_isbn10("0-306-40615-2") is True
    assert is_isbn13("978-0-306-40615-7") is True
    assert is_isbn("080442957X") is True


@pytest.mark.parametrize("bad", [None, 123, True, b"79927398713", ["79927398713"]])
def test_non_string_raises_type_error(bad: object) -> None:
    for fn in (is_luhn, is_iban, is_isbn10, is_isbn13, is_isbn):
        with pytest.raises(TypeError):
            fn(bad)  # type: ignore[arg-type]
    with pytest.raises(TypeError):
        luhn_check_digit(bad)  # type: ignore[arg-type]


@pytest.mark.parametrize("payload", ["", " - ", "123a", "0" * 64])
def test_invalid_luhn_check_digit_payload_raises_value_error(payload: str) -> None:
    with pytest.raises(ValueError):
        luhn_check_digit(payload)
