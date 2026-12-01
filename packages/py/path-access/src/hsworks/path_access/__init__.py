"""Get, set, has and delete nested values by dot/bracket path."""

from __future__ import annotations

import re
from collections.abc import Mapping, MutableMapping, Sequence
from typing import Any, Union

__all__ = ["get", "has", "parse_path", "set_value", "unset"]

PathKey = Union[str, int]
Path = Union[str, Sequence[PathKey]]

_MAX_INDEX = 1000000
_MAX_SAFE = 2**53 - 1
_DIGITS = re.compile(r"(0|[1-9][0-9]{0,14})\Z")
_INT = re.compile(r"-?[0-9]+\Z")
_MISSING: Any = object()


def _read_bracket(s: str, start: int, out: list[PathKey]) -> int:
    i = start + 1
    n = len(s)
    if i >= n:
        raise ValueError("Unclosed bracket in path")
    q = s[i]
    if q in ("'", '"'):
        i += 1
        chars: list[str] = []
        while True:
            if i >= n:
                raise ValueError("Unterminated quoted key in path")
            c = s[i]
            if c == "\\":
                if i + 1 >= n:
                    raise ValueError("Unterminated quoted key in path")
                chars.append(s[i + 1])
                i += 2
            elif c == q:
                i += 1
                break
            else:
                chars.append(c)
                i += 1
        if i >= n or s[i] != "]":
            raise ValueError('Expected "]" after quoted key in path')
        out.append("".join(chars))
        return i + 1
    end = s.find("]", i)
    if end == -1:
        raise ValueError("Unclosed bracket in path")
    raw = s[i:end]
    if not _INT.match(raw):
        raise ValueError(f'Invalid bracket content "{raw}": use an integer or a quoted key')
    num = int(raw)
    if abs(num) > _MAX_SAFE:
        raise ValueError(f"Index out of range: {raw}")
    out.append(num)
    return end + 1


def _parse_string(s: str) -> list[PathKey]:
    out: list[PathKey] = []
    n = len(s)
    i = 0
    while True:
        if i < n and s[i] == "[":
            i = _read_bracket(s, i, out)
        else:
            j = i
            while j < n and s[j] not in ".[":
                if s[j] == "]":
                    raise ValueError('Unexpected "]" in path')
                j += 1
            out.append(s[i:j])
            i = j
        if i >= n:
            break
        if s[i] == ".":
            i += 1
        elif s[i] != "[":
            raise ValueError(f'Unexpected "{s[i]}" after bracket in path')
    return out


def parse_path(path: Path) -> list[PathKey]:
    """Parse a path into a list of keys.

    Strings use dots and brackets: ``a.b[0].c``, ``a["key.with.dots"]``,
    ``list[-1]``. Bracketed integers become ints; everything else is a str.
    Inside quotes a backslash escapes the next character. The empty string is
    the single key ``""``. Lists and tuples are validated and returned as a new
    list; the empty list is the root.

    Raises:
        ValueError: on a malformed path string.
        TypeError: if ``path`` is not a string or a list/tuple of str and int.
    """
    if isinstance(path, str):
        return _parse_string(path)
    if not isinstance(path, (list, tuple)):
        raise TypeError("path must be a string or a list of keys")
    for k in path:
        if isinstance(k, bool) or not isinstance(k, (str, int)):
            raise TypeError("path keys must be strings or integers")
        if isinstance(k, int) and abs(k) > _MAX_SAFE:
            raise TypeError("integer path keys must be within the JS safe integer range")
    return list(path)


def _to_index(key: PathKey, length: int) -> int | None:
    if isinstance(key, int):
        return key + length if key < 0 else key
    return int(key) if _DIGITS.match(key) else None


def _is_index_key(key: PathKey) -> bool:
    if isinstance(key, int):
        return key >= 0
    return bool(_DIGITS.match(key))


def _lookup(node: Any, key: PathKey) -> Any:
    if isinstance(node, (list, tuple)):
        idx = _to_index(key, len(node))
        if idx is None or idx < 0 or idx >= len(node):
            return _MISSING
        return node[idx]
    if isinstance(node, Mapping):
        k = str(key)
        return node.get(k, _MISSING)
    return _MISSING


