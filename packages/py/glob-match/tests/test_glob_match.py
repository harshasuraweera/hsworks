# Spec: specs/glob-match.md. Same vectors as packages/js/glob-match/test/index.test.ts.
from __future__ import annotations

from typing import Any

import pytest
from hsworks.glob_match import compile_glob, glob_match

VECTORS: list[tuple[str, str, dict[str, bool], bool]] = [
    ("*.js", "a.js", {}, True),
    ("*.js", "a/b.js", {}, False),
    ("**/*.js", "a/b/c.js", {}, True),
    ("**/*.js", "c.js", {}, True),
    ("a/**/b", "a/b", {}, True),
    ("a/**/b", "a/x/y/b", {}, True),
    ("a/**/b", "a/xb", {}, False),
    ("a/**", "a/x/y", {}, True),
    ("a/**", "a", {}, False),
    ("a**", "abc", {}, True),
    ("a**", "a/c", {}, False),
    ("**", "a/b", {}, True),
    ("?.txt", "a.txt", {}, True),
    ("?.txt", "ab.txt", {}, False),
    ("?", "😀", {}, True),
    ("[abc].md", "b.md", {}, True),
    ("[!abc].md", "b.md", {}, False),
    ("[a-c]", "d", {}, False),
    ("[]a]", "]", {}, True),
    ("[a-", "[a-", {}, True),
    ("{a,b}.js", "b.js", {}, True),
    ("{a,b}.js", "c.js", {}, False),
    ("x{,y}", "x", {}, True),
    ("{a,{b,c}}d", "cd", {}, True),
    ("{a}", "{a}", {}, True),
    ("{a}", "a", {}, False),
    ("{a,b", "{a,b", {}, True),
    ("*.js", ".a.js", {}, False),
    ("*.js", ".a.js", {"dot": True}, True),
    (".*", ".a", {}, True),
    ("**/x", ".a/x", {}, False),
    ("**/x", ".a/x", {"dot": True}, True),
    (".a/*", ".a/x", {}, True),
    ("\\*.js", "*.js", {}, True),
    ("\\*.js", "a.js", {}, False),
    ("a/*.txt", "a\\b.txt", {"windows_paths": True}, True),
    ("a/*.txt", "a\\b.txt", {}, False),
    ("*.JS", "a.js", {"nocase": True}, True),
    ("a/*", "a/", {}, True),
    ("", "", {}, True),
    ("", "a", {}, False),
    ("a?c", "abc", {}, True),
    ("a?c", "a/c", {}, False),
    ("a?c", "a😀c", {}, True),
    ("?", "😀😀", {}, False),
    ("?", "é", {}, False),
    ("😀", "😀", {}, True),
    ("[!a]", "/", {}, False),
    ("[^a]", "b", {}, True),
    ("[^a]", "a", {}, False),
    ("[a-c]", "b", {}, True),
    ("[a\\]]", "]", {}, True),
    ("[a\\-c]", "b", {}, False),
    ("[a\\-c]", "-", {}, True),
    ("[-a]", "-", {}, True),
    ("[a-]", "-", {}, True),
    ("[!]]", "]", {}, False),
    ("[!]]", "x", {}, True),
    ("[]]", "]", {}, True),
    ("[", "[", {}, True),
    ("[abc", "[abc", {}, True),
    ("[a-c-e]", "d", {}, False),
    ("[a-c-e]", "-", {}, True),
    ("[a-c-e]", "e", {}, True),
    ("[[:alpha:]]", "a]", {}, True),
    ("[[:alpha:]]", "a", {}, False),
    ("[\\\\]", "\\", {}, True),
    ("[😀-😂]", "😁", {}, True),
    ("[a-😀]", "z", {}, True),
    ("[a-z]", "/", {}, False),
    ("[a/b]", "/", {}, False),
    ("[/]", "/", {}, False),
    ("*", "", {}, True),
    ("*", ".", {}, False),
    ("*", ".", {"dot": True}, True),
    ("a*", "a", {}, True),
    ("*", "/", {}, False),
    ("*", "a/b", {}, False),
    ("*/", "/", {}, True),
    ("a/*/b", "a//b", {}, True),
    ("**", "", {}, True),
    ("**", ".a", {}, False),
    ("**", ".a", {"dot": True}, True),
    ("**", "a/.b/c", {}, False),
    ("**", "a/.b/c", {"dot": True}, True),
    ("**/", "a/b/", {}, True),
    ("**/", "", {}, True),
    ("**/", "a/b", {}, False),
    ("**/x", "a/b/x", {}, True),
    ("**/x", "x", {}, True),
    ("**/x", "ax", {}, False),
    ("**/x", "/x", {}, True),
    ("a/**/b", "a//b", {}, True),
    ("a/**", "a/", {}, True),
    ("a/**", "ab", {}, False),
    ("a/**/", "a/", {}, True),
    ("a/**/", "a/b/", {}, True),
    ("a/**/", "a/b", {}, False),
    ("{**/a,b}", "x/a", {}, True),
    ("{**/a,b}", "x/y/a", {}, False),
    ("a/{**,b}", "a/x", {}, True),
    ("a/{**,b}", "a/x/y", {}, False),
    ("{a/**,b}", "a/x/y", {}, True),
    ("{a/**,b}", "b", {}, True),
    ("{a/**,b}", "a", {}, False),
    ("{a/**,b}/c", "b/c", {}, True),
    ("{a/**,b}/c", "a/x/c", {}, True),
    ("{a/**/,b}c", "a/x/y/c", {}, True),
    ("{a/**/,b}c", "bc", {}, True),
    ("***", "ab", {}, True),
    ("***", "a/b", {}, False),
    ("a/***/b", "a/x/b", {}, True),
    ("a/***/b", "a/x/y/b", {}, False),
    ("**a", "xa", {}, True),
    ("**a", "x/a", {}, False),
    ("a/**b", "a/xb", {}, True),
    ("a/**b", "a/x/b", {}, False),
    ("**,a", "x,a", {}, True),
    ("**,a", "x/,a", {}, False),
    ("**\\*", "ab*", {}, True),
    ("**\\*", "a/b*", {}, False),
    ("a/\\**", "a/*x/y", {}, False),
    ("a/\\**", "a/*x", {}, True),
    ("**/*", "a/b", {}, True),
    ("**/*", "a/.b", {}, False),
    ("**/*", "a/.b", {"dot": True}, True),
    ("**/.git", "a/.git", {}, True),
    ("**/.git/**", ".git/x", {}, True),
    ("a/**/b", "a/.x/b", {}, False),
    ("a/**/b", "a/.x/b", {"dot": True}, True),
    ("{a,b}", "a", {}, True),
    ("{a,b}c", "bc", {}, True),
    ("{a,b}{c,d}", "bd", {}, True),
    ("{a,b}{c,d}", "ab", {}, False),
    ("{a,{b,c}}", "c", {}, True),
    ("{a,{b,c}}", "d", {}, False),
    ("{,a}", "", {}, True),
    ("{,a}", "a", {}, True),
    ("{a,}", "", {}, True),
    ("{,}", "", {}, True),
    ("{,}", "a", {}, False),
    ("{a/b,c}", "a/b", {}, True),
    ("{a,b/c}d", "b/cd", {}, True),
    ("{a\\,b}", "{a,b}", {}, True),
    ("{a\\,b}", "a,b", {}, False),
    ("a,b", "a,b", {}, True),
    ("a}", "a}", {}, True),
    ("}", "}", {}, True),
    ("{", "{", {}, True),
    ("{}", "{}", {}, True),
    ("{{a,b}", "{a", {}, True),
    ("{{a,b}", "{b", {}, True),
    ("{a,b}}", "a}", {}, True),
    ("{a,{b}", "{a,{b}", {}, True),
    ("{[a,b]}", "{,}", {}, True),
    ("{[a,b}]", "{a}]", {}, False),
    ("{[a,b}],c}", "a", {}, True),
    ("{[a,b}],c}", "c", {}, True),
    ("{[a,b}],c}", "a}", {}, False),
    ("{[a,b}],c}", "}", {}, True),
    ("{1..3}", "{1..3}", {}, True),
    ("{1..3}", "2", {}, False),
    ("{a{b,c}}", "{ab}", {}, True),
    ("{a{b,c}}", "ab", {}, False),
    ("{*.js,*.ts}", "a.ts", {}, True),
    ("{*.js,*.ts}", "a.css", {}, False),
    ("{.a,b}", ".a", {}, True),
    ("{*,b}", ".a", {}, False),
    ("\\\\", "\\", {}, True),
    ("\\\\", "\\\\", {}, False),
    ("\\?", "?", {}, True),
    ("\\?", "a", {}, False),
    ("\\[a]", "[a]", {}, True),
    ("\\[a]", "a", {}, False),
    ("\\{a,b\\}", "{a,b}", {}, True),
    ("\\\\*", "\\xyz", {}, True),
    ("a\\/b", "a/b", {}, True),
    ("\\a", "a", {}, True),
    ("\\😀", "😀", {}, True),
    ("*.JS", "a.js", {}, False),
    ("*.js", "A.JS", {"nocase": True}, True),
    ("[a-c]", "B", {"nocase": True}, True),
    ("[A-C]", "b", {"nocase": True}, True),
    ("[!a]", "A", {"nocase": True}, False),
    ("[!a]", "B", {"nocase": True}, True),
    ("[Z-a]", "[", {}, True),
    ("[Z-a]", "_", {}, True),
    ("[Z-a]", "b", {}, False),
    ("[Z-a]", "z", {}, False),
    ("[Z-a]", "z", {"nocase": True}, True),
    ("é", "É", {"nocase": True}, False),
    ("k", "K", {"nocase": True}, False),
    ("s", "ſ", {"nocase": True}, False),
    ("A", "a", {"nocase": True}, True),
    ("[a-c]", "D", {"nocase": True}, False),
    (".*", "..", {}, True),
    ("*", "..", {}, False),
    ("*", ".a", {}, False),
    ("*", ".a", {"dot": True}, True),
    (".*", ".", {"dot": True}, True),
    ("*/x", ".a/x", {}, False),
    ("*/x", ".a/x", {"dot": True}, True),
    ("a/*", "a/.b", {}, False),
    ("a/*", "a/.b", {"dot": True}, True),
    ("a/?b", "a/.b", {}, False),
    ("[.]a", ".a", {}, False),
    ("[.]a", ".a", {"dot": True}, True),
    ("[!a]x", ".x", {}, False),
    ("a*", "a.b", {}, True),
    ("a/*.js", "a/.js", {}, False),
    ("a/*.js", "a/.js", {"dot": True}, True),
    ("a/.*", "a/.js", {}, True),
    ("*.", "a.", {}, True),
    ("*.", ".", {}, False),
    ("a.*", "a.", {}, True),
    ("a\\\\*", "a\\b", {}, True),
    ("a\\\\*", "a\\b", {"windows_paths": True}, False),
    ("a/*", "a\\b", {"windows_paths": True}, True),
    ("a/*", "a\\b", {}, False),
    ("a/**", "a\\b\\c", {"windows_paths": True}, True),
    ("**/x", "a\\.b\\x", {"windows_paths": True}, False),
    ("**/x", "a\\.b\\x", {"dot": True, "windows_paths": True}, True),
    ("a/b", "a//b", {}, False),
    ("a/b", "./a/b", {}, False),
    ("a/b", "a/b/", {}, False),
    ("a/b/", "a/b/", {}, True),
    ("a//b", "a//b", {}, True),
    ("a/b", " a/b", {}, False),
    ("a?b", "a\u0000b", {}, True),
    ("*", "\u0000", {}, True),
    ("a\u0000b", "a\u0000b", {}, True),
    ("\u0000", "", {}, False),
    ("é*", "éa", {}, True),
    ("日本?", "日本語", {}, True),
    ("?", "\ud800", {}, True),
    ("\ud800", "\ud800", {}, True),
    ("?", "\ud800\ud800", {}, False),
    ("*", "\udc00x", {}, True),
    ("*a*a*a*b", "aaaaaaaa", {}, False),
    ("*a*a*a*b", "aaaaaaaab", {}, True),
    ("{a,b}{a,b}{a,b}", "aba", {}, True),
    ("{a,b}{a,b}{a,b}", "ab", {}, False),
    ("{[a,b}", "[a", {}, True),
    ("{[a,b}", "b", {}, True),
    ("{[a,b}", "a", {}, False),
    ("?*?", "a", {}, False),
    ("?*?", "ab", {}, True),
    ("**/**/x", "a/b/x", {}, True),
    ("**/**/x", "x", {}, True),
]

