# Spec: slugify(text, *, separator="-", lowercase=True, max_length=None, replacements=()) -> str
# Same vectors as packages/js/slugify/test/index.test.ts.
from __future__ import annotations

from typing import Any

import pytest
from hsuraweera.slugify import slugify

VECTORS = [
    ("Hello World", "hello-world"),
    ("  Hello,   World!  ", "hello-world"),
    ("Crème Brûlée", "creme-brulee"),
    ("Straße", "strasse"),
    ("Æsir Øresund Łódź", "aesir-oresund-lodz"),
    ("Tom & Jerry", "tom-and-jerry"),
    ("me@example.com", "me-at-example-com"),
    ("already-a-slug", "already-a-slug"),
    ("snake_case_text", "snake-case-text"),
    ("ﬁle №5", "file-no5"),
    ("日本語 text", "text"),
    ("emoji 🎉 party", "emoji-party"),
    ("", ""),
    ("!!!", ""),
    ("Version 2.0.1", "version-2-0-1"),
]


@pytest.mark.parametrize(("text", "expected"), VECTORS)
def test_vectors(text: str, expected: str) -> None:
    assert slugify(text) == expected


def test_readme_example() -> None:
    assert slugify("Crème Brûlée & Café!") == "creme-brulee-and-cafe"
    assert slugify("Hello World", separator="_") == "hello_world"
    assert slugify("Hello World", lowercase=False) == "Hello-World"
    assert slugify("The quick brown fox", max_length=12) == "the-quick"
    assert slugify("I ♥ Python", replacements=[("♥", "love")]) == "i-love-python"


def test_separators() -> None:
    assert slugify("Hello World", separator="") == "helloworld"
    assert slugify("a b c", separator="--") == "a--b--c"
    assert slugify("alpha beta gamma", separator="--", max_length=12) == "alpha--beta"


def test_max_length_word_boundaries() -> None:
    assert slugify("hello world", max_length=5) == "hello"
    assert slugify("hello world", max_length=6) == "hello"
    assert slugify("hello world", max_length=8) == "hello"
    assert slugify("hello world", max_length=11) == "hello-world"
    assert slugify("supercalifragilistic", max_length=5) == "super"
    assert slugify("hello world", max_length=3, separator="") == "hel"


def test_replacements_order_and_empty_keys() -> None:
    assert slugify("a+b", replacements=[("+", " plus "), ("", "x")]) == "a-plus-b"


def test_large_input() -> None:
    assert len(slugify("word " * 100_000)) == 499_999


@pytest.mark.parametrize(
    ("kwargs", "error"),
    [
        ({"text": 42}, TypeError),
        ({"text": None}, TypeError),
        ({"text": "a", "separator": 1}, TypeError),
        ({"text": "a", "max_length": 0}, ValueError),
        ({"text": "a", "max_length": 1.5}, ValueError),
        ({"text": "a", "max_length": True}, ValueError),
    ],
)
def test_invalid_input(kwargs: dict[str, Any], error: type[Exception]) -> None:
    text = kwargs.pop("text")
    with pytest.raises(error):
        slugify(text, **kwargs)
