# Adversarial tests for case_convert. Cross-language vectors mirror
# packages/js/case-convert/test/adversarial.test.ts and must stay identical.
from __future__ import annotations

import unicodedata
from typing import Any, Callable

import pytest
from hsworks.case_convert import (
    camel_case,
    constant_case,
    kebab_case,
    pascal_case,
    snake_case,
    title_case,
    words,
)

CONVERTERS: list[Callable[[Any], str]] = [
    camel_case,
    pascal_case,
    snake_case,
    kebab_case,
    constant_case,
    title_case,
]


def test_readme_examples() -> None:
    assert camel_case("foo-bar baz") == "fooBarBaz"
    assert pascal_case("XMLHttpRequest") == "XmlHttpRequest"
    assert snake_case("getHTTPResponse") == "get_http_response"
    assert kebab_case("version2Beta") == "version2-beta"
    assert constant_case("helloWorld") == "HELLO_WORLD"
    assert title_case("éclairCafé") == "Éclair Café"
    assert words("v1.2") == ["v1", "2"]


def test_readme_converter_table() -> None:
    s = "getHTTPResponse"
    assert camel_case(s) == "getHttpResponse"
    assert pascal_case(s) == "GetHttpResponse"
    assert snake_case(s) == "get_http_response"
    assert kebab_case(s) == "get-http-response"
    assert constant_case(s) == "GET_HTTP_RESPONSE"
    assert title_case(s) == "Get Http Response"
    assert camel_case("XMLHttpRequest") == "xmlHttpRequest"


def test_empty_and_separator_only() -> None:
    for fn in CONVERTERS:
        assert fn("") == ""
        assert fn(" -_./😀 ") == ""
    assert words("") == []
    assert words("---") == []


def test_single_characters() -> None:
    assert words("a") == ["a"]
    assert words("A") == ["A"]
    assert words("1") == ["1"]
    assert title_case("a") == "A"


def test_acronym_and_digit_boundaries() -> None:
    assert words("ABCd") == ["AB", "Cd"]
    assert words("aBC") == ["a", "BC"]
    assert words("abc123Def") == ["abc123", "Def"]
    assert words("123abc") == ["123abc"]
    assert words("x²Y") == ["x²", "Y"]
    assert words("don't") == ["don", "t"]


def test_emoji_and_zwj_are_separators() -> None:
    assert words("foo😀bar") == ["foo", "bar"]
    assert words("a‍b") == ["a", "b"]
    assert snake_case("👨‍👩 family") == "family"


def test_rtl_and_non_ascii_digits() -> None:
    assert words("שלום עולם") == ["שלום", "עולם"]
    assert words("مرحبا-بالعالم") == ["مرحبا", "بالعالم"]
    assert words("abc٣Def") == ["abc٣", "Def"]


def test_cjk_single_word() -> None:
    assert words("日本語 テスト") == ["日本語", "テスト"]


def test_turkish_i() -> None:
    assert snake_case("İstanbul") == "i̇stanbul"
    assert snake_case("ıI") == "ı_i"
    assert constant_case("ıi") == "II"


def test_full_case_mappings() -> None:
    assert constant_case("straße") == "STRASSE"
    assert pascal_case("ßa") == "SSa"
    assert snake_case("ΟΔΟΣ") == "οδος"
    assert pascal_case("ﬁne") == "FIne"
    assert title_case("ǆemal") == "Ǆemal"


def test_precomposed_accent_splits() -> None:
    assert words("éCole") == ["é", "Cole"]


def test_camel_split_after_combining_mark() -> None:
    assert words("éCole") == ["é", "Cole"]


def test_nfc_nfd_same_snake_case() -> None:
    nfc = snake_case("caféBar")
    nfd = snake_case("caféBar")
    # Output keeps the input normalization form; the split itself must be identical.
    assert unicodedata.normalize("NFC", nfd) == nfc == "café_bar"


def test_large_input() -> None:
    assert len(words("aB" * 100_000)) == 100_001
    assert len(snake_case(("ab " * 100_000).strip())) == 299_999


@pytest.mark.parametrize("bad", [None, 123, float("nan"), ["a"], {}, b"abc", bytearray(b"a")])
def test_wrong_types(bad: Any) -> None:
    with pytest.raises(TypeError):
        words(bad)
    for fn in CONVERTERS:
        with pytest.raises(TypeError):
            fn(bad)


PARITY: list[tuple[str, list[str]]] = [
    ("fooBarBaz", ["foo", "Bar", "Baz"]),
    ("HTTPServer2Go", ["HTTP", "Server2", "Go"]),
    ("İstanbul", ["İstanbul"]),
    ("ıI", ["ı", "I"]),
    ("ǅa Ǆb", ["ǅa", "Ǆb"]),
    ("日本Go", ["日本Go"]),
    ("a_b--c..d", ["a", "b", "c", "d"]),
    ("v1.2.3", ["v1", "2", "3"]),
    ("Ⅷ Ⅸ", ["Ⅷ", "Ⅸ"]),
]


@pytest.mark.parametrize(("text", "expected"), PARITY)
def test_parity_vectors(text: str, expected: list[str]) -> None:
    assert words(text) == expected
