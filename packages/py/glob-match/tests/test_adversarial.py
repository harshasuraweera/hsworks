# Adversarial tests. Counterpart: packages/js/glob-match/test/adversarial.test.ts.
from __future__ import annotations

import time
from typing import Callable, TypeVar

import pytest
from hsworks.glob_match import compile_glob, glob_match

T = TypeVar("T")

# Generous absolute bound (the real cost is a small fraction of it).
BOUND_S = 120.0


def timed(fn: Callable[[], T]) -> tuple[T, float]:
    t0 = time.perf_counter()
    value = fn()
    return value, time.perf_counter() - t0


BIG = "a" * 100_000


def test_long_path_against_star_chain() -> None:
    value, secs = timed(lambda: glob_match("*a*a*a*a*a*b", BIG))
    assert value is False
    assert secs < BOUND_S
    assert glob_match("*a*a*a*a*a*b", BIG + "b") is True


def test_long_path_against_chained_groups() -> None:
    pattern = "{a,b}" * 30
    value, secs = timed(lambda: glob_match(pattern, BIG))
    assert value is False
    assert secs < BOUND_S
    assert glob_match(pattern, "ab" * 15) is True


def test_long_path_against_star_separated_groups() -> None:
    pattern = "{a,b}*" * 10
    value, secs = timed(lambda: glob_match(pattern, BIG + "c"))
    assert value is True
    assert secs < BOUND_S
    assert glob_match(pattern + "d", BIG + "c") is False


def test_many_segments_against_globstar_chain() -> None:
    pattern = "**/" * 10 + "x"
    path = "a/" * 50_000
    value, secs = timed(lambda: glob_match(pattern, path))
    assert value is False
    assert secs < BOUND_S
    assert glob_match(pattern, path + "x") is True


def test_maximal_star_and_set_patterns() -> None:
    value, secs = timed(lambda: glob_match("*a" * 10 + "*b", "a" * 100_000))
    assert value is False
    assert secs < BOUND_S
    value2, secs2 = timed(lambda: glob_match("[ab]*" * 10, "ab" * 50_000))
    assert value2 is True
    assert secs2 < BOUND_S


@pytest.mark.parametrize("pattern", ["[" * 1024, "{" * 1024, "{a," * 341, "[a" * 512])
def test_unterminated_brackets_and_braces(pattern: str) -> None:
    _, secs = timed(lambda: glob_match(pattern, "x" * 100_000))
    assert secs < BOUND_S


def test_unterminated_literals() -> None:
    assert glob_match("[" * 3, "[[[") is True
    assert glob_match("{" * 3, "{{{") is True


def test_oversized_pattern_is_rejected_quickly() -> None:
    def attempt() -> None:
        with pytest.raises(ValueError):
            glob_match("a" * 100_000, "a" * 100_000)

    _, secs = timed(attempt)
    assert secs < BOUND_S


def test_long_dots_and_separators() -> None:
    dots = "." * 100_000
    assert glob_match("**", dots) is False
    assert glob_match("**", dots, dot=True) is True
    slashes = "/" * 100_000
    assert glob_match("**/", slashes) is True
    assert glob_match("*", slashes) is False


def test_prototype_like_text_is_literal() -> None:
    for word in ["__proto__", "constructor", "prototype", "__class__", "__dict__"]:
        assert glob_match(word, word) is True
        assert glob_match(f"**/{word}", f"a/{word}") is True
        assert glob_match(word, "x") is False
        assert compile_glob("{" + word + ",b}")(word) is True


@pytest.mark.parametrize(
    "value", [2**53, 2**53 - 1, -1, 0, 10**30, float("nan"), float("inf"), 1.5]
)
def test_numbers_are_rejected(value: object) -> None:
    with pytest.raises(TypeError):
        glob_match(value, "a")  # type: ignore[arg-type]
    with pytest.raises(TypeError):
        glob_match("a", value)  # type: ignore[arg-type]


PATTERN_TOKENS = [
    "a",
    "b",
    ".",
    "/",
    "*",
    "**",
    "?",
    "[",
    "a-c",
    "]",
    "!",
    "{",
    ",",
    "}",
    "\\",
    "😀",
    "-",
    "^",
]
PATH_TOKENS = ["a", "b", "c", ".", "/", "😀", "\\", "{", ",", "[", "A"]


def parity_digest() -> str:
    seed = 20240607

    def nxt(n: int) -> int:
        nonlocal seed
        seed = (seed * 48271) % 2147483647
        return seed % n

    def pick(tokens: list[str], maximum: int) -> str:
        out = ""
        for _ in range(nxt(maximum + 1)):
            out += tokens[nxt(len(tokens))]
        return out

    h = 2166136261
    trues = 0
    errors = 0
    for _ in range(6000):
        pattern = pick(PATTERN_TOKENS, 10)
        path = pick(PATH_TOKENS, 8)
        bits = nxt(8)
        try:
            result = glob_match(
                pattern,
                path,
                dot=(bits & 1) != 0,
                nocase=(bits & 2) != 0,
                windows_paths=(bits & 4) != 0,
            )
            code = "1" if result else "0"
            if result:
                trues += 1
        except ValueError as error:
            errors += 1
            code = "S" if ("descending" in str(error) or "backslash" in str(error)) else "R"
        h = ((h ^ ord(code)) * 16777619) & 0xFFFFFFFF
    return f"{h}:{trues}:{errors}"


def test_parity_with_javascript() -> None:
    assert parity_digest() == "463850601:120:276"
