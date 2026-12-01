"""Parse, compare and sort Semantic Versioning 2.0.0 strings.

Validity follows the official semver.org regular expression. On top of the spec,
one optional leading ``v`` and surrounding ASCII whitespace are accepted.
Ranges are not supported.
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from functools import cmp_to_key
from typing import Any, NamedTuple

__all__ = [
    "Version",
    "compare",
    "eq",
    "gt",
    "gte",
    "increment",
    "is_valid",
    "lt",
    "lte",
    "parse",
    "rsort",
    "sort",
]

# The official regular expression from https://semver.org (ASCII digits only).
_SEMVER_RE = re.compile(
    r"(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)"
    r"(?:-((?:0|[1-9][0-9]*|[0-9]*[a-zA-Z-][0-9a-zA-Z-]*)"
    r"(?:\.(?:0|[1-9][0-9]*|[0-9]*[a-zA-Z-][0-9a-zA-Z-]*))*))?"
    r"(?:\+([0-9a-zA-Z-]+(?:\.[0-9a-zA-Z-]+)*))?"
)

_SPACE = " \t\n\r\f\v"
_PARTS = ("major", "minor", "patch", "prerelease")


class _Raw(NamedTuple):
    major: str
    minor: str
    patch: str
    pre: list[str]
    build: list[str]
    text: str


@dataclass(frozen=True)
class Version:
    """A parsed semantic version.

    Attributes:
        major: Major number.
        minor: Minor number.
        patch: Patch number.
        prerelease: Prerelease identifiers. Numeric ones are ``int``, others ``str``.
        build: Build metadata identifiers, always ``str``.
        version: The normalized version string: no leading ``v``, no whitespace.
    """

    major: int
    minor: int
    patch: int
    prerelease: tuple[str | int, ...]
    build: tuple[str, ...]
    version: str


def _is_numeric(identifier: str) -> bool:
    return identifier.isascii() and identifier.isdigit()


def _to_int(digits: str) -> int:
    # Divide and conquer so strings beyond int()'s digit limit convert without
    # touching global interpreter state.
    if len(digits) <= 4000:
        return int(digits)
    mid = len(digits) // 2
    low = digits[mid:]
    scale: int = 10 ** len(low)
    return _to_int(digits[:mid]) * scale + _to_int(low)


def _try_raw(text: str) -> _Raw | None:
    text = text.strip(_SPACE)
    if text.startswith("v"):
        text = text[1:]
    m = _SEMVER_RE.fullmatch(text)
    if m is None:
        return None
    pre = m.group(4)
    build = m.group(5)
    return _Raw(
        m.group(1),
        m.group(2),
        m.group(3),
        [] if pre is None else pre.split("."),
        [] if build is None else build.split("."),
        text,
    )


def _raw(value: Any) -> _Raw:
    if not isinstance(value, str):
        raise TypeError(f"Expected a version string, got {type(value).__name__}")
    raw = _try_raw(value)
    if raw is None:
        raise ValueError(f"Invalid semantic version: {value!r}")
    return raw


def _cmp_numeric(a: str, b: str) -> int:
    # Digit strings without leading zeros: a longer string is a larger number.
    # Comparing strings avoids Python's int/str conversion digit limit.
    if len(a) != len(b):
        return -1 if len(a) < len(b) else 1
    if a == b:
        return 0
    return -1 if a < b else 1


def _cmp_raw(a: _Raw, b: _Raw) -> int:
    for x, y in ((a.major, b.major), (a.minor, b.minor), (a.patch, b.patch)):
        c = _cmp_numeric(x, y)
        if c != 0:
            return c
    pa, pb = a.pre, b.pre
    if not pa or not pb:
        if len(pa) == len(pb):
            return 0
        return 1 if not pa else -1
    for x, y in zip(pa, pb):
        if x == y:
            continue
        x_num = _is_numeric(x)
        y_num = _is_numeric(y)
        if x_num and y_num:
            return _cmp_numeric(x, y)
        if x_num:
            return -1
        if y_num:
            return 1
        return -1 if x < y else 1
    if len(pa) == len(pb):
        return 0
    return -1 if len(pa) < len(pb) else 1


def parse(version: str) -> Version | None:
    """Parse a semantic version string.

    Accepts one optional leading ``v`` and surrounding whitespace. Never raises.

    Args:
        version: The version string, such as ``"1.2.3-beta.1+build.5"``.

    Returns:
        A frozen :class:`Version`, or ``None`` if the input is invalid or not a string.
    """
    if not isinstance(version, str):
        return None
    raw = _try_raw(version)
    if raw is None:
        return None
    major, minor, patch, pre, build, text = raw
    return Version(
        major=_to_int(major),
        minor=_to_int(minor),
        patch=_to_int(patch),
        prerelease=tuple(_to_int(i) if _is_numeric(i) else i for i in pre),
        build=tuple(build),
        version=text,
    )


def is_valid(version: str) -> bool:
    """Return ``True`` if ``version`` is a valid semantic version string.

    Non-strings are simply invalid.
    """
    return isinstance(version, str) and _try_raw(version) is not None


def compare(a: str, b: str) -> int:
    """Compare two versions by SemVer 2.0.0 precedence. Build metadata is ignored.

    Returns:
        ``-1`` if ``a < b``, ``0`` if equal in precedence, ``1`` if ``a > b``.

    Raises:
        TypeError: If either argument is not a string.
        ValueError: If either argument is not a valid version.
    """
    return _cmp_raw(_raw(a), _raw(b))


def gt(a: str, b: str) -> bool:
    """Return whether ``a`` has higher precedence than ``b``.

    Raises:
        TypeError: If an argument is not a string.
        ValueError: If an argument is not a valid version.
    """
    return compare(a, b) > 0


def gte(a: str, b: str) -> bool:
    """Return whether ``a`` has higher or equal precedence to ``b``.

    Raises:
        TypeError: If an argument is not a string.
        ValueError: If an argument is not a valid version.
    """
    return compare(a, b) >= 0


def lt(a: str, b: str) -> bool:
    """Return whether ``a`` has lower precedence than ``b``.

    Raises:
        TypeError: If an argument is not a string.
        ValueError: If an argument is not a valid version.
    """
    return compare(a, b) < 0


def lte(a: str, b: str) -> bool:
    """Return whether ``a`` has lower or equal precedence to ``b``.

    Raises:
        TypeError: If an argument is not a string.
        ValueError: If an argument is not a valid version.
    """
    return compare(a, b) <= 0


def eq(a: str, b: str) -> bool:
    """Return whether ``a`` and ``b`` have equal precedence (build metadata is ignored).

    Raises:
        TypeError: If an argument is not a string.
        ValueError: If an argument is not a valid version.
    """
    return compare(a, b) == 0


def _cmp_item(x: tuple[str, _Raw], y: tuple[str, _Raw]) -> int:
    return _cmp_raw(x[1], y[1])


def _sorted(versions: Any, reverse: bool) -> list[str]:
    if isinstance(versions, (str, bytes)) or not hasattr(versions, "__iter__"):
        raise TypeError(f"Expected an iterable of version strings, got {type(versions).__name__}")
    items: list[tuple[str, _Raw]] = [(v, _raw(v)) for v in versions]
    # sorted() is stable, so equal versions keep their input order, also when reversed.
    items.sort(key=cmp_to_key(_cmp_item), reverse=reverse)
    return [v for v, _ in items]


def sort(versions: Any) -> list[str]:
    """Sort versions in ascending precedence and return a new list.

    Equal versions keep their input order. Strings are returned exactly as given.

    Raises:
        TypeError: If ``versions`` is not an iterable (or is a string) or has a non-string.
        ValueError: If any entry is not a valid version.
    """
    return _sorted(versions, False)


def rsort(versions: Any) -> list[str]:
    """Sort versions in descending precedence and return a new list.

    Raises:
        TypeError: If ``versions`` is not an iterable (or is a string) or has a non-string.
        ValueError: If any entry is not a valid version.
    """
    return _sorted(versions, True)


def increment(version: str, part: str) -> str:
    """Return a version string bumped by ``part``.

    Build metadata is dropped and a leading ``v`` is not kept.

    ``"major"``, ``"minor"`` and ``"patch"`` bump and clear lower parts and the
    prerelease. A prerelease of the target is released instead of skipped, so
    ``1.0.0-beta`` bumped by ``"major"`` is ``1.0.0``.

    ``"prerelease"``: ``1.2.3`` becomes ``1.2.4-0``, ``1.2.4-0`` becomes
    ``1.2.4-1`` and ``1.2.4-beta`` becomes ``1.2.4-beta.0``. The rightmost
    numeric identifier is incremented when there is one.

    Raises:
        TypeError: If ``version`` or ``part`` is not a string.
        ValueError: If ``version`` is invalid or ``part`` is not a known part.
    """
    major, minor, patch, pre, _build, _text = _raw(version)
    if not isinstance(part, str):
        raise TypeError(f"Expected a part string, got {type(part).__name__}")
    if part not in _PARTS:
        raise ValueError(
            f"Unknown part {part!r}; expected 'major', 'minor', 'patch' or 'prerelease'"
        )

    def bump(digits: str) -> str:
        # Decimal string increment, independent of Python's int/str digit limit.
        stripped = digits.rstrip("9")
        nines = len(digits) - len(stripped)
        if not stripped:
            return "1" + "0" * nines
        return stripped[:-1] + str(int(stripped[-1]) + 1) + "0" * nines

    if part == "major":
        if pre and minor == "0" and patch == "0":
            return f"{major}.0.0"
        return f"{bump(major)}.0.0"
    if part == "minor":
        if pre and patch == "0":
            return f"{major}.{minor}.0"
        return f"{major}.{bump(minor)}.0"
    if part == "patch":
        if pre:
            return f"{major}.{minor}.{patch}"
        return f"{major}.{minor}.{bump(patch)}"
    if not pre:
        return f"{major}.{minor}.{bump(patch)}-0"
    nxt = list(pre)
    i = len(nxt) - 1
    while i >= 0 and not _is_numeric(nxt[i]):
        i -= 1
    if i >= 0:
        nxt[i] = bump(nxt[i])
    else:
        nxt.append("0")
    return f"{major}.{minor}.{patch}-{'.'.join(nxt)}"
