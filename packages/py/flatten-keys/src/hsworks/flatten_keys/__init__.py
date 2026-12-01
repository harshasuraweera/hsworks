"""Flatten nested objects to dotted keys and back.

Escaping rules (the round-trip guarantee): in every key, a backslash, a ``[`` and the first
character of the delimiter are prefixed with a backslash. ``unflatten`` reverses this.
"""

from __future__ import annotations

from typing import Any

__all__ = ["flatten", "unflatten"]


def _check_delimiter(delimiter: object) -> str:
    if not isinstance(delimiter, str):
        raise TypeError("delimiter must be a string")
    if delimiter == "" or any(c in delimiter for c in "\\[]0123456789"):
        raise ValueError(
            'delimiter must be non-empty and must not contain "\\", "[", "]" or digits'
        )
    return delimiter


def _check_enum(value: object, name: str, allowed: tuple[str, ...]) -> str:
    if not isinstance(value, str):
        raise TypeError(f"{name} must be a string")
    if value not in allowed:
        raise ValueError(f"{name} must be one of " + ", ".join(f'"{a}"' for a in allowed))
    return value


def flatten(
    obj: Any,
    *,
    delimiter: str = ".",
    max_depth: int | None = None,
    arrays: str = "index",
    safe: bool = False,
) -> dict[str, Any]:
    """Flatten nested dicts (and lists/tuples) into a single-level dict with delimited keys.

    Keys containing a backslash, ``[`` or the first character of the delimiter are escaped
    with a backslash, so ``unflatten(flatten(x))`` round-trips. Empty dicts and lists are kept
    as values. Values that are not descended into (other objects, kept arrays, structure below
    ``max_depth``) are copied by reference. With ``arrays="bracket"``, indices below the top
    level are written as ``[n]``; top-level array indices are always plain (``0``, ``1``).

    Args:
        obj: A dict, list or tuple. It is never mutated.
        delimiter: Key separator. Non-empty, must not contain ``\\``, ``[``, ``]`` or ASCII digits.
        max_depth: Maximum number of key levels to flatten (integer >= 1). ``None`` means no limit.
        arrays: ``"index"`` (``items.0``), ``"bracket"`` (``items[0]``) or ``"keep"``.
        safe: When true, arrays are kept as values (same as ``arrays="keep"``).

    Returns:
        A new flat dict.

    Raises:
        TypeError: ``obj`` is not a dict/list/tuple, a dict key is not a string, or an option
            has the wrong type.
        ValueError: ``delimiter``, ``arrays`` or ``max_depth`` has an invalid value, or the input
            contains a circular reference.
    """
    delimiter = _check_delimiter(delimiter)
    arrays = _check_enum(arrays, "arrays", ("index", "bracket", "keep"))
    if not isinstance(safe, bool):
        raise TypeError("safe must be a boolean")
    limit: int | None = None
    if max_depth is not None:
        if isinstance(max_depth, bool) or not isinstance(max_depth, int):
            raise TypeError("max_depth must be an integer")
        if max_depth < 1:
            raise ValueError("max_depth must be an integer >= 1")
        limit = max_depth
    if not isinstance(obj, (dict, list, tuple)):
        raise TypeError("obj must be a dict, list or tuple")

    keep = arrays == "keep" or safe
    bracket = arrays == "bracket"
    esc = delimiter[0]

    def escape(k: str) -> str:
        return k.replace("\\", "\\\\").replace("[", "\\[").replace(esc, "\\" + esc)

    out: dict[str, Any] = {}
    path: list[str] = []
    is_idx: list[bool] = []

    def build_key() -> str:
        parts: list[str] = []
        for k, piece in enumerate(path):
            if is_idx[k]:
                parts.append("[" + piece + "]")
            else:
                parts.append((delimiter if k > 0 else "") + piece)
        return "".join(parts)

    def make_frame(c: Any) -> list[Any]:
        if isinstance(c, dict):
            keys = list(c.keys())
            for key in keys:
                if not isinstance(key, str):
                    raise TypeError("dict keys must be strings")
            return [c, keys, len(keys), 0]
        return [c, None, len(c), 0]

    ancestors = {id(obj)}
    stack: list[list[Any]] = [make_frame(obj)]
    while stack:
        f = stack[-1]
        if f[3] >= f[2]:
            stack.pop()
            ancestors.discard(id(f[0]))
            if stack:
                path.pop()
                is_idx.pop()
            continue
        i = f[3]
        f[3] += 1
        if f[1] is None:
            val = f[0][i]
            path.append(str(i))
            is_idx.append(bracket and len(path) > 1)
        else:
            key = f[1][i]
            val = f[0][key]
            path.append(escape(key))
            is_idx.append(False)
        is_arr = isinstance(val, (list, tuple))
        descend = (not keep) if is_arr else isinstance(val, dict)
        if descend and (limit is None or len(path) < limit):
            if id(val) in ancestors:
                raise ValueError(f'Circular reference detected at key "{build_key()}"')
            frame = make_frame(val)
            if frame[2] > 0:
                ancestors.add(id(val))
                stack.append(frame)
                continue
            val = [] if is_arr else {}
        out[build_key()] = val
        path.pop()
        is_idx.pop()
    return out


