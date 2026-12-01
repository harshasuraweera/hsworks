"""Estimate password strength with actionable feedback."""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass

__all__ = ["COMMON_PASSWORDS", "PasswordScore", "score_password"]

_MAX_PASSWORD_CODE_POINTS = 1024
_MAX_USER_INPUTS = 100
_MIN_USER_INPUT_LENGTH = 3
_MAX_USER_INPUT_LENGTH = 64
_COMMON_DICT_COST = 7
_USER_DICT_COST = 5

_WARNING_COMMON = "This is a very common password."
_WARNING_USER = "This password is based on personal information."
_WARNING_REPEAT = "Repeated characters are easy to guess."
_WARNING_SEQUENCE = "Sequences like abc or 6543 are easy to guess."

_SUGGEST_LENGTH = "Use at least 12 characters."
_SUGGEST_MIX = "Mix uppercase, lowercase, digits and symbols."
_SUGGEST_REPEAT = "Avoid repeated characters."
_SUGGEST_SEQUENCE = "Avoid sequences like abc or 123."
_SUGGEST_COMMON = "Avoid common words and personal information."

COMMON_PASSWORDS: tuple[str, ...] = (
    "password",
    "123456",
    "12345678",
    "123456789",
    "1234567890",
    "1234567",
    "12345",
    "1234",
    "111111",
    "000000",
    "123123",
    "654321",
    "666666",
    "121212",
    "112233",
    "123321",
    "7777777",
    "987654321",
    "qwerty",
    "qwerty123",
    "qwertyuiop",
    "asdfgh",
    "asdfghjkl",
    "zxcvbnm",
    "1qaz2wsx",
    "qazwsx",
    "abc123",
    "abcd1234",
    "password1",
    "password123",
    "passw0rd",
    "admin",
    "admin123",
    "administrator",
    "root",
    "toor",
    "welcome",
    "welcome1",
    "login",
    "letmein",
    "master",
    "monkey",
    "dragon",
    "football",
    "baseball",
    "soccer",
    "hockey",
    "shadow",
    "sunshine",
    "princess",
    "iloveyou",
    "trustno1",
    "superman",
    "batman",
    "michael",
    "jordan",
    "charlie",
    "ashley",
    "jennifer",
    "hello",
    "freedom",
    "whatever",
    "starwars",
    "access",
    "secret",
    "changeme",
    "default",
    "test",
    "guest",
    "mustang",
    "computer",
    "internet",
    "cheese",
    "summer",
    "winter",
    "flower",
    "hunter",
    "ranger",
    "killer",
    "pepper",
    "cookie",
    "coffee",
    "banana",
    "orange",
    "purple",
    "silver",
    "golden",
    "tigger",
    "buster",
    "thomas",
    "robert",
    "daniel",
    "joshua",
    "matthew",
    "andrew",
    "hannah",
    "jessica",
    "letmein1",
    "qwertyui",
    "1q2w3e4r",
)

_LEET_MAP: dict[int, int] = {
    0x40: 0x61,  # '@' -> 'a'
    0x34: 0x61,  # '4' -> 'a'
    0x33: 0x65,  # '3' -> 'e'
    0x31: 0x69,  # '1' -> 'i'
    0x21: 0x69,  # '!' -> 'i'
    0x30: 0x6F,  # '0' -> 'o'
    0x24: 0x73,  # '$' -> 's'
    0x35: 0x73,  # '5' -> 's'
    0x37: 0x74,  # '7' -> 't'
}

_DictEntry = tuple[tuple[int, ...], int, str]


@dataclass(frozen=True)
class PasswordScore:
    """Result returned by :func:`score_password`."""

    score: int
    bits: int
    warning: str
    suggestions: tuple[str, ...]


def _ascii_lower_cp(cp: int) -> int:
    return cp + 0x20 if 0x41 <= cp <= 0x5A else cp


def _to_lower_cps(text: str) -> tuple[int, ...]:
    return tuple(_ascii_lower_cp(ord(ch)) for ch in text)


