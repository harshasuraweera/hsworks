"""Adversarial tests: parity vectors, privacy leaks, Unicode, hostile input and wrong types."""

from __future__ import annotations

import time
from typing import Any

import pytest
from hsworks.mask_sensitive import mask_card, mask_email, mask_string, mask_text

# Shared with packages/js/mask-sensitive/test/adversarial.test.ts. Expected values were reviewed
# by hand; the JavaScript suite runs the same inputs and must produce the same strings.
TEXT_VECTORS: list[tuple[str, dict[str, Any], str]] = [
    (
        "Mail jane@example.com, card 4242 4242 4242 4242, from 10.1.2.3",
        {},
        "Mail j***@example.com, card **** **** **** 4242, from 10.1.*.*",
    ),
    (
        "jane@example.com 10.1.2.3",
        {"types": ["email"], "mask_char": "#"},
        "j###@example.com 10.1.2.3",
    ),
    ("Call +14155552671", {"keep_last": 2}, "Call +*********71"),
    ("", {}, ""),
    (" \n\t", {}, " \n\t"),
    (
        "2024-01-15 10:20:30 v1.2.3 price 1,234,567.89 call 555-1234",
        {},
        "2024-01-15 10:20:30 v1.2.3 price 1,234,567.89 call 555-1234",
    ),
    (
        ("id f47ac10b-58cc-4372-a567-0e02b2c3d479 sha 4b825dc642cb6eb9a060e54bf8d69288fbee4904"),
        {},
        ("id f47ac10b-58cc-4372-a567-0e02b2c3d479 sha 4b825dc642cb6eb9a060e54bf8d69288fbee4904"),
    ),
    ("4242424242424242", {}, "************4242"),
    ("4242-4242-4242-4242", {}, "****-****-****-4242"),
    ("4242 4242 4242 4242", {"keep_last": 0}, "**** **** **** ****"),
    (
        "378282246310005 6011111111111117 4222222222222",
        {},
        "***********0005 ************1117 *********2222",
    ),
    ("4242 4242 4242 4241", {}, "4242 4242 4242 4241"),
    ("x4242424242424242y card:4242424242424242.", {}, "x************4242y card:************4242."),
    ("order 12345 4242 4242 4242 4242", {}, "order 12345 **** **** **** 4242"),
    ("4242 4242 4242 4242 4111 1111 1111 1111", {}, "**** **** **** 4242 **** **** **** 1111"),
    ("4242 4242 4242 4242 4242", {}, "**** **** **** **** 4242"),
    ("4242 4242 4242 4242", {"keep_last": 100}, "**** **** **** ****"),
    ("4242 4242 4242 4242", {"keep_last": 9007199254740991}, "**** **** **** ****"),
    (
        "+14155552671 (415) 555-2671 415-555-2671 415 555 2671",
        {},
        "+*******2671 (***) ***-2671 ***-***-2671 *** *** 2671",
    ),
    ("+44 20 7946 0958 +1 (415) 555-2671", {}, "+** ** **** 0958 +* (***) ***-2671"),
    ("+123456 +12345678901234567", {}, "+123456 +12345678901234567"),
    (
        ("192.168.1.1 256.1.1.1 1.2.3 1.2.3.4.5 01.2.3.4 255.255.255.255 0.0.0.0"),
        {},
        ("192.168.*.* 256.1.1.1 1.2.3 1.2.3.4.5 01.2.3.* ***.***.***.*** 0.0.*.*"),
    ),
    (
        "see eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJhZGEifQ.sig_nature-1 end",
        {},
        "see eyJ*****************.******************.************ end",
    ),
    ("eyJ eyJabc.def eyJabc..def.", {}, "eyJ eyJabc.def eyJabc..def."),
    (
        (
            "sk_live_abcd"
            "efgh sk_live"
            "_abc ghp_aaa"
            "aaaaaaaaaaaa"
            "aaaaaaaaaaaa"
            "aaaaaaaaa AK"
            "IAIOSFODNN7E"
            "XAMPLE xAKIA"
            "IOSFODNN7EXA"
            "MPLEx"
        ),
        {},
        (
            "sk_live_****"
            "**** sk_live"
            "_abc ghp_***"
            "************"
            "************"
            "********* AK"
            "IA**********"
            "****** xAKIA"
            "IOSFODNN7EXA"
            "MPLEx"
        ),
    ),
    (
        "github_pat_11ABCDEFG0abcdefgh_xyz xoxb-1234567890-abcdef",
        {},
        "github_pat_********************** xoxb-*****************",
    ),
    (
        "Authorization: Bearer abcdefgh.ijkl... Bearer abc",
        {},
        "Authorization: Bearer *************... Bearer abc",
    ),
    (
        ("Authorization: Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJhZGEifQ.sig_nature-1"),
        {},
        ("Authorization: Bearer ****************************************************"),
    ),
    (
        ("a@b.co first.last+tag@sub.example.co.uk @x.com a@b x@y.com@z.com JOHN@EXAMPLE.COM"),
        {},
        ("*@b.co f*************@sub.example.co.uk @x.com a@b *@y.com@z.com J***@EXAMPLE.COM"),
    ),
    ("email: j@x.com.", {"mask_char": "\u2022"}, "email: \u2022@x.com."),
    (
        "\U0001f600 jane@example.com \U0001f600",
        {"mask_char": "\U0001f600"},
        "\U0001f600 j\U0001f600\U0001f600\U0001f600@example.com \U0001f600",
    ),
    (
        "e\u0301lise@example.com \u05e9 jane@example.com \u05dd",
        {},
        "e\u0301l***@example.com \u05e9 j***@example.com \u05dd",
    ),
    (
        (
            "\u0664\u0662\u0664\u0662 \u0664\u0662\u0664\u0662 \u0664\u0662"
            "\u0664\u0662 \u0664\u0662\u0664\u0662"
        ),
        {},
        (
            "\u0664\u0662\u0664\u0662 \u0664\u0662\u0664\u0662 \u0664\u0662"
            "\u0664\u0662 \u0664\u0662\u0664\u0662"
        ),
    ),
    (
        "\uff14\uff12\uff14\uff12 4242 4242 4242 4242",
        {},
        "\uff14\uff12\uff14\uff12 **** **** **** 4242",
    ),
    (
        "a@b.com\r\n4242 4242 4242 4242\r\n10.1.2.3",
        {},
        "*@b.com\r\n**** **** **** 4242\r\n10.1.*.*",
    ),
    (
        "jane@example.com 10.1.2.3 4242 4242 4242 4242",
        {"types": ["ipv4"]},
        "jane@example.com 10.1.*.* 4242 4242 4242 4242",
    ),
    (
        "jane@example.com 10.1.2.3 4242 4242 4242 4242",
        {"types": ["card", "email"]},
        "j***@example.com 10.1.2.3 **** **** **** 4242",
    ),
    (
        "jane@example.com 10.1.2.3 4242 4242 4242 4242",
        {"types": []},
        "jane@example.com 10.1.2.3 4242 4242 4242 4242",
    ),
    (
        ("Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJhZGEifQ.sig_nature-1 a@1.2.3.4.com"),
        {},
        ("Bearer **************************************************** *@1.2.*.*.com"),
    ),
    ("415-555-2671 415-555-2672", {}, "***-***-2671 ***-***-2672"),
]
STRING_VECTORS: list[tuple[str, int, int, str | None, str]] = [
    ("secret-value", 2, 2, None, "se********ue"),
    ("", 0, 0, None, ""),
    ("a", 0, 0, None, "*"),
    ("ab", 1, 1, None, "**"),
    ("abc", 1, 1, None, "a*c"),
    ("abc", 0, 0, "#", "###"),
    ("e\u0301xyz", 1, 0, None, "e\u0301***"),
    ("e\u0301xyz", 0, 1, None, "***z"),
    ("\U0001f600\U0001f601\U0001f602", 1, 1, None, "\U0001f600*\U0001f602"),
    ("\U0001f468\u200d\U0001f469\u200d\U0001f467", 0, 0, None, "*****"),
    ("\U0001f468\u200d\U0001f469\u200d\U0001f467x", 0, 1, None, "*****x"),
    ("\u05e9\u05dc\u05d5\u05dd", 1, 1, None, "\u05e9**\u05dd"),
    ("abc", 9007199254740991, 0, None, "***"),
    ("abc", 9007199254740991, 9007199254740991, None, "***"),
    ("\u0301abc", 1, 0, None, "\u0301***"),
    ("a\ufe0fb\u20ddc", 1, 1, None, "a\ufe0f*c"),
    ("abc", 0, 0, "\u2022", "\u2022\u2022\u2022"),
]
EMAIL_VECTORS: list[tuple[str, str | None, str]] = [
    ("jane@example.com", None, "j***@example.com"),
    ("a@b.com", None, "*@b.com"),
    ("@x.com", None, "******"),
    ("nope", None, "****"),
    ("a@@b.com", None, "a*@b.com"),
    ("j@x.com", "#", "#@x.com"),
    ("e\u0301lise@x.com", None, "e\u0301****@x.com"),
    ("\U0001f600smile@x.com", None, "\U0001f600*****@x.com"),
    ("", None, ""),
]
CARD_VECTORS: list[tuple[str, int | None, str | None, str]] = [
    ("4242 4242 4242 4242", None, None, "**** **** **** 4242"),
    ("4242-4242-4242-4242", 6, None, "****-****-**42-4242"),
    ("4242", 4, None, "****"),
    ("4242", 3, None, "*242"),
    ("", 4, None, ""),
    ("abc 12 def", 1, "#", "abc #2 def"),
    ("4242 4242", 0, None, "**** ****"),
    ("\u0664\u0662 12", 1, None, "\u0664\u0662 *2"),
    ("1234", 9007199254740991, None, "****"),
]

