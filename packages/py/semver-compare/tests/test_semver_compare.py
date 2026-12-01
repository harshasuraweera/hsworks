"""Spec (SemVer 2.0.0 precedence, no ranges).

Same vectors as packages/js/semver-compare/test/index.test.ts.

parse(version) -> Version | None  (frozen dataclass)
is_valid(version) -> bool
compare(a, b) -> -1 | 0 | 1; gt, gte, lt, lte, eq -> bool
sort(versions), rsort(versions) -> new lists
increment(version, "major" | "minor" | "patch" | "prerelease") -> str
Accepts one leading "v" and surrounding whitespace. Build metadata is ignored.
Errors: TypeError for non-strings, ValueError for invalid versions (message contains the version).
"""

import dataclasses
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

ORDERED = [
    "1.0.0-alpha",
    "1.0.0-alpha.1",
    "1.0.0-alpha.beta",
    "1.0.0-beta",
    "1.0.0-beta.2",
    "1.0.0-beta.11",
    "1.0.0-rc.1",
    "1.0.0",
]

VALID = [
    "0.0.4",
    "1.2.3",
    "10.20.30",
    "1.1.2-prerelease+meta",
    "1.1.2+meta",
    "1.1.2+meta-valid",
    "1.0.0-alpha",
    "1.0.0-beta",
    "1.0.0-alpha.beta",
    "1.0.0-alpha.beta.1",
    "1.0.0-alpha.1",
    "1.0.0-alpha0.valid",
    "1.0.0-alpha.0valid",
    "1.0.0-alpha-a.b-c-somethinglong+build.1-aef.1-its-okay",
    "1.0.0-rc.1+build.1",
    "2.0.0-rc.1+build.123",
    "1.2.3-beta",
    "10.2.3-DEV-SNAPSHOT",
    "1.2.3-SNAPSHOT-123",
    "1.0.0",
    "2.0.0+build.1848",
    "2.0.1-alpha.1227",
    "1.0.0-alpha+beta",
    "1.2.3----RC-SNAPSHOT.12.9.1--.12+788",
    "1.2.3----R-S.12.9.1--.12+meta",
    "1.2.3----RC-SNAPSHOT.12.9.1--.12",
    "1.0.0+0.build.1-rc.10000aaa-kk-0.1",
    "99999999999999999999999.999999999999999999.99999999999999999",
    "1.0.0-0A.is.legal",
]

INVALID = [
    "",
    "1",
    "1.2",
    "1.2.3-0123",
    "1.2.3-0123.0123",
    "1.1.2+.123",
    "+invalid",
    "-invalid",
    "-invalid+invalid",
    "-invalid.01",
    "alpha",
    "alpha.beta",
    "alpha.beta.1",
    "alpha.1",
    "alpha+beta",
    "alpha_beta",
    "alpha.",
    "alpha..",
    "beta",
    "1.0.0-alpha_beta",
    "-alpha.",
    "1.0.0-alpha..",
    "1.0.0-alpha..1",
    "1.0.0-alpha...1",
    "1.0.0-alpha....1",
    "1.0.0-alpha.....1",
    "1.0.0-alpha......1",
    "1.0.0-alpha.......1",
    "01.1.1",
    "1.01.1",
    "1.1.01",
    "1.2.3.DEV",
    "1.2-SNAPSHOT",
    "1.2.31.2.3----RC-SNAPSHOT.12.09.1--..12+788",
    "1.2-RC-SNAPSHOT",
    "-1.0.3-gamma+b7718",
    "+justmeta",
    "9.8.7+meta+meta",
    "9.8.7-whatever+meta+meta",
    "1.0.0-a b",
    "1.0.0 beta",
    "vv1.0.0",
    "v 1.0.0",
    "1.0.0-",
    "1.0.0+",
    "１.0.0",
    "1.0.0-é",
    "V1.0.0",
    "1.0.0 x",
    " 1.0.0",
    "1.0.0\n1.0.0",
]


def test_parse_full_version() -> None:
    assert parse("1.2.3-beta.1+build.5") == Version(
        major=1,
        minor=2,
        patch=3,
        prerelease=("beta", 1),
        build=("build", "5"),
        version="1.2.3-beta.1+build.5",
    )


def test_parse_plain_version() -> None:
    assert parse("0.0.0") == Version(0, 0, 0, (), (), "0.0.0")


def test_parse_result_is_frozen_and_hashable() -> None:
    v = parse("1.2.3")
    assert v is not None
    with pytest.raises(dataclasses.FrozenInstanceError):
        v.major = 2  # type: ignore[misc]
    assert hash(v) == hash(parse("1.2.3"))


def test_parse_keeps_numeric_looking_build_identifiers_as_strings() -> None:
    v = parse("1.0.0+001.20")
    assert v is not None
    assert v.build == ("001", "20")


def test_parse_treats_0a_prerelease_identifier_as_string() -> None:
    v = parse("1.0.0-0A.is.legal")
    assert v is not None
    assert v.prerelease == ("0A", "is", "legal")


