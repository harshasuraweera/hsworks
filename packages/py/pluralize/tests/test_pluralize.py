# Spec:
#   plural(word, count=None) -> str       plural form; count of 1 or -1 gives the singular
#   singular(word) -> str                 singular form
#   is_plural(word) / is_singular(word)   uncountables are both; blank is neither
#   pluralize(word, count, *, inclusive=False) -> str
#       singular for 1/-1 else plural; inclusive prefixes "<count> "
# Only the last whitespace-delimited word changes; casing (lower, Title, UPPER) is preserved.
# Errors: TypeError for a non-string word or a non-integer count.
# Same vectors as packages/js/pluralize/test/index.test.ts.
from __future__ import annotations

from typing import Any

import pytest
from hsworks.pluralize import is_plural, is_singular, plural, pluralize, singular
from hsworks.pluralize._data import COMPOUND_TAILS, ES_O, IRREGULAR, UNCOUNTABLE

PLURAL_VECTORS = [
    ("apple", "apples"),
    ("bus", "buses"),
    ("box", "boxes"),
    ("buzz", "buzzes"),
    ("church", "churches"),
    ("dish", "dishes"),
    ("city", "cities"),
    ("day", "days"),
    ("key", "keys"),
    ("boy", "boys"),
    ("baby", "babies"),
    ("wolf", "wolves"),
    ("knife", "knives"),
    ("roof", "roofs"),
    ("chief", "chiefs"),
    ("photo", "photos"),
    ("piano", "pianos"),
    ("hero", "heroes"),
    ("shoe", "shoes"),
    ("person", "people"),
    ("Person", "People"),
    ("PERSON", "PEOPLE"),
    ("blue whale", "blue whales"),
    ("Old Man", "Old Men"),
    ("sheep", "sheep"),
    ("fish", "fish"),
    ("news", "news"),
    ("Information", "Information"),
    ("EQUIPMENT", "EQUIPMENT"),
    ("iPhone", "iPhones"),
    ("cactus", "cacti"),
    ("class", "classes"),
    ("quiz", "quizzes"),
    ("ox", "oxen"),
    ("tax", "taxes"),
    ("lens", "lenses"),
    ("analysis", "analyses"),
    ("criterion", "criteria"),
    ("toy", "toys"),
    ("Mouse", "Mice"),
    ("wish", "wishes"),
    ("glass", "glasses"),
    ("life", "lives"),
    ("goose", "geese"),
    ("tooth", "teeth"),
    ("foot", "feet"),
    ("woman", "women"),
    ("child", "children"),
    ("series", "series"),
    ("species", "species"),
    ("rice", "rice"),
    ("DAY", "DAYS"),
    ("apples", "apples"),
    ("people", "people"),
    ("A", "As"),
    ("x", "xes"),
    ("day2", "day2s"),
    ("Ünicode", "Ünicodes"),
    ("policeman", "policemen"),
    ("Policeman", "Policemen"),
    ("POLICEMAN", "POLICEMEN"),
    ("PoliceMan", "PoliceMen"),
    ("spokeswoman", "spokeswomen"),
    ("salesperson", "salespeople"),
    ("grandchild", "grandchildren"),
    ("bigfoot", "bigfeet"),
    ("eyetooth", "eyeteeth"),
    ("dormouse", "dormice"),
    ("fireman", "firemen"),
    ("chairman", "chairmen"),
    ("policemen", "policemen"),
    ("human", "humans"),
    ("German", "Germans"),
    ("roman", "romans"),
    ("shaman", "shamans"),
    ("talisman", "talismans"),
    ("caiman", "caimans"),
    ("ottoman", "ottomans"),
    ("walkman", "walkmans"),
    ("cayman", "caymans"),
    ("desman", "desmans"),
    ("superhuman", "superhumans"),
    ("mongoose", "mongooses"),
    ("specimen", "specimens"),
    ("omen", "omens"),
    ("abdomen", "abdomens"),
    ("good man", "good men"),
    ("", ""),
    ("   ", "   "),
    ("apple ", "apples "),
    ("  big dog", "  big dogs"),
    ("big  dog\n", "big  dogs\n"),
]

