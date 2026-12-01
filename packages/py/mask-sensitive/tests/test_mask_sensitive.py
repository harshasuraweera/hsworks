# Spec (same vectors as packages/js/mask-sensitive/test/index.test.ts):
#   mask_text(text, *, types=all, mask_char="*", keep_last=4) -> str
#   mask_email(email, *, mask_char="*") -> str
#   mask_card(number, keep_last=4, *, mask_char="*") -> str
#   mask_string(value, *, keep_start=0, keep_end=0, mask_char="*") -> str
# types: "email" | "card" | "phone" | "ipv4" | "jwt" | "token" (default all).
# Errors: TypeError for non-string input or wrong option types; ValueError for unknown type
# names, a mask_char that is not one character, or a count that is not an integer in
# [0, 2**53 - 1]. Overlaps: earlier match wins, then longer. Linear time on hostile input.
from __future__ import annotations

import time
from typing import Any

import pytest
from hsworks.mask_sensitive import mask_card, mask_email, mask_string, mask_text


def star(n: int) -> str:
    return "*" * n


JWT = "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.abc123"
JWT_MASKED = f"eyJ{star(17)}.{star(15)}.{star(6)}"

TEXT_VECTORS = [
    ("", ""),
    ("nothing to see here", "nothing to see here"),
    ("Contact john@example.com now", "Contact j***@example.com now"),
    ("a.b+c@sub.example.co.uk.", "a****@sub.example.co.uk."),
    ("j@x.com", "*@x.com"),
    ("a@b.c, d@e.f", "*@b.c, *@e.f"),
    ("+14155552671@example.com", f"+{star(11)}@example.com"),
    ("Card 4242 4242 4242 4242 ok", "Card **** **** **** 4242 ok"),
    ("Card 4242-4242-4242-4242", "Card ****-****-****-4242"),
    ("Card 4242424242424242", f"Card {star(12)}4242"),
    ("Amex 3782 822463 10005", "Amex **** ****** *0005"),
    ("n 4000000000000000006", f"n {star(15)}0006"),
    ("n 4000000000006", f"n {star(9)}0006"),
    ("n 4-0-0-0-0-0-0-0-0-0-0-0-0-0-0-0-0-0-6", "n *-*-*-*-*-*-*-*-*-*-*-*-*-*-*-0-0-0-6"),
    ("order 12345 4242 4242 4242 4242", "order 12345 **** **** **** 4242"),
    ("4242 4242 4242 4242 4111 1111 1111 1111", "**** **** **** 4242 **** **** **** 1111"),
    ("n 1234 5678 9012 3456 7890 1234 5678", "n 1234 5678 9012 3456 7890 1234 5678"),
    ("ref 4242-4242-4242-4242-99", "ref ****-****-****-4242-99"),
    ("id 4242424242424242424242", "id 4242424242424242424242"),
    ("415-555-2671 4111-1111-1111-1111", "***-***-**** ****-****-****-1111"),
    ("from 10.0.0.18 4242 4242 4242 4242", "from 10.0.*.** **** **** **** 4242"),
    ("(415) 555-2671 192.168.1.1", "(***) ***-***1 192.168.*.*"),
    ("4242 4242 4242 4242-jane@example.com", "**** **** **** 4********@example.com"),
    ("order 10009 4242 4242 4242 4242", "order ***** **** **** **** 4242"),
    ("(415) 555-2671 415-555-2672", "(***) ***-2671 ***-***-2672"),
    ("+1 415 555 2671 415 555 2672", "+* *** *** ***1 *** *** 2672"),
    ("o'brien@example.com", "o******@example.com"),
    ("eyJhbGciOiJub25lIn0.eyJzdWIiOiJhZGEifQ.", "eyJ****************.******************."),
    ("4242.4242.4242.4242", "****.****.****.4242"),
    ("4242  4242 4242 4242", "****  **** **** 4242"),
    ("1.2.3.4 4242 4242 4242 4242 ok", "1.2.*.* **** **** **** 4242 ok"),
    ("call 415.555.2671", "call ***.***.2671"),
    ("call 1-415-555-2671", "call *-***-***-2671"),
    ("ghs_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", "ghs_************************************"),
    ("ghu_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", "ghu_************************************"),
    ("ghr_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", "ghr_************************************"),
    ("BEARER abcdefghijkl", "BEARER ************"),
    ("user@münchen.de", "u***@münchen.de"),
    ("jane@例え.jp", "j***@例え.jp"),
    ("user@exa mple.de", "user@exa mple.de"),
    ("a@😀.com", "a@😀.com"),
    ("Bad 4242 4242 4242 4243", "Bad 4242 4242 4242 4243"),
    ("Too short 4242 4242", "Too short 4242 4242"),
    ("call +14155552671 please", "call +*******2671 please"),
    ("call +1 (415) 555-2671.", "call +* (***) ***-2671."),
    ("call +1(415)555-2671", "call +*(***)***-2671"),
    ("call (415) 555-2671", "call (***) ***-2671"),
    ("call 415-555-2671", "call ***-***-2671"),
    ("call 415 555 2671", "call *** *** 2671"),
    ("+44 20 7946 0958", "+** ** **** 0958"),
    ("date 2024-01-15 10:30", "date 2024-01-15 10:30"),
    ("order 12345 qty 7", "order 12345 qty 7"),
    ("ip 192.168.1.25 ok", "ip 192.168.*.** ok"),
    ("ip 10.0.0.1", "ip 10.0.*.*"),
    ("version 1.2.3.4.5", "version 1.2.3.4.5"),
    ("bad 256.1.1.1 and 01.2.3.4", "bad 256.1.1.1 and 01.2.3.4"),
    (f"token {JWT} end", f"token {JWT_MASKED} end"),
    ("eyJ.eyJ.eyJ", "eyJ.eyJ.eyJ"),
    ("key sk_live_abcdefgh12345678", f"key sk_live_{star(16)}"),
    ("key sk_test_abcdefgh", f"key sk_test_{star(8)}"),
    ("sk_live_short", "sk_live_short"),
    (f"ghp_{'a' * 36}", f"ghp_{star(36)}"),
    (f"gho_{'b' * 36}!", f"gho_{star(36)}!"),
    ("github_pat_11ABCDEFG_xyz", f"github_pat_{star(13)}"),
    ("xoxb-123-456-abcdef and xoxp-1234-abcd", f"xoxb-{star(14)} and xoxp-{star(9)}"),
    ("id AKIAIOSFODNN7EXAMPLE.", f"id AKIA{star(16)}."),
    ("AKIAIOSFODNN7EXAMPLE1 AKIAshort", "AKIAIOSFODNN7EXAMPLE1 AKIAshort"),
    ("Authorization: Bearer abc.def-123_xyz.", f"Authorization: Bearer {star(15)}."),
    ("Bearer short", "Bearer short"),
    (f"Bearer {JWT}", f"Bearer {star(len(JWT))}"),
    ("bearer abcdefghijkl", "bearer ************"),
    ("café 日本 john@example.com 🎉", "café 日本 j***@example.com 🎉"),
]


