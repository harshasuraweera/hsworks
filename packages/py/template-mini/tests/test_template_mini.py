# Spec:
#   render(template, data, *, strict=False, escape="none") -> str
#   compile_template(template, *, strict=False, escape="none") -> Callable[[dict], str]
#   class MissingValueError(KeyError): path
# Syntax: {{ a.b[0] | "default" }}, \{{ -> literal {{. Dict keys and list/tuple indices only.
# Values: str as-is, float via JS String(number) rules, bool true/false, None -> "",
#   dict/list -> TypeError, int beyond 2**53 - 1 -> TypeError.
# Errors: ValueError "<msg> at position N" (code points), TypeError, ValueError (bad escape),
#   MissingValueError (strict).
# Same vectors as packages/js/template-mini/test/index.test.ts.
from __future__ import annotations

import contextlib
import time
from typing import Any, Callable

import pytest
from hsworks.template_mini import MissingValueError, compile_template, render

VECTORS: list[tuple[str, dict[str, Any], str]] = [
    ("Hello {{name}}!", {"name": "World"}, "Hello World!"),
    ("{{ name }}", {"name": "x"}, "x"),
    ("{{\t\n name \r\n}}", {"name": "x"}, "x"),
    ("{{  user.address.city  }}", {"user": {"address": {"city": "Oslo"}}}, "Oslo"),
    ("{{ items[0] }}-{{items[2]}}", {"items": ["a", "b", "c"]}, "a-c"),
    ("{{ a.b[1].c }}", {"a": {"b": [{"c": 1}, {"c": 2}]}}, "2"),
    ("{{ m[1][0] }}", {"m": [[1], [2, 3]]}, "2"),
    ('{{ name | "Guest" }}', {}, "Guest"),
    ("{{ name | 'Guest' }}", {}, "Guest"),
    ('{{ name | "Guest" }}', {"name": "Ann"}, "Ann"),
    ('{{name|"a}}b"}}', {}, "a}}b"),
    ('{{ name | "" }}', {}, ""),
    ('{{ a.b | "d" }}', {"a": None}, "d"),
    ('{{ name | "it\'s" }}', {}, "it's"),
    ("\\{{ name }}", {"name": "x"}, "{{ name }}"),
    ("a \\ b \\{{x}}", {}, "a \\ b {{x}}"),
    ("\\\\{{ x }}", {"x": "1"}, "\\{{ x }}"),
    ("}} {{ x }} }}", {"x": "1"}, "}} 1 }}"),
    ("{ {{ x }} }", {"x": "1"}, "{ 1 }"),
    ("{{ missing }}", {}, ""),
    ("{{ a.b.c }}", {"a": {"b": 5}}, ""),
    ("{{ a }}", {"a": None}, ""),
    ("{{ items[5] }}", {"items": [1]}, ""),
    ("{{ items[99999999999999999999] }}", {"items": [1]}, ""),
    ("{{ a[0] }}", {"a": {0: "zero"}}, ""),
    ("", {}, ""),
    ("no tags", {}, "no tags"),
    ("héllo {{ n }} 🎉", {"n": "日本"}, "héllo 日本 🎉"),
    ("{{ n }}", {"n": "á"}, "á"),
    ("{{ x }}{{ x }}", {"x": "ab"}, "abab"),
    ("{{ b1 }} {{ b2 }}", {"b1": True, "b2": False}, "true false"),
    ("[{{ n }}]", {"n": None}, "[]"),
    ("{{ constructor }}", {}, ""),
    ("{{ toString }}", {}, ""),
    ("{{ __proto__ }}", {}, ""),
    ("{{ hasOwnProperty }}", {}, ""),
    ("{{ a.constructor.name }}", {"a": {}}, ""),
    ("{{ items.length }}", {"items": [1, 2]}, ""),
    ("{{ s.length }}", {"s": "abc"}, ""),
    ("{{ s[0] }}", {"s": "abc"}, ""),
    ("{{ a.b }}", {"a": [1]}, ""),
    # Python-only safety: attributes are never read.
    ("{{ a.real }}", {"a": 5}, ""),
    ("{{ items.append }}", {"items": [1]}, ""),
    ("{{ d.keys }}", {"d": {}}, ""),
    ("{{ items[0] }}", {"items": (7, 8)}, "7"),
]