SYNTAX_ERRORS: list[tuple[str, str, int]] = [
    ("a\\", "trailing backslash", 1),
    ("\\", "trailing backslash", 0),
    ("[z-a]", "descending range", 1),
    ("a[c-a]b", "descending range", 2),
    ("[\\]-\\[]", "descending range", 1),
    ("{a,[z-a]}", "descending range", 4),
    ("{a,b\\", "trailing backslash", 4),
    ("[a\\", "trailing backslash", 2),
    ("[a-\\", "trailing backslash", 3),
    ("[\\", "trailing backslash", 1),
]


def nested(depth: int) -> str:
    return "{a," * depth + "a" + "}" * depth


@pytest.mark.parametrize(("pattern", "path", "options", "expected"), VECTORS)
def test_vectors(pattern: str, path: str, options: dict[str, bool], expected: bool) -> None:
    assert glob_match(pattern, path, **options) is expected
    assert compile_glob(pattern, **options)(path) is expected


def test_readme_examples() -> None:
    assert glob_match("**/*.{js,ts}", "src/lib/a.ts") is True
    assert glob_match("*.js", ".hidden.js") is False
    assert glob_match("*.js", ".hidden.js", dot=True) is True
    assert glob_match("src/*.txt", "src\\a.txt", windows_paths=True) is True
    assert glob_match("*.JS", "app.js", nocase=True) is True
    assert glob_match("src/**", "src/a/b.txt") is True
    assert glob_match("src/**", "src") is False
    assert glob_match("file-[0-9].txt", "file-7.txt") is True
    assert glob_match("\\*.js", "*.js") is True
    is_test = compile_glob("**/*.test.[jt]s")
    assert is_test("a/b.test.ts") is True
    assert is_test("a/b.test.css") is False
    assert is_test("b.test.js") is True
    with pytest.raises(ValueError):
        glob_match("[z-a]", "m")


