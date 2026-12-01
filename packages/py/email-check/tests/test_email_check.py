# Shared spec test vectors and README examples.
# Mirrored in packages/js/email-check/test/index.test.ts.
from __future__ import annotations

from dataclasses import FrozenInstanceError
from typing import Any

import pytest
from hsworks.email_check import EmailCheck, check_email, is_email, normalize_email

VECTORS: list[tuple[str, dict[str, Any], bool, str | None, str | None, str | None, str | None]] = [
    ("user@example.com", {}, True, None, "user", "example.com", "user@example.com"),
    (
        "User.Name+tag@Example.COM",
        {},
        True,
        None,
        "User.Name+tag",
        "example.com",
        "User.Name+tag@example.com",
    ),
    (
        "User.Name+tag@Example.COM",
        {"lowercase_local": True, "strip_plus_tag": True},
        True,
        None,
        "user.name",
        "example.com",
        "user.name@example.com",
    ),
    ("a..b@example.com", {}, False, "local-invalid", None, None, None),
    (".a@example.com", {}, False, "local-invalid", None, None, None),
    ("a.@example.com", {}, False, "local-invalid", None, None, None),
    ('"quoted"@example.com', {}, False, "local-invalid", None, None, None),
    ("a@b@c.com", {}, False, "multiple-at", None, None, None),
    ("plainaddress", {}, False, "no-at", None, None, None),
    ("user@localhost", {}, False, "domain-no-tld", None, None, None),
    (
        "user@localhost",
        {"require_tld": False},
        True,
        None,
        "user",
        "localhost",
        "user@localhost",
    ),
    ("user@example.c0m", {}, True, None, "user", "example.c0m", "user@example.c0m"),
    ("user@example.123", {}, False, "domain-invalid", None, None, None),
    ("user@-example.com", {}, False, "domain-invalid", None, None, None),
    ("user@example.com.", {}, False, "domain-invalid", None, None, None),
    ("user@[192.168.0.1]", {}, False, "ip-literal-not-allowed", None, None, None),
    (
        "user@[192.168.0.1]",
        {"allow_ip_literal": True},
        True,
        None,
        "user",
        "[192.168.0.1]",
        "user@[192.168.0.1]",
    ),
    ("user@[192.168.0.256]", {"allow_ip_literal": True}, False, "domain-invalid", None, None, None),
    ("Jo@Bücher.de", {}, True, None, "Jo", "xn--bcher-kva.de", "Jo@xn--bcher-kva.de"),
    ("x@münchen.de", {}, True, None, "x", "xn--mnchen-3ya.de", "x@xn--mnchen-3ya.de"),
    ("ü@example.com", {}, False, "local-invalid", None, None, None),
    (
        "ü@example.com",
        {"allow_unicode_local": True},
        True,
        None,
        "ü",
        "example.com",
        "ü@example.com",
    ),
    ("a" * 65 + "@example.com", {}, False, "local-too-long", None, None, None),
    (
        "a" * 64 + "@example.com",
        {},
        True,
        None,
        "a" * 64,
        "example.com",
        "a" * 64 + "@example.com",
    ),
    (" user@example.com", {}, False, "local-invalid", None, None, None),
]


@pytest.mark.parametrize(
    ("value", "options", "valid", "reason", "local", "domain", "normalized"),
    VECTORS,
)
def test_vectors(
    value: str,
    options: dict[str, Any],
    valid: bool,
    reason: str | None,
    local: str | None,
    domain: str | None,
    normalized: str | None,
) -> None:
    res = check_email(value, **options)
    assert res == EmailCheck(
        valid=valid, reason=reason, local=local, domain=domain, normalized=normalized
    )
    assert is_email(value, **options) is valid

    if valid:
        assert normalize_email(value, **options) == normalized
    else:
        assert reason is not None
        with pytest.raises(ValueError, match=reason):
            normalize_email(value, **options)


def test_readme_examples() -> None:
    assert is_email("user@example.com") is True
    assert is_email("user@localhost") is False
    assert is_email("user@localhost", require_tld=False) is True
    assert is_email("user@[192.168.0.1]", allow_ip_literal=True) is True
    assert check_email("a..b@example.com") == EmailCheck(
        valid=False, reason="local-invalid", local=None, domain=None, normalized=None
    )
    assert check_email("Jo@Bücher.de").normalized == "Jo@xn--bcher-kva.de"
    assert (
        normalize_email("User+news@Example.COM", lowercase_local=True, strip_plus_tag=True)
        == "user@example.com"
    )


def test_email_check_is_frozen() -> None:
    res = check_email("user@example.com")
    with pytest.raises(FrozenInstanceError):
        res.valid = False  # type: ignore[misc]


@pytest.mark.parametrize(
    ("value", "options"),
    [
        (None, {}),
        (123, {}),
        (b"user@example.com", {}),
        ("user@example.com", {"allow_unicode_local": None}),
        ("user@example.com", {"require_tld": 1}),
        ("user@example.com", {"allow_ip_literal": "yes"}),
        ("user@example.com", {"lowercase_local": 0}),
        ("user@example.com", {"strip_plus_tag": []}),
    ],
)
def test_invalid_types(value: Any, options: dict[str, Any]) -> None:
    with pytest.raises(TypeError):
        check_email(value, **options)
    with pytest.raises(TypeError):
        is_email(value, **options)
    with pytest.raises(TypeError):
        normalize_email(value, **options)
