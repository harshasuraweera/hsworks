# ruff: noqa: E501
# Spec: words(text) -> list[str]; camel_case, pascal_case, snake_case, kebab_case, constant_case,
# title_case(text) -> str. Non-string input raises TypeError. Same vectors and rules as
# packages/js/case-convert/test/index.test.ts (see the spec comment there).
from __future__ import annotations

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

# (input, words, camel, pascal, snake, kebab, constant, title)
VECTORS = [
    ("hello world", ["hello", "world"], "helloWorld", "HelloWorld", "hello_world", "hello-world", "HELLO_WORLD", "Hello World"),
    ("foo-bar_baz.qux/quux", ["foo", "bar", "baz", "qux", "quux"], "fooBarBazQuxQuux", "FooBarBazQuxQuux", "foo_bar_baz_qux_quux", "foo-bar-baz-qux-quux", "FOO_BAR_BAZ_QUX_QUUX", "Foo Bar Baz Qux Quux"),
    ("XMLHttpRequest", ["XML", "Http", "Request"], "xmlHttpRequest", "XmlHttpRequest", "xml_http_request", "xml-http-request", "XML_HTTP_REQUEST", "Xml Http Request"),
    ("getHTTPResponse", ["get", "HTTP", "Response"], "getHttpResponse", "GetHttpResponse", "get_http_response", "get-http-response", "GET_HTTP_RESPONSE", "Get Http Response"),
    ("version2Beta", ["version2", "Beta"], "version2Beta", "Version2Beta", "version2_beta", "version2-beta", "VERSION2_BETA", "Version2 Beta"),
    ("v1.2", ["v1", "2"], "v12", "V12", "v1_2", "v1-2", "V1_2", "V1 2"),
    ("A1B2", ["A1", "B2"], "a1B2", "A1B2", "a1_b2", "a1-b2", "A1_B2", "A1 B2"),
    ("éclairCafé", ["éclair", "Café"], "éclairCafé", "ÉclairCafé", "éclair_café", "éclair-café", "ÉCLAIR_CAFÉ", "Éclair Café"),
    ("日本語 text", ["日本語", "text"], "日本語Text", "日本語Text", "日本語_text", "日本語-text", "日本語_TEXT", "日本語 Text"),
    ("HTTP", ["HTTP"], "http", "Http", "http", "http", "HTTP", "Http"),
    ("fooBAR", ["foo", "BAR"], "fooBar", "FooBar", "foo_bar", "foo-bar", "FOO_BAR", "Foo Bar"),
    ("  --Leading and trailing__ ", ["Leading", "and", "trailing"], "leadingAndTrailing", "LeadingAndTrailing", "leading_and_trailing", "leading-and-trailing", "LEADING_AND_TRAILING", "Leading And Trailing"),
    ("emoji 🎉 party", ["emoji", "party"], "emojiParty", "EmojiParty", "emoji_party", "emoji-party", "EMOJI_PARTY", "Emoji Party"),
    ("éCole", ["é", "Cole"], "éCole", "ÉCole", "é_cole", "é-cole", "É_COLE", "É Cole"),
    ("", [], "", "", "", "", "", ""),
    (" - _ . / ", [], "", "", "", "", "", ""),
]  # fmt: skip


@pytest.mark.parametrize(
    ("text", "w", "camel", "pascal", "snake", "kebab", "constant", "title"), VECTORS
)
def test_vectors(
    text: str,
    w: list[str],
    camel: str,
    pascal: str,
    snake: str,
    kebab: str,
    constant: str,
    title: str,
) -> None:
    assert words(text) == w
    assert camel_case(text) == camel
    assert pascal_case(text) == pascal
    assert snake_case(text) == snake
    assert kebab_case(text) == kebab
    assert constant_case(text) == constant
    assert title_case(text) == title


def test_readme_example() -> None:
    assert camel_case("foo-bar baz") == "fooBarBaz"
    assert pascal_case("XMLHttpRequest") == "XmlHttpRequest"
    assert snake_case("getHTTPResponse") == "get_http_response"
    assert kebab_case("version2Beta") == "version2-beta"
    assert constant_case("helloWorld") == "HELLO_WORLD"
    assert title_case("éclairCafé") == "Éclair Café"
    assert words("v1.2") == ["v1", "2"]


def test_round_trip() -> None:
    assert camel_case(snake_case("someMixedInput")) == "someMixedInput"


def test_large_input() -> None:
    assert len(words("word " * 100_000)) == 100_000
    assert len(snake_case("FooBar" * 50_000)) == 399_999


@pytest.mark.parametrize(
    "fn", [words, camel_case, pascal_case, snake_case, kebab_case, constant_case, title_case]
)
@pytest.mark.parametrize("value", [42, None, b"bytes", ["a"]])
def test_rejects_non_string(fn: Callable[[Any], Any], value: Any) -> None:
    with pytest.raises(TypeError):
        fn(value)
