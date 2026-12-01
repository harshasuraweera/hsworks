"""Generate aligned Markdown tables from rows of data."""

from __future__ import annotations

import re
from bisect import bisect_right
from collections.abc import Iterable, Sequence
from typing import Union

__all__ = ["Cell", "display_width", "md_table"]

Cell = Union[str, int, bool, None]

# Normative width tables: sorted, disjoint, inclusive (lo, hi) ranges.
_ZERO = (
    (0x300, 0x36F), (0x483, 0x489), (0x591, 0x5BD), (0x5BF, 0x5BF), (0x5C1, 0x5C2),
    (0x5C4, 0x5C5), (0x5C7, 0x5C7), (0x610, 0x61A), (0x64B, 0x65F), (0x670, 0x670),
    (0x6D6, 0x6DC), (0x6DF, 0x6E4), (0x6E7, 0x6E8), (0x6EA, 0x6ED), (0xE31, 0xE31),
    (0xE34, 0xE3A), (0xE47, 0xE4E), (0x1AB0, 0x1AFF), (0x1DC0, 0x1DFF), (0x200B, 0x200F),
    (0x2028, 0x202E), (0x2060, 0x2064), (0x20D0, 0x20FF), (0x302A, 0x302D),
    (0x3099, 0x309A), (0xFE00, 0xFE0F), (0xFE20, 0xFE2F), (0xFEFF, 0xFEFF),
    (0xE0100, 0xE01EF),
)  # fmt: skip

_WIDE = (
    (0x1100, 0x115F), (0x231A, 0x231B), (0x2329, 0x232A), (0x23E9, 0x23EC), (0x23F0, 0x23F0),
    (0x23F3, 0x23F3), (0x25FD, 0x25FE), (0x2614, 0x2615), (0x2648, 0x2653), (0x267F, 0x267F),
    (0x2693, 0x2693), (0x26A1, 0x26A1), (0x26AA, 0x26AB), (0x26BD, 0x26BE), (0x26C4, 0x26C5),
    (0x26CE, 0x26CE), (0x26D4, 0x26D4), (0x26EA, 0x26EA), (0x26F2, 0x26F3), (0x26F5, 0x26F5),
    (0x26FA, 0x26FA), (0x26FD, 0x26FD), (0x2705, 0x2705), (0x270A, 0x270B), (0x2728, 0x2728),
    (0x274C, 0x274C), (0x274E, 0x274E), (0x2753, 0x2755), (0x2757, 0x2757), (0x2795, 0x2797),
    (0x27B0, 0x27B0), (0x27BF, 0x27BF), (0x2B1B, 0x2B1C), (0x2B50, 0x2B50), (0x2B55, 0x2B55),
    (0x2E80, 0x303E), (0x3041, 0x33FF), (0x3400, 0x4DBF), (0x4E00, 0xA4CF), (0xA960, 0xA97F),
    (0xAC00, 0xD7A3), (0xF900, 0xFAFF), (0xFE10, 0xFE19), (0xFE30, 0xFE6F), (0xFF01, 0xFF60),
    (0xFFE0, 0xFFE6), (0x1F300, 0x1F64F), (0x1F680, 0x1F6FF), (0x1F900, 0x1F9FF),
    (0x20000, 0x2FFFD), (0x30000, 0x3FFFD),
)  # fmt: skip

_ZERO_LO = [lo for lo, _ in _ZERO]
_WIDE_LO = [lo for lo, _ in _WIDE]

_MAX_SAFE = 2**53 - 1
_ALIGNS = ("none", "left", "right", "center")
_NEWLINE = re.compile(r"\r\n|\n|\r")
_CONTROL = re.compile("[\x00-\x1f\x7f]")
_ESCAPE = re.compile(r"\\(?=\|)|\|")


def _in_ranges(table: tuple[tuple[int, int], ...], los: list[int], cp: int) -> bool:
    i = bisect_right(los, cp) - 1
    return i >= 0 and cp <= table[i][1]


def display_width(text: str) -> int:
    """Return the terminal display width of ``text``.

    Widths come from fixed range tables, not a Unicode database. Combining and
    zero-width characters count 0, East Asian wide characters and common emoji
    count 2, everything else 1.

    Raises:
        TypeError: If ``text`` is not a string.
    """
    if not isinstance(text, str):
        raise TypeError("display_width: text must be a string")
    width = 0
    for ch in text:
        cp = ord(ch)
        if cp < 0x300:
            width += 1
        elif _in_ranges(_ZERO, _ZERO_LO, cp):
            continue
        elif _in_ranges(_WIDE, _WIDE_LO, cp):
            width += 2
        else:
            width += 1
    return width