def _parse_key(key: str, delimiter: str) -> list[str]:
    d0 = delimiter[0]
    segs: list[str] = []
    buf: list[str] = []
    after_bracket = False
    i = 0
    n = len(key)
    while i < n:
        c = key[i]
        if c == "\\":
            nx = key[i + 1] if i + 1 < n else ""
            if nx != "" and (nx == "\\" or nx == "[" or nx == d0):
                buf.append(nx)
                i += 2
            else:
                buf.append(c)
                i += 1
            after_bracket = False
        elif c == d0 and key.startswith(delimiter, i):
            if after_bracket:
                after_bracket = False
            else:
                segs.append("".join(buf))
            buf = []
            i += len(delimiter)
        elif c == "[":
            j = i + 1
            while j < n and "0" <= key[j] <= "9":
                j += 1
            if j > i + 1 and j < n and key[j] == "]":
                if not after_bracket:
                    segs.append("".join(buf))
                segs.append(key[i + 1 : j])
                buf = []
                after_bracket = True
                i = j + 1
            else:
                buf.append(c)
                i += 1
                after_bracket = False
        else:
            buf.append(c)
            i += 1
            after_bracket = False
    if not after_bracket:
        segs.append("".join(buf))
    return segs


def _is_index_seg(s: str) -> bool:
    if not s or len(s) > 15:
        return False
    if s == "0":
        return True
    return s[0] != "0" and all("0" <= c <= "9" for c in s)


class _Node:
    __slots__ = ("has", "kids", "result", "value")

    def __init__(self) -> None:
        self.kids: dict[str, _Node] | None = None
        self.has = False
        self.value: Any = None
        self.result: Any = None


def unflatten(
    obj: Any,
    *,
    delimiter: str = ".",
    arrays: str = "auto",
) -> dict[str, Any] | list[Any]:
    """Rebuild a nested structure from delimited keys. Inverse of :func:`flatten`.

    With ``arrays="auto"``, a level becomes a list when all its keys are canonical indices
    forming exactly ``0..n-1``; otherwise it is a dict. An object whose keys are
    ``"0".."n-1"`` therefore comes back as a list; use ``arrays="never"`` to always get dicts.
    Bracket syntax (``items[0]``) is recognised. Values are copied by reference.

    Args:
        obj: A dict with string keys. It is never mutated.
        delimiter: Key separator. Must match the one used to flatten.
        arrays: ``"auto"`` or ``"never"``.

    Returns:
        A new nested dict (or a list when the top-level keys are ``0..n-1`` in ``auto`` mode).

    Raises:
        TypeError: ``obj`` is not a dict, a key is not a string, or an option has the wrong type.
        ValueError: Two keys conflict (for example ``"a"`` and ``"a.b"``), or ``delimiter`` or
            ``arrays`` has an invalid value.
    """
    delimiter = _check_delimiter(delimiter)
    arrays = _check_enum(arrays, "arrays", ("auto", "never"))
    if not isinstance(obj, dict):
        raise TypeError("obj must be a dict")

    root = _Node()
    for key, value in obj.items():
        if not isinstance(key, str):
            raise TypeError("dict keys must be strings")
        segs = _parse_key(key, delimiter)
        node = root
        last = len(segs) - 1
        for k, seg in enumerate(segs):
            if node.has:
                raise ValueError(f'Conflicting key "{key}"')
            if node.kids is None:
                node.kids = {}
            nxt = node.kids.get(seg)
            if nxt is None:
                nxt = _Node()
                node.kids[seg] = nxt
            elif k == last:
                raise ValueError(f'Conflicting key "{key}"')
            node = nxt
        node.has = True
        node.value = value

    order: list[_Node] = []
    todo = [root]
    while todo:
        nd = todo.pop()
        order.append(nd)
        if nd.kids is not None:
            todo.extend(nd.kids.values())
    for nd in reversed(order):
        if nd.kids is None:
            nd.result = nd.value if nd.has else {}
            continue
        kids = nd.kids
        as_array = arrays == "auto" and all(_is_index_seg(s) and int(s) < len(kids) for s in kids)
        if as_array:
            nd.result = [kids[str(idx)].result for idx in range(len(kids))]
        else:
            nd.result = {s: kid.result for s, kid in kids.items()}
    return root.result  # type: ignore[no-any-return]
