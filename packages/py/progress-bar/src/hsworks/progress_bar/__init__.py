"""Terminal progress bar: a pure renderer plus a thin stateful wrapper."""

from __future__ import annotations

import sys
import time
from typing import Callable

__all__ = ["ProgressBar", "create_progress_bar", "format_eta", "render_bar"]

_MAX_TOTAL = 10**12
_MAX_INT = 2**53 - 1
_DEFAULT_FORMAT = ":bar :percent :current/:total ETA :eta"
_TOKENS = ("bar", "percent", "current", "total", "eta", "elapsed")


def _int(name: str, value: object, low: int, high: int) -> int:
    if not isinstance(value, int) or isinstance(value, bool):
        raise TypeError(f"{name} must be an int")
    if value < low or value > high:
        raise ValueError(f"{name} must be between {low} and {high}")
    return value


def _code_point(name: str, value: object) -> str:
    if not isinstance(value, str):
        raise TypeError(f"{name} must be a str")
    if len(value) != 1:
        raise ValueError(f"{name} must be exactly one code point")
    return value


def _seconds(s: int | None) -> str:
    if s is None:
        return "--:--"
    if s < 3600:
        return f"{s // 60:02d}:{s % 60:02d}"
    return f"{s // 3600}:{s % 3600 // 60:02d}:{s % 60:02d}"


def format_eta(seconds: int | None) -> str:
    """Format seconds as ``MM:SS``, or ``H:MM:SS`` from one hour up.

    Args:
        seconds: Non-negative integer (at most ``2**53 - 1``), or ``None`` for unknown.

    Returns:
        ``"--:--"`` for ``None``, otherwise the formatted time.

    Raises:
        TypeError: If ``seconds`` is not an ``int`` (``bool`` included) or ``None``.
        ValueError: If ``seconds`` is negative or above ``2**53 - 1``.
    """
    if seconds is None:
        return "--:--"
    return _seconds(_int("seconds", seconds, 0, _MAX_INT))


