"""Deep merge objects with configurable array strategies."""

from __future__ import annotations

from copy import deepcopy
from typing import Any

__all__ = ["deep_merge", "deep_merge_all"]

_STRATEGIES = ("replace", "concat", "union")


def _check_strategy(arrays: Any) -> None:
    if not isinstance(arrays, str) or arrays not in _STRATEGIES:
        raise ValueError(f"arrays must be one of {', '.join(_STRATEGIES)}; received {arrays!r}")


def _merge_lists(a: list[Any], b: list[Any], arrays: str) -> list[Any]:
    if arrays == "replace":
        return deepcopy(b)
    combined = a + b
    if arrays == "union":
        unique: list[Any] = []
        for item in combined:
            if item not in unique:
                unique.append(item)
        combined = unique
    return deepcopy(combined)


def _merge(target: dict[str, Any], source: dict[str, Any], arrays: str) -> dict[str, Any]:
    out = deepcopy(target)
    for key, value in source.items():
        existing = out.get(key)
        if isinstance(value, dict) and isinstance(existing, dict):
            out[key] = _merge(existing, value, arrays)
        elif isinstance(value, list) and isinstance(existing, list):
            out[key] = _merge_lists(existing, value, arrays)
        else:
            out[key] = deepcopy(value)
    return out


def deep_merge(
    target: dict[str, Any], source: dict[str, Any], *, arrays: str = "replace"
) -> dict[str, Any]:
    """Recursively merge ``source`` into ``target`` and return a new dict.

    Inputs are never mutated. Only dicts are merged recursively; every other source value
    (lists per ``arrays``, ``None``, tuples, objects) replaces the target value.

    Args:
        target: The base dict.
        source: The dict whose values take precedence.
        arrays: ``"replace"`` (default), ``"concat"`` or ``"union"``. ``union`` keeps the first
            occurrence and compares with ``==``, so unhashable items work, but ``1``, ``1.0``
            and ``True`` count as equal (the JS version uses SameValueZero).

    Returns:
        A new merged dict.

    Raises:
        TypeError: If ``target`` or ``source`` is not a dict.
        ValueError: If ``arrays`` is not a known strategy.
    """
    _check_strategy(arrays)
    if not isinstance(target, dict):
        raise TypeError("target must be a dict")
    if not isinstance(source, dict):
        raise TypeError("source must be a dict")
    return _merge(target, source, arrays)


def deep_merge_all(
    objects: list[dict[str, Any]] | tuple[dict[str, Any], ...], *, arrays: str = "replace"
) -> dict[str, Any]:
    """Merge a sequence of dicts from left to right into a new dict.

    Args:
        objects: A list or tuple of dicts; later entries take precedence. May be empty.
        arrays: Array strategy, as in :func:`deep_merge`.

    Returns:
        A new merged dict (``{}`` for an empty sequence).

    Raises:
        TypeError: If ``objects`` is not a list or tuple, or an entry is not a dict.
        ValueError: If ``arrays`` is not a known strategy.
    """
    _check_strategy(arrays)
    if not isinstance(objects, (list, tuple)):
        raise TypeError("objects must be a list or tuple")
    result: dict[str, Any] = {}
    for index, item in enumerate(objects):
        if not isinstance(item, dict):
            raise TypeError(f"objects[{index}] must be a dict")
        result = _merge(result, item, arrays)
    return result
