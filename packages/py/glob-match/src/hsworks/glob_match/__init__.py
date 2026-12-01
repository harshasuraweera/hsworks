"""Match paths against glob patterns with a small, fully specified dialect.

Patterns compile to an NFA that is simulated in O(pattern x path) time, so
hostile patterns and paths cannot cause catastrophic backtracking.
"""

from __future__ import annotations

from typing import Callable, NoReturn, cast

__all__ = ["compile_glob", "glob_match"]

_MAX_PATTERN = 1024
_MAX_DEPTH = 16

_SLASH = 47
_DOT = 46
_BACKSLASH = 92
_STAR = 42
_QUESTION = 63
_LBRACKET = 91
_RBRACKET = 93
_LBRACE = 123
_RBRACE = 125
_COMMA = 44
_BANG = 33
_CARET = 94
_DASH = 45

# NFA state types.
_T_MATCH = 0
_T_CHAR = 1
_T_ANY = 2
_T_SET = 3
_T_STAR = 4
_T_SPLIT = 5
_T_GS = 6  # globstar at a segment start; the in-segment state is the next id
_T_GH = 7  # globstar inside a segment; `a` is 1 when it may also exit here

# A set is (negated, singles, flat lo/hi range pairs).
_SetDef = tuple[bool, list[int], list[int]]
# A node is a tuple whose first item is its kind.
_Node = tuple[object, ...]


def _swap_case(c: int) -> int:
    if 65 <= c <= 90:
        return c + 32
    if 97 <= c <= 122:
        return c - 32
    return c


def _fail(exc: type, fn: str, reason: str, index: int, pattern: str) -> NoReturn:
    raise exc(f'{fn}: {reason} at index {index} in "{pattern}"')


def _describe(value: object) -> str:
    return "None" if value is None else type(value).__name__


class _Parser:
    def __init__(self, p: list[int], fn: str, source: str) -> None:
        self.p = p
        self.fn = fn
        self.source = source

    def set(self, i: int, strict: bool) -> tuple[_SetDef, int] | None:
        """Parse a set at ``i``; None when it has no closing ``]``."""
        p = self.p
        n = len(p)
        j = i + 1
        neg = False
        if j < n and p[j] in (_BANG, _CARET):
            neg = True
            j += 1
        singles: list[int] = []
        ranges: list[int] = []
        first = True
        bad = -1
        while True:
            if j >= n:
                return None
            if p[j] == _RBRACKET and not first:
                break
            first = False
            start = j
            x = p[j]
            if x == _BACKSLASH:
                if j + 1 >= n:
                    return None
                x = p[j + 1]
                j += 2
            else:
                j += 1
            if j + 1 < n and p[j] == _DASH and p[j + 1] != _RBRACKET:
                j += 1
                y = p[j]
                if y == _BACKSLASH:
                    if j + 1 >= n:
                        return None
                    y = p[j + 1]
                    j += 2
                else:
                    j += 1
                if x > y:
                    if bad < 0:
                        bad = start
                else:
                    ranges.extend((x, y))
            else:
                singles.append(x)
        if strict and bad >= 0:
            _fail(ValueError, self.fn, "descending range", bad, self.source)
        return (neg, singles, ranges), j

    def brace(self, i: int) -> tuple[int, list[int]] | None:
        """Return the closing ``}`` and top-level commas, or None if not an alternation."""
        p = self.p
        n = len(p)
        commas: list[int] = []
        depth = 0
        j = i
        while j < n:
            c = p[j]
            if c == _BACKSLASH:
                j += 2
                continue
            if c == _LBRACKET:
                s = self.set(j, False)
                j = j + 1 if s is None else s[1] + 1
                continue
            if c == _LBRACE:
                depth += 1
            elif c == _RBRACE:
                depth -= 1
                if depth == 0:
                    return (j, commas) if commas else None
            elif c == _COMMA and depth == 1:
                commas.append(j)
            j += 1
        return None

    def seq(self, start: int, to: int, depth: int) -> list[_Node]:
        p = self.p
        out: list[_Node] = []
        i = start
        while i < to:
            c = p[i]
            if c == _BACKSLASH:
                if i + 1 >= len(p):
                    _fail(ValueError, self.fn, "trailing backslash", i, self.source)
                out.append(("lit", p[i + 1]))
                i += 2
            elif c == _QUESTION:
                out.append(("any",))
                i += 1
            elif c == _STAR:
                run = 1
                while i + run < to and p[i + run] == _STAR:
                    run += 1
                before = i == 0 or p[i - 1] == _SLASH
                if run == 2 and before and (i + 2 == to or p[i + 2] == _SLASH):
                    if i + 2 == to:
                        out.append(("ge",))
                        i += 2
                    else:
                        out.append(("gs",))
                        i += 3
                else:
                    out.append(("star",))
                    i += run
            elif c == _LBRACKET:
                s = self.set(i, True)
                if s is None:
                    out.append(("lit", c))
                    i += 1
                else:
                    out.append(("set", s[0]))
                    i = s[1] + 1
            elif c == _LBRACE:
                b = self.brace(i)
                if b is None:
                    out.append(("lit", c))
                    i += 1
                else:
                    if depth + 1 > _MAX_DEPTH:
                        _fail(
                            ValueError,
                            self.fn,
                            f"brace nesting deeper than {_MAX_DEPTH}",
                            i,
                            self.source,
                        )
                    close, commas = b
                    alts: list[list[_Node]] = []
                    s0 = i + 1
                    for e in (*commas, close):
                        alts.append(self.seq(s0, e, depth + 1))
                        s0 = e + 1
                    out.append(("alt", alts))
                    i = close + 1
            else:
                out.append(("lit", c))
                i += 1
        return out


