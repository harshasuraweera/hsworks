# Adversarial tests for semver_compare. Parity vectors mirror
# packages/js/semver-compare/test/adversarial.test.ts and must stay identical.
from __future__ import annotations

import dataclasses
import time
from typing import Any

import pytest
from hsworks.semver_compare import (
    Version,
    compare,
    eq,
    gt,
    gte,
    increment,
    is_valid,
    lt,
    lte,
    parse,
    rsort,
    sort,
)

# (input, [major, minor, patch, prerelease, build, version] or None, increment major, minor,
# patch, prerelease). Numbers above 2**53 - 1 are written as "big:<digits>". Errors are
# normalised to "ERR_TYPE" (TypeError) or "ERR_VALUE" (ValueError).
VECTORS: list[tuple[str, Any, Any, Any, Any, Any]] = [
    (
        "v1.2.3-beta.1+build.5",
        [1, 2, 3, ["beta", 1], ["build", "5"], "1.2.3-beta.1+build.5"],
        "2.0.0",
        "1.3.0",
        "1.2.3",
        "1.2.3-beta.2",
    ),
    ("1.2", None, "ERR_VALUE", "ERR_VALUE", "ERR_VALUE", "ERR_VALUE"),
    ("01.0.0", None, "ERR_VALUE", "ERR_VALUE", "ERR_VALUE", "ERR_VALUE"),
    ("1.0.0", [1, 0, 0, [], [], "1.0.0"], "2.0.0", "1.1.0", "1.0.1", "1.0.1-0"),
    ("1.0.0-0", [1, 0, 0, [0], [], "1.0.0-0"], "1.0.0", "1.0.0", "1.0.0", "1.0.0-1"),
    ("1.0.0-00", None, "ERR_VALUE", "ERR_VALUE", "ERR_VALUE", "ERR_VALUE"),
    ("1.0.0-01", None, "ERR_VALUE", "ERR_VALUE", "ERR_VALUE", "ERR_VALUE"),
    ("1.0.0-0a", [1, 0, 0, ["0a"], [], "1.0.0-0a"], "1.0.0", "1.0.0", "1.0.0", "1.0.0-0a.0"),
    ("1.0.0-a-", [1, 0, 0, ["a-"], [], "1.0.0-a-"], "1.0.0", "1.0.0", "1.0.0", "1.0.0-a-.0"),
    ("1.0.0--", [1, 0, 0, ["-"], [], "1.0.0--"], "1.0.0", "1.0.0", "1.0.0", "1.0.0--.0"),
    ("1.0.0-", None, "ERR_VALUE", "ERR_VALUE", "ERR_VALUE", "ERR_VALUE"),
    ("1.0.0-.", None, "ERR_VALUE", "ERR_VALUE", "ERR_VALUE", "ERR_VALUE"),
    ("1.0.0-a.", None, "ERR_VALUE", "ERR_VALUE", "ERR_VALUE", "ERR_VALUE"),
    ("1.0.0-.a", None, "ERR_VALUE", "ERR_VALUE", "ERR_VALUE", "ERR_VALUE"),
    ("1.0.0+", None, "ERR_VALUE", "ERR_VALUE", "ERR_VALUE", "ERR_VALUE"),
    ("1.0.0+.", None, "ERR_VALUE", "ERR_VALUE", "ERR_VALUE", "ERR_VALUE"),
    ("1.0.0+001", [1, 0, 0, [], ["001"], "1.0.0+001"], "2.0.0", "1.1.0", "1.0.1", "1.0.1-0"),
    ("1.0.0+a..b", None, "ERR_VALUE", "ERR_VALUE", "ERR_VALUE", "ERR_VALUE"),
    ("1.0.0-a+b+c", None, "ERR_VALUE", "ERR_VALUE", "ERR_VALUE", "ERR_VALUE"),
    ("1.0.0 -a", None, "ERR_VALUE", "ERR_VALUE", "ERR_VALUE", "ERR_VALUE"),
    ("V1.0.0", None, "ERR_VALUE", "ERR_VALUE", "ERR_VALUE", "ERR_VALUE"),
    ("vv1.0.0", None, "ERR_VALUE", "ERR_VALUE", "ERR_VALUE", "ERR_VALUE"),
    ("v 1.0.0", None, "ERR_VALUE", "ERR_VALUE", "ERR_VALUE", "ERR_VALUE"),
    (" v1.0.0", [1, 0, 0, [], [], "1.0.0"], "2.0.0", "1.1.0", "1.0.1", "1.0.1-0"),
    (" 1.0.0 ", [1, 0, 0, [], [], "1.0.0"], "2.0.0", "1.1.0", "1.0.1", "1.0.1-0"),
    ("\t1.0.0\n", [1, 0, 0, [], [], "1.0.0"], "2.0.0", "1.1.0", "1.0.1", "1.0.1-0"),
    ("\xa01.0.0", None, "ERR_VALUE", "ERR_VALUE", "ERR_VALUE", "ERR_VALUE"),
    ("1.0.0\xa0", None, "ERR_VALUE", "ERR_VALUE", "ERR_VALUE", "ERR_VALUE"),
    ("1.0.0\n\n", [1, 0, 0, [], [], "1.0.0"], "2.0.0", "1.1.0", "1.0.1", "1.0.1-0"),
    ("1.0.0\x00", None, "ERR_VALUE", "ERR_VALUE", "ERR_VALUE", "ERR_VALUE"),
    ("1.0.0١", None, "ERR_VALUE", "ERR_VALUE", "ERR_VALUE", "ERR_VALUE"),
    ("١.0.0", None, "ERR_VALUE", "ERR_VALUE", "ERR_VALUE", "ERR_VALUE"),
    ("1.0.0-é", None, "ERR_VALUE", "ERR_VALUE", "ERR_VALUE", "ERR_VALUE"),
    ("1.0.0+é", None, "ERR_VALUE", "ERR_VALUE", "ERR_VALUE", "ERR_VALUE"),
    ("1.0.0-😀", None, "ERR_VALUE", "ERR_VALUE", "ERR_VALUE", "ERR_VALUE"),
    ("1.0.0-ａ", None, "ERR_VALUE", "ERR_VALUE", "ERR_VALUE", "ERR_VALUE"),
    ("=1.0.0", None, "ERR_VALUE", "ERR_VALUE", "ERR_VALUE", "ERR_VALUE"),
    ("^1.0.0", None, "ERR_VALUE", "ERR_VALUE", "ERR_VALUE", "ERR_VALUE"),
    ("1.0.0.0", None, "ERR_VALUE", "ERR_VALUE", "ERR_VALUE", "ERR_VALUE"),
    ("1", None, "ERR_VALUE", "ERR_VALUE", "ERR_VALUE", "ERR_VALUE"),
    ("1.x", None, "ERR_VALUE", "ERR_VALUE", "ERR_VALUE", "ERR_VALUE"),
    (
        "1.0.0-alpha.1.2.3.4",
        [1, 0, 0, ["alpha", 1, 2, 3, 4], [], "1.0.0-alpha.1.2.3.4"],
        "1.0.0",
        "1.0.0",
        "1.0.0",
        "1.0.0-alpha.1.2.3.5",
    ),
    ("0.0.0", [0, 0, 0, [], [], "0.0.0"], "1.0.0", "0.1.0", "0.0.1", "0.0.1-0"),
    ("0.0.1", [0, 0, 1, [], [], "0.0.1"], "1.0.0", "0.1.0", "0.0.2", "0.0.2-0"),
    (
        "99999999999999999999.0.0",
        ["big:99999999999999999999", 0, 0, [], [], "99999999999999999999.0.0"],
        "100000000000000000000.0.0",
        "99999999999999999999.1.0",
        "99999999999999999999.0.1",
        "99999999999999999999.0.1-0",
    ),
    (
        "9007199254740991.0.0",
        [9007199254740991, 0, 0, [], [], "9007199254740991.0.0"],
        "9007199254740992.0.0",
        "9007199254740991.1.0",
        "9007199254740991.0.1",
        "9007199254740991.0.1-0",
    ),
    (
        "9007199254740992.0.0",
        ["big:9007199254740992", 0, 0, [], [], "9007199254740992.0.0"],
        "9007199254740993.0.0",
        "9007199254740992.1.0",
        "9007199254740992.0.1",
        "9007199254740992.0.1-0",
    ),
    (
        "1.0.0-9007199254740993",
        [1, 0, 0, ["big:9007199254740993"], [], "1.0.0-9007199254740993"],
        "1.0.0",
        "1.0.0",
        "1.0.0",
        "1.0.0-9007199254740994",
    ),
    (
        "1.0.0-9007199254740993a",
        [1, 0, 0, ["9007199254740993a"], [], "1.0.0-9007199254740993a"],
        "1.0.0",
        "1.0.0",
        "1.0.0",
        "1.0.0-9007199254740993a.0",
    ),
    (
        "1.0.0+9007199254740993",
        [1, 0, 0, [], ["9007199254740993"], "1.0.0+9007199254740993"],
        "2.0.0",
        "1.1.0",
        "1.0.1",
        "1.0.1-0",
    ),
    ("", None, "ERR_VALUE", "ERR_VALUE", "ERR_VALUE", "ERR_VALUE"),
    (" ", None, "ERR_VALUE", "ERR_VALUE", "ERR_VALUE", "ERR_VALUE"),
    ("v", None, "ERR_VALUE", "ERR_VALUE", "ERR_VALUE", "ERR_VALUE"),
    (
        "1.2.3-alpha.beta",
        [1, 2, 3, ["alpha", "beta"], [], "1.2.3-alpha.beta"],
        "2.0.0",
        "1.3.0",
        "1.2.3",
        "1.2.3-alpha.beta.0",
    ),
    ("1.2.3-rc.1", [1, 2, 3, ["rc", 1], [], "1.2.3-rc.1"], "2.0.0", "1.3.0", "1.2.3", "1.2.3-rc.2"),
    (
        "1.2.3-rc.9",
        [1, 2, 3, ["rc", 9], [], "1.2.3-rc.9"],
        "2.0.0",
        "1.3.0",
        "1.2.3",
        "1.2.3-rc.10",
    ),
    (
        "1.2.3-x.9.y",
        [1, 2, 3, ["x", 9, "y"], [], "1.2.3-x.9.y"],
        "2.0.0",
        "1.3.0",
        "1.2.3",
        "1.2.3-x.10.y",
    ),
    ("1.2.3-9", [1, 2, 3, [9], [], "1.2.3-9"], "2.0.0", "1.3.0", "1.2.3", "1.2.3-10"),
    ("2.0.0-rc.1", [2, 0, 0, ["rc", 1], [], "2.0.0-rc.1"], "2.0.0", "2.0.0", "2.0.0", "2.0.0-rc.2"),
    (
        "1.0.0-beta",
        [1, 0, 0, ["beta"], [], "1.0.0-beta"],
        "1.0.0",
        "1.0.0",
        "1.0.0",
        "1.0.0-beta.0",
    ),
    (
        "1.2.0-beta",
        [1, 2, 0, ["beta"], [], "1.2.0-beta"],
        "2.0.0",
        "1.2.0",
        "1.2.0",
        "1.2.0-beta.0",
    ),
    (
        "1.2.3-beta",
        [1, 2, 3, ["beta"], [], "1.2.3-beta"],
        "2.0.0",
        "1.3.0",
        "1.2.3",
        "1.2.3-beta.0",
    ),
    ("1.2.3+b", [1, 2, 3, [], ["b"], "1.2.3+b"], "2.0.0", "1.3.0", "1.2.4", "1.2.4-0"),
    (
        "9007199254740991.9007199254740991.9007199254740991",
        [
            9007199254740991,
            9007199254740991,
            9007199254740991,
            [],
            [],
            "9007199254740991.9007199254740991.9007199254740991",
        ],
        "9007199254740992.0.0",
        "9007199254740991.9007199254740992.0",
        "9007199254740991.9007199254740991.9007199254740992",
        "9007199254740991.9007199254740991.9007199254740992-0",
    ),
    (
        "1.1.9999999999999999999999",
        [1, 1, "big:9999999999999999999999", [], [], "1.1.9999999999999999999999"],
        "2.0.0",
        "1.2.0",
        "1.1.10000000000000000000000",
        "1.1.10000000000000000000000-0",
    ),
    (
        "1.99999999999999999999.0",
        [1, "big:99999999999999999999", 0, [], [], "1.99999999999999999999.0"],
        "2.0.0",
        "1.100000000000000000000.0",
        "1.99999999999999999999.1",
        "1.99999999999999999999.1-0",
    ),
    (
        "1.2.3-99999999999999999999",
        [1, 2, 3, ["big:99999999999999999999"], [], "1.2.3-99999999999999999999"],
        "2.0.0",
        "1.3.0",
        "1.2.3",
        "1.2.3-100000000000000000000",
    ),
    ("1.2.3-x-1", [1, 2, 3, ["x-1"], [], "1.2.3-x-1"], "2.0.0", "1.3.0", "1.2.3", "1.2.3-x-1.0"),
    ("1.2.3-0a", [1, 2, 3, ["0a"], [], "1.2.3-0a"], "2.0.0", "1.3.0", "1.2.3", "1.2.3-0a.0"),
    (
        "1.2.3-9.alpha",
        [1, 2, 3, [9, "alpha"], [], "1.2.3-9.alpha"],
        "2.0.0",
        "1.3.0",
        "1.2.3",
        "1.2.3-10.alpha",
    ),
    (
        "1.2.3-a.1.b",
        [1, 2, 3, ["a", 1, "b"], [], "1.2.3-a.1.b"],
        "2.0.0",
        "1.3.0",
        "1.2.3",
        "1.2.3-a.2.b",
    ),
]

