"""Adversarial tests: parity vectors, injection safety, hostile input and wrong types."""

from __future__ import annotations

import contextlib
import time
from decimal import Decimal
from fractions import Fraction
from typing import Any

import pytest
from hsworks.template_mini import MissingValueError, compile_template, render

# Shared with packages/js/template-mini/test/adversarial.test.ts.
FLOAT_VECTORS: list[tuple[float, str]] = [
    (1e21, "1e+21"),
    (1e-7, "1e-7"),
    (0.000001, "0.000001"),
    (123456789012345680000.0, "123456789012345680000"),
    (5e-324, "5e-324"),
    (1.7976931348623157e308, "1.7976931348623157e+308"),
    (-0.0, "0"),
    (100.0, "100"),
    (4.35, "4.35"),
    (0.1 + 0.2, "0.30000000000000004"),
    (1.5e300, "1.5e+300"),
    (-1e-7, "-1e-7"),
    (1e20, "100000000000000000000"),
    (123456789.123456789, "123456789.12345679"),
    (float(2**53), "9007199254740992"),
    (0.5, "0.5"),
    (-1.5e-10, "-1.5e-10"),
    (1e100, "1e+100"),
    (12345678901234567890.0, "12345678901234567000"),
    (float("nan"), "NaN"),
    (float("inf"), "Infinity"),
    (float("-inf"), "-Infinity"),
]

ERROR_VECTORS: list[tuple[str, str]] = [
    ("{{", "Unclosed tag at position 0"),
    ("ab{{ a", "Unclosed tag at position 2"),
    ("{{ 1 }}", "Expected a name at position 3"),
    ("{{ a. }}", "Expected a name at position 5"),
    ("{{ a[ ] }}", "Expected an index at position 5"),
    ("{{ a[1 }}", 'Expected "]" at position 6'),
    ("{{ a | b }}", "Expected a quoted default string at position 7"),
    ('{{ a | "x }}', "Unterminated string literal at position 7"),
    ("{{ a b }}", "Unexpected character in tag at position 5"),
    ("\U0001f600\U0001f600{{ \U0001f600 }}", "Expected a name at position 5"),
    ("{{ a }", "Unexpected character in tag at position 5"),
    ("{{ é }}", "Expected a name at position 3"),
    ('x\U0001f600{{ a | "\U0001f600', "Unterminated string literal at position 9"),
    ("{{ a | }}", "Expected a quoted default string at position 7"),
    ("{{ a.1 }}", "Expected a name at position 5"),
    ("{{ a[-1] }}", "Expected an index at position 5"),
    ("{{{ a }}}", "Expected a name at position 2"),
    ("{{ a |", "Unclosed tag at position 0"),
    ("{{ a\x00}}", "Unexpected character in tag at position 4"),
    ("{{ a}}", "Expected a name at position 2"),
]

SAFE_DATA: dict[str, Any] = {
    "a": {"b": ["x", "y"], "a": "s"},
    "b": "q<",
    "n": None,
    "z": 0,
    "e": "",
}


class _Rng:
    """Park-Miller generator; identical in the JavaScript suite."""

    def __init__(self, seed: int) -> None:
        self.x = seed

    def below(self, n: int) -> int:
        self.x = (self.x * 48271) % 2147483647
        return self.x % n


_ALPHA = [
    "{",
    "{",
    "}",
    "}",
    "\\",
    " ",
    "a",
    "b",
    ".",
    "[",
    "]",
    "0",
    "1",
    "|",
    '"',
    "'",
    "\U0001f600",
    "n",
    "z",
]


def _hash(s: str) -> int:
    h = 7
    for ch in s:
        h = (h * 31 + ord(ch)) % 4294967296
    return h


def _outcome(template: str, strict: bool, escape: str) -> str:
    try:
        return "OK:" + render(template, SAFE_DATA, strict=strict, escape=escape)
    except TypeError:
        return "TYPE"
    except (ValueError, MissingValueError) as e:
        return "ERR:" + str(e)


def _fuzz_hash(seed: int, cases: int) -> int:
    r = _Rng(seed)
    h = 0
    for _ in range(cases):
        tpl = "".join(_ALPHA[r.below(len(_ALPHA))] for _ in range(r.below(16)))
        for strict in (False, True):
            for escape in ("none", "html"):
                h = (h * 31 + _hash(_outcome(tpl, strict, escape))) % 4294967296
    return h


