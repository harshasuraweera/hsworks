"""Group records by one or more keys into nested maps, preserving first-seen order."""

from __future__ import annotations

from collections.abc import Callable, Sequence
from typing import Any, TypeVar, Union

__all__ = ["KeySpec", "count_by", "group_by"]

T = TypeVar("T")
KeySpec = Union[str, Callable[[Any], Union[str, int, None]]]

_MAX_SAFE_INT = 2**53 - 1


def _validate_inputs(
    items: Sequence[Any],
    keys: Sequence[KeySpec],
    missing_key: str | None,
) -> None:
    if not isinstance(items, (list, tuple)):
        raise TypeError(
            f"group_by_multi: expected items to be a list or tuple, got {type(items).__name__}"
        )
    if isinstance(keys, (str, bytes, bytearray, memoryview)) or not isinstance(keys, Sequence):
        raise TypeError(
            f"group_by_multi: expected keys to be a sequence, got {type(keys).__name__}"
        )
    if missing_key is not None and not isinstance(missing_key, str):
        raise TypeError(
            f"group_by_multi: missing_key must be a str, got {type(missing_key).__name__}"
        )
    if len(keys) == 0:
        raise ValueError("group_by_multi: keys must not be empty")
    for spec in keys:
        if not isinstance(spec, str) and not callable(spec):
            raise TypeError(
                "group_by_multi: each key spec must be a str or callable, "
                f"got {type(spec).__name__}"
            )


def _extract_key(item: Any, spec: KeySpec, missing_key: str | None) -> str:
    if isinstance(spec, str):
        if not isinstance(item, dict):
            raise TypeError(
                f"group_by_multi: expected item to be a dict for string key {spec!r}, "
                f"got {type(item).__name__}"
            )
        raw: Any = item.get(spec, None)
    else:
        raw = spec(item)

    if raw is None:
        if missing_key is not None:
            return missing_key if type(missing_key) is str else str(missing_key)
        raise TypeError("group_by_multi: missing key value")

    if isinstance(raw, str):
        return raw if type(raw) is str else str(raw)

    if isinstance(raw, bool):
        raise TypeError("group_by_multi: key must be a str or int, got bool")

    if isinstance(raw, int):
        if raw < -_MAX_SAFE_INT or raw > _MAX_SAFE_INT:
            raise ValueError(f"group_by_multi: key integer {raw} is outside the safe integer range")
        return str(raw) if type(raw) is int else str(int(raw))

    raise TypeError(f"group_by_multi: key must be a str or int, got {type(raw).__name__}")


def _collect(
    items: Sequence[Any],
    keys: Sequence[KeySpec],
    missing_key: str | None,
    *,
    count_only: bool,
) -> dict[str, Any]:
    _validate_inputs(items, keys, missing_key)
    root: dict[str, Any] = {}
    last_idx = len(keys) - 1
    last_spec = keys[last_idx]

    for item in items:
        current = root
        for idx in range(last_idx):
            key = _extract_key(item, keys[idx], missing_key)
            nxt = current.get(key)
            if nxt is None:
                nxt = {}
                current[key] = nxt
            current = nxt

        leaf_key = _extract_key(item, last_spec, missing_key)
        if count_only:
            current[leaf_key] = current.get(leaf_key, 0) + 1
        else:
            bucket = current.get(leaf_key)
            if bucket is None:
                bucket = []
                current[leaf_key] = bucket
            bucket.append(item)

    return root


def group_by(
    items: Sequence[T],
    keys: Sequence[KeySpec],
    *,
    missing_key: str | None = None,
) -> dict[str, Any]:
    """Group ``items`` by one or more key specs into nested dicts.

    Groups appear in first-seen order at every level, and items within each
    group keep input order by reference. String specs read dict keys directly;
    callable specs are invoked once per item per level.

    Args:
        items: List or tuple of records to group.
        keys: Non-empty sequence of string keys or callables.
        missing_key: Group name used when a key is absent or ``None``. When
            ``None``, missing keys raise ``TypeError``.

    Returns:
        Nested dicts with ``len(keys)`` levels and lists of items at the leaves.

    Raises:
        TypeError: If ``items``, ``keys``, ``missing_key``, an item (for a
            string spec), or a key value has an invalid type, or if a key is
            missing without ``missing_key``.
        ValueError: If ``keys`` is empty or an integer key has absolute value
            greater than ``2**53 - 1``.
    """
    return _collect(items, keys, missing_key, count_only=False)


def count_by(
    items: Sequence[T],
    keys: Sequence[KeySpec],
    *,
    missing_key: str | None = None,
) -> dict[str, Any]:
    """Count ``items`` grouped by one or more key specs into nested dicts.

    Has the same keys and ordering as :func:`group_by`, with integer counts at
    the leaves.

    Args:
        items: List or tuple of records to group.
        keys: Non-empty sequence of string keys or callables.
        missing_key: Group name used when a key is absent or ``None``. When
            ``None``, missing keys raise ``TypeError``.

    Returns:
        Nested dicts with ``len(keys)`` levels and integer counts at the leaves.

    Raises:
        TypeError: If ``items``, ``keys``, ``missing_key``, an item (for a
            string spec), or a key value has an invalid type, or if a key is
            missing without ``missing_key``.
        ValueError: If ``keys`` is empty or an integer key has absolute value
            greater than ``2**53 - 1``.
    """
    return _collect(items, keys, missing_key, count_only=True)
