# Spec: normalize_url(url, **options) and is_same_url(a, b, **options)
# Shared vectors match packages/js/url-normalize/test/index.test.ts.
from __future__ import annotations

from typing import Any

import pytest
from hsworks.url_normalize import is_same_url, normalize_url

VECTORS: list[tuple[str, dict[str, Any], str]] = [
    ("HTTP://Example.COM:80/a/./b/../c/?b=2&a=1#frag", {}, "http://example.com/a/c?a=1&b=2"),
    ("example.com", {}, "https://example.com"),
    ("//Example.com/x", {"default_scheme": "http"}, "http://example.com/x"),
    ("https://example.com:443/", {}, "https://example.com"),
    ("https://example.com:8443/a//b///c", {}, "https://example.com:8443/a/b/c"),
    ("https://example.com/a/", {"trailing_slash": "keep"}, "https://example.com/a/"),
    ("https://example.com", {"trailing_slash": "keep"}, "https://example.com/"),
    ("http://münchen.de/Über?q=ä", {}, "http://xn--mnchen-3ya.de/%C3%9Cber?q=%C3%A4"),
    (
        "http://a.com/%7euser/%e2%82%ac?x=%7e&y=a%20b",
        {},
        "http://a.com/~user/%E2%82%AC?x=~&y=a%20b",
    ),
    (
        "http://a.com/?utm_source=x&b=2&a=1&fbclid=z",
        {"remove_query_params": ["utm_*", "fbclid"]},
        "http://a.com?a=1&b=2",
    ),
    ("http://www.a.com/x/#top", {"strip_www": True}, "http://a.com/x"),
    ("http://www.com", {"strip_www": True}, "http://www.com"),
    ("http://user:pw@A.com", {}, "http://user:pw@a.com"),
    ("http://user:pw@A.com", {"strip_auth": True}, "http://a.com"),
    ("http://[::1]:8080/p", {}, "http://[::1]:8080/p"),
    ("http://a.com/a%zz", {}, "http://a.com/a%25zz"),
    ("http://a.com?b=2&a=&a=1&c", {}, "http://a.com?a=&a=1&b=2&c"),
    ("http://a.com?b=2&a=1", {"sort_query": False}, "http://a.com?b=2&a=1"),
    ("http://a.com/x#frag", {"strip_hash": False}, "http://a.com/x#frag"),
    ("http://a.com:80", {"force_https": True}, "https://a.com:80"),
    ("http://a.com/a/../../b", {}, "http://a.com/b"),
]

ERROR_VECTORS: list[tuple[str, dict[str, Any]]] = [
    ("ftp://a.com", {}),
    ("http://a.com:99999", {}),
    ("http://a.com/a b", {}),
    ("", {}),
    (" \t\n\r\f ", {}),
    ("http://", {}),
    ("http:///path", {}),
    ("example.com", {"default_scheme": None}),
    ("//example.com", {"default_scheme": None}),
]


@pytest.mark.parametrize(("url", "options", "expected"), VECTORS)
def test_vectors(url: str, options: dict[str, Any], expected: str) -> None:
    assert normalize_url(url, **options) == expected


@pytest.mark.parametrize(("url", "options"), ERROR_VECTORS)
def test_error_vectors(url: str, options: dict[str, Any]) -> None:
    with pytest.raises(ValueError):
        normalize_url(url, **options)


def test_readme_examples() -> None:
    assert (
        normalize_url("HTTP://Example.COM:80/a/./b/../c/?b=2&a=1#frag")
        == "http://example.com/a/c?a=1&b=2"
    )
    assert normalize_url("example.com") == "https://example.com"
    assert normalize_url("http://www.a.com/x/", strip_www=True) == "http://a.com/x"
    assert (
        normalize_url("http://a.com/?utm_source=x&b=2", remove_query_params=["utm_*"])
        == "http://a.com?b=2"
    )
    assert is_same_url("https://a.com/", "HTTPS://A.COM:443") is True


def test_edge_cases() -> None:
    assert normalize_url(" \t\r\n\fhttp://a.com/x\f\n\r\t ") == "http://a.com/x"
    assert (
        normalize_url("http://a.com\\b\\c?x=\\y#\\z", strip_hash=False)
        == "http://a.com/b/c?x=%5Cy#%5Cz"
    )
    assert normalize_url("http:\\\\a.com\\b") == "http://a.com/b"
    assert normalize_url("http://u@1:pw@A.com") == "http://u@1:pw@a.com"
    assert normalize_url("http://@a.com") == "http://a.com"
    assert normalize_url("http://a.com:") == "http://a.com"
    assert normalize_url("http://a.com:0080") == "http://a.com"
    assert normalize_url("http://a.com:0081") == "http://a.com:81"
    assert normalize_url("http://a.com:0000") == "http://a.com:0"
    assert normalize_url("http://a.com/x/%2e%2e/y") == "http://a.com/y"
    assert normalize_url("http://a.com/x/%252e%252e/y") == "http://a.com/x/%252e%252e/y"
    assert (
        normalize_url("http://a.com/🎉?q=🚀#✨", strip_hash=False)
        == "http://a.com/%F0%9F%8E%89?q=%F0%9F%9A%80#%E2%9C%A8"
    )
    assert normalize_url("http://a.com/%c3%bc") == "http://a.com/%C3%BC"
    assert normalize_url("http://m\u00fcnchen.de") == "http://xn--mnchen-3ya.de"
    assert normalize_url("http://mu\u0308nchen.de") == "http://xn--mnchen-3ya.de"
    assert normalize_url("http://Example.COM.") == "http://example.com"
    assert normalize_url("http://a.com/a//b/", collapse_slashes=False) == "http://a.com/a//b"
    assert normalize_url("http://a.com/x#", strip_hash=False) == "http://a.com/x"
    assert normalize_url("http://a.com/x?&&") == "http://a.com/x"
    assert normalize_url("http://a.com/x?utm_source=1", remove_query_params=["UTM_*"]) == (
        "http://a.com/x"
    )
    assert (
        normalize_url("http://[2001:DB8::1]:443/p", force_https=True) == "https://[2001:db8::1]/p"
    )


def test_is_same_url() -> None:
    assert is_same_url("http://www.a.com/x/", "http://a.com/x", strip_www=True) is True
    assert is_same_url("http://a.com/x", "https://a.com/x") is False
    with pytest.raises(ValueError):
        is_same_url("http://a.com", "ftp://a.com")
    with pytest.raises(TypeError):
        is_same_url(None, "http://a.com")  # type: ignore[arg-type]