def test_parse_accepts_v_prefix_and_whitespace() -> None:
    v = parse("v1.2.3")
    assert v is not None and v.version == "1.2.3"
    v = parse("  \t1.2.3-rc.1+b\n")
    assert v is not None and v.version == "1.2.3-rc.1+b"
    v = parse(" v1.2.3 ")
    assert v is not None and v.major == 1


def test_parse_large_numbers_are_exact() -> None:
    v = parse("99999999999999999999999.9007199254740991.9007199254740992")
    assert v is not None
    assert v.major == 99999999999999999999999
    assert v.minor == 9007199254740991
    assert v.patch == 9007199254740992
    v = parse("1.0.0-18446744073709551616.1")
    assert v is not None
    assert v.prerelease == (18446744073709551616, 1)


def test_parse_returns_none_for_invalid_and_non_strings() -> None:
    assert parse("nope") is None
    assert parse(1) is None  # type: ignore[arg-type]
    assert parse(None) is None  # type: ignore[arg-type]
    assert parse(b"1.0.0") is None  # type: ignore[arg-type]


@pytest.mark.parametrize("v", VALID)
def test_valid(v: str) -> None:
    assert is_valid(v)
    assert is_valid(f"v{v}")
    assert is_valid(f"  {v}\n")


@pytest.mark.parametrize("v", INVALID)
def test_invalid(v: str) -> None:
    assert not is_valid(v)


def test_is_valid_rejects_non_strings() -> None:
    assert not is_valid(123)  # type: ignore[arg-type]
    assert not is_valid({})  # type: ignore[arg-type]


def test_official_ordering() -> None:
    for a, b in zip(ORDERED, ORDERED[1:]):
        assert compare(a, b) == -1
        assert compare(b, a) == 1
        assert compare(a, a) == 0
    assert compare(ORDERED[0], ORDERED[-1]) == -1


CASES: list[tuple[str, str, int]] = [
    ("1.0.0", "2.0.0", -1),
    ("2.0.0", "2.1.0", -1),
    ("2.1.0", "2.1.1", -1),
    ("1.10.0", "1.9.0", 1),
    ("1.0.0+a", "1.0.0+b", 0),
    ("1.0.0-rc.1+a", "1.0.0-rc.1", 0),
    ("v1.0.0", "1.0.0", 0),
    (" 1.0.0 ", "1.0.0", 0),
    ("1.0.0-1", "1.0.0-a", -1),
    ("1.0.0-2", "1.0.0-10", -1),
    ("1.0.0-a", "1.0.0-b", -1),
    ("1.0.0-B", "1.0.0-a", -1),
    ("1.0.0-a.1", "1.0.0-a", 1),
    ("1.0.0-a-1", "1.0.0-a.1", 1),
    ("1.0.0-0A", "1.0.0-1", 1),
    ("1.0.0-alpha", "1.0.0", -1),
    ("99999999999999999999999.0.0", "99999999999999999999998.0.0", 1),
    ("1.0.0-99999999999999999999999", "1.0.0-100000000000000000000000", -1),
    ("9007199254740993.0.0", "9007199254740992.0.0", 1),
    ("1.0.0-9007199254740993", "1.0.0-9007199254740992", 1),
]


@pytest.mark.parametrize(("a", "b", "expected"), CASES)
def test_compare(a: str, b: str, expected: int) -> None:
    assert compare(a, b) == expected
    assert compare(b, a) == -expected


def test_huge_numbers_beyond_int_str_limit() -> None:
    big = "1" + "0" * 5000
    assert compare(f"{big}.0.0", f"{big}.0.1") == -1
    assert compare(f"1.0.0-{big}", f"1.0.0-{big}0") == -1
    assert increment(f"1.0.{'9' * 5000}", "patch") == f"1.0.1{'0' * 5000}"


def test_boolean_helpers() -> None:
    assert gt("1.0.1", "1.0.0")
    assert not gt("1.0.0", "1.0.0")
    assert gte("1.0.0", "1.0.0")
    assert not gte("0.9.0", "1.0.0")
    assert lt("1.0.0-rc.1", "1.0.0")
    assert not lt("1.0.0", "1.0.0")
    assert lte("1.0.0+x", "1.0.0+y")
    assert not lte("1.0.1", "1.0.0")
    assert eq("1.0.0+a", "1.0.0+b")
    assert not eq("1.0.0", "1.0.1")


def test_compare_type_errors() -> None:
    with pytest.raises(TypeError):
        compare(1, "1.0.0")  # type: ignore[arg-type]
    with pytest.raises(TypeError, match="got NoneType"):
        compare("1.0.0", None)  # type: ignore[arg-type]
    with pytest.raises(TypeError):
        gt(None, "1.0.0")  # type: ignore[arg-type]


def test_compare_value_errors_include_the_version() -> None:
    with pytest.raises(ValueError):
        compare("1.0", "1.0.0")
    with pytest.raises(ValueError, match=r"'01\.0\.0'"):
        compare("1.0.0", "01.0.0")
    with pytest.raises(ValueError, match="'bad'"):
        eq("bad", "1.0.0")