class _Nfa:
    __slots__ = ("a", "b", "cl_blocked", "cl_open", "match", "o1", "o2", "sets", "start", "typ")

    def __init__(self) -> None:
        self.typ: list[int] = []
        self.a: list[int] = []
        self.b: list[int] = []
        self.o1: list[int] = []
        self.o2: list[int] = []
        self.sets: list[_SetDef] = []
        self.start = 0
        self.match = 0
        self.cl_open: list[tuple[int, ...]] = []
        self.cl_blocked: list[tuple[int, ...]] = []

    def add(self, t: int, a: int, b: int, o1: int, o2: int) -> int:
        self.typ.append(t)
        self.a.append(a)
        self.b.append(b)
        self.o1.append(o1)
        self.o2.append(o2)
        return len(self.typ) - 1


def _build_seq(nfa: _Nfa, items: list[_Node], nxt: int, nocase: bool) -> int:
    entry = nxt
    for item in reversed(items):
        entry = _build_node(nfa, item, entry, nocase)
    return entry


def _build_node(nfa: _Nfa, node: _Node, nxt: int, nocase: bool) -> int:
    kind = node[0]
    if kind == "lit":
        c = node[1]
        assert isinstance(c, int)
        return nfa.add(_T_CHAR, c, _swap_case(c) if nocase else c, nxt, -1)
    if kind == "any":
        return nfa.add(_T_ANY, 0, 0, nxt, -1)
    if kind == "set":
        nfa.sets.append(cast(_SetDef, node[1]))
        return nfa.add(_T_SET, len(nfa.sets) - 1, 0, nxt, -1)
    if kind == "star":
        return nfa.add(_T_STAR, 0, 0, nxt, -1)
    if kind in ("gs", "ge"):
        g = nfa.add(_T_GS, 0, 0, nxt, -1)
        nfa.add(_T_GH, 1 if kind == "ge" else 0, 0, nxt, -1)
        return g
    alts = node[1]
    assert isinstance(alts, list)
    entry = _build_seq(nfa, alts[-1], nxt, nocase)
    for k in range(len(alts) - 2, -1, -1):
        entry = nfa.add(_T_SPLIT, 0, 0, _build_seq(nfa, alts[k], nxt, nocase), entry)
    return entry


def _set_has(s: _SetDef, c: int) -> bool:
    if c in s[1]:
        return True
    r = s[2]
    return any(r[k] <= c <= r[k + 1] for k in range(0, len(r), 2))


def _set_matches(s: _SetDef, c: int, nocase: bool) -> bool:
    m = _set_has(s, c)
    if not m and nocase:
        w = _swap_case(c)
        m = w != c and _set_has(s, w)
    return m != s[0]


def _closure(nfa: _Nfa, start: int, block_empty: bool) -> tuple[int, ...]:
    """Consumer states reachable from ``start`` through epsilon moves."""
    typ, a, o1, o2 = nfa.typ, nfa.a, nfa.o1, nfa.o2
    seen = set()
    out: list[int] = []
    stack = [start]
    while stack:
        x = stack.pop()
        if x in seen:
            continue
        seen.add(x)
        t = typ[x]
        if t == _T_SPLIT:
            stack.append(o2[x])
            stack.append(o1[x])
            continue
        out.append(x)
        if t == _T_STAR:
            if not block_empty:
                stack.append(o1[x])
        elif t == _T_GS or (t == _T_GH and a[x] == 1):
            stack.append(o1[x])
    return tuple(out)


