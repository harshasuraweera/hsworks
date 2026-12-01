"""Leveled, structured logger with JSON and pretty output."""

from __future__ import annotations

import json
import math
import sys
import time
from collections.abc import Callable, Mapping, Sequence
from datetime import datetime, timedelta, timezone
from typing import NoReturn

__all__ = ["Logger", "create_logger"]

_LEVEL_NUMBERS: dict[str, int] = {
    "trace": 10,
    "debug": 20,
    "info": 30,
    "warn": 40,
    "error": 50,
    "fatal": 60,
    "silent": 70,
}

_LOG_LEVELS = frozenset({"trace", "debug", "info", "warn", "error", "fatal"})

_PRETTY_LEVELS: dict[str, str] = {
    "trace": "TRACE",
    "debug": "DEBUG",
    "info": "INFO ",
    "warn": "WARN ",
    "error": "ERROR",
    "fatal": "FATAL",
}

_RESERVED_KEYS = frozenset({"time", "level", "name", "msg"})
_MAX_TIMESTAMP_MS = 253_402_300_799_999
_MAX_DEPTH = 8
_EPOCH = datetime(1970, 1, 1, tzinfo=timezone.utc)


def _default_clock() -> float:
    return int(time.time() * 1000)


def _default_write(line: str) -> None:
    sys.stdout.write(f"{line}\n")


def _encode_string(value: str) -> str:
    return json.dumps(value, ensure_ascii=False)


def _encode_float(value: float) -> str:
    if not math.isfinite(value):
        return "null"
    if value == 0.0:
        return "0"
    if abs(value) < 1e15 and value.is_integer():
        return str(int(value))
    text = repr(value)
    if "e" in text:
        mantissa, exp = text.split("e", 1)
        sign = exp[0]
        digits = exp[1:].lstrip("0") or "0"
        return f"{mantissa}e{sign}{digits}"
    return text


def _encode_json_value(value: object, depth: int) -> str:
    if value is None:
        return "null"
    if isinstance(value, bool):
        return "true" if value else "false"
    if isinstance(value, int):
        return str(value)
    if isinstance(value, float):
        return _encode_float(value)
    if isinstance(value, str):
        return _encode_string(value)
    if depth > _MAX_DEPTH:
        return '"[MaxDepth]"'
    if isinstance(value, BaseException):
        name = _encode_string(type(value).__name__)
        message = _encode_string(str(value))
        return f'{{"name":{name},"message":{message}}}'
    if isinstance(value, (list, tuple)):
        items = [_encode_json_value(item, depth + 1) for item in value]
        return "[" + ",".join(items) + "]"
    if isinstance(value, Mapping):
        entries: list[str] = []
        for k, v in value.items():
            if not isinstance(k, str):
                raise TypeError(f"field keys must be str, got {type(k).__name__}")
            entries.append(f"{_encode_string(k)}:{_encode_json_value(v, depth + 1)}")
        return "{" + ",".join(entries) + "}"
    return _encode_string(str(value))


def _clone_field_value(value: object, depth: int) -> object:
    if value is None or isinstance(value, (bool, int, float, str)):
        return value
    if depth > _MAX_DEPTH:
        return "[MaxDepth]"
    if isinstance(value, BaseException):
        return value
    if isinstance(value, (list, tuple)):
        return [_clone_field_value(item, depth + 1) for item in value]
    if isinstance(value, Mapping):
        cloned: dict[str, object] = {}
        for k, v in value.items():
            if not isinstance(k, str):
                raise TypeError(f"field keys must be str, got {type(k).__name__}")
            cloned[k] = _clone_field_value(v, depth + 1)
        return cloned
    return value


def _merge_fields(
    target: dict[str, object],
    source: Mapping[str, object],
    redact: frozenset[str],
    snapshot_values: bool,
) -> None:
    for key, val in source.items():
        if not isinstance(key, str):
            raise TypeError(f"field keys must be str, got {type(key).__name__}")
        if key in _RESERVED_KEYS:
            continue
        if key in redact:
            target[key] = "[REDACTED]"
        elif snapshot_values:
            target[key] = _clone_field_value(val, 1)
        else:
            target[key] = val


