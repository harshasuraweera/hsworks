"""Score and rank fuzzy (subsequence) matches of a query against candidate strings."""

from __future__ import annotations

from collections.abc import Iterable, Mapping
from dataclasses import dataclass
from typing import Any, Callable, Generic, TypeVar

__all__ = ["Match", "Ranked", "rank", "score"]

T = TypeVar("T")

_MATCH = 16
_BONUS_CONSECUTIVE = 8
_BONUS_START = 16
_BONUS_SEPARATOR = 12
_BONUS_CAMEL = 10
_PENALTY_LEADING = 3
_PENALTY_LEADING_CAP = 15
_PENALTY_GAP_START = 5
_PENALTY_GAP_EXTEND = 1
_MAX_SAFE_INTEGER = 2**53 - 1
_MAX_QUERY_LENGTH = 256

_SEPARATORS = frozenset(" -_/.:")
_NEG = float("-inf")


@dataclass(frozen=True)
class Match:
    """A successful fuzzy match: an integer ``score`` and the matched code point ``positions``."""

    score: int
    positions: tuple[int, ...]


@dataclass(frozen=True)
class Ranked(Generic[T]):
    """One ranked result: the original ``item``, its match data and its input ``index``."""

    item: T
    score: int
    positions: tuple[int, ...]
    index: int


def _is_upper(c: str) -> bool:
    return c.lower() != c


def _is_lower(c: str) -> bool:
    return c.upper() != c and c.lower() == c


def _type_name(value: object) -> str:
    return type(value).__name__


def _check_case_sensitive(value: object, fn: str) -> None:
    if value is not None and not isinstance(value, bool):
        raise TypeError(f"{fn}: case_sensitive must be a bool or None, got {_type_name(value)}")


def _check_query_length(query: str, fn: str) -> None:
    if len(query) > _MAX_QUERY_LENGTH:
        raise ValueError(f"{fn}: query must be at most {_MAX_QUERY_LENGTH} code points")


def _align(query: str, candidate: str, case_sensitive: bool | None) -> Match | None:
    n = len(query)
    m = len(candidate)
    if n == 0:
        return Match(0, ())
    if n > m:
        return None

    sensitive = any(_is_upper(ch) for ch in query) if case_sensitive is None else case_sensitive
    qf = list(query) if sensitive else [ch.lower() for ch in query]
    cf = list(candidate) if sensitive else [ch.lower() for ch in candidate]

    # Linear subsequence pre-check, so the quadratic DP only runs for real matches.
    qi = 0
    for ch in cf:
        if qi < n and ch == qf[qi]:
            qi += 1
    if qi < n:
        return None

    gain = [0] * m
    for j in range(m):
        bonus = 0
        if j == 0:
            bonus = _BONUS_START
        elif candidate[j - 1] in _SEPARATORS:
            bonus = _BONUS_SEPARATOR
        elif _is_upper(candidate[j]) and _is_lower(candidate[j - 1]):
            bonus = _BONUS_CAMEL
        gain[j] = _MATCH + bonus

    prev: list[float] = [_NEG] * m
    cur: list[float] = [_NEG] * m
    back: list[list[int]] = [[-1] * m for _ in range(n)]

    for j in range(m):
        if cf[j] == qf[0]:
            prev[j] = gain[j] - min(j * _PENALTY_LEADING, _PENALTY_LEADING_CAP)
    for i in range(1, n):
        cur = [_NEG] * m
        row = back[i]
        gap_val = _NEG
        gap_k = -1
        qc = qf[i]
        for j in range(m):
            if gap_k >= 0:
                gap_val -= _PENALTY_GAP_EXTEND
            if j >= 2:
                p = prev[j - 2]
                if p != _NEG and p - _PENALTY_GAP_START >= gap_val:
                    gap_val = p - _PENALTY_GAP_START
                    gap_k = j - 2
            if cf[j] != qc:
                continue
            adj = prev[j - 1] if j >= 1 else _NEG
            consecutive = _NEG if adj == _NEG else adj + _BONUS_CONSECUTIVE
            if consecutive != _NEG and (gap_k < 0 or consecutive >= gap_val):
                cur[j] = consecutive + gain[j]
                row[j] = j - 1
            elif gap_k >= 0:
                cur[j] = gap_val + gain[j]
                row[j] = gap_k
        prev, cur = cur, prev

    best = _NEG
    end = -1
    for j in range(m):
        if prev[j] > best:
            best = prev[j]
            end = j

    positions = [0] * n
    j = end
    for i in range(n - 1, -1, -1):
        positions[i] = j
        j = back[i][j]
    return Match(int(best), tuple(positions))


