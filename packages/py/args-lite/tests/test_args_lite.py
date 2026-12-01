# Spec: parse_args(argv, *, boolean, string, array, alias, default, strict, ...)
# Same vectors as packages/js/args-lite/test/index.test.ts.
from __future__ import annotations

from typing import Any

import pytest
from hsworks.args_lite import ArgsError, ParsedArgs, parse_args

# (label, argv, options, flags, positionals, rest)
VECTORS: list[tuple[str, list[str], dict[str, Any], dict[str, Any], list[str], list[str]]] = [
    ("positionals", ["a", "b"], {}, {}, ["a", "b"], []),
    ("loose flag", ["--verbose"], {}, {"verbose": True}, [], []),
    ("string next", ["--out", "x.txt"], {"string": ["out"]}, {"out": "x.txt"}, [], []),
    ("string eq", ["--out=x=y"], {"string": ["out"]}, {"out": "x=y"}, [], []),
    ("cluster", ["-ab"], {"boolean": ["a", "b"]}, {"a": True, "b": True}, [], []),
    ("short attached", ["-ofile"], {"string": ["o"]}, {"o": "file"}, [], []),
    ("short eq", ["-o=file"], {"string": ["o"]}, {"o": "file"}, [], []),
    ("short next", ["-o", "file"], {"string": ["o"]}, {"o": "file"}, [], []),
    ("negation", ["--no-color"], {}, {"color": False}, [], []),
    ("double dash", ["--", "--x", "y"], {}, {}, [], ["--x", "y"]),
    ("numbers and dash", ["-5", "-", "x"], {}, {}, ["-5", "-", "x"], []),
    ("array", ["--inc", "a", "--inc", "b"], {"array": ["inc"]}, {"inc": ["a", "b"]}, [], []),
    ("array empty", [], {"array": ["inc"]}, {"inc": []}, [], []),
    (
        "alias",
        ["-v"],
        {"boolean": ["verbose"], "alias": {"v": "verbose"}},
        {"verbose": True},
        [],
        [],
    ),
    ("dash value", ["--out", "-x"], {"string": ["out"]}, {"out": "-x"}, [], []),
    (
        "default",
        [],
        {"string": ["level"], "default": {"level": "info"}},
        {"level": "info"},
        [],
        [],
    ),
    (
        "stop",
        ["--a", "cmd", "--b"],
        {"stop_at_first_positional": True},
        {"a": True},
        ["cmd", "--b"],
        [],
    ),
    ("bool false", ["--a=false"], {"boolean": ["a"]}, {"a": False}, [], []),
    ("loose last wins", ["--x=1", "--x=2"], {}, {"x": "2"}, [], []),
    ("empty argv", [], {}, {}, [], []),
    ("double dash only", ["--"], {}, {}, [], []),
    ("double dash last", ["a", "--"], {}, {}, ["a"], []),
    ("empty value", ["--out="], {"string": ["out"]}, {"out": ""}, [], []),
    (
        "unicode value",
        ["--name=héllo 日本 🎉"],
        {},
        {"name": "héllo 日本 🎉"},
        [],
        [],
    ),
    ("digit value", ["--out", "-5"], {"string": ["out"]}, {"out": "-5"}, [], []),
    ("negative float", ["-1.5"], {}, {}, ["-1.5"], []),
    (
        "alias twice",
        ["-v", "-v"],
        {"boolean": ["verbose"], "alias": {"v": "verbose"}},
        {"verbose": True},
        [],
        [],
    ),
    (
        "long alias value",
        ["--out", "a"],
        {"string": ["output"], "alias": {"out": "output"}},
        {"output": "a"},
        [],
        [],
    ),
    ("array eq comma", ["--inc=a,b"], {"array": ["inc"]}, {"inc": ["a,b"]}, [], []),
    (
        "array short",
        ["-i", "a", "-ib"],
        {"array": ["inc"], "alias": {"i": "inc"}},
        {"inc": ["a", "b"]},
        [],
        [],
    ),
    (
        "short value ends cluster",
        ["-vofile", "-q"],
        {"boolean": ["v", "q"], "string": ["o"]},
        {"v": True, "o": "file", "q": True},
        [],
        [],
    ),
    ("short empty eq", ["-o="], {"string": ["o"]}, {"o": ""}, [], []),
    ("short double eq", ["-o==x"], {"string": ["o"]}, {"o": "=x"}, [], []),
    (
        "negation of alias",
        ["--no-v"],
        {"boolean": ["verbose"], "alias": {"v": "verbose"}},
        {"verbose": False},
        [],
        [],
    ),
    (
        "negation of boolean",
        ["--no-color"],
        {"boolean": ["color"], "default": {"color": True}},
        {"color": False},
        [],
        [],
    ),
    ("declared no- name", ["--no-color"], {"boolean": ["no-color"]}, {"no-color": True}, [], []),
    ("negation of string is loose", ["--no-out"], {"string": ["out"]}, {"no-out": True}, [], []),
    ("negation with eq is loose", ["--no-x=1"], {}, {"no-x": "1"}, [], []),
    ("bare no- is loose", ["--no-"], {}, {"no-": True}, [], []),
    ("uppercase No- is loose", ["--No-color"], {}, {"No-color": True}, [], []),
    ("no case folding", ["--dry-run"], {}, {"dry-run": True}, [], []),
    ("constructor key", ["--constructor"], {}, {"constructor": True}, [], []),
    (
        "default not applied when seen",
        ["--level=x"],
        {"string": ["level"], "default": {"level": "info"}},
        {"level": "x"},
        [],
        [],
    ),
    ("default array", [], {"array": ["inc"], "default": {"inc": ["a"]}}, {"inc": ["a"]}, [], []),
    ("default loose boolean", [], {"default": {"x": True}}, {"x": True}, [], []),
    ("default loose array", [], {"default": {"x": ["a"]}}, {"x": ["a"]}, [], []),
    (
        "stop keeps dashdash",
        ["a", "--", "b"],
        {"stop_at_first_positional": True},
        {},
        ["a", "--", "b"],
        [],
    ),
    ("stop dashdash first", ["--", "a"], {"stop_at_first_positional": True}, {}, [], ["a"]),
    ("stop on dash", ["-", "--x"], {"stop_at_first_positional": True}, {}, ["-", "--x"], []),
    ("rest untouched", ["a", "--", "-x", "--", ""], {}, {}, ["a"], ["-x", "--", ""]),
    ("empty positional", [""], {}, {}, [""], []),
]