def _walk(obj: Any, keys: list[PathKey]) -> Any:
    node = obj
    for key in keys:
        node = _lookup(node, key)
        if node is _MISSING:
            return _MISSING
    return node


def get(obj: Any, path: Path, default: Any = None) -> Any:
    """Return the value at ``path``, or ``default`` if any part is missing.

    Works on dicts (any Mapping), lists and tuples. Dict keys are looked up as
    ``str(key)``. A stored ``None`` is returned as is.

    Raises:
        ValueError: on a malformed path string.
        TypeError: on an invalid path type.
    """
    value = _walk(obj, parse_path(path))
    return default if value is _MISSING else value


def has(obj: Any, path: Path) -> bool:
    """Return True if ``path`` exists. The empty list path always exists.

    Raises:
        ValueError: on a malformed path string.
        TypeError: on an invalid path type.
    """
    return bool(_walk(obj, parse_path(path)) is not _MISSING)


def _is_container(value: Any) -> bool:
    return isinstance(value, (MutableMapping, list))


def _assign(node: Any, key: PathKey, value: Any) -> None:
    if isinstance(node, list):
        idx = _to_index(key, len(node))
        if idx is None:
            raise TypeError(f'Cannot use key "{key}" on a list')
        if idx < 0:
            raise ValueError(f"List index {key} is out of range")
        if idx > _MAX_INDEX:
            raise ValueError(f"List index {key} exceeds {_MAX_INDEX}")
        while len(node) < idx:
            node.append(None)
        if idx == len(node):
            node.append(value)
        else:
            node[idx] = value
    else:
        node[str(key)] = value


def set_value(obj: Any, path: Path, value: Any) -> Any:
    """Set ``value`` at ``path``, mutating ``obj`` in place, and return ``obj``.

    Missing intermediates are created: a list when the next key is a
    non-negative integer, otherwise a dict. Non-container intermediates
    (``None``, numbers, strings) are replaced. Writing past the end of a list
    pads it with ``None``.

    Raises:
        TypeError: if ``obj`` is not a dict or list, an existing intermediate is
            a tuple or other immutable container, or a non-index key is used on
            a list.
        ValueError: if the path is empty, an index written into a list exceeds 1000000, a negative
            index is out of range, or the path string is malformed.
    """
    if not _is_container(obj):
        raise TypeError("obj must be a dict or list")
    keys = parse_path(path)
    if not keys:
        raise ValueError("Cannot set the root: path must not be empty")
    last = keys[-1]
    node: Any = obj
    for i in range(len(keys) - 1):
        child = _lookup(node, keys[i])
        if isinstance(child, (tuple, Mapping)) and not _is_container(child):
            raise TypeError("Cannot modify an immutable container in path")
        if _is_container(child):
            node = child
            continue
        # Build the missing chain detached so a failure leaves obj untouched.
        top: Any = [] if _is_index_key(keys[i + 1]) else {}
        cur = top
        for j in range(i + 1, len(keys) - 1):
            nxt: Any = [] if _is_index_key(keys[j + 1]) else {}
            _assign(cur, keys[j], nxt)
            cur = nxt
        _assign(cur, last, value)
        _assign(node, keys[i], top)
        return obj
    _assign(node, last, value)
    return obj


def unset(obj: Any, path: Path) -> bool:
    """Remove the value at ``path``. Return True if something was removed.

    Removing a list element shifts the following elements down. The empty list
    path returns False.

    Raises:
        TypeError: if the parent container is a tuple or other immutable container.
        ValueError: on a malformed path string.
    """
    keys = parse_path(path)
    if not keys:
        return False
    parent = _walk(obj, keys[:-1])
    if parent is _MISSING or _lookup(parent, keys[-1]) is _MISSING:
        return False
    if not _is_container(parent):
        raise TypeError("Cannot modify an immutable container")
    key = keys[-1]
    if isinstance(parent, list):
        idx = _to_index(key, len(parent))
        assert idx is not None
        del parent[idx]
    else:
        del parent[str(key)]
    return True