# (a, b, compare(a, b), compare(b, a))
COMPARE_VECTORS: list[tuple[str, str, Any, Any]] = [
    ("1.0.0-alpha", "1.0.0-alpha.1", -1, 1),
    ("1.0.0-alpha.1", "1.0.0-alpha.beta", -1, 1),
    ("1.0.0-alpha.beta", "1.0.0-beta", -1, 1),
    ("1.0.0-beta", "1.0.0-beta.2", -1, 1),
    ("1.0.0-beta.2", "1.0.0-beta.11", -1, 1),
    ("1.0.0-beta.11", "1.0.0-rc.1", -1, 1),
    ("1.0.0-rc.1", "1.0.0", -1, 1),
    ("1.0.0-1", "1.0.0-a", -1, 1),
    ("1.0.0-a", "1.0.0-B", 1, -1),
    ("1.0.0-B", "1.0.0-a", -1, 1),
    ("1.0.0-a-", "1.0.0-a", 1, -1),
    ("1.0.0-a", "1.0.0-a-b", -1, 1),
    ("1.0.0-0", "1.0.0-00x", -1, 1),
    ("1.0.0-9", "1.0.0-10", -1, 1),
    ("1.0.0-9007199254740993", "1.0.0-9007199254740992", 1, -1),
    ("99999999999999999999.0.0", "99999999999999999998.0.0", 1, -1),
    ("1.0.0+a", "1.0.0+b", 0, 0),
    ("1.0.0", "v1.0.0", 0, 0),
    ("1.0.0", " 1.0.0 ", 0, 0),
    ("1.0.0-x.1", "1.0.0-x.1.0", -1, 1),
    ("1.0.0-x", "1.0.0-X", 1, -1),
    ("2.0.0", "1.9.9", 1, -1),
    ("1.10.0", "1.9.0", 1, -1),
    ("1.0.10", "1.0.9", 1, -1),
    ("0.0.0", "0.0.0-0", 1, -1),
    ("1.0.0-0", "1.0.0--", -1, 1),
    ("1.0.0-0", "1.0.0-0a", -1, 1),
    ("1.0.0-1a", "1.0.0-1b", -1, 1),
    ("1.0.0-a.b.c", "1.0.0-a.b.c", 0, 0),
    ("1.0.0-1.2.3", "1.0.0-1.2.3.0", -1, 1),
    ("1.0.0-alpha", "1.0.0", -1, 1),
    ("1.0.0", "1.0.0-alpha", 1, -1),
    ("1.0", "1.0.0", "ERR_VALUE", "ERR_VALUE"),
    ("1.0.0", "x", "ERR_VALUE", "ERR_VALUE"),
    ("0.0.0", "0.0.0", 0, 0),
    ("1.0.0-9007199254740993", "1.0.0-9007199254740993a", -1, 1),
    ("1.0.0-9007199254740992", "1.0.0-9007199254740993", -1, 1),
    ("9007199254740992.0.0", "9007199254740991.0.0", 1, -1),
    ("1.0.0-A", "1.0.0-a", -1, 1),
    ("1.0.0-a1", "1.0.0-a10", -1, 1),
    ("1.0.0-a1", "1.0.0-a2", -1, 1),
]

