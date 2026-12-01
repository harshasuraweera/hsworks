"""Stable multi-key sorting with per-key direction and explicit null placement."""

from __future__ import annotations

import math
from collections.abc import Callable, Sequence
from dataclasses import dataclass
from typing import Any, Literal, TypedDict, TypeVar, Union

__all__ = ["KeyFn", "KeyOptions", "SortKey", "is_sorted_by", "sort_by"]

T = TypeVar("T")

_MAX_SAFE_INT = (1 << 53) - 1

KeyFn = Callable[[Any], Any]


class _KeyOptionsBase(TypedDict):
    key: str | Callable[[Any], Any]


class KeyOptions(_KeyOptionsBase, total=False):
    """Options dict configuring a single sort key."""

    order: Literal["asc", "desc"]
    nulls: Literal["first", "last"]


SortKey = Union[str, Callable[[T], Any], KeyOptions]


@dataclass(frozen=True)
class _ParsedKey:
    prop: str | None
    fn: Callable[[Any], Any] | None
    desc: bool
    nulls_first: bool


def _parse_keys(keys: Sequence[Any], fn_name: str) -> list[_ParsedKey]:
    if not isinstance(keys, (list, tuple)):
        raise TypeError(
            f"{fn_name}: expected keys to be a list or tuple, got {type(keys).__name__}"
        )
    parsed: list[_ParsedKey] = []
    for idx, raw in enumerate(keys):
        if isinstance(raw, str):
            prop = raw if type(raw) is str else str(raw)
            parsed.append(_ParsedKey(prop=prop, fn=None, desc=False, nulls_first=False))
        elif callable(raw):
            parsed.append(_ParsedKey(prop=None, fn=raw, desc=False, nulls_first=False))
        elif isinstance(raw, dict):
            if "key" not in raw:
                raise TypeError(f"{fn_name}: key spec at index {idx} must have a 'key' entry")
            key_val = raw["key"]
            if not isinstance(key_val, str) and not callable(key_val):
                raise TypeError(
                    f"{fn_name}: key spec 'key' at index {idx} must be a str or callable, "
                    f"got {type(key_val).__name__}"
                )
            order = raw.get("order", "asc")
            if not isinstance(order, str) or order not in ("asc", "desc"):
                raise ValueError(
                    f"{fn_name}: key spec 'order' at index {idx} must be 'asc' or 'desc', "
                    f"got {order!r}"
                )
            nulls = raw.get("nulls", "last")
            if not isinstance(nulls, str) or nulls not in ("first", "last"):
                raise ValueError(
                    f"{fn_name}: key spec 'nulls' at index {idx} must be 'first' or 'last', "
                    f"got {nulls!r}"
                )
            if isinstance(key_val, str):
                prop = key_val if type(key_val) is str else str(key_val)
                parsed.append(
                    _ParsedKey(
                        prop=prop,
                        fn=None,
                        desc=(order == "desc"),
                        nulls_first=(nulls == "first"),
                    )
                )
            else:
                parsed.append(
                    _ParsedKey(
                        prop=None,
                        fn=key_val,
                        desc=(order == "desc"),
                        nulls_first=(nulls == "first"),
                    )
                )
        else:
            raise TypeError(
                f"{fn_name}: key spec at index {idx} must be a str, callable, or dict, "
                f"got {type(raw).__name__}"
            )
    return parsed


def _extract_columns(
    items: Sequence[Any],
    specs: list[_ParsedKey],
    fn_name: str,
) -> tuple[list[list[Any]], list[str | None]]:
    n = len(items)
    m = len(specs)
    columns: list[list[Any]] = [[None] * n for _ in range(m)]
    col_types: list[str | None] = [None] * m

    for i, item in enumerate(items):
        for k, spec in enumerate(specs):
            if spec.prop is not None:
                if not isinstance(item, dict):
                    raise TypeError(
                        f"{fn_name}: cannot read property {spec.prop!r} of non-dict item "
                        f"at index {i} ({type(item).__name__})"
                    )
                raw = item.get(spec.prop, None)
            else:
                assert spec.fn is not None
                raw = spec.fn(item)

            if raw is None:
                continue

            if isinstance(raw, bool):
                val_type = "boolean"
                norm: Any = raw if type(raw) is bool else bool(raw)
            elif isinstance(raw, int):
                if abs(raw) > _MAX_SAFE_INT:
                    raise ValueError(
                        f"{fn_name}: integer key {raw} at key {k} exceeds safe integer range"
                    )
                val_type = "number"
                norm = raw if type(raw) is int else int(raw)
            elif isinstance(raw, float):
                if math.isnan(raw):
                    raise TypeError(f"{fn_name}: key {k} produced NaN")
                val_type = "number"
                norm = raw if type(raw) is float else float(raw)
            elif isinstance(raw, str):
                val_type = "string"
                norm = raw if type(raw) is str else str(raw)
            else:
                raise TypeError(
                    f"{fn_name}: unsupported key value of type {type(raw).__name__} at key {k}"
                )

            expected = col_types[k]
            if expected is None:
                col_types[k] = val_type
            elif expected != val_type:
                raise TypeError(
                    f"{fn_name}: mixed types in key {k} (expected {expected}, got {val_type})"
                )
            columns[k][i] = norm

    return columns, col_types