SINGULAR_VECTORS = [
    ("apples", "apple"),
    ("buses", "bus"),
    ("cases", "case"),
    ("houses", "house"),
    ("boxes", "box"),
    ("churches", "church"),
    ("babies", "baby"),
    ("days", "day"),
    ("movies", "movie"),
    ("heroes", "hero"),
    ("shoes", "shoe"),
    ("toes", "toe"),
    ("people", "person"),
    ("PEOPLE", "PERSON"),
    ("People", "Person"),
    ("bacteria", "bacterium"),
    ("quizzes", "quiz"),
    ("buzzes", "buzz"),
    ("glasses", "glass"),
    ("classes", "class"),
    ("class", "class"),
    ("bus", "bus"),
    ("apple", "apple"),
    ("sheep", "sheep"),
    ("wives", "wife"),
    ("caves", "cave"),
    ("sizes", "size"),
    ("pies", "pie"),
    ("Cities", "City"),
    ("red cars", "red car"),
    ("data", "datum"),
    ("oxen", "ox"),
    ("analyses", "analysis"),
    ("scissors", "scissors"),
    ("s", "s"),
    ("gas", "gas"),
    ("potatoes", "potato"),
    ("iPhones", "iPhone"),
    ("trays", "tray"),
    ("", ""),
    ("Blue Whales", "Blue Whale"),
    ("policemen", "policeman"),
    ("Policemen", "Policeman"),
    ("POLICEMEN", "POLICEMAN"),
    ("salespeople", "salesperson"),
    ("grandchildren", "grandchild"),
    ("spokeswomen", "spokeswoman"),
    ("bigfeet", "bigfoot"),
    ("eyeteeth", "eyetooth"),
    ("dormice", "dormouse"),
    ("humans", "human"),
    ("Germans", "German"),
    ("superhumans", "superhuman"),
    ("mongooses", "mongoose"),
    ("specimen", "specimen"),
    ("omens", "omen"),
    ("abdomens", "abdomen"),
    ("policeman", "policeman"),
]

IS_VECTORS = [
    ("apples", True, False),
    ("apple", False, True),
    ("people", True, False),
    ("person", False, True),
    ("sheep", True, True),
    ("news", True, True),
    ("bus", False, True),
    ("buses", True, False),
    ("class", False, True),
    ("classes", True, False),
    ("blue whales", True, False),
    ("Blue Whale", False, True),
    ("", False, False),
    ("  ", False, False),
    ("CITIES", True, False),
]

COUNT_VECTORS = [
    ("apple", 1, "apple"),
    ("apples", 1, "apple"),
    ("apple", -1, "apple"),
    ("apple", 0, "apples"),
    ("apple", 2, "apples"),
    ("apple", -2, "apples"),
    ("person", 1, "person"),
    ("people", 1, "person"),
    ("Person", 5, "People"),
    ("sheep", 3, "sheep"),
    ("apple", 1000000, "apples"),
]

INCLUSIVE_VECTORS = [
    ("apple", 1, "1 apple"),
    ("apple", 3, "3 apples"),
    ("apple", 0, "0 apples"),
    ("apple", -1, "-1 apple"),
    ("Person", 2, "2 People"),
    ("blue whale", 7, "7 blue whales"),
]


@pytest.mark.parametrize(("word", "expected"), PLURAL_VECTORS)
def test_plural_vectors(word: str, expected: str) -> None:
    assert plural(word) == expected


@pytest.mark.parametrize(("word", "count", "expected"), COUNT_VECTORS)
def test_plural_with_count(word: str, count: int, expected: str) -> None:
    assert plural(word, count) == expected


def test_plural_readme_example() -> None:
    assert plural("person") == "people"
    assert plural("Person") == "People"
    assert plural("blue whale") == "blue whales"
    assert plural("apple", 1) == "apple"
    assert plural("apple", 2) == "apples"