@pytest.mark.parametrize(("text", "expected"), TEXT_VECTORS)
def test_mask_text_vectors(text: str, expected: str) -> None:
    assert mask_text(text) == expected


def test_keep_last_zero_leaks_no_card_digits() -> None:
    assert mask_text("order 10009 4242 4242 4242 4242", keep_last=0) == (
        "order ***** **** **** **** ****"
    )


def test_types() -> None:
    s = "john@example.com ip 192.168.1.25 card 4242 4242 4242 4242"
    assert (
        mask_text(s, types=["email"]) == "j***@example.com ip 192.168.1.25 card 4242 4242 4242 4242"
    )
    assert mask_text(s, types=("card", "ipv4")) == (
        "john@example.com ip 192.168.*.** card **** **** **** 4242"
    )
    assert mask_text(s, types=[]) == s
    assert mask_text(s, types={"email"}) == mask_text(s, types=["email", "email"])
    assert mask_text(JWT, types=["jwt"]) == JWT_MASKED
    assert mask_text(f"Bearer {JWT}", types=["jwt"]) == f"Bearer {JWT_MASKED}"
    assert mask_text(f"Bearer {JWT}", types=["token", "jwt"]) == f"Bearer {star(len(JWT))}"
    assert mask_text("+14155552671", types=["card"]) == "+14155552671"
    assert mask_text("+14155552671", types=["phone"]) == "+*******2671"
    assert mask_text("key sk_live_abcdefgh", types=["token"]) == f"key sk_live_{star(8)}"


