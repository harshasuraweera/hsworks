"""Compute structured differences between two JSON-like values."""

from __future__ import annotations

import math
from collections.abc import Iterable
from dataclasses import dataclass
from typing import Any

__all__ = ["Change", "diff", "is_equal"]

_MAX_DEPTH = 100
_MAX_SAFE_INT = (1 << 53) - 1


@dataclass(frozen=True)
class Change:
    """A single difference between two values at a specific path.

    Attributes:
        op: Operation kind (``"add"``, ``"remove"``, or ``"change"``).
        path: Sequence of dict keys (``str``) and array indices (``int``).
        old_value: Previous value for ``"remove"`` and ``"change"``; ``None`` for ``"add"``.
        new_value: Updated value for ``"add"`` and ``"change"``; ``None`` for ``"remove"``.
    """

    op: str
    path: tuple[str | int, ...]
    old_value: object = None
    new_value: object = None


def _resolve_ignore_keys(ignore_keys: Iterable[str]) -> frozenset[str]:
    if isinstance(ignore_keys, (str, bytes, bytearray)) or not isinstance(ignore_keys, Iterable):
        raise TypeError("object-diff: ignore_keys must be an iterable of strings")
    keys: set[str] = set()
    for key in ignore_keys:
        if not isinstance(key, str):
            raise TypeError("object-diff: ignore_keys must be an iterable of strings")
        keys.add(key)
    return frozenset(keys)


def _get_kind(value: object) -> str:
    if value is None:
        return "null"
    if isinstance(value, bool):
        return "boolean"
    if isinstance(value, int):
        if abs(value) > _MAX_SAFE_INT:
            raise ValueError("object-diff: integer exceeds safe integer range (±(2**53 - 1))")
        return "number"
    if isinstance(value, float):
        return "number"
    if isinstance(value, str):
        return "string"
    if isinstance(value, (list, tuple)):
        return "array"
    if isinstance(value, dict):
        return "object"
    raise TypeError(f"object-diff: unsupported value of type {type(value).__name__}")


def _extract_children(
    node: object,
    is_array: bool,
    ignore_keys: frozenset[str],
) -> list[object]:
    if is_array:
        assert isinstance(node, (list, tuple))
        return list(node)
    assert isinstance(node, dict)
    children: list[object] = []
    for key, val in node.items():
        if not isinstance(key, str):
            raise TypeError("object-diff: dict keys must be strings")
        if key in ignore_keys:
            continue
        children.append(val)
    return children


def _validate_value(
    root: object,
    ignore_keys: frozenset[str],
    heights: dict[int, int],
) -> None:
    root_kind = _get_kind(root)
    if root_kind not in ("array", "object"):
        return

    root_id = id(root)
    if root_id in heights:
        return

    ancestors: set[int] = {root_id}
    # Frame: [node_id, depth, children, index, max_child_height]
    stack: list[list[Any]] = [
        [root_id, 0, _extract_children(root, root_kind == "array", ignore_keys), 0, -1]
    ]

    while stack:
        frame = stack[-1]
        children: list[object] = frame[2]
        idx: int = frame[3]
        if idx >= len(children):
            stack.pop()
            node_id: int = frame[0]
            ancestors.discard(node_id)
            height: int = frame[4] + 1
            heights[node_id] = height
            if stack and height > stack[-1][4]:
                stack[-1][4] = height
            continue

        frame[3] = idx + 1
        child = children[idx]
        child_kind = _get_kind(child)
        child_depth: int = frame[1] + 1

        if child_kind not in ("array", "object"):
            if child_depth > _MAX_DEPTH:
                raise ValueError(f"object-diff: nesting exceeds maximum depth of {_MAX_DEPTH}")
            if frame[4] < 0:
                frame[4] = 0
            continue

        child_id = id(child)
        if child_id in ancestors:
            raise TypeError("object-diff: circular reference detected")
        if child_depth > _MAX_DEPTH:
            raise ValueError(f"object-diff: nesting exceeds maximum depth of {_MAX_DEPTH}")

        cached_height = heights.get(child_id)
        if cached_height is not None:
            if child_depth + cached_height > _MAX_DEPTH:
                raise ValueError(f"object-diff: nesting exceeds maximum depth of {_MAX_DEPTH}")
            if cached_height > frame[4]:
                frame[4] = cached_height
            continue

        ancestors.add(child_id)
        stack.append(
            [
                child_id,
                child_depth,
                _extract_children(child, child_kind == "array", ignore_keys),
                0,
                -1,
            ]
        )


def _numbers_equal(a: int | float, b: int | float) -> bool:
    if a == b:
        return True
    return isinstance(a, float) and isinstance(b, float) and math.isnan(a) and math.isnan(b)


