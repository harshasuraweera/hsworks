# Adversarial tests for reading_time. Parity vectors mirror
# packages/js/reading-time/test/adversarial.test.ts and must stay identical.
from __future__ import annotations

import dataclasses
import time
from typing import Any

import pytest
from hsworks.reading_time import ReadingTime, reading_time, word_count

# (text, words, minutes, ms, label) with the default speeds
VECTORS: list[tuple[str, int, float, int, str]] = [
    ("", 0, 0, 0, "0 min read"),
    ("   ", 0, 0, 0, "0 min read"),
    ("!?.,", 0, 0, 0, "0 min read"),
    ("word", 1, 0.005, 300, "1 min read"),
    ("one two  three\tfour\nfive", 5, 0.025, 1500, "1 min read"),
    ("Don't panic: well-known fact", 4, 0.02, 1200, "1 min read"),
    ("don’t well‐known a--b -a a- 'tis", 7, 0.035, 2100, "1 min read"),
    ("rock'n'roll co-op", 2, 0.01, 600, "1 min read"),
    ("1,000 3.14 $5.99 R2-D2 3D C++", 9, 0.045, 2700, "1 min read"),
    ("x_y a_b", 4, 0.02, 1200, "1 min read"),
    ("naïve café", 2, 0.01, 600, "1 min read"),
    ("café é́", 2, 0.01, 600, "1 min read"),
    ("́abc", 1, 0.005, 300, "1 min read"),
    ("👨\u200d👩\u200d👧 😀😀", 0, 0, 0, "0 min read"),
    ("日本語", 3, 0.006, 360, "1 min read"),
    ("日本語 text mixed日本text", 8, 0.025, 1500, "1 min read"),
    ("ひらがな カタカナ ｶﾀｶﾅ", 12, 0.024, 1440, "1 min read"),
    ("한국어 텍스트", 6, 0.012, 720, "1 min read"),
    ("𠀀𠀁 𪛟 𱍐", 4, 0.008, 480, "1 min read"),
    ("كتاب جميل ١٢٣", 3, 0.015, 900, "1 min read"),
    ("שלום עולם", 2, 0.01, 600, "1 min read"),
    ("สวัสดีครับ", 1, 0.005, 300, "1 min read"),
    ("ＡＢＣ Ⅷ ǅ", 3, 0.015, 900, "1 min read"),
    ("İstanbul straße", 2, 0.01, 600, "1 min read"),
    ("<p>one</p> <b>two</b>", 2, 0.01, 600, "1 min read"),
    ("<!-- hidden --> shown", 1, 0.005, 300, "1 min read"),
    ("<!-- unterminated three four", 3, 0.015, 900, "1 min read"),
    ("a < b and 3 <4", 5, 0.025, 1500, "1 min read"),
    ('<a href="x y">link</a>', 1, 0.005, 300, "1 min read"),
    ("http://example.com/a?b=1&c=2 end", 2, 0.01, 600, "1 min read"),
    ("visit www.example.com/path, now", 3, 0.015, 900, "1 min read"),
    ("HTTPS://EXAMPLE.COM/X", 1, 0.005, 300, "1 min read"),
    ("https://a.b/c<d>e", 2, 0.01, 600, "1 min read"),
    ("a\xa0b\u2003c\u3000d", 4, 0.02, 1200, "1 min read"),
    ("a\u200bb", 2, 0.01, 600, "1 min read"),
    ("# Title\n\n* item\n```\ncode here\n```", 4, 0.02, 1200, "1 min read"),
    ("x@y.com", 3, 0.015, 900, "1 min read"),
    ("\x00a\x00b", 2, 0.01, 600, "1 min read"),
    ("\ud800 lone \udfff", 1, 0.005, 300, "1 min read"),
]


def test_readme_examples() -> None:
    assert reading_time("word " * 500) == ReadingTime(
        words=500, minutes=2.5, ms=150000, text="3 min read"
    )
    assert reading_time("word " * 150, words_per_minute=100).text == "2 min read"
    assert reading_time("日本語" * 250) == ReadingTime(
        words=750, minutes=1.5, ms=90000, text="2 min read"
    )
    assert reading_time("") == ReadingTime(words=0, minutes=0, ms=0, text="0 min read")
    assert word_count("Don't panic: well-known fact") == 4


def test_label_rounds_up_at_exact_multiples() -> None:
    assert reading_time("a " * 200).text == "1 min read"
    assert reading_time("a " * 201).text == "2 min read"
    assert reading_time("日" * 500).text == "1 min read"
    assert reading_time("日" * 501).text == "2 min read"


def test_at_least_one_minute_for_any_word_and_zero_for_none() -> None:
    assert reading_time("a").text == "1 min read"
    assert reading_time("!!! --- ...").text == "0 min read"
    assert reading_time("😀").words == 0


def test_extreme_but_valid_speeds() -> None:
    assert reading_time("a b", words_per_minute=1e9).text == "1 min read"
    assert reading_time("a b c", words_per_minute=0.1) == ReadingTime(
        words=3, minutes=30, ms=1800000, text="30 min read"
    )
    assert reading_time("a", words_per_minute=1).minutes == 1
    assert reading_time("a", cjk_chars_per_minute=2**40).words == 1


def test_result_is_frozen() -> None:
    r = reading_time("a")
    with pytest.raises(dataclasses.FrozenInstanceError):
        r.words = 5  # type: ignore[misc]