_FRAGS = [
    "4242 4242 4242 4242",
    "4111-1111-1111-1111",
    "378282246310005",
    "+14155552671",
    "(415) 555-2671",
    "415-555-2671",
    "jane@example.com",
    "o'b@x.com",
    "10.1.2.3",
    "192.168.1.1",
    "sk_live_abcdefgh1234",
    "ghp_abcdefghijklmnopqrstuvwxyz0123456789",
    "AKIAIOSFODNN7EXAMPLE",
    "Bearer abcdefgh.ijkl",
    "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJhZGEifQ.sigx",
    "order",
    "12345",
    "x",
    "\U0001f600",
    "é",
    "\r\n",
    "a",
    "-",
    "1",
    " ",
    "2024-01-15",
    "‮",
    "́",
]
_SEPS = ["", "", " ", " ", "-", ", ", "\n", ":", "/"]
FUZZ_EXPECTED = 2942110595


class _Rng:
    """Park-Miller generator; identical in the JavaScript suite."""

    def __init__(self, seed: int) -> None:
        self.x = seed

    def below(self, n: int) -> int:
        self.x = (self.x * 48271) % 2147483647
        return self.x % n


def _hash(s: str) -> int:
    h = 7
    for ch in s:
        h = (h * 31 + ord(ch)) % 4294967296
    return h