def _run(nfa: _Nfa, path: list[int], dot: bool, nocase: bool) -> bool:
    typ, a, b, o1, sets = nfa.typ, nfa.a, nfa.b, nfa.o1, nfa.sets
    cl = (nfa.cl_open, nfa.cl_blocked)
    n = len(path)
    mark = [0] * len(typ)
    gen = 1

    cur: list[int] = []
    for x in cl[(not dot) and n > 0 and path[0] == _DOT][nfa.start]:
        mark[x] = gen
        cur.append(x)
    i = 0
    while i < n and cur:
        c = path[i]
        block = (not dot) and c == _DOT and (i == 0 or path[i - 1] == _SLASH)
        table = cl[(not dot) and c == _SLASH and i + 1 < n and path[i + 1] == _DOT]
        wild = c != _SLASH and not block
        gen += 1
        nxt: list[int] = []
        for s in cur:
            t = typ[s]
            if t == _T_CHAR:
                if c != a[s] and c != b[s]:
                    continue
                target = o1[s]
            elif t == _T_ANY:
                if not wild:
                    continue
                target = o1[s]
            elif t == _T_SET:
                if not (wild and _set_matches(sets[a[s]], c, nocase)):
                    continue
                target = o1[s]
            elif t == _T_STAR:
                if not wild:
                    continue
                target = s
            elif t == _T_GS:
                if c == _SLASH:
                    target = s
                elif wild:
                    target = s + 1
                else:
                    continue
            elif t == _T_GH:
                target = s - 1 if c == _SLASH else s
            else:
                continue
            for x in table[target]:
                if mark[x] != gen:
                    mark[x] = gen
                    nxt.append(x)
        cur = nxt
        i += 1
    return mark[nfa.match] == gen


def _read_options(
    dot: object, nocase: object, windows_paths: object, fn: str
) -> tuple[bool, bool, bool]:
    for name, value in (("dot", dot), ("nocase", nocase), ("windows_paths", windows_paths)):
        if not isinstance(value, bool):
            raise TypeError(f'{fn}: option "{name}" must be a bool, got {_describe(value)}')
    return bool(dot), bool(nocase), bool(windows_paths)


def _compile(
    pattern: object, dot: object, nocase: object, windows_paths: object, fn: str
) -> Callable[[object, str], bool]:
    if not isinstance(pattern, str):
        raise TypeError(f"{fn}: pattern must be a str, got {_describe(pattern)}")
    d, nc, wp = _read_options(dot, nocase, windows_paths, fn)
    cps = [ord(ch) for ch in pattern]
    if len(cps) > _MAX_PATTERN:
        _fail(
            ValueError, fn, f"pattern longer than {_MAX_PATTERN} code points", _MAX_PATTERN, pattern
        )
    nfa = _Nfa()
    nfa.match = nfa.add(_T_MATCH, 0, 0, -1, -1)
    nfa.start = _build_seq(nfa, _Parser(cps, fn, pattern).seq(0, len(cps), 0), nfa.match, nc)
    for state in range(len(nfa.typ)):
        nfa.cl_open.append(_closure(nfa, state, False))
        nfa.cl_blocked.append(_closure(nfa, state, True))

    def matcher(path: object, name: str) -> bool:
        if not isinstance(path, str):
            raise TypeError(f"{name}: path must be a str, got {_describe(path)}")
        text = path.replace("\\", "/") if wp else path
        return _run(nfa, [ord(ch) for ch in text], d, nc)

    return matcher


def glob_match(
    pattern: str,
    path: str,
    *,
    dot: bool = False,
    nocase: bool = False,
    windows_paths: bool = False,
) -> bool:
    """Test whether ``path`` matches the glob ``pattern``.

    Supports ``?``, ``*``, ``**`` (as a whole segment), ``[...]`` sets and
    ``{a,b}`` alternation. Matching never touches the filesystem and runs in
    O(pattern x path) time.

    Args:
        pattern: Glob pattern, at most 1024 code points.
        path: Path to test. ``/`` is the only separator; nothing is normalised.
        dot: Let wildcards match a ``.`` at the start of a path segment.
        nocase: Match ASCII letters case-insensitively.
        windows_paths: Treat ``\\`` in the path as ``/``.

    Returns:
        True when the whole path matches.

    Raises:
        TypeError: If ``pattern`` or ``path`` is not a str, or an option is not a bool.
        ValueError: If the pattern is over 1024 code points, braces nest deeper
            than 16, the pattern ends in a lone ``\\``, or a range is descending.
    """
    return _compile(pattern, dot, nocase, windows_paths, "glob_match")(path, "glob_match")


def compile_glob(
    pattern: str,
    *,
    dot: bool = False,
    nocase: bool = False,
    windows_paths: bool = False,
) -> Callable[[str], bool]:
    """Validate and compile ``pattern`` once, returning a reusable matcher.

    Args:
        pattern: Glob pattern, at most 1024 code points.
        dot: Let wildcards match a ``.`` at the start of a path segment.
        nocase: Match ASCII letters case-insensitively.
        windows_paths: Treat ``\\`` in the path as ``/``.

    Returns:
        A function that tests a path against the pattern. It keeps no state
        between calls and raises ``TypeError`` for a non-str path.

    Raises:
        TypeError: If ``pattern`` is not a str or an option is not a bool.
        ValueError: If the pattern is over 1024 code points, braces nest deeper
            than 16, the pattern ends in a lone ``\\``, or a range is descending.
    """
    matcher = _compile(pattern, dot, nocase, windows_paths, "compile_glob")

    def match(path: str) -> bool:
        return matcher(path, "compile_glob")

    return match