class Logger:
    """Immutable leveled, structured logger.

    Construct instances with :func:`create_logger` or :meth:`child`.
    """

    __slots__ = ("_clock", "_fields", "_format", "_name", "_redact", "_threshold", "_write")

    _clock: Callable[[], float]
    _fields: dict[str, object]
    _format: str
    _name: str | None
    _redact: frozenset[str]
    _threshold: int
    _write: Callable[[str], None]

    def __init__(
        self,
        *,
        threshold: int,
        format: str,
        name: str | None,
        fields: dict[str, object],
        redact: frozenset[str],
        clock: Callable[[], float],
        write: Callable[[str], None],
    ) -> None:
        object.__setattr__(self, "_threshold", threshold)
        object.__setattr__(self, "_format", format)
        object.__setattr__(self, "_name", name)
        object.__setattr__(self, "_fields", fields)
        object.__setattr__(self, "_redact", redact)
        object.__setattr__(self, "_clock", clock)
        object.__setattr__(self, "_write", write)

    def __setattr__(self, name: str, value: object) -> NoReturn:
        raise AttributeError("Logger instances are immutable")

    def __delattr__(self, name: str) -> NoReturn:
        raise AttributeError("Logger instances are immutable")

    def _emit(self, level: str, msg: str, fields: Mapping[str, object] | None = None) -> None:
        if not isinstance(msg, str):
            raise TypeError(f"msg must be str, got {type(msg).__name__}")
        if fields is not None and not isinstance(fields, Mapping):
            raise TypeError(f"fields must be a Mapping or None, got {type(fields).__name__}")

        if _LEVEL_NUMBERS[level] < self._threshold:
            return

        raw_time = self._clock()
        if isinstance(raw_time, bool) or not isinstance(raw_time, (int, float)):
            raise TypeError(f"clock must return a finite number, got {type(raw_time).__name__}")
        if isinstance(raw_time, float):
            if not math.isfinite(raw_time):
                raise TypeError(f"clock must return a finite number, got {raw_time!r}")
            ms = math.floor(raw_time)
        else:
            ms = raw_time

        if ms < 0 or ms > _MAX_TIMESTAMP_MS:
            raise ValueError(f"clock timestamp {ms} is out of range [0, {_MAX_TIMESTAMP_MS}]")

        sec, millis = divmod(ms, 1000)
        dt = _EPOCH + timedelta(seconds=sec)
        iso = (
            f"{dt.year:04d}-{dt.month:02d}-{dt.day:02d}"
            f"T{dt.hour:02d}:{dt.minute:02d}:{dt.second:02d}.{millis:03d}Z"
        )

        merged: dict[str, object]
        if fields is not None:
            merged = dict(self._fields)
            _merge_fields(merged, fields, self._redact, snapshot_values=False)
        else:
            merged = self._fields

        if self._format == "json":
            parts = [
                f'"time":{_encode_string(iso)}',
                f'"level":{_encode_string(level)}',
            ]
            if self._name is not None:
                parts.append(f'"name":{_encode_string(self._name)}')
            parts.append(f'"msg":{_encode_string(msg)}')
            for key, val in merged.items():
                encoded = '"[REDACTED]"' if key in self._redact else _encode_json_value(val, 1)
                parts.append(f"{_encode_string(key)}:{encoded}")
            line = "{" + ",".join(parts) + "}"
        else:
            time_part = f"{dt.hour:02d}:{dt.minute:02d}:{dt.second:02d}.{millis:03d}"
            level_part = _PRETTY_LEVELS[level]
            name_part = f"[{self._name}] " if self._name is not None else ""
            parts = [f"{time_part} {level_part} {name_part}{msg}"]
            for key, val in merged.items():
                encoded = '"[REDACTED]"' if key in self._redact else _encode_json_value(val, 1)
                parts.append(f" {key}={encoded}")
            line = "".join(parts).rstrip(" ")

        self._write(line)

    def trace(self, msg: str, fields: Mapping[str, object] | None = None) -> None:
        """Emit a log entry at ``trace`` level."""
        self._emit("trace", msg, fields)

    def debug(self, msg: str, fields: Mapping[str, object] | None = None) -> None:
        """Emit a log entry at ``debug`` level."""
        self._emit("debug", msg, fields)

    def info(self, msg: str, fields: Mapping[str, object] | None = None) -> None:
        """Emit a log entry at ``info`` level."""
        self._emit("info", msg, fields)

    def warn(self, msg: str, fields: Mapping[str, object] | None = None) -> None:
        """Emit a log entry at ``warn`` level."""
        self._emit("warn", msg, fields)

    def error(self, msg: str, fields: Mapping[str, object] | None = None) -> None:
        """Emit a log entry at ``error`` level."""
        self._emit("error", msg, fields)

    def fatal(self, msg: str, fields: Mapping[str, object] | None = None) -> None:
        """Emit a log entry at ``fatal`` level."""
        self._emit("fatal", msg, fields)

    def child(self, fields: Mapping[str, object]) -> Logger:
        """Return a new logger inheriting all options with merged base fields.

        Args:
            fields: Base fields to merge onto this logger's fields.

        Returns:
            A new immutable :class:`Logger`.

        Raises:
            TypeError: If ``fields`` is not a Mapping or contains non-string keys.
        """
        if not isinstance(fields, Mapping):
            raise TypeError(f"fields must be a Mapping, got {type(fields).__name__}")
        next_fields = dict(self._fields)
        _merge_fields(next_fields, fields, self._redact, snapshot_values=True)
        return Logger(
            threshold=self._threshold,
            format=self._format,
            name=self._name,
            fields=next_fields,
            redact=self._redact,
            clock=self._clock,
            write=self._write,
        )

    def is_level_enabled(self, level: str) -> bool:
        """Return ``True`` if entries at ``level`` would be emitted.

        Args:
            level: One of ``trace``, ``debug``, ``info``, ``warn``, ``error``, ``fatal``.

        Raises:
            TypeError: If ``level`` is not a ``str``.
            ValueError: If ``level`` is not a recognized log level.
        """
        if not isinstance(level, str):
            raise TypeError(f"level must be str, got {type(level).__name__}")
        if level not in _LOG_LEVELS:
            raise ValueError(f"unknown log level: {level!r}")
        return _LEVEL_NUMBERS[level] >= self._threshold