def _fuzz_text(r: _Rng) -> str:
    sep = _SEPS[r.below(len(_SEPS))]
    return sep.join(_FRAGS[r.below(len(_FRAGS))] for _ in range(1 + r.below(7)))


def _fuzz_hash(seed: int, cases: int) -> int:
    r = _Rng(seed)
    h = 0
    for _ in range(cases):
        t = _fuzz_text(r)
        outs = [
            mask_text(t),
            mask_text(t, keep_last=0, mask_char="#"),
            mask_text(t, types=["card", "phone"]),
        ]
        h = (h * 31 + _hash("\x02".join(outs))) % 4294967296
    return h


def _digits_outside(text: str, out: str, sensitive: str) -> bool:
    """True if any digit of the sensitive value is still visible in the output."""
    return any(c.isdigit() for c in out.replace(text.replace(sensitive, ""), ""))


def test_vector_lists_non_empty() -> None:
    assert len(TEXT_VECTORS) > 35
    assert len(STRING_VECTORS) > 15
    assert len(EMAIL_VECTORS) > 8
    assert len(CARD_VECTORS) > 8


@pytest.mark.parametrize("idx", range(len(TEXT_VECTORS)))
def test_text_vectors(idx: int) -> None:
    text, opts, expected = TEXT_VECTORS[idx]
    assert mask_text(text, **opts) == expected