@pytest.mark.parametrize(
    "bad", [None, 1, True, 1.5, b"a", bytearray(b"a"), {}, [], ["a"], ("a",), object()]
)
def test_non_string_text_raises_type_error(bad: Any) -> None:
    with pytest.raises(TypeError):
        word_count(bad)
    with pytest.raises(TypeError):
        reading_time(bad)


@pytest.mark.parametrize("bad", ["200", None, True, False, [], {}, 1j, b"1"])
def test_non_number_speeds_raise_type_error(bad: Any) -> None:
    with pytest.raises(TypeError):
        reading_time("a", words_per_minute=bad)
    with pytest.raises(TypeError):
        reading_time("a", cjk_chars_per_minute=bad)


@pytest.mark.parametrize("bad", [0, 0.0, -0.0, -1, float("nan"), float("inf"), -float("inf")])
def test_invalid_speed_values_raise_value_error(bad: float) -> None:
    with pytest.raises(ValueError):
        reading_time("a", words_per_minute=bad)
    with pytest.raises(ValueError):
        reading_time("a", cjk_chars_per_minute=bad)


def test_speeds_are_validated_for_empty_text() -> None:
    with pytest.raises(ValueError):
        reading_time("", words_per_minute=0)


def test_positional_speed_arguments_are_rejected() -> None:
    with pytest.raises(TypeError):
        reading_time("a", 100)  # type: ignore[misc]


def test_huge_int_speed_is_a_value_error() -> None:
    with pytest.raises(ValueError):
        reading_time("a b c", words_per_minute=10**400)


def test_subnormal_speed_is_a_value_error() -> None:
    with pytest.raises(ValueError):
        reading_time("a b c", words_per_minute=1e-320)
    with pytest.raises(ValueError):
        reading_time("日本", cjk_chars_per_minute=1e-320)


def test_combining_marks_are_part_of_words() -> None:
    assert word_count("café") == 1
    assert word_count("é́") == 1
    assert word_count("́abc") == 1
    assert word_count("́") == 0


def test_emoji_and_symbols_are_not_words() -> None:
    assert word_count("👨‍👩‍👧 😀😀") == 0
    assert word_count("a😀b") == 2
    assert word_count("a​b") == 2


def test_rtl_scripts() -> None:
    assert word_count("كتاب جميل ١٢٣") == 3
    assert word_count("שלום עולם") == 2
    assert word_count("a ‏ שלום ‏ b") == 3


def test_cjk_counts_each_character() -> None:
    assert word_count("𠀀𠀁") == 2
    assert word_count("日本語 text mixed日本text") == 8
    assert word_count("한국어 텍스트") == 6
    assert word_count("が") == 1


def test_joiners() -> None:
    assert word_count("don't well-known rock'n'roll") == 3
    assert word_count("don’t well‐known") == 2
    assert word_count("a-- b- -c 'd e'") == 5
    assert word_count("a--b") == 2


def test_lone_surrogates_and_nul() -> None:
    assert word_count("\ud800 lone \udfff") == 1
    assert word_count("\x00a\x00b") == 2


def test_halfwidth_voiced_marks() -> None:
    assert word_count("ｶﾞｷﾞｸﾞ") == 3
    assert word_count("ﾊﾟ") == 1


def test_long_s_is_not_a_url_scheme() -> None:
    assert word_count("httpſ://x.y") == 3


def test_html_stripping() -> None:
    assert word_count("<p>one</p><b>two</b>") == 2
    assert word_count("<!-- hidden --> shown") == 1
    assert word_count('<a href="x>y">z</a>') == 2
    assert word_count("<!-- unterminated three four") == 3


def test_lone_angle_bracket_and_urls() -> None:
    assert word_count("a < b and 3 <4") == 5
    assert word_count("http://example.com/a?b=1&c=2 end") == 2
    assert word_count("HTTPS://EXAMPLE.COM/X") == 1
    assert word_count("https://a.b/c<d>e") == 2
    assert word_count("visit www.example.com/path, now") == 3


def test_large_inputs() -> None:
    assert word_count("word " * 100_000) == 100_000
    assert word_count("日" * 200_000) == 200_000
    assert word_count("a" + "́" * 200_000) == 1
    assert word_count("<a " * 100_000) == 100_000
    assert word_count("<a b" * 100_000) == 200_000


def test_word_count_large_input_within_generous_bound() -> None:
    start = time.perf_counter()
    word_count("word " * 100_000)
    assert time.perf_counter() - start < 30


def test_unterminated_comment_openers_are_fast() -> None:
    start = time.perf_counter()
    assert word_count("<!--" * 50_000) == 0
    assert time.perf_counter() - start < 5


@pytest.mark.parametrize(("text", "words", "minutes", "ms", "label"), VECTORS)
def test_parity_vectors(text: str, words: int, minutes: float, ms: int, label: str) -> None:
    r = reading_time(text)
    assert (r.words, r.minutes, r.ms, r.text, word_count(text)) == (
        words,
        minutes,
        ms,
        label,
        words,
    )


def test_custom_speed_parity() -> None:
    assert reading_time("a b c d e", words_per_minute=137, cjk_chars_per_minute=333) == ReadingTime(
        words=5, minutes=0.0364963503649635, ms=2190, text="1 min read"
    )
    assert reading_time("日本 a", words_per_minute=137, cjk_chars_per_minute=333) == ReadingTime(
        words=3, minutes=0.013305276078998706, ms=798, text="1 min read"
    )
    assert reading_time(
        "日本語 " * 7 + "x y", words_per_minute=7.5, cjk_chars_per_minute=12.25
    ) == ReadingTime(words=23, minutes=1.9809523809523808, ms=118857, text="2 min read")