@pytest.mark.parametrize(("pattern", "reason", "index"), SYNTAX_ERRORS)
def test_syntax_errors(pattern: str, reason: str, index: int) -> None:
    with pytest.raises(ValueError) as info:
        glob_match(pattern, "x")
    assert str(info.value) == f'glob_match: {reason} at index {index} in "{pattern}"'
    with pytest.raises(ValueError) as info2:
        compile_glob(pattern)
    assert str(info2.value) == f'compile_glob: {reason} at index {index} in "{pattern}"'


def test_unterminated_set_is_not_a_range_error() -> None:
    assert glob_match("[z-a", "[z-a") is True


def test_pattern_length_limit() -> None:
    assert glob_match("a" * 1024, "a" * 1024) is True
    with pytest.raises(ValueError) as info:
        glob_match("a" * 1025, "")
    assert str(info.value) == (
        f'glob_match: pattern longer than 1024 code points at index 1024 in "{"a" * 1025}"'
    )
    with pytest.raises(ValueError):
        compile_glob("a" * 1025)
    assert glob_match("😀" * 1024, "😀" * 1024) is True
    with pytest.raises(ValueError):
        glob_match("😀" * 1025, "")


def test_brace_nesting_limit() -> None:
    assert glob_match(nested(16), "a") is True
    with pytest.raises(ValueError) as info:
        glob_match(nested(17), "a")
    assert str(info.value) == (
        f'glob_match: brace nesting deeper than 16 at index 48 in "{nested(17)}"'
    )
    with pytest.raises(ValueError):
        compile_glob(nested(17))