NUMBERS: list[tuple[float, str]] = [
    (1.0, "1"),
    (-42.0, "-42"),
    (0.0, "0"),
    (-0.0, "0"),
    (1.5, "1.5"),
    (123.456, "123.456"),
    (0.1 + 0.2, "0.30000000000000004"),
    (1e21, "1e+21"),
    (1e20, "100000000000000000000"),
    (123456789012345680000.0, "123456789012345680000"),
    (1.2345e25, "1.2345e+25"),
    (1e-6, "0.000001"),
    (1e-7, "1e-7"),
    (1.5e-7, "1.5e-7"),
    (0.00001234, "0.00001234"),
    (5e-324, "5e-324"),
    (1.7976931348623157e308, "1.7976931348623157e+308"),
    (-1.5e300, "-1.5e+300"),
    (float(2**53), "9007199254740992"),
    (float("nan"), "NaN"),
    (float("inf"), "Infinity"),
    (float("-inf"), "-Infinity"),
]

SYNTAX_ERRORS = [
    ("{{ name", "Unclosed tag at position 0"),
    ("ab {{", "Unclosed tag at position 3"),
    ("{{ a }}{{ b", "Unclosed tag at position 7"),
    ("{{ a.", "Unclosed tag at position 0"),
    ('{{ a | "x', "Unterminated string literal at position 7"),
    ("x{{ }}", "Expected a name at position 4"),
    ("{{ a. }}", "Expected a name at position 5"),
    ("{{ 1a }}", "Expected a name at position 3"),
    ("{{ {{ x }} }}", "Expected a name at position 3"),
    ("{{ a[ ]}}", "Expected an index at position 5"),
    ("{{ a[-1] }}", "Expected an index at position 5"),
    ("{{ a[0 }}", 'Expected "]" at position 6'),
    ("{{ a | b }}", "Expected a quoted default string at position 7"),
    ("{{ a | }}", "Expected a quoted default string at position 7"),
    ("{{ a b }}", "Unexpected character in tag at position 5"),
    ("{{ a-b }}", "Unexpected character in tag at position 4"),
    ("{{ a }", "Unexpected character in tag at position 5"),
    ('{{ a | "x" "y" }}', "Unexpected character in tag at position 11"),
    ('{{ a | "x" | "y" }}', "Unexpected character in tag at position 11"),
    ("{{ a + b }}", "Unexpected character in tag at position 5"),
    ("{{ a(1) }}", "Unexpected character in tag at position 4"),
    ("{{ a.b c }}", "Unexpected character in tag at position 7"),
    ("{{ .a }}", "Expected a name at position 3"),
    ("{{ [0] }}", "Expected a name at position 3"),
    ('{{ a | "x" }', "Unexpected character in tag at position 11"),
    ("🎉{{ x y }}", "Unexpected character in tag at position 6"),
    ("{{ é }}", "Expected a name at position 3"),
]


@pytest.mark.parametrize(("template", "data", "expected"), VECTORS)
def test_render_vectors(template: str, data: dict[str, Any], expected: str) -> None:
    assert render(template, data) == expected
    assert compile_template(template)(data) == expected


@pytest.mark.parametrize(("value", "expected"), NUMBERS)
def test_number_formatting(value: float, expected: str) -> None:
    assert render("{{ n }}", {"n": value}) == expected


def test_integers() -> None:
    assert render("{{ n }}", {"n": 42}) == "42"
    assert render("{{ n }}", {"n": -7}) == "-7"
    assert render("{{ n }}", {"n": 0}) == "0"
    assert render("{{ n }}", {"n": 2**53 - 1}) == "9007199254740991"
    assert render("{{ n }}", {"n": -(2**53 - 1)}) == "-9007199254740991"


@pytest.mark.parametrize("value", [2**53, -(2**53), 10**21, 10**400])
def test_unsafe_integers_rejected(value: int) -> None:
    with pytest.raises(TypeError):
        render("{{ n }}", {"n": value})


@pytest.mark.parametrize(("template", "message"), SYNTAX_ERRORS)
def test_syntax_errors(template: str, message: str) -> None:
    with pytest.raises(ValueError, match=message.replace("[", r"\[").replace("]", r"\]")):
        compile_template(template)
    with pytest.raises(ValueError):
        render(template, {})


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


