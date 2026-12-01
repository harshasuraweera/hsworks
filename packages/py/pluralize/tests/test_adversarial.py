# Adversarial tests for pluralize. Parity vectors mirror
# packages/js/pluralize/test/adversarial.test.ts and must stay identical.
from __future__ import annotations

import time
from typing import Any

import pytest
from hsworks.pluralize import is_plural, is_singular, plural, pluralize, singular

# (input, plural(input), singular(input), is_plural(input), is_singular(input))
VECTORS: list[tuple[str, str, str, bool, bool]] = [
    ("apple", "apples", "apple", False, True),
    ("Apple", "Apples", "Apple", False, True),
    ("APPLE", "APPLES", "APPLE", False, True),
    ("person", "people", "person", False, True),
    ("people", "people", "person", True, False),
    ("Person", "People", "Person", False, True),
    ("child", "children", "child", False, True),
    ("children", "children", "child", True, False),
    ("grandchild", "grandchildren", "grandchild", False, True),
    ("policeman", "policemen", "policeman", False, True),
    ("Policemen", "Policemen", "Policeman", True, False),
    ("salesperson", "salespeople", "salesperson", False, True),
    ("human", "humans", "human", False, True),
    ("humans", "humans", "human", True, False),
    ("german", "germans", "german", False, True),
    ("shaman", "shamans", "shaman", False, True),
    ("specimen", "specimens", "specimen", False, True),
    ("omen", "omens", "omen", False, True),
    ("mouse", "mice", "mouse", False, True),
    ("dormouse", "dormice", "dormouse", False, True),
    ("goose", "geese", "goose", False, True),
    ("mongoose", "mongooses", "mongoose", False, True),
    ("tooth", "teeth", "tooth", False, True),
    ("foot", "feet", "foot", False, True),
    ("ox", "oxen", "ox", False, True),
    ("cactus", "cacti", "cactus", False, True),
    ("cacti", "cacti", "cactus", True, False),
    ("analysis", "analyses", "analysis", False, True),
    ("basis", "bases", "basis", False, True),
    ("bases", "bases", "basis", True, False),
    ("crisis", "crises", "crisis", False, True),
    ("criterion", "criteria", "criterion", False, True),
    ("datum", "data", "datum", False, True),
    ("data", "data", "datum", True, False),
    ("sheep", "sheep", "sheep", True, True),
    ("fish", "fish", "fish", True, True),
    ("series", "series", "series", True, True),
    ("species", "species", "species", True, True),
    ("news", "news", "news", True, True),
    ("information", "information", "information", True, True),
    ("city", "cities", "city", False, True),
    ("cities", "cities", "city", True, False),
    ("day", "days", "day", False, True),
    ("boy", "boys", "boy", False, True),
    ("key", "keys", "key", False, True),
    ("toy", "toys", "toy", False, True),
    ("box", "boxes", "box", False, True),
    ("boxes", "boxes", "box", True, False),
    ("bus", "buses", "bus", False, True),
    ("quiz", "quizzes", "quiz", False, True),
    ("fez", "fezzes", "fez", False, True),
    ("whiz", "whizzes", "whiz", False, True),
    ("church", "churches", "church", False, True),
    ("dish", "dishes", "dish", False, True),
    ("knife", "knives", "knife", False, True),
    ("wife", "wives", "wife", False, True),
    ("leaf", "leaves", "leaf", False, True),
    ("roof", "roofs", "roof", False, True),
    ("hero", "heroes", "hero", False, True),
    ("potato", "potatoes", "potato", False, True),
    ("photo", "photos", "photo", False, True),
    ("piano", "pianos", "piano", False, True),
    ("blue whale", "blue whales", "blue whale", False, True),
    ("  apple  ", "  apples  ", "  apple  ", False, True),
    ("ice cream cone", "ice cream cones", "ice cream cone", False, True),
    ("a", "as", "a", False, True),
    ("", "", "", False, False),
    ("  ", "  ", "  ", False, False),
    ("café", "cafés", "café", False, True),
    ("naïve", "naïves", "naïve", False, True),
    ("sheep dog", "sheep dogs", "sheep dog", False, True),
]


def test_readme_examples() -> None:
    assert plural("person") == "people"
    assert plural("Person") == "People"
    assert plural("blue whale") == "blue whales"
    assert plural("apple", 1) == "apple"
    assert plural("apple", 2) == "apples"
    assert singular("people") == "person"
    assert singular("Cities") == "City"
    assert singular("sheep") == "sheep"
    assert is_plural("apples") is True
    assert pluralize("apple", 1, inclusive=True) == "1 apple"
    assert pluralize("apple", 3, inclusive=True) == "3 apples"
    assert pluralize("apple", 0) == "apples"


def test_readme_casing_and_compounds() -> None:
    assert plural("PERSON") == "PEOPLE"
    assert plural("roof") == "roofs"
    assert plural("bigfoot") == "bigfeet"
    assert plural("policeman") == "policemen"
    assert plural("spokeswoman") == "spokeswomen"
    for w in ["human", "german", "roman", "shaman", "talisman", "caiman", "cayman"]:
        assert plural(w) == w + "s"
    assert plural("mongoose") == "mongooses"
    for w in ["specimen", "omen", "abdomen"]:
        assert singular(w) == w
    assert singular("bases") == "basis"
    assert singular("data") == "datum"
    for w in ["sheep", "news", "rice"]:
        assert is_plural(w) is True
        assert is_singular(w) is True
    assert is_plural("  ") is False
    assert is_singular("") is False