@pytest.mark.parametrize("idx", range(len(STRING_VECTORS)))
def test_string_vectors(idx: int) -> None:
    value, start, end, ch, expected = STRING_VECTORS[idx]
    assert mask_string(value, keep_start=start, keep_end=end, mask_char=ch or "*") == expected


@pytest.mark.parametrize("idx", range(len(EMAIL_VECTORS)))
def test_email_vectors(idx: int) -> None:
    email, ch, expected = EMAIL_VECTORS[idx]
    assert mask_email(email, mask_char=ch or "*") == expected


@pytest.mark.parametrize("idx", range(len(CARD_VECTORS)))
def test_card_vectors(idx: int) -> None:
    number, keep, ch, expected = CARD_VECTORS[idx]
    assert mask_card(number, 4 if keep is None else keep, mask_char=ch or "*") == expected


def test_fuzz_parity_fixed_seed() -> None:
    assert _fuzz_hash(2024, 600) == FUZZ_EXPECTED


def test_fuzz_structure_is_preserved() -> None:
    r = _Rng(11)
    for _ in range(500):
        t = _fuzz_text(r)
        out = mask_text(t, mask_char="#")
        assert len(out) == len(t)
        for a, b in zip(t, out):
            assert a == b or b == "#"


@pytest.mark.parametrize(
    "card",
    [
        "4242424242424242",
        "4242 4242 4242 4242",
        "4242-4242-4242-4242",
        "378282246310005",
        "3782 822463 10005",
        "6011111111111117",
        "4222222222222",
        "4000056655665556",
        "5555555555554444",
        "2223003122003222",
        "4111111111111111",
    ],
)
def test_valid_cards_leave_no_digits_with_keep_last_zero(card: str) -> None:
    for text in (card, f"pay {card} now", f"[{card}]", f"x:{card}.", f"{card}\n"):
        out = mask_text(text, keep_last=0)
        assert not _digits_outside(text, out, card), out


def test_keep_last_never_reveals_more_than_requested() -> None:
    for keep in (0, 1, 4, 6, 100):
        out = mask_text("card 4242 4242 4242 4242 end", keep_last=keep)
        visible = [c for c in out[5:24] if c.isdigit()]
        assert len(visible) == (keep if keep < 16 else 0)


@pytest.mark.parametrize(
    "phone",
    ["+14155552671", "(415) 555-2671", "415-555-2671", "415 555 2671", "+44 20 7946 0958"],
)
def test_phones_leave_no_digits_with_keep_last_zero(phone: str) -> None:
    for text in (phone, f"call {phone} now", f"({phone})", f"tel:{phone}"):
        out = mask_text(text, keep_last=0)
        assert not _digits_outside(text, out, phone), out


def test_non_sensitive_text_is_untouched() -> None:
    for text in (
        "2024-01-15T10:20:30Z",
        "version 1.2.3 build 4567",
        "1,234,567.89 USD",
        "call 555-1234",
        "id f47ac10b-58cc-4372-a567-0e02b2c3d479",
        "x" * 100,
        "é‍\U0001f468‍\U0001f469",
        "٤٢٤٢ ٤٢٤٢ ٤٢٤٢ ٤٢",
        "user at example dot com",
    ):
        assert mask_text(text) == text
    # Intentional over-masking, documented in the README.
    assert mask_text("Bearer authentication") == "Bearer " + "*" * 14


def test_card_after_phone_is_masked() -> None:
    assert "4111-1111-1111-1111" not in mask_text("415-555-2671 4111-1111-1111-1111")


def test_card_after_ipv4_is_masked() -> None:
    assert "4242 4242 4242 4242" not in mask_text("from 10.0.0.18 4242 4242 4242 4242")


def test_ipv4_after_phone_is_masked() -> None:
    assert "192.168.1.1" not in mask_text("(415) 555-2671 192.168.1.1")