VALID = [
    "0.0.4", "1.2.3", "10.20.30", "1.1.2-prerelease+meta", "1.1.2+meta", "1.1.2+meta-valid",
    "1.0.0-alpha", "1.0.0-beta", "1.0.0-alpha.beta", "1.0.0-alpha.beta.1", "1.0.0-alpha.1",
    "1.0.0-alpha0.valid", "1.0.0-alpha.0valid",
    "1.0.0-alpha-a.b-c-somethinglong+build.1-aef.1-its-okay", "1.0.0-rc.1+build.1",
    "2.0.0-rc.1+build.123", "1.2.3-beta", "10.2.3-DEV-SNAPSHOT", "1.2.3-SNAPSHOT-123", "1.0.0",
    "2.0.0", "1.1.7", "2.0.0+build.1848", "2.0.1-alpha.1227", "1.0.0-alpha+beta",
    "1.2.3----RC-SNAPSHOT.12.9.1--.12+788", "1.2.3----R-S.12.9.1--.12+meta",
    "1.2.3----RC-SNAPSHOT.12.9.1--.12", "1.0.0+0.build.1-rc.10000aaa-kk-0.1",
    "99999999999999999999999.999999999999999999.99999999999999999", "1.0.0-0A.is.legal",
]  # fmt: skip
INVALID = [
    "1", "1.2", "1.2.3-0123", "1.2.3-0123.0123", "1.1.2+.123", "+invalid", "-invalid",
    "-invalid+invalid", "-invalid.01", "alpha", "alpha.beta", "alpha.beta.1", "alpha.1",
    "alpha+beta", "alpha_beta", "alpha.", "alpha..", "beta", "1.0.0-alpha_beta", "-alpha.",
    "1.0.0-alpha..", "1.0.0-alpha..1", "1.0.0-alpha...1", "1.0.0-alpha....1",
    "1.0.0-alpha.....1", "1.0.0-alpha......1", "1.0.0-alpha.......1", "01.1.1", "1.01.1",
    "1.1.01", "1.2.3.DEV", "1.2-SNAPSHOT", "1.2.31.2.3----RC-SNAPSHOT.12.09.1--..12+788",
    "1.2-RC-SNAPSHOT", "-1.0.3-gamma+b7718", "+justmeta", "9.8.7+meta+meta",
    "9.8.7-whatever+meta+meta",
    "99999999999999999999999.999999999999999999.99999999999999999----RC-SNAPSHOT.12.09.1"
    "--------------------------------..12",
]  # fmt: skip


