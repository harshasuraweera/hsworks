# Spec: format_size(num_bytes, *, standard="si", digits=1, separator=" ")
#       parse_size(text, *, standard="si")
# Same vectors as packages/js/filesize/test/index.test.ts.
from __future__ import annotations

from typing import Any

import pytest
from hsworks.filesize import format_size, parse_size

FORMAT_VECTORS: list[tuple[int, dict[str, Any], str]] = [
    (0, {}, "0 B"),
    (1, {}, "1 B"),
    (999, {}, "999 B"),
    (1000, {}, "1.0 kB"),
    (1536, {}, "1.5 kB"),
    (999500, {}, "999.5 kB"),
    (999950, {}, "1.0 MB"),
    (999999, {}, "1.0 MB"),
    (1000000000000000, {}, "1.0 PB"),
    (9007199254740991, {}, "9.0 PB"),
    (-9007199254740991, {}, "-9.0 PB"),
    (-1500, {}, "-1.5 kB"),
    (1234567, {"digits": 2}, "1.23 MB"),
    (1500, {"digits": 0}, "2 kB"),
    (999500, {"digits": 0}, "1 MB"),
    (1234567, {"digits": 6}, "1.234567 MB"),
    (1, {"digits": 6}, "1 B"),
    (1500, {"separator": ""}, "1.5kB"),
    (-1500, {"separator": ""}, "-1.5kB"),
    (1500, {"separator": " "}, "1.5 kB"),
    (1500, {"separator": "--"}, "1.5--kB"),
    (5, {"separator": ""}, "5B"),
    (1024, {"standard": "iec"}, "1.0 KiB"),
    (1536, {"standard": "iec"}, "1.5 KiB"),
    (1000, {"standard": "iec"}, "1000 B"),
    (1023, {"standard": "iec"}, "1023 B"),
    (1048575, {"standard": "iec"}, "1.0 MiB"),
    (1125899906842624, {"standard": "iec"}, "1.0 PiB"),
    (9007199254740991, {"standard": "iec"}, "8.0 PiB"),
    (1099511627776, {"standard": "iec", "digits": 3}, "1.000 TiB"),
    (1072693248, {"standard": "iec"}, "1023.0 MiB"),
    (1073741823, {"standard": "iec"}, "1.0 GiB"),
    (999949, {}, "999.9 kB"),
    (999999999, {}, "1.0 GB"),
    (999999999999, {}, "1.0 TB"),
    (999999999999999, {}, "1.0 PB"),
    (1049, {}, "1.0 kB"),
    (1050, {}, "1.1 kB"),
    (-1050, {}, "-1.1 kB"),
]

PARSE_VECTORS: list[tuple[str, dict[str, Any], int]] = [
    ("512", {}, 512),
    ("0", {}, 0),
    ("1kB", {}, 1000),
    ("1 KiB", {}, 1024),
    ("1.5 MB", {}, 1500000),
    ("1.5k", {}, 1500),
    ("1K", {}, 1000),
    ("1K", {"standard": "iec"}, 1024),
    ("1KB", {"standard": "iec"}, 1024),
    ("1KiB", {}, 1024),
    ("1 b", {"standard": "iec"}, 1),
    ("0.5 B", {}, 1),
    ("0.4 B", {}, 0),
    ("-0.4 B", {}, 0),
    ("-0", {}, 0),
    ("-0.5 B", {}, -1),
    ("1.0000001 kB", {}, 1000),
    ("-2 GB", {}, -2000000000),
    ("+7b", {}, 7),
    ("  3 \t MB ", {}, 3000000),
    ("\t5\t", {}, 5),
    ("1 pib", {}, 1125899906842624),
    ("9 PB", {}, 9000000000000000),
    ("9007199254740991", {}, 9007199254740991),
    ("9007199254740991.4", {}, 9007199254740991),
    ("-9007199254740991", {}, -9007199254740991),
    ("007", {}, 7),
    ("1.5 kib", {}, 1536),
    ("2 Tb", {"standard": "iec"}, 2199023255552),
    ("1 GIB", {}, 1073741824),
]

RANGE_ERRORS = [
    "9007199254740992",
    "9007199254740991.5",
    "9.1 PB",
    "-9007199254740992",
    "9" * 30,
    "x" * 101,
    "1" + " " * 100,
    "\U0001f600" * 101,
]

SYNTAX_ERRORS = [
    "",
    "   ",
    "1 XB",
    "1e3",
    ".5",
    ".5 kB",
    "1 kB b",
    "1,000",
    "1.",
    "1.kB",
    "-",
    "+",
    "--1",
    "kB",
    "1 k B",
    "１２",
    "1 kB",
    "1KB",
    "1 ıB",
    "1__proto__",
    "1 constructor",
    "1 prototype",
    "1 toString",
    "1 bits",
    "1 Kbit",
    "1 kilobytes",
    "1 EB",
    "1\nkB",
    "1 kB\n",
    "1٠",
    "1.5.5",
]