def _draw(
    current: int,
    total: int,
    started_at: int,
    now: int,
    width: int,
    complete: str,
    incomplete: str,
    fmt: str,
) -> str:
    cur = min(current, total)
    percent = 100 if total == 0 else cur * 100 // total
    filled = width if total == 0 else cur * width // total
    elapsed_ms = max(0, now - started_at)
    eta: int | None
    if cur >= total:
        eta = 0
    elif cur == 0 or elapsed_ms == 0:
        eta = None
    else:
        eta = -(-(elapsed_ms * (total - cur)) // (cur * 1000))
    parts = []
    i = 0
    while True:
        colon = fmt.find(":", i)
        if colon == -1:
            parts.append(fmt[i:])
            return "".join(parts)
        parts.append(fmt[i:colon])
        i = colon + 1
        hit = next((t for t in _TOKENS if fmt.startswith(t, i)), None)
        if hit is None:
            parts.append(":")
            continue
        i += len(hit)
        if hit == "bar":
            parts.append(complete * filled + incomplete * (width - filled))
        elif hit == "percent":
            parts.append(f"{percent:>3}%")
        elif hit == "current":
            parts.append(str(cur))
        elif hit == "total":
            parts.append(str(total))
        elif hit == "eta":
            parts.append(_seconds(eta))
        else:
            parts.append(_seconds(elapsed_ms // 1000))


def _check_render(
    width: object, complete: object, incomplete: object, fmt: object
) -> tuple[int, str, str, str]:
    if not isinstance(fmt, str):
        raise TypeError("format must be a str")
    return (
        _int("width", width, 1, 1000),
        _code_point("complete", complete),
        _code_point("incomplete", incomplete),
        fmt,
    )


def render_bar(
    *,
    current: int,
    total: int,
    started_at: int,
    now: int,
    width: int = 20,
    complete: str = "█",
    incomplete: str = "░",
    format: str = _DEFAULT_FORMAT,
) -> str:
    """Render one progress line as a pure function of the state.

    Args:
        current: Steps done, an integer from 0 up (values above ``total`` are clamped).
        total: Total steps, an integer from 0 to ``10**12``.
        started_at: Start time in milliseconds.
        now: Current time in milliseconds.
        width: Number of bar cells, 1 to 1000.
        complete: One code point for filled cells.
        incomplete: One code point for empty cells.
        format: Template using ``:bar :percent :current :total :eta :elapsed``.

    Returns:
        The rendered line without a carriage return or newline.

    Raises:
        TypeError: If an argument has the wrong type (``bool`` and ``float`` included).
        ValueError: If an integer is out of range (``current`` below 0, ``total``
            outside 0..10**12, any integer beyond ``2**53 - 1`` in magnitude,
            ``width`` outside 1..1000) or ``complete``/``incomplete`` is not
            exactly one code point.
    """
    cur = _int("current", current, 0, _MAX_INT)
    tot = _int("total", total, 0, _MAX_TOTAL)
    start = _int("started_at", started_at, -_MAX_INT, _MAX_INT)
    stop = _int("now", now, -_MAX_INT, _MAX_INT)
    w, c, ic, f = _check_render(width, complete, incomplete, format)
    return _draw(cur, tot, start, stop, w, c, ic, f)


def _default_clock() -> int:
    return int(time.time() * 1000)


def _default_write(frame: str) -> None:
    stream = sys.stderr
    if stream is not None and stream.isatty():
        stream.write(frame)
        stream.flush()


class ProgressBar:
    """A stateful progress bar. Create it with :func:`create_progress_bar`."""

    def __init__(
        self,
        total: int,
        width: int,
        complete: str,
        incomplete: str,
        fmt: str,
        clock: Callable[[], int],
        write: Callable[[str], None] | None,
    ) -> None:
        self._total = total
        self._style = (width, complete, incomplete, fmt)
        self._clock = clock
        self._write = write
        self._started_at = self._read_clock()
        self._current = 0
        self._done = total == 0

    def _read_clock(self) -> int:
        return _int("clock()", self._clock(), -_MAX_INT, _MAX_INT)

    @property
    def current(self) -> int:
        """The current (clamped) value."""
        return self._current

    @property
    def done(self) -> bool:
        """True once ``current`` has reached ``total``."""
        return self._done

    def render(self) -> str:
        """Return the current line without writing it."""
        return _draw(self._current, self._total, self._started_at, self._read_clock(), *self._style)

    def update(self, current: int) -> None:
        """Set the current value, clamped to ``total``, and write one frame.

        Does nothing once done.

        Raises:
            TypeError: If ``current`` is not an ``int``.
            ValueError: If ``current`` is negative or above ``2**53 - 1``.
        """
        nxt = min(_int("current", current, 0, _MAX_INT), self._total)
        if self._done:
            return
        self._current = nxt
        self._done = nxt >= self._total
        if self._write is not None:
            self._write("\r" + self.render() + ("\n" if self._done else ""))

    def tick(self, delta: int = 1) -> None:
        """Advance by ``delta`` (default 1). Equivalent to ``update(current + delta)``.

        Raises:
            TypeError: If ``delta`` is not an ``int``.
            ValueError: If ``delta`` is negative or above ``2**53 - 1``.
        """
        d = _int("delta", delta, 0, _MAX_INT)
        self.update(min(self._current + d, self._total))


def create_progress_bar(
    total: int,
    *,
    width: int = 20,
    complete: str = "█",
    incomplete: str = "░",
    format: str = _DEFAULT_FORMAT,
    clock: Callable[[], int] = _default_clock,
    write: Callable[[str], None] | None = _default_write,
) -> ProgressBar:
    """Create a stateful progress bar with an injectable clock and writer.

    Args:
        total: Total steps, an integer from 0 to ``10**12``.
        width: Number of bar cells, 1 to 1000.
        complete: One code point for filled cells.
        incomplete: One code point for empty cells.
        format: Template using ``:bar :percent :current :total :eta :elapsed``.
        clock: Returns the current time in whole milliseconds.
        write: Receives each frame. ``None`` disables output. The default writes
            to ``sys.stderr`` only when it is a TTY.

    Returns:
        A :class:`ProgressBar`, done immediately when ``total`` is 0.

    Raises:
        TypeError: If an argument has the wrong type.
        ValueError: If an integer or code point argument is out of range.
    """
    w, c, ic, f = _check_render(width, complete, incomplete, format)
    tot = _int("total", total, 0, _MAX_TOTAL)
    if not callable(clock):
        raise TypeError("clock must be callable")
    if write is not None and not callable(write):
        raise TypeError("write must be callable or None")
    return ProgressBar(tot, w, c, ic, f, clock, write)