def big(n: Any) -> Any:
    return f"big:{n}" if isinstance(n, int) and n > 2**53 - 1 else n


def attempt(fn: Any) -> Any:
    try:
        return fn()
    except TypeError:
        return "ERR_TYPE"
    except ValueError:
        return "ERR_VALUE"


def test_readme_examples() -> None:
    v = parse("v1.2.3-beta.1+build.5")
    assert v == Version(
        major=1,
        minor=2,
        patch=3,
        prerelease=("beta", 1),
        build=("build", "5"),
        version="1.2.3-beta.1+build.5",
    )
    assert parse("1.2") is None
    assert is_valid("01.0.0") is False
    assert compare("1.0.0-alpha", "1.0.0") == -1
    assert compare("1.0.0+a", "1.0.0+b") == 0
    assert gt("1.10.0", "1.9.0") is True
    assert sort(["1.0.0", "1.0.0-rc.1", "0.9.0"]) == ["0.9.0", "1.0.0-rc.1", "1.0.0"]
    assert rsort(["1.0.0", "1.0.0-rc.1", "0.9.0"]) == ["1.0.0", "1.0.0-rc.1", "0.9.0"]
    assert increment("1.2.3", "minor") == "1.3.0"
    assert increment("1.2.3", "prerelease") == "1.2.4-0"
    assert increment("1.2.4-beta", "prerelease") == "1.2.4-beta.0"
    with pytest.raises(ValueError, match=r"Invalid semantic version: '1\.0'"):
        compare("1.0", "1.0.0")