def test_error_index_counts_code_points() -> None:
    with pytest.raises(ValueError, match="descending range at index 2 in"):
        glob_match("😀[z-a]", "x")


BAD_STRINGS: list[Any] = [None, 1, 1.5, True, b"a", bytearray(b"a"), {}, [], ("a",), object()]


@pytest.mark.parametrize("value", BAD_STRINGS)
def test_non_string_arguments(value: Any) -> None:
    with pytest.raises(TypeError):
        glob_match(value, "a")
    with pytest.raises(TypeError):
        glob_match("a", value)
    with pytest.raises(TypeError):
        compile_glob(value)
    with pytest.raises(TypeError):
        compile_glob("a")(value)


def test_type_error_messages() -> None:
    with pytest.raises(TypeError, match="glob_match: pattern must be a str, got None"):
        glob_match(None, "a")  # type: ignore[arg-type]
    with pytest.raises(TypeError, match="compile_glob: path must be a str, got int"):
        compile_glob("a")(1)  # type: ignore[arg-type]


@pytest.mark.parametrize("name", ["dot", "nocase", "windows_paths"])
@pytest.mark.parametrize("value", [1, 0, "true", None, {}, []])
def test_invalid_options(name: str, value: Any) -> None:
    with pytest.raises(TypeError, match=f'option "{name}" must be a bool'):
        glob_match("a", "a", **{name: value})
    with pytest.raises(TypeError):
        compile_glob("a", **{name: value})