def test_mask_char_and_keep_last() -> None:
    assert mask_text("john@example.com", mask_char="#") == "j###@example.com"
    assert mask_text("4242 4242 4242 4242", keep_last=0) == "**** **** **** ****"
    assert mask_text("4242 4242 4242 4242", keep_last=6) == "**** **** **42 4242"
    assert mask_text("4242 4242 4242 4242", keep_last=99) == "**** **** **** ****"
    assert mask_text("+14155552671", keep_last=2, mask_char="x") == "+xxxxxxxxx71"
    assert mask_text("192.168.1.25", mask_char="$") == "192.168.$.$$"
    assert mask_text(JWT, mask_char="$") == f"eyJ{'$' * 17}.{'$' * 15}.{'$' * 6}"
    assert mask_text("4242 4242 4242 4242", mask_char="😀") == "😀😀😀😀 😀😀😀😀 😀😀😀😀 4242"
    assert mask_text("4242 4242 4242 4242", keep_last=4.0) == "**** **** **** 4242"  # type: ignore[arg-type]


def test_readme_example() -> None:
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


def test_overlaps_and_untouched_text() -> None:
    assert mask_text("a@b.c 4242 4242 4242 4242") == "*@b.c **** **** **** 4242"
    plain = 'Line one.\n\tTab, "quotes" (parens) [brackets] — dash ünïcode 日本語 🎉'
    assert mask_text(plain) == plain


def test_mask_text_errors() -> None:
    for bad in (123, None, b"x", {}, ["a"]):
        with pytest.raises(TypeError):
            mask_text(bad)  # type: ignore[arg-type]
    with pytest.raises(ValueError, match="Unknown type: nope"):
        mask_text("x", types=["nope"])
    for bad_types in ("email", 1, None, [1], {"a": 1}):
        with pytest.raises(TypeError):
            mask_text("x", types=bad_types)  # type: ignore[arg-type]
    for c in ("", "ab"):
        with pytest.raises(ValueError):
            mask_text("x", mask_char=c)
    for bad_char in (5, None):
        with pytest.raises(TypeError):
            mask_text("x", mask_char=bad_char)  # type: ignore[arg-type]
    for n in (-1, 1.5, float("nan"), 2**53, float("inf"), 2**100):
        with pytest.raises(ValueError):
            mask_text("x", keep_last=n)
    for bad_n in ("4", None, True, [1]):
        with pytest.raises(TypeError):
            mask_text("x", keep_last=bad_n)  # type: ignore[arg-type]
    assert mask_text("4242 4242 4242 4242", keep_last=2**53 - 1) == "**** **** **** ****"


@pytest.mark.parametrize(
    ("email", "expected"),
    [
        ("john@example.com", "j***@example.com"),
        ("j@x.com", "*@x.com"),
        ("ab@x.com", "a*@x.com"),
        ("a@b@c.com", "a**@c.com"),
        ("nope", "****"),
        ("@x.com", "******"),
        ("", ""),
        ("émile@exämple.fr", "é****@exämple.fr"),
        ("émile@x.fr", "é****@x.fr"),
    ],
)
def test_mask_email_vectors(email: str, expected: str) -> None:
    assert mask_email(email) == expected


def test_mask_email_options_and_errors() -> None:
    assert mask_email("john@example.com", mask_char="#") == "j###@example.com"
    with pytest.raises(TypeError):
        mask_email(1)  # type: ignore[arg-type]
    with pytest.raises(TypeError):
        mask_email("a@b.c", mask_char=1)  # type: ignore[arg-type]
    with pytest.raises(ValueError):
        mask_email("a@b.c", mask_char="ab")


@pytest.mark.parametrize(
    ("number", "keep", "expected"),
    [
        ("4242 4242 4242 4242", None, "**** **** **** 4242"),
        ("4242-4242-4242-4242", 4, "****-****-****-4242"),
        ("4242424242424242", 6, star(10) + "424242"),
        ("4242 4242 4242 4242", 0, "**** **** **** ****"),
        ("4242", 4, "****"),
        ("4242", 10, "****"),
        ("abc", 4, "abc"),
        ("", 4, ""),
        ("not 1234 card", 2, "not **34 card"),
    ],
)
def test_mask_card_vectors(number: str, keep: Any, expected: str) -> None:
    if keep is None:
        assert mask_card(number) == expected
    else:
        assert mask_card(number, keep) == expected