def test_readme_other_helpers_and_release_rules() -> None:
    assert eq("1.0.0+a", "1.0.0+b") is True
    assert lt("1.0.0-alpha", "1.0.0") is True
    assert gte("1.0.0", "1.0.0") is True
    assert lte("1.0.0", "1.0.0-1") is False
    assert increment("1.0.0-beta", "major") == "1.0.0"
    assert increment("1.2.0-beta", "minor") == "1.2.0"
    assert increment("1.2.3-beta", "patch") == "1.2.3"
    assert increment("1.2.4-0", "prerelease") == "1.2.4-1"
    assert increment("v1.2.3+build", "patch") == "1.2.4"
    assert sort(["1.0.0+b", "v1.0.0", "1.0.0+a"]) == ["1.0.0+b", "v1.0.0", "1.0.0+a"]
    assert rsort(["1.0.0+b", "v1.0.0", "1.0.0+a"]) == ["1.0.0+b", "v1.0.0", "1.0.0+a"]


def test_result_is_frozen_with_tuples() -> None:
    v = parse("1.0.0-a.1+b")
    assert v is not None
    assert isinstance(v.prerelease, tuple)
    assert isinstance(v.build, tuple)
    with pytest.raises(dataclasses.FrozenInstanceError):
        v.major = 2  # type: ignore[misc]