def _diff_values(
    a: object,
    b: object,
    path: list[str | int],
    ignore_keys: frozenset[str],
    changes: list[Change],
    equal_pairs: set[tuple[int, int]],
) -> None:
    if a is b:
        return

    kind_a = _get_kind(a)
    kind_b = _get_kind(b)
    if kind_a != kind_b:
        changes.append(Change(op="change", path=tuple(path), old_value=a, new_value=b))
        return

    if kind_a == "null":
        return

    if kind_a == "number":
        assert isinstance(a, (int, float)) and isinstance(b, (int, float))
        if not _numbers_equal(a, b):
            changes.append(Change(op="change", path=tuple(path), old_value=a, new_value=b))
        return

    if kind_a in ("boolean", "string"):
        if a != b:
            changes.append(Change(op="change", path=tuple(path), old_value=a, new_value=b))
        return

    pair = (id(a), id(b))
    if pair in equal_pairs:
        return

    start_len = len(changes)

    if kind_a == "array":
        assert isinstance(a, (list, tuple)) and isinstance(b, (list, tuple))
        len_a = len(a)
        len_b = len(b)
        max_len = len_a if len_a > len_b else len_b
        for i in range(max_len):
            if i < len_a and i < len_b:
                path.append(i)
                _diff_values(a[i], b[i], path, ignore_keys, changes, equal_pairs)
                path.pop()
            elif i < len_a:
                changes.append(Change(op="remove", path=(*path, i), old_value=a[i], new_value=None))
            else:
                changes.append(Change(op="add", path=(*path, i), old_value=None, new_value=b[i]))
    else:
        assert isinstance(a, dict) and isinstance(b, dict)
        all_keys: set[str] = set(a.keys()) | set(b.keys())
        if ignore_keys:
            all_keys -= ignore_keys
        for key in sorted(all_keys):
            in_a = key in a
            in_b = key in b
            if in_a and in_b:
                path.append(key)
                _diff_values(a[key], b[key], path, ignore_keys, changes, equal_pairs)
                path.pop()
            elif in_a:
                changes.append(
                    Change(op="remove", path=(*path, key), old_value=a[key], new_value=None)
                )
            else:
                changes.append(
                    Change(op="add", path=(*path, key), old_value=None, new_value=b[key])
                )

    if len(changes) == start_len:
        equal_pairs.add(pair)


def _eq_values(
    a: object,
    b: object,
    ignore_keys: frozenset[str],
    equal_pairs: set[tuple[int, int]],
) -> bool:
    if a is b:
        return True

    kind_a = _get_kind(a)
    kind_b = _get_kind(b)
    if kind_a != kind_b:
        return False

    if kind_a == "null":
        return True

    if kind_a == "number":
        assert isinstance(a, (int, float)) and isinstance(b, (int, float))
        return _numbers_equal(a, b)

    if kind_a in ("boolean", "string"):
        return a == b

    pair = (id(a), id(b))
    if pair in equal_pairs:
        return True

    if kind_a == "array":
        assert isinstance(a, (list, tuple)) and isinstance(b, (list, tuple))
        if len(a) != len(b):
            return False
        for item_a, item_b in zip(a, b):
            if not _eq_values(item_a, item_b, ignore_keys, equal_pairs):
                return False
        equal_pairs.add(pair)
        return True

    assert isinstance(a, dict) and isinstance(b, dict)
    keys_a = set(a.keys()) - ignore_keys if ignore_keys else set(a.keys())
    keys_b = set(b.keys()) - ignore_keys if ignore_keys else set(b.keys())
    if keys_a != keys_b:
        return False
    for key in keys_a:
        if not _eq_values(a[key], b[key], ignore_keys, equal_pairs):
            return False
    equal_pairs.add(pair)
    return True


def diff(a: object, b: object, *, ignore_keys: Iterable[str] = ()) -> list[Change]:
    """Compute a flat, ordered list of changes between two JSON-like values.

    Supported values are ``None``, booleans, finite or non-finite numbers (``int`` with
    ``abs(n) <= 2**53 - 1`` or ``float``), strings, lists/tuples, and dicts with ``str``
    keys. Values stored in changes are the original references, not copies.

    Args:
        a: Original value.
        b: Updated value.
        ignore_keys: Object keys to exclude from comparison at any depth.

    Returns:
        Ordered list of :class:`Change` objects in depth-first order.

    Raises:
        TypeError: If either input contains an unsupported value, non-``str`` dict key,
            circular reference, or invalid ``ignore_keys``.
        ValueError: If nesting exceeds 100 levels or an ``int`` exceeds ``±(2**53 - 1)``.
    """
    ignored = _resolve_ignore_keys(ignore_keys)
    heights: dict[int, int] = {}
    _validate_value(a, ignored, heights)
    _validate_value(b, ignored, heights)

    changes: list[Change] = []
    _diff_values(a, b, [], ignored, changes, set())
    return changes


def is_equal(a: object, b: object, *, ignore_keys: Iterable[str] = ()) -> bool:
    """Return ``True`` if ``a`` and ``b`` are structurally equal under :func:`diff` rules.

    Args:
        a: First value.
        b: Second value.
        ignore_keys: Object keys to exclude from comparison at any depth.

    Returns:
        ``True`` when ``diff(a, b, ignore_keys=ignore_keys)`` would return ``[]``.

    Raises:
        TypeError: If either input contains an unsupported value, non-``str`` dict key,
            circular reference, or invalid ``ignore_keys``.
        ValueError: If nesting exceeds 100 levels or an ``int`` exceeds ``±(2**53 - 1)``.
    """
    ignored = _resolve_ignore_keys(ignore_keys)
    heights: dict[int, int] = {}
    _validate_value(a, ignored, heights)
    _validate_value(b, ignored, heights)

    return _eq_values(a, b, ignored, set())
