"""Remove duplicates by property name or key function, keeping first or last."""

from __future__ import annotations

import math
from collections.abc import Callable, Sequence
from typing import Any, TypeVar, Union

__all__ = ["dedupe_by", "duplicates_by"]

T = TypeVar("T")

_MAX_SAFE_INT = (1 << 53) - 1
_NONE_KEY: tuple[str] = ("n",)
_NAN_KEY: tuple[str] = ("nan",)
_TaggedKey = Union[tuple[str], tuple[str, bool], tuple[str, float], tuple[str, str]]


def _normalize_key(value: Any) -> _TaggedKey:
    if value is None:
        return _NONE_KEY
    if isinstance(value, bool):
        return ("b", value)
    if isinstance(value, int):
        if abs(value) > _MAX_SAFE_INT:
            raise ValueError(
                f"dedupe_by: integer key {value} exceeds safe integer range (-2**53+1..2**53-1)"
            )
        return ("num", float(value))
    if isinstance(value, float):
        if math.isnan(value):
            return _NAN_KEY
        return ("num", 0.0 if value == 0.0 else value)
    if isinstance(value, str):
        return ("s", str(value))
    raise TypeError(
        f"dedupe_by: key value must be a str, int, float, bool, or None, got {type(value).__name__}"
    )


def _validate_items_and_key(
    items: Sequence[T],
    key: str | Callable[[T], Any] | None,
    fn_name: str,
) -> None:
    if not isinstance(items, (list, tuple)):
        raise TypeError(f"{fn_name}: items must be a list or tuple, got {type(items).__name__}")
    if key is not None and not isinstance(key, str) and not callable(key):
        raise TypeError(
            f"{fn_name}: key must be a str, callable, or None, got {type(key).__name__}"
        )


def _compute_keys(
    items: Sequence[T],
    key: str | Callable[[T], Any] | None,
) -> list[_TaggedKey]:
    if isinstance(key, str):
        keys: list[_TaggedKey] = []
        for item in items:
            if not isinstance(item, dict):
                raise TypeError(
                    f"dedupe_by: string key requires dict items, got {type(item).__name__}"
                )
            raw = item.get(key)
            keys.append(_normalize_key(raw))
        return keys
    if key is not None:
        return [_normalize_key(key(item)) for item in items]
    return [_normalize_key(item) for item in items]


def dedupe_by(
    items: Sequence[T],
    key: str | Callable[[T], Any] | None = None,
    *,
    keep: str = "first",
) -> list[T]:
    """Return a list with duplicate items removed, preserving relative order.

    Keys are type-aware (``"1"``, ``1``, ``True``, and ``None`` are distinct).
    Numbers compare by value (``1`` equals ``1.0``, ``0`` equals ``-0.0``, and
    ``NaN`` equals ``NaN``). Missing dict keys group with ``None``.

    Args:
        items: Sequence (list or tuple) of items to deduplicate.
        key: Property name (dict key), callable returning a primitive key, or ``None``
            to use each item itself as the key.
        keep: ``"first"`` (default) keeps the first occurrence; ``"last"`` keeps the
            last occurrence ordered by its position in ``items``.

    Raises:
        TypeError: If ``items`` is not a list or tuple, ``key`` is invalid, a string
            key is used on a non-dict item, or a key value is not a ``str``, ``int``,
            ``float``, ``bool``, or ``None``.
        ValueError: If ``keep`` is not ``"first"`` or ``"last"``, or an integer key
            exceeds ``2**53 - 1`` in magnitude.
    """
    _validate_items_and_key(items, key, "dedupe_by")
    if not isinstance(keep, str) or keep not in ("first", "last"):
        raise ValueError(f"dedupe_by: keep must be 'first' or 'last', got {keep!r}")
    if not items:
        return []

    keys = _compute_keys(items, key)
    seen: set[_TaggedKey] = set()
    out: list[T] = []

    if keep == "first":
        for item, k in zip(items, keys):
            if k not in seen:
                seen.add(k)
                out.append(item)
    else:
        for i in range(len(items) - 1, -1, -1):
            k = keys[i]
            if k not in seen:
                seen.add(k)
                out.append(items[i])
        out.reverse()

    return out


def duplicates_by(
    items: Sequence[T],
    key: str | Callable[[T], Any] | None = None,
) -> list[T]:
    """Return every item that ``dedupe_by(..., keep="first")`` would remove.

    Returned items are in their original input order (all non-first occurrences).

    Args:
        items: Sequence (list or tuple) of items to inspect.
        key: Property name (dict key), callable returning a primitive key, or ``None``
            to use each item itself as the key.

    Raises:
        TypeError: If ``items`` is not a list or tuple, ``key`` is invalid, a string
            key is used on a non-dict item, or a key value is not a ``str``, ``int``,
            ``float``, ``bool``, or ``None``.
        ValueError: If an integer key exceeds ``2**53 - 1`` in magnitude.
    """
    _validate_items_and_key(items, key, "duplicates_by")
    if not items:
        return []

    keys = _compute_keys(items, key)
    seen: set[_TaggedKey] = set()
    out: list[T] = []

    for item, k in zip(items, keys):
        if k in seen:
            out.append(item)
        else:
            seen.add(k)

    return out