@pytest.mark.parametrize("v", VALID)
def test_semver_org_valid_examples(v: str) -> None:
    assert is_valid(v) is True


@pytest.mark.parametrize("v", INVALID)
def test_semver_org_invalid_examples(v: str) -> None:
    assert is_valid(v) is False


def test_specification_precedence_chain() -> None:
    chain = [
        "1.0.0-alpha",
        "1.0.0-alpha.1",
        "1.0.0-alpha.beta",
        "1.0.0-beta",
        "1.0.0-beta.2",
        "1.0.0-beta.11",
        "1.0.0-rc.1",
        "1.0.0",
        "2.0.0",
        "2.1.0",
        "2.1.1",
    ]
    for i, a in enumerate(chain):
        for j, b in enumerate(chain):
            assert compare(a, b) == (i > j) - (i < j), (a, b)
    seed = 7
    shuffled = chain[:]
    for i in range(len(shuffled) - 1, 0, -1):
        seed = (seed * 1664525 + 1013904223) % 4294967296
        j = seed % (i + 1)
        shuffled[i], shuffled[j] = shuffled[j], shuffled[i]
    assert sort(shuffled) == chain
    assert rsort(shuffled) == chain[::-1]


def test_identifier_rules() -> None:
    assert compare("1.0.0-1", "1.0.0-a") == -1
    assert compare("1.0.0-9", "1.0.0-10") == -1
    assert compare("1.0.0-a", "1.0.0-B") == 1
    assert compare("1.0.0-A", "1.0.0-a") == -1
    assert compare("1.0.0-a1", "1.0.0-a10") == -1
    assert compare("1.0.0-0", "1.0.0--") == -1
    assert compare("1.0.0-0", "1.0.0-0a") == -1
    assert compare("1.0.0-x.1", "1.0.0-x.1.0") == -1
    assert compare("1.0.0-a-", "1.0.0-a") == 1
    assert compare("0.0.0", "0.0.0-0") == 1


def test_build_metadata_never_changes_precedence() -> None:
    assert compare("1.0.0+a", "1.0.0+b") == 0
    assert compare("1.0.0-a+z", "1.0.0-a+a") == 0
    assert compare("1.0.0+001", "1.0.0") == 0
    parsed = parse("1.0.0+001")
    assert parsed is not None
    assert parsed.build == ("001",)
    parsed = parse("1.0.0-0+0")
    assert parsed is not None
    assert parsed.prerelease == (0,)


@pytest.mark.parametrize("ws", [" ", "\t", "\n", "\r", "\f", "\v"])
def test_v_prefix_and_ascii_whitespace(ws: str) -> None:
    v = parse(f"{ws}v1.2.3{ws}")
    assert v is not None
    assert v.version == "1.2.3"


@pytest.mark.parametrize(
    "bad",
    [
        "V1.0.0",
        "vv1.0.0",
        "v 1.0.0",
        "v\n1.0.0",
        "1.0.0\n+b",
        "1.0.0 -a",
        " 1.0.0",
        "1.0.0 ",
        "\u00851.0.0",
        "﻿1.0.0",
        "1.0.0\u0000",
        "1\n.0.0",
    ],
)
def test_other_whitespace_and_prefixes_are_invalid(bad: str) -> None:
    assert is_valid(bad) is False


