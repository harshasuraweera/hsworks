# Spec: specs/password-score.md
# Same shared vectors as packages/js/password-score/test/index.test.ts.
from __future__ import annotations

from dataclasses import FrozenInstanceError
from typing import Any

import pytest
from hsworks.password_score import COMMON_PASSWORDS, PasswordScore, score_password

SUGGEST_LENGTH = "Use at least 12 characters."
SUGGEST_MIX = "Mix uppercase, lowercase, digits and symbols."
SUGGEST_REPEAT = "Avoid repeated characters."
SUGGEST_SEQUENCE = "Avoid sequences like abc or 123."
SUGGEST_COMMON = "Avoid common words and personal information."

WARNING_COMMON = "This is a very common password."
WARNING_USER = "This password is based on personal information."
WARNING_REPEAT = "Repeated characters are easy to guess."
WARNING_SEQUENCE = "Sequences like abc or 6543 are easy to guess."

VECTORS: list[tuple[str, tuple[str, ...], int, int, str, tuple[str, ...]]] = [
    ("", (), 0, 0, "", (SUGGEST_LENGTH, SUGGEST_MIX)),
    ("password", (), 0, 7, WARNING_COMMON, (SUGGEST_LENGTH, SUGGEST_MIX, SUGGEST_COMMON)),
    ("P@ssw0rd!", (), 0, 14, "", (SUGGEST_LENGTH, SUGGEST_COMMON)),
    ("aaaaaa", (), 0, 8, WARNING_REPEAT, (SUGGEST_LENGTH, SUGGEST_MIX, SUGGEST_REPEAT)),
    ("abcdef", (), 0, 9, WARNING_SEQUENCE, (SUGGEST_LENGTH, SUGGEST_MIX, SUGGEST_SEQUENCE)),
    ("12345", (), 0, 7, WARNING_COMMON, (SUGGEST_LENGTH, SUGGEST_MIX, SUGGEST_COMMON)),
    ("john", ("John",), 0, 5, WARNING_USER, (SUGGEST_LENGTH, SUGGEST_MIX, SUGGEST_COMMON)),
    ("john1985", ("John",), 1, 29, "", (SUGGEST_LENGTH, SUGGEST_MIX, SUGGEST_COMMON)),
    ("Zebra", (), 1, 30, "", (SUGGEST_LENGTH, SUGGEST_MIX)),
    ("qwerty123456", (), 0, 16, "", (SUGGEST_MIX, SUGGEST_SEQUENCE, SUGGEST_COMMON)),
    ("Tr0ub4dor&3", (), 4, 77, "", ()),
    ("X7#kLm9$Qp2z", (), 4, 73, "", ()),
    ("Zx9!Zx9!Zx9!", (), 4, 84, "", ()),
    ("correcthorsebatterystaple", (), 4, 125, "", ()),
    ("héllo wörld ünï", (), 4, 120, "", ()),
]


@pytest.mark.parametrize(
    ("password", "user_inputs", "score", "bits", "warning", "suggestions"),
    VECTORS,
)
def test_vectors(
    password: str,
    user_inputs: tuple[str, ...],
    score: int,
    bits: int,
    warning: str,
    suggestions: tuple[str, ...],
) -> None:
    result = score_password(password, user_inputs=user_inputs)
    assert result == PasswordScore(
        score=score,
        bits=bits,
        warning=warning,
        suggestions=suggestions,
    )


def test_readme_examples() -> None:
    assert score_password("password") == PasswordScore(
        score=0,
        bits=7,
        warning="This is a very common password.",
        suggestions=(
            "Use at least 12 characters.",
            "Mix uppercase, lowercase, digits and symbols.",
            "Avoid common words and personal information.",
        ),
    )
    assert score_password("Tr0ub4dor&3").score == 4
    assert score_password("john1985", user_inputs=["John"]).score == 1


def test_common_passwords_list() -> None:
    assert isinstance(COMMON_PASSWORDS, tuple)
    assert len(COMMON_PASSWORDS) == 100
    assert len(set(COMMON_PASSWORDS)) == 100
    for word in COMMON_PASSWORDS:
        assert len(word) >= 4
        assert word.isascii()
        assert word == word.lower()


def test_result_is_frozen_dataclass() -> None:
    result = score_password("password")
    with pytest.raises(FrozenInstanceError):
        result.score = 4  # type: ignore[misc]


def test_edge_cases() -> None:
    assert score_password("   ") == PasswordScore(
        score=0,
        bits=8,
        warning=WARNING_REPEAT,
        suggestions=(SUGGEST_LENGTH, SUGGEST_MIX, SUGGEST_REPEAT),
    )
    assert score_password("🎉") == PasswordScore(
        score=0,
        bits=7,
        warning="",
        suggestions=(SUGGEST_LENGTH, SUGGEST_MIX),
    )

    assert score_password("a" * 1024).score == 0
    with pytest.raises(ValueError):
        score_password("a" * 1025)

    assert score_password("🎉" * 1024).score == 0
    with pytest.raises(ValueError):
        score_password("🎉" * 1025)

    assert score_password("ab", user_inputs=["", "ab", "x" * 65]) == score_password("ab")
    assert score_password("x" * 64, user_inputs=["X" * 64]) == PasswordScore(
        score=0,
        bits=5,
        warning=WARNING_USER,
        suggestions=(SUGGEST_MIX, SUGGEST_COMMON),
    )


@pytest.mark.parametrize(
    ("args", "kwargs", "error"),
    [
        ((42,), {}, TypeError),
        ((None,), {}, TypeError),
        (("abc",), {"user_inputs": "john"}, TypeError),
        (("abc",), {"user_inputs": b"john"}, TypeError),
        (("abc",), {"user_inputs": None}, TypeError),
        (("abc",), {"user_inputs": 123}, TypeError),
        (("abc",), {"user_inputs": [123]}, TypeError),
        (("abc",), {"user_inputs": [None]}, TypeError),
        (("abc",), {"user_inputs": [f"user{i}" for i in range(101)]}, ValueError),
    ],
)
def test_invalid_inputs(
    args: tuple[Any, ...],
    kwargs: dict[str, Any],
    error: type[Exception],
) -> None:
    with pytest.raises(error):
        score_password(*args, **kwargs)


def test_max_user_inputs_allowed() -> None:
    hundred = [f"user{i}" for i in range(100)]
    assert score_password("safePass!99", user_inputs=hundred).bits > 0