def test_email_after_card_is_masked() -> None:
    assert "jane@example.com" not in mask_text("4242 4242 4242 4242-jane@example.com")


def test_card_window_shift_does_not_leak_extra_digits() -> None:
    assert "4242 4242" not in mask_text("order 10009 4242 4242 4242 4242")


def test_two_adjacent_phone_numbers_are_masked() -> None:
    out = mask_text("(415) 555-2671 415-555-2672")
    assert "555-2671" not in out
    assert "555-2672" not in out


def test_two_adjacent_plus_phone_numbers_are_masked() -> None:
    assert "555 2671" not in mask_text("+1 415 555 2671 415 555 2672")


def test_email_local_part_with_apostrophe() -> None:
    assert mask_text("o'brien@example.com") == "o******@example.com"


def test_unsigned_jwt_is_masked() -> None:
    assert "eyJzdWIiOiJhZGEifQ" not in mask_text("eyJhbGciOiJub25lIn0.eyJzdWIiOiJhZGEifQ.")


def test_dotted_card_is_masked() -> None:
    assert "4242.4242.4242" not in mask_text("4242.4242.4242.4242")


def test_double_space_card_is_masked() -> None:
    assert "4242  4242" not in mask_text("4242  4242 4242 4242")


def test_dotted_phone_is_masked() -> None:
    assert "415.555" not in mask_text("call 415.555.2671")


def test_us_trunk_prefix_phone_is_masked() -> None:
    assert "415-555" not in mask_text("call 1-415-555-2671")


def test_other_github_token_prefixes() -> None:
    for prefix in ("ghs_", "ghu_", "ghr_"):
        token = prefix + "abcdefghijklmnopqrstuvwxyz0123456789"
        assert token not in mask_text(token)


def test_lowercase_bearer_is_masked() -> None:
    assert "abcdefghijkl" not in mask_text("authorization: bearer abcdefghijkl")


def test_idn_email_is_masked() -> None:
    assert "user@" not in mask_text("user@münchen.de")


def test_readme_examples() -> None:
    assert (
        mask_text("Mail jane@example.com, card 4242 4242 4242 4242, from 10.1.2.3")
        == "Mail j***@example.com, card **** **** **** 4242, from 10.1.*.*"
    )
    assert (
        mask_text("jane@example.com 10.1.2.3", types=["email"], mask_char="#")
        == "j###@example.com 10.1.2.3"
    )
    assert mask_text("Call +14155552671", keep_last=2) == "Call +*********71"
    assert mask_email("jane@example.com") == "j***@example.com"
    assert mask_card("4242 4242 4242 4242") == "**** **** **** 4242"
    assert mask_string("secret-value", keep_start=2, keep_end=2) == "se********ue"
    assert mask_text("order 12345 4242 4242 4242 4242") == "order 12345 **** **** **** 4242"


@pytest.mark.parametrize("bad", [None, 1, 1.5, b"a", ["a"], object()])
def test_wrong_text_types(bad: Any) -> None:
    with pytest.raises(TypeError):
        mask_text(bad)
    with pytest.raises(TypeError):
        mask_email(bad)
    with pytest.raises(TypeError):
        mask_card(bad)
    with pytest.raises(TypeError):
        mask_string(bad)


@pytest.mark.parametrize("bad", [None, True, "4", [4], b"4", 1 + 2j])
def test_wrong_count_types(bad: Any) -> None:
    with pytest.raises(TypeError):
        mask_text("x", keep_last=bad)
    with pytest.raises(TypeError):
        mask_card("1234", bad)
    with pytest.raises(TypeError):
        mask_string("x", keep_start=bad)
    with pytest.raises(TypeError):
        mask_string("x", keep_end=bad)


@pytest.mark.parametrize("bad", [-1, 1.5, 2**53, 10**400, float("nan"), float("inf"), -0.5, 1e300])
def test_bad_count_values(bad: Any) -> None:
    with pytest.raises(ValueError):
        mask_text("x", keep_last=bad)
    with pytest.raises(ValueError):
        mask_card("1234", bad)
    with pytest.raises(ValueError):
        mask_string("x", keep_start=bad)
    with pytest.raises(ValueError):
        mask_string("x", keep_end=bad)


