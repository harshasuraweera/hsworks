"""Minimal command-line argument parser with flags and positionals."""

from __future__ import annotations

import re
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from typing import Union

__all__ = ["ArgsError", "ParsedArgs", "parse_args"]

FlagValue = Union[str, bool, "list[str]"]

_NAME_RE = re.compile(r"[A-Za-z0-9][A-Za-z0-9_-]*")


class ArgsError(ValueError):
    """Raised for invalid command-line input (unknown option, missing or bad value)."""


@dataclass(frozen=True)
class ParsedArgs:
    """Result of :func:`parse_args`."""

    flags: dict[str, FlagValue]
    positionals: list[str]
    rest: list[str]


def _is_name(value: str) -> bool:
    return _NAME_RE.fullmatch(value) is not None


def _is_letter(ch: str) -> bool:
    return ("a" <= ch <= "z") or ("A" <= ch <= "Z")


def _is_string_seq(value: object) -> bool:
    if isinstance(value, (str, bytes, bytearray)) or not isinstance(value, Sequence):
        return False
    return all(isinstance(item, str) for item in value)


def _check_list(value: Sequence[str], label: str) -> list[str]:
    if not _is_string_seq(value):
        raise TypeError(f"parse_args: {label} must be a sequence of strings")
    return list(value)


def _check_flag(value: object, label: str) -> bool:
    if not isinstance(value, bool):
        raise TypeError(f"parse_args: {label} must be a bool")
    return value