def test_plural_very_large_input() -> None:
    prefix = "a " * 100_000
    assert plural(prefix + "cat") == prefix + "cats"


def test_plural_rejects_invalid_input() -> None:
    bad: Any = 1
    with pytest.raises(TypeError):
        plural(bad)
    none: Any = None
    with pytest.raises(TypeError, match="NoneType"):
        plural(none)
    for count in (1.5, float("nan"), "1", True):
        bad_count: Any = count
        with pytest.raises(TypeError):
            plural("a", bad_count)


@pytest.mark.parametrize(("word", "expected"), SINGULAR_VECTORS)
def test_singular_vectors(word: str, expected: str) -> None:
    assert singular(word) == expected


def test_singular_readme_example() -> None:
    assert singular("people") == "person"
    assert singular("Cities") == "City"
    assert singular("sheep") == "sheep"


def test_singular_rejects_non_strings() -> None:
    bad: Any = None
    with pytest.raises(TypeError):
        singular(bad)


@pytest.mark.parametrize(("s", "p"), IRREGULAR)
def test_round_trip(s: str, p: str) -> None:
    assert plural(s) == p
    assert singular(p) == s
    assert plural(p) == p
    assert singular(s) == s
    assert is_singular(s)
    assert is_plural(p)
    assert plural(s.upper()) == p.upper()
    assert singular(f"Big {p}") == f"Big {s}"


@pytest.mark.parametrize("word", sorted(UNCOUNTABLE))
def test_uncountable(word: str) -> None:
    assert plural(word) == word
    assert singular(word) == word
    assert is_plural(word)
    assert is_singular(word)


@pytest.mark.parametrize("word", sorted(ES_O))
def test_es_o(word: str) -> None:
    assert plural(word) == word + "es"
    assert singular(word + "es") == word


@pytest.mark.parametrize(("s", "p"), COMPOUND_TAILS)
def test_compound_tail(s: str, p: str) -> None:
    assert plural(f"super{s}") == f"super{p}"
    assert singular(f"super{p}") == f"super{s}"
    assert plural(f"Super{s}") == f"Super{p}"
    assert is_plural(f"super{p}")
    assert is_singular(f"super{s}")


def test_tables_are_disjoint() -> None:
    for s, p in IRREGULAR:
        assert s not in UNCOUNTABLE
        assert p not in UNCOUNTABLE


@pytest.mark.parametrize(("word", "pl", "sg"), IS_VECTORS)
def test_is_vectors(word: str, pl: bool, sg: bool) -> None:
    assert is_plural(word) is pl
    assert is_singular(word) is sg


def test_is_readme_example() -> None:
    assert is_plural("apples") is True
    assert is_singular("apples") is False
    assert is_singular("sheep") is True


def test_is_rejects_non_strings() -> None:
    bad: Any = 1
    with pytest.raises(TypeError):
        is_plural(bad)
    with pytest.raises(TypeError):
        is_singular(bad)


@pytest.mark.parametrize(("word", "count", "expected"), COUNT_VECTORS)
def test_pluralize_counts(word: str, count: int, expected: str) -> None:
    assert pluralize(word, count) == expected


@pytest.mark.parametrize(("word", "count", "expected"), INCLUSIVE_VECTORS)
def test_pluralize_inclusive(word: str, count: int, expected: str) -> None:
    assert pluralize(word, count, inclusive=True) == expected


def test_pluralize_readme_example() -> None:
    assert pluralize("apple", 1, inclusive=True) == "1 apple"
    assert pluralize("apple", 3, inclusive=True) == "3 apples"
    assert pluralize("apple", 0) == "apples"


def test_pluralize_rejects_invalid_input() -> None:
    bad: Any = 1
    with pytest.raises(TypeError):
        pluralize(bad, 1)
    for count in (1.5, None, float("inf"), "2", False):
        bad_count: Any = count
        with pytest.raises(TypeError):
            pluralize("a", bad_count)