ERROR_VECTORS: list[tuple[str, list[str], dict[str, Any], str]] = [
    (
        "bad boolean",
        ["--a=maybe"],
        {"boolean": ["a"]},
        'parse_args: invalid value "maybe" for boolean option "--a"',
    ),
    (
        "missing value",
        ["--out"],
        {"string": ["out"]},
        'parse_args: option "--out" requires a value',
    ),
    (
        "missing array value",
        ["--inc"],
        {"array": ["inc"]},
        'parse_args: option "--inc" requires a value',
    ),
    ("missing short value", ["-o"], {"string": ["o"]}, 'parse_args: option "-o" requires a value'),
    ("strict unknown", ["--zzz"], {"strict": True}, 'parse_args: unknown option "--zzz"'),
    ("strict unknown short", ["-x"], {"strict": True}, 'parse_args: unknown option "-x"'),
    (
        "strict unknown negation",
        ["--no-color"],
        {"strict": True},
        'parse_args: unknown option "--no-color"',
    ),
    ("non-ascii short", ["-é"], {}, 'parse_args: invalid option "-é"'),
    ("empty name", ["--=x"], {}, 'parse_args: invalid option "--=x"'),
    ("triple dash", ["---x"], {}, 'parse_args: invalid option "---x"'),
    ("underscore start", ["--__proto__"], {}, 'parse_args: invalid option "--__proto__"'),
    ("space in name", ["--a b"], {}, 'parse_args: invalid option "--a b"'),
    ("trailing newline", ["--a\n"], {}, 'parse_args: invalid option "--a\n"'),
    ("short with digit", ["-a1"], {}, 'parse_args: invalid option "-a1"'),
    ("short bool with eq", ["-a=1"], {"boolean": ["a"]}, 'parse_args: invalid option "-a=1"'),
]


@pytest.mark.parametrize(
    ("label", "argv", "options", "flags", "positionals", "rest"),
    VECTORS,
    ids=[v[0] for v in VECTORS],
)
def test_vectors(
    label: str,
    argv: list[str],
    options: dict[str, Any],
    flags: dict[str, Any],
    positionals: list[str],
    rest: list[str],
) -> None:
    result = parse_args(argv, **options)
    assert result == ParsedArgs(flags=flags, positionals=positionals, rest=rest)