def _build_common_buckets() -> dict[int, list[_DictEntry]]:
    buckets: dict[int, list[_DictEntry]] = {}
    for word in COMMON_PASSWORDS:
        cps = _to_lower_cps(word)
        if len(cps) < 4:
            continue
        buckets.setdefault(cps[0], []).append((cps, _COMMON_DICT_COST, "common"))
    for entries in buckets.values():
        entries.sort(key=lambda entry: len(entry[0]), reverse=True)
    return buckets


_COMMON_BY_FIRST = _build_common_buckets()


def _parse_user_entries(user_inputs: Sequence[str]) -> list[_DictEntry]:
    entries: list[_DictEntry] = []
    for raw in user_inputs:
        if not isinstance(raw, str):
            raise TypeError("score_password: user_inputs must contain only strings")
        cps = _to_lower_cps(raw)
        if _MIN_USER_INPUT_LENGTH <= len(cps) <= _MAX_USER_INPUT_LENGTH:
            entries.append((cps, _USER_DICT_COST, "user"))
    return entries


def _matches_at(arr: list[int], pos: int, target: tuple[int, ...]) -> bool:
    tlen = len(target)
    if pos + tlen > len(arr) or arr[pos] != target[0]:
        return False
    return tuple(arr[pos : pos + tlen]) == target


def _find_best_dict_match(
    lc: list[int],
    m: list[int],
    pos: int,
    user_entries: list[_DictEntry],
) -> _DictEntry | None:
    best: _DictEntry | None = None

    def check_bucket(bucket: list[_DictEntry] | None) -> None:
        nonlocal best
        if not bucket:
            return
        for entry in bucket:
            if best is not None and len(entry[0]) <= len(best[0]):
                break
            if _matches_at(lc, pos, entry[0]) or _matches_at(m, pos, entry[0]):
                best = entry
                break

    check_bucket(_COMMON_BY_FIRST.get(lc[pos]))
    if m[pos] != lc[pos]:
        check_bucket(_COMMON_BY_FIRST.get(m[pos]))

    for entry in user_entries:
        if best is not None:
            if len(entry[0]) < len(best[0]):
                continue
            if len(entry[0]) == len(best[0]) and entry[1] >= best[1]:
                continue
        if _matches_at(lc, pos, entry[0]) or _matches_at(m, pos, entry[0]):
            best = entry

    return best


def _sequence_length_at(lc: list[int], pos: int) -> int:
    n = len(lc)
    if pos + 2 >= n:
        return 0

    first = lc[pos]
    if 0x61 <= first <= 0x7A:
        lo, hi = 0x61, 0x7A
    elif 0x30 <= first <= 0x39:
        lo, hi = 0x30, 0x39
    else:
        return 0

    second = lc[pos + 1]
    step = second - first
    if step not in (1, -1) or not (lo <= second <= hi):
        return 0

    end = pos + 2
    while end < n and lo <= lc[end] <= hi and lc[end] - lc[end - 1] == step:
        end += 1
    length = end - pos
    return length if length >= 3 else 0


def _repeat_length_at(lc: list[int], pos: int) -> int:
    n = len(lc)
    ch = lc[pos]
    end = pos + 1
    while end < n and lc[end] == ch:
        end += 1
    length = end - pos
    return length if length >= 3 else 0


def _score_from_bits(bits: int) -> int:
    if bits < 20:
        return 0
    if bits < 32:
        return 1
    if bits < 44:
        return 2
    if bits < 60:
        return 3
    return 4


def _warning_for_single_token(kind: str) -> str:
    if kind == "common":
        return _WARNING_COMMON
    if kind == "user":
        return _WARNING_USER
    if kind == "repeat":
        return _WARNING_REPEAT
    if kind == "sequence":
        return _WARNING_SEQUENCE
    return ""


