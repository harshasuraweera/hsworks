# Spec:
#   word_count(text: str) -> int
#   reading_time(text, *, words_per_minute=200, cjk_chars_per_minute=500) -> ReadingTime
#     frozen dataclass (words, minutes: float, ms: int half up, text: "N min read",
#     N = ceil, min 1; "0 min read" if no words).
# Errors: TypeError for non-str text or non-number speeds; ValueError for speeds <= 0 or non-finite.
# Same vectors as packages/js/reading-time/test/index.test.ts.
from __future__ import annotations

import dataclasses
from typing import Any

import pytest
from hsworks.reading_time import ReadingTime, reading_time, word_count

WORD_VECTORS = [
    ("Hello world", 2),
    ("", 0),
    ("   \n\t ", 0),
    ("don't stop", 2),
    ("well-known fact", 2),
    ("it’s", 1),
    ("rock'n'roll", 1),
    ("'quoted'", 1),
    ("- - -", 0),
    ("a--b", 2),
    ("x- y", 2),
    ("3-5", 1),
    ("abc123 4.5", 3),
    ("_snake_case_", 2),
    ("日本語", 3),
    ("こんにちは", 5),
    ("한국어", 3),
    ("hello世界", 3),
    ("世界-世", 3),
    ("naïve café", 2),
    ("naïve", 1),
    ("emoji 🎉 party", 2),
    ("١٢٣ words", 2),
    ("मैं हूँ", 2),
    ("<p>Hello <b>world</b></p>", 2),
    ("<b>foo</b>bar", 2),
    ("a < b > c", 3),
    ("<!-- hidden --> text", 1),
    ('<a href="https://example.com/x">link</a>', 1),
    ("See https://example.com/a?b=1 now", 3),
    ("www.example.com", 1),
    ("(https://x.io/a).", 1),
    ("HTTP://X.IO and http://y.io", 3),
    ("```js\ncode here\n```", 3),
    ("# Title\n\n* item one\n* item two", 5),
]


def words(n: int) -> str:
    return "word " * n


@pytest.mark.parametrize(("text", "expected"), WORD_VECTORS)
def test_word_count_vectors(text: str, expected: int) -> None:
    assert word_count(text) == expected


def test_word_count_large_input() -> None:
    assert word_count(words(200_000)) == 200_000


def test_readme_example() -> None:
    assert reading_time(words(500)) == ReadingTime(
        words=500, minutes=2.5, ms=150000, text="3 min read"
    )
    assert reading_time(words(150), words_per_minute=100).text == "2 min read"
    result = reading_time("日本語" * 250)
    assert (result.words, result.minutes) == (750, 1.5)
    assert reading_time("") == ReadingTime(words=0, minutes=0, ms=0, text="0 min read")


def test_rounding_and_minimum() -> None:
    assert reading_time(words(200)) == ReadingTime(
        words=200, minutes=1, ms=60000, text="1 min read"
    )
    result = reading_time(words(201))
    assert (result.ms, result.text) == (60300, "2 min read")
    assert reading_time(words(400)).text == "2 min read"
    one = reading_time("one")
    assert (one.words, one.minutes, one.ms, one.text) == (1, 0.005, 300, "1 min read")


def test_cjk_timing() -> None:
    single = reading_time("語")
    assert (single.words, single.ms, single.text) == (1, 120, "1 min read")
    mixed = reading_time(words(100) + "語" * 250)
    assert (mixed.words, mixed.minutes, mixed.text) == (350, 1, "1 min read")
    slow = reading_time("語" * 100, cjk_chars_per_minute=50)
    assert (slow.minutes, slow.text) == (2, "2 min read")


def test_wordless_text() -> None:
    assert reading_time("  \n ").text == "0 min read"
    assert reading_time("!!! ---").text == "0 min read"


def test_large_input() -> None:
    result = reading_time(words(200_000))
    assert (result.words, result.minutes, result.text) == (200_000, 1000, "1000 min read")


def test_result_is_frozen() -> None:
    result = reading_time("hello")
    with pytest.raises(dataclasses.FrozenInstanceError):
        result.words = 5  # type: ignore[misc]


@pytest.mark.parametrize("bad", [42, None, b"bytes"])
def test_invalid_text(bad: Any) -> None:
    with pytest.raises(TypeError):
        reading_time(bad)
    with pytest.raises(TypeError):
        word_count(bad)


@pytest.mark.parametrize("bad", ["200", None, True])
def test_invalid_speed_type(bad: Any) -> None:
    with pytest.raises(TypeError):
        reading_time("a", words_per_minute=bad)
    with pytest.raises(TypeError):
        reading_time("a", cjk_chars_per_minute=bad)


@pytest.mark.parametrize("bad", [0, -1, float("nan"), float("inf")])
def test_invalid_speed_value(bad: float) -> None:
    with pytest.raises(ValueError):
        reading_time("a", words_per_minute=bad)
    with pytest.raises(ValueError):
        reading_time("a", cjk_chars_per_minute=bad)
    with pytest.raises(ValueError):
        reading_time("", words_per_minute=bad)