@pytest.mark.parametrize(
    ("label", "argv", "options", "message"),
    ERROR_VECTORS,
    ids=[v[0] for v in ERROR_VECTORS],
)
def test_error_vectors(label: str, argv: list[str], options: dict[str, Any], message: str) -> None:
    with pytest.raises(ArgsError) as info:
        parse_args(argv, **options)
    assert str(info.value) == message


def test_strict_accepts_declared_options() -> None:
    result = parse_args(
        ["--a", "-o", "x", "--no-a", "--inc=1"],
        boolean=["a"],
        string=["out"],
        array=["inc"],
        strict=True,
        alias={"o": "out"},
    )
    assert result.flags == {"a": False, "out": "x", "inc": ["1"]}


def test_readme_examples() -> None:
    result = parse_args(
        ["-v", "--out=a.txt", "in.txt", "--inc", "x", "--inc", "y", "--", "--raw"],
        boolean=["verbose"],
        string=["out"],
        array=["inc"],
        alias={"v": "verbose"},
    )
    assert result.flags == {"verbose": True, "out": "a.txt", "inc": ["x", "y"]}
    assert result.positionals == ["in.txt"]
    assert result.rest == ["--raw"]

    short = parse_args(
        ["-v", "--out=a.txt", "in.txt"],
        boolean=["verbose"],
        string=["out"],
        alias={"v": "verbose"},
    )
    assert repr(short) == (
        "ParsedArgs(flags={'verbose': True, 'out': 'a.txt'}, positionals=['in.txt'], rest=[])"
    )

    assert parse_args(
        ["--watch", "build", "--minify"], stop_at_first_positional=True
    ).positionals == [
        "build",
        "--minify",
    ]
    assert parse_args(["--no-color"]).flags == {"color": False}
    assert parse_args([], string=["level"], default={"level": "info"}).flags == {"level": "info"}
    with pytest.raises(ArgsError):
        parse_args(["--out"], string=["out"])
    with pytest.raises(ArgsError, match='unknown option "--zzz"'):
        parse_args(["--zzz"], strict=True)


def test_result_shape() -> None:
    result = parse_args(["--toString", "--hasOwnProperty=1"])
    assert result.flags == {"toString": True, "hasOwnProperty": "1"}
    assert issubclass(ArgsError, ValueError)
    with pytest.raises(AttributeError):
        result.flags = {}  # type: ignore[misc]


def test_accepts_tuples_and_does_not_mutate() -> None:
    argv = ["--a", "--", "b"]
    parse_args(argv)
    assert argv == ["--a", "--", "b"]
    assert parse_args(("x",), boolean=("a",)).positionals == ["x"]


def test_copies_array_defaults() -> None:
    default = ["a"]
    result = parse_args([], array=["inc"], default={"inc": default})
    result.flags["inc"].append("b")  # type: ignore[union-attr]
    assert default == ["a"]


def test_same_name_twice_in_one_list() -> None:
    assert parse_args([], boolean=["a", "a"]).flags == {}


def test_type_errors() -> None:
    bad: Any = parse_args
    for argv in ("a", None, [1], [None], b"a", 5):
        with pytest.raises(TypeError):
            bad(argv)
    for kwargs in (
        {"boolean": "a"},
        {"string": [1]},
        {"array": None},
        {"boolean": b"a"},
        {"alias": []},
        {"alias": {"a": 1}},
        {"alias": {1: "a"}},
        {"default": "x"},
        {"strict": 1},
        {"strict": None},
        {"stop_at_first_positional": "yes"},
        {"boolean": ["a"], "default": {"a": "x"}},
        {"string": ["a"], "default": {"a": True}},
        {"array": ["a"], "default": {"a": "x"}},
        {"array": ["a"], "default": {"a": [1]}},
        {"default": {"a": 1}},
        {"default": {"a": None}},
    ):
        with pytest.raises(TypeError):
            bad([], **kwargs)


def test_value_errors() -> None:
    bad: Any = parse_args
    for kwargs in (
        {"boolean": ["_x"]},
        {"boolean": [""]},
        {"string": ["a b"]},
        {"boolean": ["a"], "string": ["a"]},
        {"string": ["a"], "array": ["a"]},
        {"alias": {"a": "b", "b": "c"}},
        {"alias": {"a": "a"}},
        {"alias": {"_a": "b"}},
        {"alias": {"a": ""}},
        {"boolean": ["v"], "alias": {"v": "verbose"}},
        {"default": {"_a": "x"}},
        {"default": {"é": "x"}},
        {"alias": {"v": "verbose"}, "default": {"v": "x"}},
    ):
        with pytest.raises(ValueError):
            bad([], **kwargs)