def test_vector_lists_non_empty() -> None:
    assert len(FLOAT_VECTORS) > 15
    assert len(ERROR_VECTORS) > 15


@pytest.mark.parametrize(("value", "expected"), FLOAT_VECTORS)
def test_float_formatting_matches_javascript(value: float, expected: str) -> None:
    assert render("{{ n }}", {"n": value}) == expected


@pytest.mark.parametrize(("template", "message"), ERROR_VECTORS)
def test_error_messages_and_positions(template: str, message: str) -> None:
    with pytest.raises(ValueError) as info:
        compile_template(template)
    assert str(info.value) == message


def test_fuzz_parity_fixed_seed() -> None:
    assert _fuzz_hash(4242, 600) == FUZZ_EXPECTED


FUZZ_EXPECTED = 2916214400


@pytest.mark.parametrize(
    "path",
    [
        "__proto__",
        "constructor",
        "prototype",
        "toString",
        "hasOwnProperty",
        "__class__",
        "__dict__",
        "keys",
        "items",
        "a.__class__",
        "a.__init__",
        "a.b.length",
        "a.b.__len__",
        "b.length",
        "b[0]",
        "a[0]",
        "__proto__.polluted",
        "constructor.prototype.polluted",
        "a.constructor.constructor",
    ],
)
def test_no_attribute_or_prototype_access(path: str) -> None:
    assert render("{{ " + path + " }}", SAFE_DATA) == ""
    with pytest.raises(MissingValueError):
        render("{{ " + path + " }}", SAFE_DATA, strict=True)


def test_own_dunder_key_is_just_data() -> None:
    assert render("{{ __proto__.x }}", {"__proto__": {"x": "y"}}) == "y"
    assert render("{{ a }}", {"a": "{{ b }}", "b": "NO"}) == "{{ b }}"


def test_defaults_and_values_are_not_evaluated() -> None:
    tpl = '{{ q | "${x} {0} %s {{b}} <%= 1 %> $(id)" }}'
    assert render(tpl, {}) == "${x} {0} %s {{b}} <%= 1 %> $(id)"
    assert render("{0} %s ${a} <%= a %> {a}", SAFE_DATA) == "{0} %s ${a} <%= a %> {a}"
    assert render("{{ b }}", {"b": "{{ b }} \\{{ b }}"}) == "{{ b }} \\{{ b }}"


def test_html_escaping() -> None:
    assert render("{{ v }}", {"v": "<>&\"'"}, escape="html") == "&lt;&gt;&amp;&quot;&#39;"
    assert render("{{ v }}", {"v": "&amp;"}, escape="html") == "&amp;amp;"
    assert render("{{ v | '<b>' }}", {}, escape="html") == "<b>"
    assert render("<i>{{ v }}</i>", {"v": 1}, escape="html") == "<i>1</i>"


def test_leading_zero_indices() -> None:
    data = {"items": ["a", "b"]}
    assert render("{{ items[001] }}", data) == "b"
    assert render("{{ items[1] }}", data) == "b"
    assert render("{{ items[99999999999999999999999999999] }}", data) == ""


def test_long_zero_padded_index() -> None:
    assert render("{{ items[000000000000000000000000001] }}", {"items": ["a", "b"]}) == "b"


def test_unicode_passthrough() -> None:
    tpl = "שלום {{ v }} \r\n é \x00 {{ w }}‮"
    data = {"v": "\U0001f468‍\U0001f469‍\U0001f467", "w": "a\x00b"}
    assert render(tpl, data) == ("שלום \U0001f468‍\U0001f469‍\U0001f467 \r\n é \x00 a\x00b‮")
    assert render("{{\r\n\t a \r\n}}", {"a": "ok"}) == "ok"


def test_unusable_values() -> None:
    for bad in ({}, [], (1,), b"x", Decimal("1"), Fraction(1, 2), {1}, 2**53, -(2**53), 10**30):
        with pytest.raises(TypeError):
            render("{{ v }}", {"v": bad})
    assert render("{{ v }}", {"v": 2**53 - 1}) == "9007199254740991"
    assert render("{{ v }}{{ w }}", {"v": True, "w": False}) == "truefalse"


