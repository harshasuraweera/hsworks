from __future__ import annotations

import time
from typing import Any

import pytest
from hsworks.url_normalize import is_same_url, normalize_url


def test_rejects_non_string_urls() -> None:
    bad_inputs: list[Any] = [None, 123, True, b"https://a.com", {}, [], object()]
    for bad in bad_inputs:
        with pytest.raises(TypeError):
            normalize_url(bad)
        with pytest.raises(TypeError):
            is_same_url(bad, "https://a.com")
        with pytest.raises(TypeError):
            is_same_url("https://a.com", bad)


def test_rejects_invalid_option_types() -> None:
    bad_options: list[tuple[str, Any]] = [
        ("default_scheme", 123),
        ("default_scheme", True),
        ("force_https", None),
        ("force_https", 1),
        ("force_https", "true"),
        ("strip_www", None),
        ("strip_www", 0),
        ("strip_auth", None),
        ("strip_auth", 1),
        ("strip_hash", None),
        ("strip_hash", 0),
        ("sort_query", None),
        ("sort_query", 1),
        ("collapse_slashes", None),
        ("collapse_slashes", 1),
        ("trailing_slash", None),
        ("trailing_slash", True),
        ("remove_query_params", None),
        ("remove_query_params", "utm_*"),
        ("remove_query_params", b"utm_*"),
        ("remove_query_params", ["utm_*", 42]),
    ]
    for key, val in bad_options:
        with pytest.raises(TypeError):
            normalize_url("https://a.com", **{key: val})


def test_rejects_invalid_option_values() -> None:
    for bad in ("ftp", "HTTP", ""):
        with pytest.raises(ValueError):
            normalize_url("https://a.com", default_scheme=bad)
    for bad in ("add", "KEEP", ""):
        with pytest.raises(ValueError):
            normalize_url("https://a.com", trailing_slash=bad)


def test_rejects_control_chars_whitespace_and_surrogates() -> None:
    bad_urls = [
        "http://a.com/\u0000",
        "http://a.com/\u001f",
        "http://a.com/\u007f",
        "http://a.com/\v",
        "\vhttp://a.com",
        "http://a.com\v",
        "http://a.com/a\tb",
        "http://a.com/a\nb",
        "http://a.com/a\rb",
        "http://a.com/a\fb",
        "http://a.com/\ud800",
        "http://a.com/\udc00",
        "http://a.com/\ud800a",
        "http://a.com/\udc00\ud800",
        "http://\ud800.com",
    ]
    for url in bad_urls:
        with pytest.raises(ValueError):
            normalize_url(url)

    # U+00A0 is not trimmed; the input is scheme-less, so it joins a Punycode-encoded host label.
    assert normalize_url("\u00a0http://a.com") == "https://xn--http-uea/a.com"
    assert normalize_url("http://a.com/\u00a0") == "http://a.com/%C2%A0"


def test_validates_schemes_ports_hosts_and_ipv6() -> None:
    invalid_urls = [
        "a+b.c-d://example.com",
        "javascript://example.com",
        "httpss://example.com",
        "http://.",
        "http://..",
        "http://a..b.com",
        "http://.a.com",
        "http://a.com..",
        "http://-a.com",
        "http://a-.com",
        "http://-münchen.de",
        "http://münchen-.de",
        "http://mün!chen.de",
        "http://a%20b.com",
        "http://a!b.com",
        f"http://{'a' * 64}.com",
        f"http://{'a' * 63}.{'b' * 63}.{'c' * 63}.{'d' * 62}",
        f"http://{'ü' * 60}.com",
        "http://[",
        "http://[]",
        "http://[::1",
        "http://[::1]extra",
        "http://[::g]",
        "http://[2001:db8::1%25eth0]",
        "http://[::1]:abc",
        "http://[::1]:65536",
        "http://a.com:abc",
        "http://a.com:65536",
        "http://a.com:99999999999999999999",
        "http://a.com:80:90",
    ]
    for url in invalid_urls:
        with pytest.raises(ValueError):
            normalize_url(url)

    # Starts with a digit so it is not a scheme: scheme-less host '1http' with an empty port.
    assert normalize_url("1http://a.com") == "https://1http/a.com"

    label63 = "a" * 63
    assert normalize_url(f"http://{label63}.com") == f"http://{label63}.com"

    host253 = f"{'a' * 63}.{'b' * 63}.{'c' * 63}.{'d' * 61}"
    assert len(host253) == 253
    assert normalize_url(f"http://{host253}") == f"http://{host253}"
    assert normalize_url(f"http://{host253}.") == f"http://{host253}"

    assert normalize_url("http://a.com:65535") == "http://a.com:65535"
    assert normalize_url("http://a.com:000000000080") == "http://a.com"
    assert normalize_url("http://a.com:000000000081") == "http://a.com:81"
    assert normalize_url("http://_dmarc.Example.COM") == "http://_dmarc.example.com"
    assert normalize_url("http://192.168.001.001") == "http://192.168.001.001"
    assert normalize_url("http://[::FFFF:192.0.2.1]:0080") == "http://[::ffff:192.0.2.1]"
    assert normalize_url("localhost:3000/test") == "https://localhost:3000/test"
    assert normalize_url("https://a.com", default_scheme=None) == "https://a.com"
    assert normalize_url("http://a.com", default_scheme=None, force_https=True) == "https://a.com"