def score_password(password: str, *, user_inputs: Sequence[str] = ()) -> PasswordScore:
    """Estimate the strength of ``password`` as a 0-4 score with feedback.

    This is a deterministic heuristic intended for client-side hints, not a
    security guarantee.

    Args:
        password: Password string to evaluate (at most 1024 code points).
        user_inputs: Optional personal/contextual terms (at most 100 entries;
            entries outside 3-64 code points are ignored).

    Raises:
        TypeError: If ``password`` is not a string, or ``user_inputs`` is not a
            sequence of strings.
        ValueError: If ``password`` exceeds 1024 code points or ``user_inputs``
            contains more than 100 entries.
    """
    if not isinstance(password, str):
        raise TypeError(
            f"score_password: expected password to be a str, got {type(password).__name__}"
        )
    if isinstance(user_inputs, (str, bytes, bytearray)) or not isinstance(user_inputs, Sequence):
        raise TypeError("score_password: user_inputs must be a sequence of strings")
    if len(user_inputs) > _MAX_USER_INPUTS:
        raise ValueError(
            f"score_password: user_inputs must contain at most {_MAX_USER_INPUTS} items"
        )
    user_entries = _parse_user_entries(user_inputs)

    if len(password) > _MAX_PASSWORD_CODE_POINTS:
        raise ValueError(
            f"score_password: password must be at most {_MAX_PASSWORD_CODE_POINTS} code points"
        )

    has_lower = False
    has_upper = False
    has_digit = False
    has_symbol = False
    has_other = False
    lc: list[int] = []
    m: list[int] = []

    for ch in password:
        cp = ord(ch)
        if 0x61 <= cp <= 0x7A:
            has_lower = True
        elif 0x41 <= cp <= 0x5A:
            has_upper = True
        elif 0x30 <= cp <= 0x39:
            has_digit = True
        elif 0x20 <= cp <= 0x7E:
            has_symbol = True
        else:
            has_other = True

        lowered = _ascii_lower_cp(cp)
        lc.append(lowered)
        m.append(_LEET_MAP.get(lowered, lowered))

    pool = (
        (26 if has_lower else 0)
        + (26 if has_upper else 0)
        + (10 if has_digit else 0)
        + (33 if has_symbol else 0)
        + (100 if has_other else 0)
    )
    bpc = 0 if pool == 0 else (pool - 1).bit_length()

    bits = 0
    token_count = 0
    last_kind = "single"
    has_repeat = False
    has_sequence = False
    has_dict = False

    n = len(lc)
    pos = 0
    while pos < n:
        dict_match = _find_best_dict_match(lc, m, pos, user_entries)
        seq_len = _sequence_length_at(lc, pos)
        rep_len = _repeat_length_at(lc, pos)

        best_len = 0
        best_cost = 0
        best_kind = "single"

        if dict_match is not None:
            best_len = len(dict_match[0])
            best_cost = dict_match[1]
            best_kind = dict_match[2]
        if seq_len > best_len:
            best_len = seq_len
            best_cost = bpc + seq_len.bit_length() + 1
            best_kind = "sequence"
        if rep_len > best_len:
            best_len = rep_len
            best_cost = bpc + rep_len.bit_length()
            best_kind = "repeat"
        if best_len == 0:
            best_len = 1
            best_cost = bpc
            best_kind = "single"

        bits += best_cost
        token_count += 1
        last_kind = best_kind
        if best_kind == "repeat":
            has_repeat = True
        elif best_kind == "sequence":
            has_sequence = True
        elif best_kind in ("common", "user"):
            has_dict = True

        pos += best_len

    score = _score_from_bits(bits)
    warning = _warning_for_single_token(last_kind) if token_count == 1 else ""

    suggestions: list[str] = []
    if score < 4:
        if n < 12:
            suggestions.append(_SUGGEST_LENGTH)
        group_count = (
            (1 if has_lower else 0)
            + (1 if has_upper else 0)
            + (1 if has_digit else 0)
            + (1 if (has_symbol or has_other) else 0)
        )
        if group_count < 3:
            suggestions.append(_SUGGEST_MIX)
        if has_repeat:
            suggestions.append(_SUGGEST_REPEAT)
        if has_sequence:
            suggestions.append(_SUGGEST_SEQUENCE)
        if has_dict:
            suggestions.append(_SUGGEST_COMMON)

    return PasswordScore(
        score=score,
        bits=bits,
        warning=warning,
        suggestions=tuple(suggestions),
    )
