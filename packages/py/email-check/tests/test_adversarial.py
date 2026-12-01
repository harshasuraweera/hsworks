# Adversarial and cross-language parity tests for email_check.
# Parity vectors are mirrored in packages/js/email-check/test/adversarial.test.ts.
from __future__ import annotations

import time
from typing import Any

import pytest
from hsworks.email_check import check_email, is_email, normalize_email

_D189 = f"{'b' * 63}.{'c' * 63}.{'d' * 57}.com"
_D190 = f"{'b' * 63}.{'c' * 63}.{'d' * 58}.com"
_D253 = f"{'a' * 63}.{'b' * 63}.{'c' * 63}.{'d' * 57}.com"
_D254 = f"{'a' * 63}.{'b' * 63}.{'c' * 63}.{'d' * 58}.com"
_IDN_EXPAND_OVER_253 = f"{('ü' * 15 + '.') * 14}com"

PARITY_VECTORS: list[tuple[str, dict[str, Any], bool, str | None, str | None]] = [
    # Rule precedence & basic structural failures
    ("", {}, False, "empty", None),
    ("   ", {}, False, "no-at", None),
    ("@", {}, False, "local-empty", None),
    ("@example.com", {}, False, "local-empty", None),
    ("user@", {}, False, "domain-empty", None),
    ("a@b@c.com", {}, False, "multiple-at", None),
    ("@@", {}, False, "multiple-at", None),
    ("\x00", {}, False, "no-at", None),
    ("\x00@example.com", {}, False, "local-invalid", None),
    ("user@\x00.com", {}, False, "domain-invalid", None),
    ("user\t@example.com", {}, False, "local-invalid", None),
    ("user\n@example.com", {}, False, "local-invalid", None),
    ("user\x7f@example.com", {}, False, "local-invalid", None),
    ("user@example.com ", {}, False, "domain-invalid", None),
    # Local dot-atom & special ASCII characters
    (".@example.com", {}, False, "local-invalid", None),
    ("..@example.com", {}, False, "local-invalid", None),
    ("a.b.c@example.com", {}, True, None, "a.b.c@example.com"),
    (
        "!#$%&'*+/=?^_`{|}~-@example.com",
        {},
        True,
        None,
        "!#$%&'*+/=?^_`{|}~-@example.com",
    ),
    ("a(b)@example.com", {}, False, "local-invalid", None),
    ("a,b@example.com", {}, False, "local-invalid", None),
    ("a:b@example.com", {}, False, "local-invalid", None),
    ("a;b@example.com", {}, False, "local-invalid", None),
    ("a<b@example.com", {}, False, "local-invalid", None),
    ("a>b@example.com", {}, False, "local-invalid", None),
    ("a[b@example.com", {}, False, "local-invalid", None),
    ("a\\b@example.com", {}, False, "local-invalid", None),
    ("a]b@example.com", {}, False, "local-invalid", None),
    # Rule 5 checked after Rule 4 (invalid chars beat local-too-long)
    ("a " * 40 + "@example.com", {}, False, "local-invalid", None),
    ("\ud800" * 70 + "@example.com", {}, False, "local-invalid", None),
    (
        "\ud800" * 70 + "@example.com",
        {"allow_unicode_local": True},
        False,
        "local-invalid",
        None,
    ),
    # Unicode local rules & exclusions
    ("😀@example.com", {}, False, "local-invalid", None),
    ("😀@example.com", {"allow_unicode_local": True}, True, None, "😀@example.com"),
    (
        "😀" * 16 + "@example.com",
        {"allow_unicode_local": True},
        True,
        None,
        "😀" * 16 + "@example.com",
    ),
    ("😀" * 17 + "@example.com", {"allow_unicode_local": True}, False, "local-too-long", None),
    (
        "ü" * 32 + "@example.com",
        {"allow_unicode_local": True},
        True,
        None,
        "ü" * 32 + "@example.com",
    ),
    ("ü" * 33 + "@example.com", {"allow_unicode_local": True}, False, "local-too-long", None),
    ("a\u0080b@example.com", {"allow_unicode_local": True}, False, "local-invalid", None),
    ("a\u009fb@example.com", {"allow_unicode_local": True}, False, "local-invalid", None),
    ("a\u00a0b@example.com", {"allow_unicode_local": True}, False, "local-invalid", None),
    ("a\u1680b@example.com", {"allow_unicode_local": True}, False, "local-invalid", None),
    ("a\u2000b@example.com", {"allow_unicode_local": True}, False, "local-invalid", None),
    ("a\u200bb@example.com", {"allow_unicode_local": True}, False, "local-invalid", None),
    ("a\u200fb@example.com", {"allow_unicode_local": True}, False, "local-invalid", None),
    ("a\u2028b@example.com", {"allow_unicode_local": True}, False, "local-invalid", None),
    ("a\u202fb@example.com", {"allow_unicode_local": True}, False, "local-invalid", None),
    ("a\u205fb@example.com", {"allow_unicode_local": True}, False, "local-invalid", None),
    ("a\u206fb@example.com", {"allow_unicode_local": True}, False, "local-invalid", None),
    ("a\u3000b@example.com", {"allow_unicode_local": True}, False, "local-invalid", None),
    ("a\ufeffb@example.com", {"allow_unicode_local": True}, False, "local-invalid", None),
    ("a\ufffeb@example.com", {"allow_unicode_local": True}, False, "local-invalid", None),
    ("a\uffffb@example.com", {"allow_unicode_local": True}, False, "local-invalid", None),
    ("a\ud800b@example.com", {"allow_unicode_local": True}, False, "local-invalid", None),
    ("a\udfffb@example.com", {"allow_unicode_local": True}, False, "local-invalid", None),
    ("¡ß\u0301@example.com", {"allow_unicode_local": True}, True, None, "¡ß\u0301@example.com"),
    # IP literals
    ("user@[0.0.0.0]", {"allow_ip_literal": True}, True, None, "user@[0.0.0.0]"),
    ("user@[255.255.255.255]", {"allow_ip_literal": True}, True, None, "user@[255.255.255.255]"),
    ("user@[192.168.0.01]", {"allow_ip_literal": True}, False, "domain-invalid", None),
    ("user@[00.0.0.0]", {"allow_ip_literal": True}, False, "domain-invalid", None),
    ("user@[1.2.3]", {"allow_ip_literal": True}, False, "domain-invalid", None),
    ("user@[1.2.3.4.5]", {"allow_ip_literal": True}, False, "domain-invalid", None),
    ("user@[1.2.3.4]x", {"allow_ip_literal": True}, False, "domain-invalid", None),
    ("user@[1.2.3.4", {"allow_ip_literal": True}, False, "domain-invalid", None),
    ("user@[1.2.3.4", {"allow_ip_literal": False}, False, "ip-literal-not-allowed", None),
    ("user@[IPv6:2001:db8::1]", {"allow_ip_literal": True}, False, "domain-invalid", None),
    ("user@[::1]", {"allow_ip_literal": True}, False, "domain-invalid", None),
    ("user@[١.٢.٣.٤]", {"allow_ip_literal": True}, False, "domain-invalid", None),
    ("user@192.168.0.1", {"allow_ip_literal": True}, False, "domain-invalid", None),
    ("user@192.168.0.1", {"require_tld": False}, True, None, "user@192.168.0.1"),
    # Domain label & length boundaries
    (f"a@{'a' * 63}.com", {}, True, None, f"a@{'a' * 63}.com"),
    (f"a@{'a' * 64}.com", {}, False, "domain-invalid", None),
    (f"{'a' * 64}@{_D189}", {}, True, None, f"{'a' * 64}@{_D189}"),
    (f"{'a' * 64}@{_D190}", {}, False, "too-long", None),
    (f"a@{_D253}", {}, False, "too-long", None),
    (f"a@{_D254}", {}, False, "domain-too-long", None),
    ("a@.example.com", {}, False, "domain-invalid", None),
    ("a@example..com", {}, False, "domain-invalid", None),
    ("a@example-.com", {}, False, "domain-invalid", None),
    ("a@sub_domain.example.com", {}, False, "domain-invalid", None),
    ("a@localhost", {"require_tld": True}, False, "domain-no-tld", None),
    ("a@LOCALHOST", {"require_tld": False}, True, None, "a@localhost"),
    # IDN / Punycode edge cases
    ("a@XN--BCHER-KVA.DE", {}, True, None, "a@xn--bcher-kva.de"),
    ("a@xn--.de", {}, False, "domain-invalid", None),
    ("a@xn---.de", {}, False, "domain-invalid", None),
    ("a@xn--a.de", {}, True, None, "a@xn--a.de"),
    ("a@-bücher.de", {}, False, "domain-invalid", None),
    ("a@bücher-.de", {}, False, "domain-invalid", None),
    ("a@bücher!.de", {}, False, "domain-invalid", None),
    ("a@bücher_1.de", {}, False, "domain-invalid", None),
    ("a@bücher test.de", {}, False, "domain-invalid", None),
    ("a@BÜCHER.DE", {}, True, None, "a@xn--bcher-kva.de"),
    ("a@e\u0301.de", {}, True, None, "a@xn--9ca.de"),
    ("a@ß.de", {}, True, None, "a@xn--zca.de"),
    ("a@K.com", {}, True, None, "a@k.com"),
    ("a@😀.com", {}, True, None, "a@xn--e28h.com"),
    ("a@日本語.jp", {}, True, None, "a@xn--wgv71a119e.jp"),
    ("a@🎉.example", {}, True, None, "a@xn--dk8h.example"),
    ("a@a-🎉b.example", {}, True, None, "a@xn--a-b-of13b.example"),
    ("a@straße.de", {}, True, None, "a@xn--strae-oqa.de"),
    ("a@bücher", {}, False, "domain-no-tld", None),
    ("a@bücher", {"require_tld": False}, True, None, "a@xn--bcher-kva"),
    ("a@\ud800.com", {}, False, "domain-invalid", None),
    (f"a@{'ü' * 60}.com", {}, False, "domain-invalid", None),
    (f"a@{_IDN_EXPAND_OVER_253}", {}, False, "domain-too-long", None),
    (f"a@{'ü' * 254}", {}, False, "domain-too-long", None),
    # lowercase_local & strip_plus_tag edge cases
    ("+tag@example.com", {"strip_plus_tag": True}, False, "local-empty", None),
    ("+tag@example.com", {"strip_plus_tag": False}, True, None, "+tag@example.com"),
    ("a+b+c@example.com", {"strip_plus_tag": True}, True, None, "a@example.com"),
    (
        "Üser+Tag@Example.COM",
        {"allow_unicode_local": True, "lowercase_local": True, "strip_plus_tag": True},
        True,
        None,
        "Üser@example.com",
    ),
    ("a+..b@example.com", {"strip_plus_tag": True}, False, "local-invalid", None),
    ("a" * 65 + "+b@example.com", {"strip_plus_tag": True}, False, "local-too-long", None),
    (f"a+b@{_D253}", {"strip_plus_tag": True}, False, "too-long", None),
]


@pytest.mark.parametrize(("value", "options", "valid", "reason", "normalized"), PARITY_VECTORS)
def test_parity_vectors(
    value: str,
    options: dict[str, Any],
    valid: bool,
    reason: str | None,
    normalized: str | None,
) -> None:
    res = check_email(value, **options)
    assert res.valid is valid
    assert res.reason == reason
    assert is_email(value, **options) is valid

    if valid:
        assert res.normalized == normalized
        assert normalize_email(value, **options) == normalized
    else:
        assert res.local is None
        assert res.domain is None
        assert res.normalized is None
        with pytest.raises(ValueError):
            normalize_email(value, **options)


def test_hostile_100k_linear_time() -> None:
    start = time.monotonic()
    assert check_email("a" * 100_000 + "@example.com").reason == "local-too-long"
    assert check_email("a." * 50_000 + "@example.com").reason == "local-invalid"
    assert check_email("a@" + "b" * 100_000 + ".com").reason == "domain-too-long"
    assert check_email("a@" + "ü" * 100_000 + ".com").reason == "domain-too-long"
    assert check_email("a" * 100_000).reason == "no-at"
    assert check_email("a@" * 50_000).reason == "multiple-at"
    elapsed = time.monotonic() - start
    assert elapsed < 30.0