def _sort_column(
    indices: list[int],
    col: list[Any],
    *,
    desc: bool,
    nulls_first: bool,
) -> None:
    # Flip null vs value bucket when reverse=True so nulls_first stays independent of order.
    null_tag = 0 if (nulls_first != desc) else 1
    val_tag = 1 - null_tag
    null_entry: tuple[int] = (null_tag,)

    def _key(idx: int) -> tuple[int] | tuple[int, Any]:
        val = col[idx]
        if val is None:
            return null_entry
        return (val_tag, val)

    indices.sort(key=_key, reverse=desc)


def sort_by(items: Sequence[T], keys: Sequence[SortKey[T]]) -> list[T]:
    """Return a new stably sorted list of ``items`` ordered by ``keys``.

    Does not mutate ``items``. Key functions run once per item per key in item order,
    then key order, before any comparison. Numbers compare numerically (``-0.0`` equals
    ``0.0``), strings compare by Unicode code point sequence, and ``False < True``.
    ``None`` (including missing dict keys) is placed last by default regardless of
    ``order``.

    Args:
        items: List or tuple of items to sort.
        keys: List or tuple of key specs (dict key name, callable, or options dict with
            ``"key"`` and optional ``"order"`` / ``"nulls"``).

    Returns:
        A new list containing the same element references in sorted order.

    Raises:
        TypeError: If ``items`` or ``keys`` is not a list or tuple, a key spec has an
            invalid shape, a string key is used on a non-dict item, a key produces
            ``NaN`` or an unsupported type, or a key column mixes value types.
        ValueError: If ``order`` is not ``"asc"``/``"desc"``, ``nulls`` is not
            ``"first"``/``"last"``, or an integer key exceeds ``2**53 - 1`` in magnitude.
    """
    if not isinstance(items, (list, tuple)):
        raise TypeError(
            f"sort_by: expected items to be a list or tuple, got {type(items).__name__}"
        )
    specs = _parse_keys(keys, "sort_by")
    n = len(items)
    if n <= 1 or not specs:
        return list(items)

    columns, col_types = _extract_columns(items, specs, "sort_by")
    indices = list(range(n))
    for k in range(len(specs) - 1, -1, -1):
        if col_types[k] is None:
            continue
        spec = specs[k]
        _sort_column(indices, columns[k], desc=spec.desc, nulls_first=spec.nulls_first)

    return [items[i] for i in indices]


def is_sorted_by(items: Sequence[T], keys: Sequence[SortKey[T]]) -> bool:
    """Return ``True`` if ``items`` is already sorted by ``keys`` (ties count as sorted).

    Applies the exact same key validation and column type checks as :func:`sort_by`.

    Args:
        items: List or tuple of items to check.
        keys: List or tuple of key specs (dict key name, callable, or options dict with
            ``"key"`` and optional ``"order"`` / ``"nulls"``).

    Returns:
        ``True`` if no adjacent pair would be reordered by :func:`sort_by`.

    Raises:
        TypeError: If ``items`` or ``keys`` is not a list or tuple, a key spec has an
            invalid shape, a string key is used on a non-dict item, a key produces
            ``NaN`` or an unsupported type, or a key column mixes value types.
        ValueError: If ``order`` is not ``"asc"``/``"desc"``, ``nulls`` is not
            ``"first"``/``"last"``, or an integer key exceeds ``2**53 - 1`` in magnitude.
    """
    if not isinstance(items, (list, tuple)):
        raise TypeError(
            f"is_sorted_by: expected items to be a list or tuple, got {type(items).__name__}"
        )
    specs = _parse_keys(keys, "is_sorted_by")
    n = len(items)
    if n <= 1 or not specs:
        return True

    columns, col_types = _extract_columns(items, specs, "is_sorted_by")
    for i in range(n - 1):
        for k, spec in enumerate(specs):
            if col_types[k] is None:
                continue
            col = columns[k]
            va = col[i]
            vb = col[i + 1]
            if va is None:
                if vb is None:
                    continue
                if spec.nulls_first:
                    break
                return False
            if vb is None:
                if spec.nulls_first:
                    return False
                break
            if va == vb:
                continue
            in_order = (va > vb) if spec.desc else (va < vb)
            if in_order:
                break
            return False
    return True