@pytest.mark.parametrize(
    "bad",
    [
        "١.0.0",
        "1.١.0",
        "1.0.١",
        "1.0.0-١",
        "1.0.0+١",
        "１.0.0",
        "1.0.0-é",
        "1.0.0+é",
        "1.0.0-😀",
        "1.0.0+😀",
        "1.0.0-ａ",
        "1.0.0-é",
        "1.0.0-שלום",
        "1.0.0-‏",
        "😀",
    ],
)
def test_non_ascii_is_invalid_everywhere(bad: str) -> None:
    assert is_valid(bad) is False
    with pytest.raises(ValueError):
        compare(bad, "1.0.0")
    with pytest.raises(ValueError):
        increment(bad, "patch")


def test_error_message_contains_the_version() -> None:
    with pytest.raises(ValueError, match=r"Invalid semantic version: '1\.0\.0-é'"):
        compare("1.0.0-é", "1.0.0")


BAD_VALUES: list[Any] = [None, 1, True, 1.5, b"1.0.0", {}, [], ["1.0.0"], object()]


def test_parse_and_is_valid_never_raise_for_wrong_types() -> None:
    for v in BAD_VALUES:
        assert parse(v) is None
        assert is_valid(v) is False


def test_comparison_helpers_and_increment_raise_type_error() -> None:
    for v in BAD_VALUES:
        for fn in (compare, gt, gte, lt, lte, eq):
            with pytest.raises(TypeError):
                fn(v, "1.0.0")
            with pytest.raises(TypeError):
                fn("1.0.0", v)
        with pytest.raises(TypeError):
            increment(v, "major")


def test_increment_part_validation() -> None:
    for p in [None, 1, True, b"major", ["major"]]:
        with pytest.raises(TypeError):
            increment("1.0.0", p)  # type: ignore[arg-type]
    for p in ["", "MAJOR", "premajor", "constructor", "__class__", " major", "major "]:
        with pytest.raises(ValueError):
            increment("1.0.0", p)


def test_sort_validation() -> None:
    for v in ["1.0.0", b"1.0.0", None, 5, 1.5]:
        with pytest.raises(TypeError):
            sort(v)
        with pytest.raises(TypeError):
            rsort(v)
    with pytest.raises(TypeError):
        sort(["1.0.0", 1])
    with pytest.raises(TypeError):
        sort(["1.0.0", None])
    with pytest.raises(ValueError):
        sort(["1.0.0", "x"])
    assert sort([]) == []
    assert sort(["1.0.0"]) == ["1.0.0"]


def test_sort_accepts_any_iterable_and_leaves_input_alone() -> None:
    assert sort(("2.0.0", "1.0.0")) == ["1.0.0", "2.0.0"]
    assert sort(x for x in ["2.0.0", "1.0.0"]) == ["1.0.0", "2.0.0"]
    assert rsort({"1.0.0": 1, "2.0.0": 2}) == ["2.0.0", "1.0.0"]
    data = ["2.0.0", "1.0.0"]
    sort(data)
    rsort(data)
    assert data == ["2.0.0", "1.0.0"]


def test_str_subclass_is_accepted() -> None:
    class S(str):
        pass

    assert compare(S("1.0.0"), S("1.0.1")) == -1


def test_compare_and_increment_handle_any_size() -> None:
    huge = "9" * 5000
    assert compare(f"{huge}.0.0", f"{huge[1:]}.0.0") == 1
    assert compare(f"1.{huge}.0", f"1.{huge}.1") == -1
    assert compare(f"1.0.0-{huge}", f"1.0.0-{huge}0") == -1
    assert compare(f"1.0.0-{huge}", "1.0.0-a") == -1
    assert increment(f"{huge}.0.0", "major") == f"1{'0' * 5000}.0.0"
    assert increment(f"1.0.{huge}", "patch") == f"1.0.1{'0' * 5000}"
    assert increment(f"1.2.3-{huge}", "prerelease") == f"1.2.3-1{'0' * 5000}"
    assert compare("1" * 1_000_000 + ".0.0", "1" * 999_999 + ".0.0") == 1
    assert increment("9" * 1_000_000 + ".0.0", "major") == "1" + "0" * 1_000_000 + ".0.0"


def test_parse_at_safe_integer_edge() -> None:
    v = parse("9007199254740992.0.0")
    assert v is not None
    assert v.major == 9007199254740992
    v = parse("1.0.0-9007199254740993")
    assert v is not None
    assert v.prerelease == (9007199254740993,)
    v = parse("1.0.0-9007199254740993a")
    assert v is not None
    assert v.prerelease == ("9007199254740993a",)
    assert compare("1.0.0-9007199254740993", "1.0.0-9007199254740992") == 1