def test_sort_and_rsort_official_example() -> None:
    shuffled = [ORDERED[i] for i in (5, 0, 7, 3, 1, 6, 2, 4)]
    assert sort(shuffled) == ORDERED
    assert rsort(shuffled) == list(reversed(ORDERED))


def test_sort_returns_new_lists() -> None:
    data = ["2.0.0", "1.0.0"]
    out = sort(data)
    assert out is not data
    assert data == ["2.0.0", "1.0.0"]
    assert rsort(data) is not data


def test_sort_is_stable_and_keeps_original_strings() -> None:
    assert sort(["v1.0.0+b", "1.0.0+a", "0.1.0"]) == ["0.1.0", "v1.0.0+b", "1.0.0+a"]
    assert rsort(["1.0.0+b", "1.0.0+a"]) == ["1.0.0+b", "1.0.0+a"]


def test_sort_numerically() -> None:
    assert sort(["1.10.0", "1.2.0", "1.9.0"]) == ["1.2.0", "1.9.0", "1.10.0"]


def test_sort_accepts_any_iterable_and_empty() -> None:
    assert sort(("1.1.0", "1.0.0")) == ["1.0.0", "1.1.0"]
    assert sort([]) == []
    assert rsort([]) == []


def test_sort_large_input() -> None:
    data = [f"1.{(i * 7919) % 20000}.0" for i in range(20000)]
    out = sort(data)
    assert out[0] == "1.0.0"
    assert out[-1] == "1.19999.0"


def test_sort_errors() -> None:
    with pytest.raises(TypeError):
        sort("1.0.0")  # type: ignore[arg-type]
    with pytest.raises(TypeError, match="got NoneType"):
        rsort(None)  # type: ignore[arg-type]
    with pytest.raises(TypeError):
        sort(["1.0.0", 2])
    with pytest.raises(ValueError, match=r"'x\.y\.z'"):
        sort(["1.0.0", "x.y.z"])
    with pytest.raises(ValueError):
        rsort(["1.0.0", "x.y.z"])


INCREMENTS: list[tuple[str, str, str]] = [
    ("1.2.3", "major", "2.0.0"),
    ("1.2.3", "minor", "1.3.0"),
    ("1.2.3", "patch", "1.2.4"),
    ("1.2.3", "prerelease", "1.2.4-0"),
    ("1.2.4-0", "prerelease", "1.2.4-1"),
    ("1.2.4-beta", "prerelease", "1.2.4-beta.0"),
    ("1.2.4-beta.0", "prerelease", "1.2.4-beta.1"),
    ("1.2.4-beta.9", "prerelease", "1.2.4-beta.10"),
    ("1.2.4-1.x", "prerelease", "1.2.4-2.x"),
    ("1.2.4-0A", "prerelease", "1.2.4-0A.0"),
    ("1.2.4-rc.1+build", "prerelease", "1.2.4-rc.2"),
    ("1.0.0-beta", "major", "1.0.0"),
    ("1.2.0-beta", "major", "2.0.0"),
    ("1.2.0-beta", "minor", "1.2.0"),
    ("1.2.3-beta", "minor", "1.3.0"),
    ("1.2.3-beta", "patch", "1.2.3"),
    ("1.2.3+build", "patch", "1.2.4"),
    ("v1.2.3", "minor", "1.3.0"),
    ("  1.2.3 ", "major", "2.0.0"),
    ("99999999999999999999999.0.0", "major", "100000000000000000000000.0.0"),
    ("1.2.3-18446744073709551615", "prerelease", "1.2.3-18446744073709551616"),
]


@pytest.mark.parametrize(("version", "part", "expected"), INCREMENTS)
def test_increment(version: str, part: str, expected: str) -> None:
    assert increment(version, part) == expected


def test_increment_errors() -> None:
    bad: Any = 1
    with pytest.raises(TypeError):
        increment(bad, "major")
    with pytest.raises(TypeError):
        increment("1.0.0", bad)
    with pytest.raises(ValueError, match=r"'1\.0'"):
        increment("1.0", "major")
    with pytest.raises(ValueError, match="'premajor'"):
        increment("1.0.0", "premajor")


def test_readme_examples() -> None:
    assert parse("v1.2.3-beta.1+build.5") == Version(
        1, 2, 3, ("beta", 1), ("build", "5"), "1.2.3-beta.1+build.5"
    )
    assert parse("1.2") is None
    assert is_valid("01.0.0") is False
    assert compare("1.0.0-alpha", "1.0.0") == -1
    assert compare("1.0.0+a", "1.0.0+b") == 0
    assert gt("1.10.0", "1.9.0")
    assert sort(["1.0.0", "1.0.0-rc.1", "0.9.0"]) == ["0.9.0", "1.0.0-rc.1", "1.0.0"]
    assert rsort(["1.0.0", "1.0.0-rc.1", "0.9.0"]) == ["1.0.0", "1.0.0-rc.1", "0.9.0"]
    assert increment("1.2.3", "minor") == "1.3.0"
    assert increment("1.2.3", "prerelease") == "1.2.4-0"
    assert increment("1.2.4-beta", "prerelease") == "1.2.4-beta.0"
    with pytest.raises(ValueError):
        compare("1.0", "1.0.0")