def test_escape() -> None:
    nasty = "<a href=\"x\">Tom & 'Jerry'</a>"
    assert (
        render("{{ x }}", {"x": nasty}, escape="html")
        == "&lt;a href=&quot;x&quot;&gt;Tom &amp; &#39;Jerry&#39;&lt;/a&gt;"
    )
    assert render('<i>{{ y | "<d>" }}</i>', {}, escape="html") == "<i><d></i>"
    assert render("{{ x }}", {"x": nasty}, escape="none") == nasty
    assert render("{{ x }}", {"x": nasty}) == nasty
    assert render("{{ x }}", {"x": "&amp;"}, escape="html") == "&amp;amp;"
    assert render("{{ x }}", {"x": 1.5}, escape="html") == "1.5"


def test_strict() -> None:
    with pytest.raises(MissingValueError) as info:
        render("{{ a.b[0] }}", {}, strict=True)
    error = info.value
    assert isinstance(error, KeyError)
    assert error.path == "a.b[0]"
    assert str(error) == 'Missing value for "a.b[0]"'
    assert render('{{ a | "d" }}{{ n }}', {"n": None}, strict=True) == "d"
    with pytest.raises(MissingValueError):
        render("{{ constructor }}", {}, strict=True)
    with pytest.raises(MissingValueError):
        render("{{ s.length }}", {"s": "x"}, strict=True)
    assert render("{{ a }}", {}, strict=False) == ""


@pytest.mark.parametrize(
    "value", [{}, [1], (1,), {1}, b"x", object(), lambda: 1, 1j, bytearray(b"x")]
)
def test_unsupported_values(value: Any) -> None:
    with pytest.raises(TypeError):
        render("{{ o }}", {"o": value})


def test_bad_arguments() -> None:
    bad: Any = None
    with pytest.raises(TypeError):
        render(1, {})  # type: ignore[arg-type]
    with pytest.raises(TypeError):
        compile_template(bad)
    with pytest.raises(TypeError):
        render("x", bad)
    with pytest.raises(TypeError):
        render("x", "str")  # type: ignore[arg-type]
    with pytest.raises(TypeError):
        render("x", [1])  # type: ignore[arg-type]
    with pytest.raises(TypeError):
        render("x", {}, strict=1)  # type: ignore[arg-type]
    with pytest.raises(TypeError):
        render("x", {}, strict=bad)
    with pytest.raises(TypeError):
        render("x", {}, escape=1)  # type: ignore[arg-type]
    with pytest.raises(TypeError):
        render("x", {}, escape=bad)
    with pytest.raises(ValueError, match="escape"):
        render("x", {}, escape="xml")
    with pytest.raises(ValueError, match="escape"):
        render("x", {}, escape="")


def test_compile_is_reusable() -> None:
    fn: Callable[[dict[str, Any]], str] = compile_template('{{ a }}-{{ b | "z" }}')
    assert fn({"a": 1}) == "1-z"
    assert fn({"a": 2, "b": "y"}) == "2-y"
    with pytest.raises(TypeError):
        fn(None)  # type: ignore[arg-type]


def test_never_reads_attributes() -> None:
    class Obj:
        secret = "boom"

    assert render("{{ o }}", {"o": "x"}) == "x"
    with pytest.raises(TypeError):
        render("{{ o }}", {"o": Obj()})
    assert render("{{ o.secret }}", {"o": Obj()}) == ""


N = 200_000


def _timed(template: str) -> None:
    start = time.perf_counter()
    with contextlib.suppress(ValueError):
        render(template, {})
    assert time.perf_counter() - start < 5


def test_hostile_input_is_linear() -> None:
    assert render("{{ x }}" * (N // 7), {"x": "a"}) == "a" * (N // 7)
    assert render("\\{{" * (N // 3), {}) == "{{" * (N // 3)
    assert render("a{" * N, {}) == "a{" * N
    assert len(render("x" * N, {})) == N
    _timed('{{ a | "' + "x" * N)
    _timed("{{" + " " * N)
    _timed("{{ x" * (N // 4))
    _timed("{{{{" * (N // 4))
    _timed("{{ a" + ".b" * (N // 2))
    _timed("{{ a[" + "1" * N)
    with pytest.raises(ValueError, match="Unterminated"):
        render('{{ a | "' + "x" * N, {})


def test_long_paths_and_defaults() -> None:
    assert render("{{ a" + ".b" * (N // 2) + " }}", {"a": {}}) == ""
    assert len(render('{{ x | "' + "d" * N + '" }}', {})) == N
    assert render("{{ a[" + "9" * N + "] }}", {"a": [1]}) == ""