def test_present_none_vs_missing() -> None:
    assert render('{{ n | "d" }}', SAFE_DATA) == ""
    assert render('{{ nope | "d" }}', SAFE_DATA) == "d"
    assert render("{{ n }}", SAFE_DATA, strict=True) == ""
    assert render("{{ z }}{{ e }}", SAFE_DATA, strict=True) == "0"
    with pytest.raises(MissingValueError) as info:
        render("{{ a.b[5] }}", SAFE_DATA, strict=True)
    assert info.value.path == "a.b[5]"
    assert str(info.value) == 'Missing value for "a.b[5]"'


def test_compiled_template_is_reusable_and_pure() -> None:
    fn = compile_template("{{ a.b[0] }}-{{ b }}", escape="html")
    data = {"a": {"b": ["1"]}, "b": "<"}
    assert fn(data) == fn(data) == "1-&lt;"
    assert data == {"a": {"b": ["1"]}, "b": "<"}


@pytest.mark.parametrize("bad", [None, 1, 1.5, b"x", ["x"], object()])
def test_bad_template_type(bad: Any) -> None:
    with pytest.raises(TypeError):
        compile_template(bad)
    with pytest.raises(TypeError):
        render(bad, {})


@pytest.mark.parametrize("bad", [None, 1, "x", [], (), 0.5, "a"])
def test_bad_data_type(bad: Any) -> None:
    with pytest.raises(TypeError):
        render("{{ a }}", bad)


@pytest.mark.parametrize("bad", [None, 0, 1, "yes", []])
def test_bad_strict(bad: Any) -> None:
    with pytest.raises(TypeError):
        compile_template("x", strict=bad)


def test_bad_escape() -> None:
    for bad in (None, 1, b"html", ["html"]):
        with pytest.raises(TypeError):
            compile_template("x", escape=bad)
    for bad in ("HTML", "", "html ", "none\x00"):
        with pytest.raises(ValueError):
            compile_template("x", escape=bad)


def test_readme_examples() -> None:
    assert render("Hello {{ user.name }}!", {"user": {"name": "Ada"}}) == "Hello Ada!"
    assert render('{{ name | "Guest" }}', {}) == "Guest"
    assert render("First: {{ items[0] }}", {"items": ["a", "b"]}) == "First: a"
    assert render("Use \\{{ name }} for names", {"name": "x"}) == "Use {{ name }} for names"
    assert (
        render("<p>{{ text }}</p>", {"text": "<b>&</b>"}, escape="html")
        == "<p>&lt;b&gt;&amp;&lt;/b&gt;</p>"
    )
    greet = compile_template("Hi {{ name }}", strict=True)
    assert greet({"name": "Ann"}) == "Hi Ann"
    with pytest.raises(MissingValueError):
        greet({})
    assert render("{{ n }} {{ t }} {{ z }}", {"n": 1e21, "t": True, "z": None}) == "1e+21 true "


def test_large_templates_linear_time() -> None:
    t = time.perf_counter()
    assert render("x" * 2_000_000, {}) == "x" * 2_000_000
    assert render("{{ a }}" * 50_000, {"a": "ab"}) == "ab" * 50_000
    deep = ".".join(["a"] * 50_000)
    assert render("{{ " + deep + " }}", {"a": "x"}) == ""
    nested: dict[str, Any] = {"a": "leaf"}
    for _ in range(2000):
        nested = {"a": nested}
    assert render("{{ " + ".".join(["a"] * 2001) + " }}", nested) == "leaf"
    assert time.perf_counter() - t < 30


@pytest.mark.parametrize(
    "template",
    [
        "{{" + " " * 1_000_000,
        "{{ a | '" + "x" * 1_000_000,
        "{{ a" + "." * 500_000,
        "{{ a[" + "1" * 1_000_000 + " }}",
        "\\{{" * 200_000 + "{{",
        "{{" * 200_000,
    ],
)
def test_hostile_templates_fail_fast(template: str) -> None:
    t = time.perf_counter()
    with contextlib.suppress(ValueError):
        compile_template(template)
    assert time.perf_counter() - t < 20


def test_many_tags_compile_time() -> None:
    # Each tag parse copies the whole template (`t + "\0\0"`), so this is quadratic in the
    # number of tags. 100k tags still finishes well inside the generous bound.
    t = time.perf_counter()
    fn = compile_template("{{a}}" * 100_000)
    assert fn({"a": "1"}) == "1" * 100_000
    assert time.perf_counter() - t < 5
