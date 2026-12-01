# Adversarial tests. Time bounds are generous absolute limits (10x or more headroom).
from __future__ import annotations

import time
from collections.abc import Callable
from typing import Any, TypeVar

import pytest
from hsworks.args_lite import ArgsError, parse_args

T = TypeVar("T")
BOUND_SECONDS = 10.0


def timed(fn: Callable[[], T]) -> T:
    start = time.perf_counter()
    try:
        return fn()
    finally:
        assert time.perf_counter() - start < BOUND_SECONDS


def test_100k_arguments() -> None:
    argv = [f"--k{i % 50}={i}" if i % 3 == 0 else f"p{i}" for i in range(100_000)]
    result = timed(lambda: parse_args(argv))
    assert len(result.positionals) == 100_000 - 33_334


def test_100k_array_appends_and_long_values() -> None:
    argv = ["--inc", "v"] * 100_000
    result = timed(lambda: parse_args(argv, array=["inc"]))
    assert len(result.flags["inc"]) == 100_000
    big = "x" * 200_000
    r2 = timed(lambda: parse_args([f"--out={big}", "--", big], string=["out"]))
    assert len(r2.flags["out"]) == 200_000
    assert len(r2.rest[0]) == 200_000


def test_long_invalid_names() -> None:
    for arg in (f"--{'a-' * 100_000}!", f"-{'a' * 100_000}1", f"--{'-' * 100_000}"):
        with pytest.raises(ArgsError):
            timed(lambda arg=arg: parse_args([arg]))  # type: ignore[misc]


def test_long_cluster_and_equals() -> None:
    result = timed(lambda: parse_args([f"-{'a' * 100_000}"]))
    assert result.flags["a"] is True
    r2 = timed(lambda: parse_args([f"--k={'=' * 100_000}"]))
    assert len(r2.flags["k"]) == 100_000


def test_long_no_chain() -> None:
    result = timed(lambda: parse_args([f"--{'no-' * 30_000}x"]))
    assert len(result.flags) == 1


def test_prototype_like_names_are_ordinary() -> None:
    argv = ["--constructor=1", "--prototype", "--toString=x", "--valueOf", "--hasOwnProperty=2"]
    result = parse_args(argv, alias={"c": "constructor"})
    assert sorted(result.flags) == [
        "constructor",
        "hasOwnProperty",
        "prototype",
        "toString",
        "valueOf",
    ]


def test_dunder_names_rejected() -> None:
    with pytest.raises(ArgsError):
        parse_args(["--__proto__=x"])
    with pytest.raises(ArgsError):
        parse_args(["--__proto__"])
    with pytest.raises(ValueError):
        parse_args([], boolean=["__proto__"])
    with pytest.raises(ValueError):
        parse_args([], alias={"a": "__proto__"})


def test_declared_prototype_like_names() -> None:
    result = parse_args(
        ["-c", "v", "--toString", "a"],
        string=["constructor"],
        array=["toString"],
        alias={"c": "constructor"},
    )
    assert result.flags == {"constructor": "v", "toString": ["a"]}
    assert parse_args([], array=["constructor"]).flags == {"constructor": []}


def test_numeric_looking_values_stay_strings() -> None:
    big = "9007199254740993"
    result = parse_args([f"--n={big}", "--m", "1e999", "-5", "--x=NaN"], string=["m"])
    assert result.flags == {"n": big, "m": "1e999", "x": "NaN"}
    assert result.positionals == ["-5"]


TOKENS = [
    "-", "--", "-a", "-b", "-ab", "-c", "-cv", "-v", "-o", "-ofile", "-o=x", "-5", "-1.5", "-é",
    "-a1", "--a", "--b=true", "--b=false", "--b=maybe", "--c", "--c=1", "--out", "--out=",
    "--out=a=b", "--inc", "--inc=x,y", "--no-a", "--no-out", "--no-", "--no-zz", "--x", "--x=1",
    "--verbose", "--=x", "---x", "--_x", "--A", "--a b", "p", "q", "", "x y", "ñ", "=",
    "--constructor", "--toString=1", "-vq", "-qo",
]  # fmt: skip

FUZZ_OPTIONS: list[dict[str, Any]] = [
    {},
    {
        "boolean": ["a", "b", "verbose"],
        "string": ["out", "o"],
        "array": ["inc", "c"],
        "alias": {"v": "verbose"},
    },
    {
        "strict": True,
        "boolean": ["a", "b", "verbose"],
        "string": ["out"],
        "array": ["inc"],
        "alias": {"v": "verbose", "c": "inc", "o": "out"},
    },
    {
        "stop_at_first_positional": True,
        "boolean": ["a"],
        "default": {"a": True, "zz": "d", "inc": ["k"]},
    },
]


def show(value: Any) -> str:
    if isinstance(value, list):
        return "[" + "\x1f".join(value) + "]"
    if isinstance(value, bool):
        return "b" + ("true" if value else "false")
    return "s" + value


def _js(e: Exception) -> str:
    return str(e).replace("parse_args:", "parseArgs:", 1)


def serialize(argv: list[str], options: dict[str, Any]) -> str:
    try:
        r = parse_args(argv, **options)
    except ArgsError as e:
        return f"EArgsError:{_js(e)}"
    except TypeError as e:
        return f"ETypeError:{_js(e)}"
    except ValueError as e:
        return f"ERangeError:{_js(e)}"
    parts = [f"{k}={show(r.flags[k])}" for k in sorted(r.flags)]
    return "F" + "\x1e".join(parts) + "|P" + "\x1f".join(r.positionals) + "|R" + "\x1f".join(r.rest)


def fnv(text: str, h: int) -> int:
    for ch in text:
        h ^= ord(ch)
        h = (h * 16777619) & 0xFFFFFFFF
    return h


def test_matches_shared_fuzz_digest() -> None:
    state = 12345

    def nxt(m: int) -> int:
        nonlocal state
        state = (state * 1103515245 + 12345) & 0x7FFFFFFF
        return (state >> 8) % m

    h = 2166136261
    errors = 0
    for _ in range(3000):
        argv = [TOKENS[nxt(len(TOKENS))] for _ in range(nxt(7))]
        out = serialize(argv, FUZZ_OPTIONS[nxt(len(FUZZ_OPTIONS))])
        if out.startswith("E"):
            errors += 1
        h = fnv(out + "\n", h)
    assert errors > 100
    assert h == 1666107315