def test_count_boundaries() -> None:
    assert mask_text("1234 5678 9012 3452", keep_last=0) == "**** **** **** ****"
    assert mask_text("x", keep_last=2**53 - 1) == "x"
    assert mask_card("1234", 2**53 - 1) == "****"
    assert mask_card("1234", 4.0) == "****"  # type: ignore[arg-type]
    assert mask_card("1234", -0.0) == "****"  # type: ignore[arg-type]
    assert mask_string("abc", keep_start=2**53 - 1, keep_end=2**53 - 1) == "***"


@pytest.mark.parametrize("bad", [None, 1, b"*", ["*"]])
def test_wrong_mask_char_types(bad: Any) -> None:
    with pytest.raises(TypeError):
        mask_text("x", mask_char=bad)
    with pytest.raises(TypeError):
        mask_email("a@b.com", mask_char=bad)
    with pytest.raises(TypeError):
        mask_card("1234", mask_char=bad)
    with pytest.raises(TypeError):
        mask_string("x", mask_char=bad)


@pytest.mark.parametrize("bad", ["", "**", "ab", "\U0001f468‍\U0001f469", "é"])
def test_bad_mask_char_values(bad: str) -> None:
    with pytest.raises(ValueError):
        mask_text("x", mask_char=bad)
    with pytest.raises(ValueError):
        mask_email("a@b.com", mask_char=bad)
    with pytest.raises(ValueError):
        mask_card("1234", mask_char=bad)
    with pytest.raises(ValueError):
        mask_string("x", mask_char=bad)


def test_types_option_validation() -> None:
    for bad in (None, "email", 5, b"email", {"email": 1}, iter(["email"])):
        with pytest.raises(TypeError):
            mask_text("x", types=bad)  # type: ignore[arg-type]
    for bad in ([1], [None], [["email"]]):
        with pytest.raises(TypeError):
            mask_text("x", types=bad)  # type: ignore[arg-type]
    for bad in (["EMAIL"], ["phone ", "email"], ["ssn"], [""]):
        with pytest.raises(ValueError):
            mask_text("x", types=bad)
    assert mask_text("a@b.com", types=("email", "email")) == "*@b.com"
    assert mask_text("a@b.com", types={"email"}) == "*@b.com"
    assert mask_text("a@b.com", types=frozenset()) == "a@b.com"


def test_large_hostile_inputs_run_in_linear_time() -> None:
    cases = [
        "a" * 300_000,
        "a@" * 200_000,
        "a@" + "b" * 300_000,
        "a@b" + ".c" * 400_000,
        "a." * 200_000,
        "1 " * 200_000,
        "1-" * 200_000,
        "4" * 300_000,
        "4242 " * 200_000,
        "eyJ" + "a" * 300_000,
        "eyJa." * 200_000,
        "Bearer " * 100_000,
        "Bearer " + "." * 300_000,
        "sk_live_" * 100_000,
        "ghp_" + "a" * 300_000,
        "AKIA" * 200_000,
        "(1" * 300_000,
        "+1" + " 1" * 400_000,
        "1.1." * 250_000,
        "9" * 7 + ".0" * 300_000,
        "\U0001f600" * 300_000,
        "é" * 300_000,
        "@" * 300_000,
        "1\n" * 200_000,
    ]
    t = time.perf_counter()
    for text in cases:
        mask_text(text)
    assert time.perf_counter() - t < 120
    t = time.perf_counter()
    assert len(mask_string("x" * 2_000_000, keep_start=3, keep_end=3)) == 2_000_000
    assert len(mask_string("é" * 200_000)) == 200_000
    assert len(mask_card("1" * 300_000)) == 300_000
    assert time.perf_counter() - t < 30


def test_many_sensitive_values_in_one_text() -> None:
    chunk = "jane@example.com 4242 4242 4242 4242 10.1.2.3 +14155552671 sk_live_abcdefgh1234\n"
    out = mask_text(chunk * 20_000)
    assert out.count("j***@example.com **** **** **** 4242 10.1.*.* +*******2671") == 20_000
    assert "jane@example.com" not in out