def test_punycode_matches_stdlib_and_handles_edge_cases() -> None:
    labels = ["bücher", "münchen", "日本語", "🎉", "a-🎉b", "straße", "mañana", "a_b_ü"]
    for label in labels:
        expected = f"http://xn--{label.encode('punycode').decode('ascii')}"
        assert normalize_url(f"http://{label}") == expected

    assert normalize_url("http://K.com") == "http://k.com"
    assert normalize_url("http://WWW.www.a.com", strip_www=True) == "http://www.a.com"
    assert normalize_url("http://www.a.com.", strip_www=True) == "http://a.com"


def test_percent_dots_query_and_fragment_parity() -> None:
    assert normalize_url("http://a.com/a%%41%2%") == "http://a.com/a%25A%252%25"
    assert (
        normalize_url("http://a.com/a%2f%3A?q=1+2?3#f?g#h\\i", strip_hash=False)
        == "http://a.com/a%2F%3A?q=1+2?3#f?g%23h%5Ci"
    )
    assert normalize_url("http://a.com/a/./b/../") == "http://a.com/a"
    assert normalize_url("http://a.com/a/./b/../", trailing_slash="keep") == "http://a.com/a/"
    assert normalize_url("http://a.com/a/..", trailing_slash="keep") == "http://a.com/"
    assert normalize_url("http://a.com/..") == "http://a.com"
    assert (
        normalize_url("http://a.com/a//..", collapse_slashes=False, trailing_slash="keep")
        == "http://a.com/a/"
    )
    assert (
        normalize_url("http://a.com/a//b/..", collapse_slashes=False, trailing_slash="keep")
        == "http://a.com/a//"
    )
    assert (
        normalize_url("http://a.com/a//", collapse_slashes=False, trailing_slash="remove")
        == "http://a.com/a/"
    )
    assert (
        normalize_url("http://a.com/?__proto__=1&constructor=2&prototype=3&a=1=2")
        == "http://a.com?__proto__=1&a=1=2&constructor=2&prototype=3"
    )
    assert (
        normalize_url(
            "http://a.com/?__proto__=1&constructor=2&b=3",
            remove_query_params=["__proto__", "constructor"],
        )
        == "http://a.com?b=3"
    )
    assert (
        normalize_url("http://a.com/?utm%5Fsource=1&keep=2", remove_query_params=["utm_*"])
        == "http://a.com?keep=2"
    )
    assert normalize_url("http://a.com/?a=1&b=2", remove_query_params=["*"]) == "http://a.com"
    assert normalize_url("http://a.com/?=1&a=2", remove_query_params=[""]) == "http://a.com?a=2"
    assert normalize_url("http://a.com?a=2&a=1") == "http://a.com?a=2&a=1"


def test_linear_time_on_hostile_inputs() -> None:
    start = time.monotonic()

    long_path = "http://example.com/" + ("a/" * 50_000) + "b"
    assert len(normalize_url(long_path)) > 100_000

    long_dots = "http://example.com/" + ("a/../" * 25_000) + "end"
    assert normalize_url(long_dots) == "http://example.com/end"

    long_slashes = "http://example.com/" + ("/" * 100_000) + "x"
    assert normalize_url(long_slashes) == "http://example.com/x"

    long_query = "http://example.com/?" + "&".join(f"k{10_000 - i}={i}" for i in range(10_000))
    norm_query = normalize_url(long_query)
    assert norm_query.startswith("http://example.com?k1=9999&")

    long_percents = "http://example.com/" + ("%20" * 40_000)
    assert len(normalize_url(long_percents)) == 120_019

    with pytest.raises(ValueError):
        normalize_url("http://" + ("a" * 100_000) + ".com")

    elapsed = time.monotonic() - start
    assert elapsed < 2.0