def test_count_boundaries() -> None:
    assert plural("apple", 0) == "apples"
    assert plural("apple", -1) == "apple"
    assert plural("apple", -2) == "apples"
    assert plural("apple", 2**53 - 1) == "apples"
    assert plural("apple", -(2**53 - 1)) == "apples"
    assert pluralize("apple", -1, inclusive=True) == "-1 apple"
    assert pluralize("apple", 0, inclusive=True) == "0 apples"
    assert pluralize("apple", 2**53 - 1, inclusive=True) == "9007199254740991 apples"


@pytest.mark.parametrize("s", ["", " ", "\t\n", " ", "　"])
def test_blank_input_unchanged(s: str) -> None:
    assert plural(s) == s
    assert singular(s) == s
    assert is_plural(s) is False
    assert is_singular(s) is False


def test_single_letters() -> None:
    assert plural("a") == "as"
    assert plural("A") == "As"
    assert singular("s") == "s"
    assert singular("S") == "S"
    assert singular("as") == "a"


BAD_WORDS: list[Any] = [
    None,
    1,
    True,
    1.5,
    b"apple",
    bytearray(b"x"),
    {},
    [],
    ["apple"],
    ("a",),
    object(),
    str,
]


def test_non_string_words_raise_type_error() -> None:
    for w in BAD_WORDS:
        for fn in (plural, singular, is_plural, is_singular):
            with pytest.raises(TypeError):
                fn(w)
        with pytest.raises(TypeError):
            pluralize(w, 2)


def test_bad_counts_raise_type_error() -> None:
    for c in [float("nan"), float("inf"), -float("inf"), 1.5, 1.0, "1", True, False, 1j, [], {}]:
        with pytest.raises(TypeError):
            plural("apple", c)
        with pytest.raises(TypeError):
            pluralize("apple", c)
    with pytest.raises(TypeError):
        pluralize("apple", None)  # type: ignore[arg-type]


def test_str_subclass_is_accepted() -> None:
    class S(str):
        pass

    assert plural(S("apple")) == "apples"


def test_unsafe_integer_count_rejected_like_js() -> None:
    with pytest.raises(TypeError):
        plural("apple", 2**53)
    with pytest.raises(TypeError):
        pluralize("apple", -(2**53))
    assert plural("apple", 2**53 - 1) == "apples"


def test_none_count_means_no_count() -> None:
    # Language difference: Python's None means "no count"; JS rejects null.
    assert plural("apple", None) == "apples"


def test_unicode_words() -> None:
    assert plural("café") == "cafés"
    assert plural("café") == "cafés"
    assert plural("😀") == "😀s"
    assert plural("😀 box") == "😀 boxes"
    assert plural("كتاب") == "كتابs"
    assert plural("שלום") == "שלוםs"
    assert plural("日本 book") == "日本 books"
    assert singular("日本 books") == "日本 book"


def test_surrounding_unicode_whitespace_preserved() -> None:
    assert plural(" box ") == " boxes "
    assert plural("box ") == "boxes "
    assert plural("box　") == "boxes　"
    assert plural("box ") == "boxes "
    assert plural("  box  ") == "  boxes  "
    assert singular("\tbig\nbuses") == "\tbig\nbus"


def test_lone_surrogates() -> None:
    assert plural("a\ud800") == "a\ud800s"
    assert singular("\udfffs") == "\udfff"


def test_dotted_capital_i_and_sharp_s() -> None:
    assert plural("İstanbul") == "İstanbuls"
    assert plural("straße") == "straßes"


def test_very_large_inputs() -> None:
    word = "a" * 1_000_000
    assert plural(word) == word + "s"
    assert singular(word + "s") == word
    assert plural(" " * 1_000_000) == " " * 1_000_000
    assert plural(" " * 500_000 + "box" + " " * 500_000) == " " * 500_000 + "boxes" + " " * 500_000
    text = "w " * 200_000
    assert plural(text + "cat") == text + "cats"
    assert is_plural(text + "cats") is True


def test_long_token_then_word_is_fast() -> None:
    # Measured well under 50 ms; the bound leaves generous headroom for slow CI machines.
    start = time.perf_counter()
    plural("a" * 200_000 + " b")
    assert time.perf_counter() - start < 2.0


def test_basis_fez_whiz() -> None:
    assert plural("basis") == "bases"
    assert singular("bases") == "basis"
    assert plural("fez") == "fezzes"
    assert singular("fezzes") == "fez"
    assert plural("whiz") == "whizzes"
    assert singular("whizzes") == "whiz"


def test_whitespace_is_unicode_white_space() -> None:
    assert plural("apple\u0085") == "apples\u0085"
    assert plural("apple\ufeff") == "apple\ufeffs"
    assert plural("apple\u001c") == "apple\u001cs"


@pytest.mark.parametrize(("word", "pl", "sg", "is_p", "is_s"), VECTORS)
def test_parity_vectors(word: str, pl: str, sg: str, is_p: bool, is_s: bool) -> None:
    assert (plural(word), singular(word), is_plural(word), is_singular(word)) == (
        pl,
        sg,
        is_p,
        is_s,
    )


def test_round_trips() -> None:
    for w in [
        "person",
        "child",
        "cactus",
        "analysis",
        "leaf",
        "bus",
        "movie",
        "mouse",
        "goose",
        "tooth",
        "foot",
        "man",
        "woman",
    ]:
        assert singular(plural(w)) == w