@pytest.mark.parametrize(("num_bytes", "options", "expected"), FORMAT_VECTORS)
def test_format_vectors(num_bytes: int, options: dict[str, Any], expected: str) -> None:
    assert format_size(num_bytes, **options) == expected


def test_format_carries_at_every_unit_boundary() -> None:
    for num_bytes, expected in [
        (999950, "1.0 MB"),
        (999950000, "1.0 GB"),
        (999950000000, "1.0 TB"),
        (999950000000000, "1.0 PB"),
    ]:
        assert format_size(num_bytes) == expected
    assert format_size(999949) == "999.9 kB"


@pytest.mark.parametrize(("text", "options", "expected"), PARSE_VECTORS)
def test_parse_vectors(text: str, options: dict[str, Any], expected: int) -> None:
    result = parse_size(text, **options)
    assert result == expected
    assert type(result) is int


@pytest.mark.parametrize("text", RANGE_ERRORS)
def test_parse_range_errors(text: str) -> None:
    with pytest.raises(ValueError):
        parse_size(text)


@pytest.mark.parametrize("text", SYNTAX_ERRORS)
def test_parse_syntax_errors(text: str) -> None:
    with pytest.raises(ValueError):
        parse_size(text)


def test_accepts_exactly_100_characters() -> None:
    assert parse_size("0" * 99 + "7") == 7
    assert parse_size("0" * 100) == 0
    with pytest.raises(ValueError, match="expected a digit"):
        parse_size("\U0001f600" * 100)


def test_error_messages_name_the_problem() -> None:
    with pytest.raises(ValueError, match='parse_size: unknown unit "xb"'):
        parse_size("1 xb")
    with pytest.raises(ValueError, match="parse_size: empty text"):
        parse_size("")
    with pytest.raises(ValueError, match="parse_size: expected a digit at index 0"):
        parse_size("x")
    with pytest.raises(ValueError, match="parse_size: expected a digit at index 2"):
        parse_size("1.")
    with pytest.raises(ValueError, match="parse_size: text is longer than 100"):
        parse_size("1" * 101)
    with pytest.raises(ValueError, match="parse_size: result is not a safe integer"):
        parse_size("9007199254740992")


def test_format_type_errors() -> None:
    for bad in ["1", None, 1.0, 1.5, True, False, b"1", [], 1j]:
        with pytest.raises(TypeError):
            format_size(bad)  # type: ignore[arg-type]


def test_format_range_errors() -> None:
    for bad in [2**53, -(2**53), 10**30, -(10**30)]:
        with pytest.raises(ValueError, match="safe integer"):
            format_size(bad)


def test_format_option_errors() -> None:
    for bad_std in ["x", "IEC", ""]:
        with pytest.raises(ValueError):
            format_size(1, standard=bad_std)
    for bad_std2 in [None, 1, b"si"]:
        with pytest.raises(TypeError):
            format_size(1, standard=bad_std2)  # type: ignore[arg-type]
    for bad_digits in [-1, 7, 100]:
        with pytest.raises(ValueError):
            format_size(1, digits=bad_digits)
    for bad_digits2 in [1.5, 1.0, "1", None, True]:
        with pytest.raises(TypeError):
            format_size(1, digits=bad_digits2)  # type: ignore[arg-type]
    for bad_sep in [None, 1, b" "]:
        with pytest.raises(TypeError):
            format_size(1, separator=bad_sep)  # type: ignore[arg-type]


def test_parse_argument_errors() -> None:
    for bad in [1, None, b"1", ["1"], 1.5]:
        with pytest.raises(TypeError):
            parse_size(bad)  # type: ignore[arg-type]
    for bad_std in [None, 1, b"si"]:
        with pytest.raises(TypeError):
            parse_size("1", standard=bad_std)  # type: ignore[arg-type]
    with pytest.raises(ValueError):
        parse_size("1", standard="x")


def test_round_trips() -> None:
    assert parse_size(format_size(1500)) == 1500
    assert parse_size(format_size(1536, standard="iec"), standard="iec") == 1536
    assert parse_size(format_size(-2000000, digits=0)) == -2000000
    assert parse_size(format_size(7, separator="")) == 7


def test_readme_examples() -> None:
    assert format_size(1536) == "1.5 kB"
    assert format_size(1536, standard="iec") == "1.5 KiB"
    assert format_size(999999) == "1.0 MB"
    assert format_size(1500, digits=0) == "2 kB"
    assert format_size(-1500, separator="") == "-1.5kB"
    assert parse_size("1.5 MB") == 1500000
    assert parse_size("1K", standard="iec") == 1024
    assert parse_size("1 KiB") == 1024
    assert parse_size("0.5 B") == 1
    with pytest.raises(ValueError, match="unknown unit"):
        parse_size("1 XB")
    with pytest.raises(ValueError, match="safe integer"):
        parse_size("9007199254740992")