def score(query: str, candidate: str, *, case_sensitive: bool | None = None) -> Match | None:
    """Score ``query`` as a fuzzy (subsequence) match of ``candidate``.

    Returns the best-scoring alignment as a :class:`Match`, or ``None`` if the query is
    not a subsequence of the candidate. An empty query matches everything with score 0
    and no positions. Positions are code point indices into ``candidate``.

    ``case_sensitive=None`` (default) uses smart case: matching is case-sensitive only if
    the query contains an uppercase letter.

    Raises:
        TypeError: If ``query`` or ``candidate`` is not a ``str``, or ``case_sensitive``
            is neither ``None`` nor a ``bool``.
        ValueError: If ``query`` is longer than 256 code points.
    """
    if not isinstance(query, str):
        raise TypeError(f"score: query must be a str, got {_type_name(query)}")
    if not isinstance(candidate, str):
        raise TypeError(f"score: candidate must be a str, got {_type_name(candidate)}")
    _check_case_sensitive(case_sensitive, "score")
    _check_query_length(query, "score")
    return _align(query, candidate, case_sensitive)


def _own_attribute(item: object, name: str) -> object:
    """Return an instance attribute (``__dict__`` or set ``__slots__``), never an inherited one."""
    if isinstance(item, (str, bytes, int, float, bool)) or item is None:
        return None
    try:
        instance_dict = object.__getattribute__(item, "__dict__")
    except AttributeError:
        instance_dict = None
    if isinstance(instance_dict, dict) and name in instance_dict:
        return instance_dict[name]
    for cls in type(item).__mro__:
        slots = cls.__dict__.get("__slots__", ())
        if isinstance(slots, str):
            slots = (slots,)
        if name in slots:
            try:
                return object.__getattribute__(item, name)
            except AttributeError:
                return None
    return None


def _text_of(item: Any, index: int, key: Callable[[Any], str] | str | None) -> str:
    if key is None:
        if not isinstance(item, str):
            raise TypeError(
                f"rank: candidates[{index}] must be a str (or pass `key`), got {_type_name(item)}"
            )
        return item
    text: object = None
    if callable(key):
        text = key(item)
    elif isinstance(item, Mapping):
        text = item.get(key)
    else:
        text = _own_attribute(item, key)
    if not isinstance(text, str):
        raise TypeError(
            f"rank: key must yield a str for candidates[{index}], got {_type_name(text)}"
        )
    return text


def rank(
    query: str,
    candidates: Iterable[T],
    *,
    case_sensitive: bool | None = None,
    limit: int | None = None,
    key: Callable[[T], str] | str | None = None,
) -> list[Ranked[T]]:
    """Rank ``candidates`` by how well they fuzzy-match ``query``.

    Non-matching candidates are dropped. Results are sorted by score descending, then by
    original index ascending, and cut to ``limit`` if given. ``key`` is a callable
    returning the text to match, or a name looked up as a mapping key or attribute.

    Raises:
        TypeError: If ``query`` is not a ``str``, ``candidates`` is a ``str`` or not
            iterable, an item (or its ``key`` value) is not a ``str``, ``key`` is neither
            callable nor a ``str``, or ``case_sensitive`` is neither ``None`` nor a ``bool``.
        ValueError: If ``query`` is longer than 256 code points, or ``limit`` is not a
            non-negative integer no larger than ``2**53 - 1`` (``bool`` is rejected).
    """
    if not isinstance(query, str):
        raise TypeError(f"rank: query must be a str, got {_type_name(query)}")
    if isinstance(candidates, (str, bytes)) or not isinstance(candidates, Iterable):
        raise TypeError(
            f"rank: candidates must be an iterable of items, got {_type_name(candidates)}"
        )
    _check_case_sensitive(case_sensitive, "rank")
    _check_query_length(query, "rank")
    if limit is not None and (
        isinstance(limit, bool)
        or not isinstance(limit, int)
        or limit < 0
        or limit > _MAX_SAFE_INTEGER
    ):
        raise ValueError("rank: limit must be a non-negative integer no larger than 2**53 - 1")
    if key is not None and not callable(key) and not isinstance(key, str):
        raise TypeError(f"rank: key must be a callable or a str, got {_type_name(key)}")

    results: list[Ranked[T]] = []
    for index, item in enumerate(candidates):
        match = _align(query, _text_of(item, index, key), case_sensitive)
        if match is not None:
            results.append(Ranked(item, match.score, match.positions, index))
    results.sort(key=lambda r: (-r.score, r.index))
    return results if limit is None else results[:limit]
