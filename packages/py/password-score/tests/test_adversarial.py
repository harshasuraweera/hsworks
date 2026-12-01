from __future__ import annotations

import time

import pytest
from hsworks.password_score import score_password


def test_rejects_100k_inputs_quickly() -> None:
    start = time.perf_counter()
    with pytest.raises(ValueError):
        score_password("a" * 200_000)
    with pytest.raises(ValueError):
        score_password("🎉" * 150_000)
    elapsed = time.perf_counter() - start
    assert elapsed < 0.5


def test_worst_case_1024_with_100_user_inputs_quickly() -> None:
    user_inputs = [f"prefix{i:02d}" + ("z" * 56) for i in range(100)]
    password = ("A1!" * 341) + "x"
    assert len(password) == 1024

    start = time.perf_counter()
    res = score_password(password, user_inputs=user_inputs)
    elapsed = time.perf_counter() - start

    assert res.score == 4
    assert res.suggestions == ()
    assert elapsed < 0.5


def test_lone_surrogates_counted_as_other() -> None:
    res_single = score_password("\ud800")
    assert res_single.score == 0
    assert res_single.bits == 7
    assert res_single.warning == ""
    assert res_single.suggestions == (
        "Use at least 12 characters.",
        "Mix uppercase, lowercase, digits and symbols.",
    )

    res_triple = score_password("\ud800" * 3)
    assert res_triple.bits == 9
    assert res_triple.warning == "Repeated characters are easy to guess."

    assert score_password("\ud800" * 1024).bits == 18
    with pytest.raises(ValueError):
        score_password("\ud800" * 1025)


def test_astral_emoji_repeats_and_user_input_bounds() -> None:
    res_emoji = score_password("😀😀😀")
    assert res_emoji.bits == 9
    assert res_emoji.warning == "Repeated characters are easy to guess."

    sixty_four = "😀" * 64
    sixty_five = "😀" * 65
    assert score_password(sixty_four, user_inputs=[sixty_four]).bits == 5
    assert (
        score_password(sixty_four, user_inputs=[sixty_four]).warning
        == "This password is based on personal information."
    )
    assert score_password(sixty_five, user_inputs=[sixty_five]).bits == 14
    assert (
        score_password(sixty_five, user_inputs=[sixty_five]).warning
        == "Repeated characters are easy to guess."
    )


def test_ascii_only_lowercasing() -> None:
    assert score_password("PASSWORD").bits == 7
    assert score_password("PÄSSWORD").bits == 56
    assert score_password("İſK").bits == 21
    assert score_password("e\u0301").bits == 14


def test_control_chars_and_space_classes() -> None:
    assert score_password("\t\n\x7f").bits == 21
    assert score_password(" a").bits == 12


def test_leet_mappings() -> None:
    assert score_password("p4$$w0rd").bits == 7
    assert score_password("p4$$w0rd").warning == "This is a very common password."
    assert score_password("l37m3!n").bits == 7
    assert score_password("53cr37").bits == 7
    assert score_password("adm1n").bits == 7


def test_sequence_boundaries_and_mixed_case() -> None:
    assert score_password("`ab").bits == 18
    assert score_password("yz{").bits == 18
    assert score_password("/01").bits == 18
    assert score_password("89:").bits == 18

    res_cba = score_password("cba")
    assert res_cba.bits == 8
    assert res_cba.warning == "Sequences like abc or 6543 are easy to guess."

    assert score_password("aBcDe").bits == 10
    assert score_password("9876").bits == 8


def test_candidate_tie_breaking() -> None:
    assert score_password("1234").bits == 7
    assert score_password("1234").warning == "This is a very common password."

    res_abc = score_password("abc", user_inputs=["abc"])
    assert res_abc.bits == 5
    assert res_abc.warning == "This password is based on personal information."

    assert score_password("111111").warning == "This is a very common password."

    res_aaa = score_password("aaa", user_inputs=["aaa"])
    assert res_aaa.bits == 5
    assert res_aaa.warning == "This password is based on personal information."

    res_seq = score_password("abcdef", user_inputs=["abcd"])
    assert res_seq.bits == 9
    assert res_seq.warning == "Sequences like abc or 6543 are easy to guess."

    res_override = score_password("password", user_inputs=["password"])
    assert res_override.bits == 5
    assert res_override.warning == "This password is based on personal information."


def test_exact_score_thresholds() -> None:
    assert score_password("testXy").bits == 19
    assert score_password("testXy").score == 0

    assert score_password("azby").bits == 20
    assert score_password("azby").score == 1

    assert score_password("testXabQ").bits == 31
    assert score_password("testXabQ").score == 1

    assert score_password("19283746").bits == 32
    assert score_password("19283746").score == 2

    assert score_password("testXabQcd").bits == 43
    assert score_password("testXabQcd").score == 2

    assert score_password("19283746501").bits == 44
    assert score_password("19283746501").score == 3

    res_59 = score_password("johnXaQbRcSdE", user_inputs=["john"])
    assert res_59.bits == 59
    assert res_59.score == 3

    res_60 = score_password("azbycxdwevfu")
    assert res_60.bits == 60
    assert res_60.score == 4
    assert res_60.suggestions == ()


def test_proto_like_strings() -> None:
    proto_keys = ["__proto__", "constructor", "prototype", "toString", "valueOf"]
    res = score_password("__proto__constructor", user_inputs=proto_keys)
    assert res.bits == 10
    assert res.warning == ""