@pytest.mark.parametrize("n", [4300, 4301, 20000])
def test_parse_and_is_valid_never_raise_for_huge_numbers(n: int) -> None:
    digits = "1" * n
    assert is_valid(digits + ".0.0") is True
    assert is_valid("1.0.0-" + digits) is True
    v = parse(digits + ".0.0")
    assert v is not None
    assert v.major % 10**9 == 111111111
    assert v.major.bit_length() > n * 3
    w = parse("1.0.0-" + digits)
    assert w is not None
    assert w.prerelease == (v.major,)
    assert compare(digits + ".0.0", "1.0.0") == 1


def test_long_input_is_linear() -> None:
    v = parse("1.0.0-" + "a." * 1_000_000 + "a")
    assert v is not None
    assert len(v.prerelease) == 1_000_001
    v = parse("1.0.0+" + "a." * 1_000_000 + "a")
    assert v is not None
    assert len(v.build) == 1_000_001
    padded = parse(" " * 1_000_000 + "1.0.0" + "\n" * 1_000_000)
    assert padded is not None
    assert padded.version == "1.0.0"


def test_near_miss_strings_are_rejected_quickly() -> None:
    near = [
        "1.0.0-" + "a" * 1_000_000 + "!",
        "1.0.0-" + "1." * 500_000 + "!",
        "1.0.0-" + "0." * 500_000 + "!",
        "1.0.0-" + "1a." * 300_000 + "!",
        "1.0.0-" + "-" * 1_000_000 + "!",
        "1.0.0-" + "1" * 1_000_000 + "!",
    ]
    for v in near:
        start = time.perf_counter()
        assert is_valid(v) is False
        assert time.perf_counter() - start < 5


def test_sorting_many_versions() -> None:
    versions = [f"1.{(i * 7919) % 100_003}.0" for i in range(30_000)]
    out = sort(versions)
    assert len(out) == 30_000
    for i in range(1, len(out), 97):
        assert compare(out[i - 1], out[i]) <= 0


POOL = [*VALID, *(row[0] for row in VECTORS if is_valid(row[0]))]


def test_compare_is_antisymmetric_and_agrees_with_helpers() -> None:
    for a in POOL:
        assert compare(a, a) == 0
        for b in POOL:
            c = compare(a, b)
            assert compare(b, a) == -c
            assert gt(a, b) == (c > 0)
            assert gte(a, b) == (c >= 0)
            assert lt(a, b) == (c < 0)
            assert lte(a, b) == (c <= 0)
            assert eq(a, b) == (c == 0)


def test_sort_is_ordered_and_rsort_mirrors_it() -> None:
    asc = sort(POOL)
    for x, y in zip(asc, asc[1:]):
        assert compare(x, y) <= 0
    desc = rsort(POOL)
    for x, y in zip(desc, desc[1:]):
        assert compare(x, y) >= 0
    assert sorted(desc) == sorted(asc)


def test_increment_returns_a_valid_higher_build_free_version() -> None:
    for v in POOL:
        for part in ("major", "minor", "patch", "prerelease"):
            nxt = increment(v, part)
            assert is_valid(nxt), (v, part, nxt)
            assert "+" not in nxt
            assert compare(nxt, v) == 1, (v, part, nxt)


@pytest.mark.parametrize(("text", "parsed", "major", "minor", "patch", "pre"), VECTORS)
def test_parity_parse_and_increment(
    text: str, parsed: Any, major: Any, minor: Any, patch: Any, pre: Any
) -> None:
    got = attempt(lambda: parse(text))
    if got is not None:
        got = [
            big(got.major),
            big(got.minor),
            big(got.patch),
            [big(x) for x in got.prerelease],
            list(got.build),
            got.version,
        ]
    assert got == parsed
    assert attempt(lambda: increment(text, "major")) == major
    assert attempt(lambda: increment(text, "minor")) == minor
    assert attempt(lambda: increment(text, "patch")) == patch
    assert attempt(lambda: increment(text, "prerelease")) == pre


@pytest.mark.parametrize(("a", "b", "ab", "ba"), COMPARE_VECTORS)
def test_parity_compare(a: str, b: str, ab: Any, ba: Any) -> None:
    assert attempt(lambda: compare(a, b)) == ab
    assert attempt(lambda: compare(b, a)) == ba
