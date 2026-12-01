# Spec: truncate(text, max_length, *, ellipsis="…", position="end", word_boundary=True) -> str
# Length is counted in code points and includes the ellipsis. Text that fits is returned unchanged.
# Errors: TypeError (text/ellipsis not a string), ValueError (max_length not a non-negative
# integer, bad position).
# Same vectors as packages/js/smart-truncate/test/index.test.ts.
from __future__ import annotations

from typing import Any

import pytest
from hsworks.smart_truncate import truncate

VECTORS = [
    ("Hello world", 20, "…", "end", True, "Hello world"),
    ("Hello", 5, "…", "end", True, "Hello"),
    ("The quick brown fox jumps", 15, "…", "end", True, "The quick…"),
    ("The quick brown fox", 16, "…", "end", True, "The quick brown…"),
    ("Hello, world", 9, "…", "end", True, "Hello…"),
    ("Hello, world! Foo", 14, "…", "end", True, "Hello, world…"),
    ("Supercalifragilistic", 8, "…", "end", True, "Superca…"),
    ("The quick brown", 12, "…", "end", False, "The quick b…"),
    ("The quick brown fox", 12, "...", "end", True, "The quick..."),
    ("a  b  c  d", 6, "…", "end", True, "a  b…"),
    ("one\ntwo three", 8, "…", "end", True, "one\ntwo…"),
    ("   abcdefgh", 6, "…", "end", True, "   ab…"),
    ("!!!!!!!!!!", 5, "…", "end", True, "…"),
    ("日本語のテキスト", 5, "…", "end", True, "日本語の…"),
    ("😀😀😀😀😀", 3, "…", "end", True, "😀😀…"),
    ("😀 😀 😀 😀", 5, "…", "end", True, "😀 😀…"),
    ("The quick brown fox", 10, "…", "start", True, "…brown fox"),
    ("The quick brown fox", 9, "…", "start", True, "…fox"),
    ("The quick brown fox", 9, "…", "start", False, "…rown fox"),
    ("foo, bar baz", 8, "…", "start", True, "…bar baz"),
    ("The quick brown fox jumps over", 20, "…", "middle", True, "The quick…over"),
    ("The quick brown fox jumps over", 20, "…", "middle", False, "The quick …umps over"),
    ("abcdefghij", 4, "…", "middle", True, "ab…j"),
    ("abcdefghij", 2, "…", "middle", True, "a…"),
    ("Hello world", 2, "...", "end", True, ".."),
    ("Hello world", 0, "…", "end", True, ""),
    ("", 0, "…", "end", True, ""),
    ("Hello world", 5, "", "end", True, "Hello"),
]


@pytest.mark.parametrize(
    ("text", "max_length", "ellipsis", "position", "word_boundary", "expected"), VECTORS
)
def test_vectors(
    text: str, max_length: int, ellipsis: str, position: str, word_boundary: bool, expected: str
) -> None:
    result = truncate(
        text, max_length, ellipsis=ellipsis, position=position, word_boundary=word_boundary
    )
    assert result == expected
    assert len(result) <= max_length


def test_readme_example() -> None:
    assert truncate("The quick brown fox jumps", 15) == "The quick…"
    assert truncate("The quick brown fox", 12, ellipsis="...") == "The quick..."
    assert truncate("The quick brown fox", 9, position="start") == "…fox"
    assert truncate("The quick brown fox jumps over", 20, position="middle") == "The quick…over"
    assert truncate("The quick brown", 12, word_boundary=False) == "The quick b…"


def test_defaults() -> None:
    assert truncate("Hello wonderful world", 14) == "Hello…"


def test_never_exceeds_max_length() -> None:
    text = "The quick, brown fox; jumps over the lazy dog."
    for position in ("end", "start", "middle"):
        for word_boundary in (True, False):
            for max_length in range(51):
                result = truncate(text, max_length, position=position, word_boundary=word_boundary)
                assert len(result) <= max_length


def test_astral_characters() -> None:
    assert truncate("😀😀😀", 1, ellipsis="😀😀") == "😀"


def test_large_input() -> None:
    assert truncate("word " * 100_000, 20) == "word word word word…"


@pytest.mark.parametrize(
    ("kwargs", "error"),
    [
        ({"text": 42, "max_length": 5}, TypeError),
        ({"text": None, "max_length": 5}, TypeError),
        ({"text": "a", "max_length": 5, "ellipsis": 1}, TypeError),
        ({"text": "a", "max_length": -1}, ValueError),
        ({"text": "a", "max_length": 1.5}, ValueError),
        ({"text": "a", "max_length": True}, ValueError),
        ({"text": "a", "max_length": "5"}, ValueError),
        ({"text": "a", "max_length": 5, "position": "left"}, ValueError),
    ],
)
def test_invalid_input(kwargs: dict[str, Any], error: type[Exception]) -> None:
    text = kwargs.pop("text")
    max_length = kwargs.pop("max_length")
    with pytest.raises(error):
        truncate(text, max_length, **kwargs)