def parse_args(
    argv: Sequence[str],
    *,
    boolean: Sequence[str] = (),
    string: Sequence[str] = (),
    array: Sequence[str] = (),
    alias: Mapping[str, str] | None = None,
    default: Mapping[str, str | bool | Sequence[str]] | None = None,
    strict: bool = False,
    stop_at_first_positional: bool = False,
) -> ParsedArgs:
    """Parse an already-split argument list into flags, positionals and a tail.

    Args:
        argv: Arguments, for example ``sys.argv[1:]``.
        boolean: Canonical names parsed as booleans.
        string: Canonical names that take a string value.
        array: Canonical names that take a string value and may repeat.
        alias: Alias name to canonical name.
        default: Values for canonical names not seen on the command line.
        strict: When true, undeclared options raise ``ArgsError``.
        stop_at_first_positional: When true, the first positional and every
            argument after it become positionals, unparsed.

    Returns:
        ``ParsedArgs`` with ``flags``, ``positionals`` and ``rest`` (everything
        after ``--``).

    Raises:
        TypeError: If ``argv`` is not a sequence of strings, or an option has the
            wrong type.
        ValueError: If a declared name, alias or default key is invalid, an alias
            target is itself an alias, or a name is declared in two lists.
        ArgsError: For an invalid or unknown option, a missing value or a bad
            boolean value. ``ArgsError`` is a ``ValueError`` subclass.
    """
    if not _is_string_seq(argv):
        raise TypeError("parse_args: argv must be a sequence of strings")
    lists = (
        ("boolean", _check_list(boolean, "boolean")),
        ("string", _check_list(string, "string")),
        ("array", _check_list(array, "array")),
    )
    if alias is not None and not isinstance(alias, Mapping):
        raise TypeError("parse_args: alias must be a mapping")
    if default is not None and not isinstance(default, Mapping):
        raise TypeError("parse_args: default must be a mapping")
    strict = _check_flag(strict, "strict")
    stop_first = _check_flag(stop_at_first_positional, "stop_at_first_positional")

    aliases: dict[str, str] = {}
    for key, target in (alias or {}).items():
        if not isinstance(key, str) or not isinstance(target, str):
            raise TypeError(f'parse_args: alias "{key}" must map a string to a string')
        if not _is_name(key) or not _is_name(target):
            raise ValueError(f'parse_args: invalid alias "{key}" -> "{target}"')
        aliases[key] = target
    for key, target in aliases.items():
        if target in aliases:
            raise ValueError(f'parse_args: alias "{key}" targets "{target}", which is an alias')

    kinds: dict[str, str] = {}
    for list_kind, names in lists:
        for name in names:
            if not _is_name(name):
                raise ValueError(f'parse_args: invalid option name "{name}"')
            if name in aliases:
                raise ValueError(f'parse_args: "{name}" is declared but is also an alias')
            existing = kinds.get(name)
            if existing is not None and existing != list_kind:
                raise ValueError(
                    f'parse_args: "{name}" is declared as both {existing} and {list_kind}'
                )
            kinds[name] = list_kind

    defaults: list[tuple[str, FlagValue]] = []
    for key, value in (default or {}).items():
        if not isinstance(key, str) or not _is_name(key) or key in aliases:
            raise ValueError(f'parse_args: invalid default name "{key}"')
        declared = kinds.get(key)
        if declared == "boolean":
            ok = isinstance(value, bool)
        elif declared == "string":
            ok = isinstance(value, str)
        elif declared == "array":
            ok = _is_string_seq(value)
        else:
            ok = isinstance(value, (bool, str)) or _is_string_seq(value)
        if not ok:
            raise TypeError(f'parse_args: default for "{key}" has the wrong type')
        if isinstance(value, (bool, str)):
            defaults.append((key, value))
        else:
            defaults.append((key, list(value)))

    flags: dict[str, FlagValue] = {}
    seen: set[str] = set()
    positionals: list[str] = []
    rest: list[str] = []

    def store(name: str, kind: str | None, value: str | bool) -> None:
        seen.add(name)
        if kind == "array":
            current = flags.get(name)
            if isinstance(current, list):
                current.append(str(value))
            else:
                flags[name] = [str(value)]
        else:
            flags[name] = value

    n = len(argv)
    i = 0
    while i < n:
        arg = argv[i]
        i += 1
        if arg == "--":
            rest = list(argv[i:])
            break
        if arg.startswith("--"):
            eq = arg.find("=", 2)
            has_eq = eq != -1
            name = arg[2:eq] if has_eq else arg[2:]
            if not _is_name(name):
                raise ArgsError(f'parse_args: invalid option "{arg}"')
            inline = arg[eq + 1 :] if has_eq else ""
            canonical = aliases.get(name, name)
            kind = kinds.get(canonical)
            if not has_eq and kind is None and name.startswith("no-"):
                base = name[3:]
                if _is_name(base):
                    target = aliases.get(base, base)
                    target_kind = kinds.get(target)
                    if target_kind not in ("string", "array"):
                        if strict and target_kind is None:
                            raise ArgsError(f'parse_args: unknown option "--{name}"')
                        store(target, target_kind, False)
                        continue
            if strict and kind is None:
                raise ArgsError(f'parse_args: unknown option "--{name}"')
            if kind in ("string", "array"):
                value = inline
                if not has_eq:
                    if i >= n:
                        raise ArgsError(f'parse_args: option "--{name}" requires a value')
                    value = argv[i]
                    i += 1
                store(canonical, kind, value)
            elif not has_eq:
                store(canonical, kind, True)
            elif kind == "boolean":
                if inline not in ("true", "false"):
                    raise ArgsError(
                        f'parse_args: invalid value "{inline}" for boolean option "--{name}"'
                    )
                store(canonical, kind, inline == "true")
            else:
                store(canonical, kind, inline)
        elif len(arg) > 1 and arg[0] == "-" and not ("0" <= arg[1] <= "9"):
            for k in range(1, len(arg)):
                ch = arg[k]
                if not _is_letter(ch):
                    raise ArgsError(f'parse_args: invalid option "{arg}"')
                canonical = aliases.get(ch, ch)
                kind = kinds.get(canonical)
                if strict and kind is None:
                    raise ArgsError(f'parse_args: unknown option "-{ch}"')
                if kind in ("string", "array"):
                    value = arg[k + 1 :]
                    if not value:
                        if i >= n:
                            raise ArgsError(f'parse_args: option "-{ch}" requires a value')
                        value = argv[i]
                        i += 1
                    elif value[0] == "=":
                        value = value[1:]
                    store(canonical, kind, value)
                    break
                store(canonical, kind, True)
        else:
            positionals.append(arg)
            if stop_first:
                positionals.extend(argv[i:])
                i = n

    for key, dvalue in defaults:
        if key not in seen:
            flags[key] = dvalue
    for name, declared_kind in kinds.items():
        if declared_kind == "array" and name not in flags:
            flags[name] = []
    return ParsedArgs(flags=flags, positionals=positionals, rest=rest)