def create_logger(
    *,
    level: str = "info",
    format: str = "json",
    name: str | None = None,
    fields: Mapping[str, object] | None = None,
    redact: Sequence[str] = (),
    clock: Callable[[], float] | None = None,
    write: Callable[[str], None] | None = None,
) -> Logger:
    """Create a leveled, structured :class:`Logger`.

    Args:
        level: Minimum level to emit (``trace``, ``debug``, ``info``, ``warn``,
            ``error``, ``fatal``, or ``silent``). Defaults to ``"info"``.
        format: Output line format (``"json"`` or ``"pretty"``). Defaults to ``"json"``.
        name: Optional logger name included in emitted lines.
        fields: Base fields attached to every log entry.
        redact: Top-level field keys whose values are masked as ``"[REDACTED]"``.
        clock: Callable returning epoch milliseconds. Defaults to ``int(time.time() * 1000)``.
        write: Callable receiving one formatted line without trailing newline.
            Defaults to writing ``line + "\\n"`` to ``sys.stdout``.

    Returns:
        An immutable :class:`Logger` instance.

    Raises:
        TypeError: If any argument or ``redact`` entry has an invalid type.
        ValueError: If ``level`` or ``format`` is not a recognized value.
    """
    if not isinstance(level, str):
        raise TypeError(f"level must be str, got {type(level).__name__}")
    if level not in _LEVEL_NUMBERS:
        raise ValueError(f"unknown log level: {level!r}")

    if not isinstance(format, str):
        raise TypeError(f"format must be str, got {type(format).__name__}")
    if format not in ("json", "pretty"):
        raise ValueError(f"unknown format: {format!r}")

    if name is not None and not isinstance(name, str):
        raise TypeError(f"name must be str or None, got {type(name).__name__}")

    if isinstance(redact, (str, bytes, bytearray)) or not isinstance(redact, Sequence):
        raise TypeError(f"redact must be a sequence of str, got {type(redact).__name__}")
    redact_items: list[str] = []
    for i, entry in enumerate(redact):
        if not isinstance(entry, str):
            raise TypeError(f"redact entry at index {i} must be str, got {type(entry).__name__}")
        redact_items.append(entry)
    redact_set = frozenset(redact_items)

    if clock is not None and not callable(clock):
        raise TypeError(f"clock must be callable or None, got {type(clock).__name__}")

    if write is not None and not callable(write):
        raise TypeError(f"write must be callable or None, got {type(write).__name__}")

    if fields is not None and not isinstance(fields, Mapping):
        raise TypeError(f"fields must be a Mapping or None, got {type(fields).__name__}")

    base_fields: dict[str, object] = {}
    if fields is not None:
        _merge_fields(base_fields, fields, redact_set, snapshot_values=True)

    return Logger(
        threshold=_LEVEL_NUMBERS[level],
        format=format,
        name=name,
        fields=base_fields,
        redact=redact_set,
        clock=_default_clock if clock is None else clock,
        write=_default_write if write is None else write,
    )