def _trim_spaces(s: str) -> str:
    start = 0
    end = len(s)
    while start < end and s[start] == " ":
        start += 1
    while end > start and s[end - 1] == " ":
        end -= 1
    return s[start:end]


def _clean(raw: str) -> str:
    s = _NEWLINE.sub("<br>", raw).replace("\t", " ")
    s = _CONTROL.sub("", s)
    s = _trim_spaces(s)
    return _ESCAPE.sub(lambda m: "\\|" if m.group() == "|" else "\\\\", s)


def _cell_text(value: object, where: str) -> str:
    if isinstance(value, str):
        return value
    if value is None:
        return ""
    if isinstance(value, bool):
        return "true" if value else "false"
    if isinstance(value, int):
        if abs(value) > _MAX_SAFE:
            raise ValueError(
                f"md_table: {where} is an integer outside the safe range; use a string"
            )
        return str(value)
    raise TypeError(f"md_table: {where} must be a string, integer, boolean or None")


def _pad(text: str, w: int, width: int, align: str) -> str:
    p = w - width
    if align == "right":
        return " " * p + text
    if align == "center":
        left = p // 2
        return " " * left + text + " " * (p - left)
    return text + " " * p


def _separator(w: int, align: str) -> str:
    if align == "left":
        return ":" + "-" * (w - 1)
    if align == "right":
        return "-" * (w - 1) + ":"
    if align == "center":
        return ":" + "-" * (w - 2) + ":"
    return "-" * w


def md_table(
    header: Sequence[str],
    rows: Iterable[Sequence[Cell]],
    *,
    align: Sequence[str] | None = None,
) -> str:
    """Render rows as a GitHub-flavoured Markdown table with padded columns.

    Pipes, backslashes before pipes and line breaks are escaped so a cell can
    never break the table. Line breaks become ``<br>``. Lines are joined with
    a line feed and there is no trailing newline.

    Raises:
        TypeError: If ``header`` is not a sequence of strings, ``rows`` is not
            an iterable of sequences, a cell is a float or other unsupported
            value, or ``align`` is not a sequence of strings.
        ValueError: If ``header`` is empty, a row or ``align`` is longer than
            the header, an alignment name is unknown, or an integer cell is
            outside the safe range (absolute value above ``2**53 - 1``).
    """
    if isinstance(header, (str, bytes)) or not isinstance(header, Sequence):
        raise TypeError("md_table: header must be a sequence of strings")
    if isinstance(rows, (str, bytes)) or not isinstance(rows, Iterable):
        raise TypeError("md_table: rows must be an iterable of sequences")
    n = len(header)
    if n == 0:
        raise ValueError("md_table: header must have at least one column")
    aligns: list[str] = []
    if align is not None:
        if isinstance(align, (str, bytes)) or not isinstance(align, Sequence):
            raise TypeError("md_table: align must be a sequence of strings")
        if len(align) > n:
            raise ValueError(
                f"md_table: align has {len(align)} entries but the header has {n} columns"
            )
        for i, a in enumerate(align):
            if not isinstance(a, str):
                raise TypeError(f"md_table: align entry {i} must be a string")
            if a not in _ALIGNS:
                raise ValueError(f'md_table: unknown alignment "{a}" at column {i}')
            aligns.append(a)
    aligns.extend(["none"] * (n - len(aligns)))

    widths = [3] * n
    grid: list[list[str]] = []
    grid_w: list[list[int]] = []

    def add_row(cells: list[str]) -> None:
        ws = [display_width(c) for c in cells]
        for i, w in enumerate(ws):
            if w > widths[i]:
                widths[i] = w
        grid.append(cells)
        grid_w.append(ws)

    head: list[str] = []
    for c, h in enumerate(header):
        if not isinstance(h, str):
            raise TypeError(f"md_table: header cell {c} must be a string")
        head.append(_clean(h))
    add_row(head)

    for r, row in enumerate(rows):
        if isinstance(row, (str, bytes)) or not isinstance(row, Sequence):
            raise TypeError(f"md_table: row {r} must be a sequence")
        if len(row) > n:
            raise ValueError(f"md_table: row {r} has {len(row)} cells but the header has {n}")
        cells = [_clean(_cell_text(v, f"cell at row {r}, column {c}")) for c, v in enumerate(row)]
        cells.extend([""] * (n - len(cells)))
        add_row(cells)

    lines: list[str] = []
    for r, cells in enumerate(grid):
        ws = grid_w[r]
        out = [_pad(cells[c], widths[c], ws[c], aligns[c]) for c in range(n)]
        lines.append("| " + " | ".join(out) + " |")
        if r == 0:
            sep = [_separator(widths[c], aligns[c]) for c in range(n)]
            lines.append("| " + " | ".join(sep) + " |")
    return "\n".join(lines)