def test_options_are_keyword_only() -> None:
    with pytest.raises(TypeError):
        glob_match("a", "a", True)  # type: ignore[misc]
    with pytest.raises(TypeError):
        compile_glob("a", True)  # type: ignore[misc]
    with pytest.raises(TypeError):
        glob_match("a", "a", unknown=True)  # type: ignore[call-arg]


def test_compiled_matcher_is_reusable() -> None:
    m = compile_glob("{a,b}*/c")
    for _ in range(3):
        assert m("ax/c") is True
        assert m("x/c") is False
        assert m("bb/c") is True
        assert m("") is False


def test_compile_validates_once() -> None:
    with pytest.raises(ValueError):
        compile_glob("[z-a]")


def test_negated_set_never_matches_separator() -> None:
    assert glob_match("a[!b]c", "a/c") is False
    assert glob_match("a[!b]c", "axc") is True


def test_nocase_sets() -> None:
    assert glob_match("[Z-a]", "z", nocase=True) is True
    assert glob_match("[Z-a]", "~", nocase=True) is False
    assert glob_match("[a-c]", "B", nocase=True) is True
    assert glob_match("[a-c]", "D", nocase=True) is False


def test_nocase_is_ascii_only() -> None:
    assert glob_match("K", "k", nocase=True) is False
    assert glob_match("k", "K", nocase=True) is False
    assert glob_match("ß", "SS", nocase=True) is False


def test_windows_paths_only_converts_the_path() -> None:
    assert glob_match("a\\\\b", "a\\b") is True
    assert glob_match("a\\\\b", "a\\b", windows_paths=True) is False
    assert glob_match("a/b/c", "a\\b\\c", windows_paths=True) is True
    assert glob_match("a/b/c", "a\\b\\c") is False


def test_lone_surrogates_are_single_code_points() -> None:
    assert glob_match("?", "\ud800") is True
    assert glob_match("?", "\udc00\ud800") is False


def test_deep_globstar_combinations() -> None:
    assert glob_match("**/**/x", "x") is True
    assert glob_match("a/**/**", "a/b/c") is True
    assert glob_match("{a,b}/**/{c,d}", "b/x/y/d") is True
    assert glob_match("{a,b}/**/{c,d}", "b/c") is True
    assert glob_match("{a,b}/**/{c,d}", "b/x/e") is False