def test_mask_card_options_and_errors() -> None:
    assert mask_card("4242 4242 4242 4242", 4, mask_char="x") == "xxxx xxxx xxxx 4242"
    assert mask_card("4242 4242 4242 4242", keep_last=4) == "**** **** **** 4242"
    with pytest.raises(TypeError):
        mask_card(4242)  # type: ignore[arg-type]
    with pytest.raises(ValueError):
        mask_card("4242", -1)
    with pytest.raises(ValueError):
        mask_card("4242", 1.5)  # type: ignore[arg-type]
    with pytest.raises(TypeError):
        mask_card("4242", "1")  # type: ignore[arg-type]
    with pytest.raises(ValueError):
        mask_card("4242", 1, mask_char="")


def test_mask_string() -> None:
    assert mask_string("secret-value") == star(12)
    assert mask_string("secret-value", keep_start=2, keep_end=2) == "se********ue"
    assert mask_string("secret-value", keep_start=3) == "sec" + star(9)
    assert mask_string("secret-value", keep_end=3) == star(9) + "lue"
    assert mask_string("abc", keep_start=2, keep_end=2) == "***"
    assert mask_string("abc", keep_start=3) == "***"
    assert mask_string("abc", keep_start=2, keep_end=1) == "***"
    assert mask_string("abcd", keep_start=1, keep_end=1, mask_char="#") == "a##d"
    assert mask_string("") == ""
    assert mask_string("abc", keep_start=2**53 - 1, keep_end=2**53 - 1) == "***"


def test_mask_string_code_points() -> None:
    assert mask_string("😀😀😀", keep_end=1) == "**😀"
    assert mask_string("éxyz", keep_start=1) == "é***"
    assert mask_string("xyzé", keep_end=1) == "***é"
    assert mask_string("́a", keep_end=1) == "*a"
    assert mask_string("日本語", keep_start=1) == "日**"


def test_mask_string_errors() -> None:
    with pytest.raises(TypeError):
        mask_string(1)  # type: ignore[arg-type]
    with pytest.raises(TypeError):
        mask_string("a", keep_start="1")  # type: ignore[arg-type]
    with pytest.raises(ValueError):
        mask_string("a", keep_start=-1)
    with pytest.raises(ValueError):
        mask_string("a", keep_end=1.5)  # type: ignore[arg-type]
    with pytest.raises(ValueError):
        mask_string("a", keep_end=2**53)
    with pytest.raises(ValueError):
        mask_string("a", mask_char="")
    with pytest.raises(TypeError):
        mask_string("a", mask_char=1)  # type: ignore[arg-type]


MB = 1_000_000
HOSTILE = {
    "digit run": "1" * MB,
    "spaced digits": "1 " * (MB // 2),
    "dashed digits": "1-" * (MB // 2),
    "at signs": "@" * MB,
    "a@ pairs": "a@" * (MB // 2),
    "letters": "a" * MB,
    "long local part": "a." * (MB // 2 - 1) + "a@",
    "long domain": "a@" + "b" * MB,
    "dotted domain": "a@" + "b." * (MB // 2),
    "eyJ dots": "eyJ." * (MB // 4),
    "eyJ run": "eyJ" * (MB // 3),
    "eyJa dots": "eyJa." * (MB // 5),
    "jwt no tail": "eyJ" + "a" * MB + "." + "b" * 10,
    "dots": "." * MB,
    "ip dots": "1." * (MB // 2),
    "plus groups": "+1 " * (MB // 3),
    "paren groups": "(1) " * (MB // 4),
    "plus digits": "+" + "1" * MB,
    "token prefix": "ghp_" * (MB // 4),
    "short tokens": "sk_live_a " * (MB // 10),
    "bearer": "Bearer " * (MB // 7),
    "bearer dots": "Bearer " + "." * MB,
    "akia": "AKIA" * (MB // 4),
    "atext run": "!" * MB,
    "idn domain": "a@" + "é" * (MB // 2),
    "dotted digits": "123." * (MB // 4),
    "double spaces": "1  " * (MB // 3),
    "phone chain": "(415) 555-2671 " * (MB // 15),
    "lowercase bearer": "bearer " * (MB // 7),
    "unsigned jwts": "eyJa.b." * (MB // 7),
}


@pytest.mark.parametrize("name", list(HOSTILE))
def test_hostile_input_is_fast(name: str) -> None:
    start = time.monotonic()
    out = mask_text(HOSTILE[name])
    assert isinstance(out, str)
    assert time.monotonic() - start < 30


def test_valid_card_inside_huge_text() -> None:
    big = "x " * (MB // 4) + "4242 4242 4242 4242 " + "y " * (MB // 4)
    out = mask_text(big)
    assert len(out) == len(big)
    assert "**** **** **** 4242" in out
