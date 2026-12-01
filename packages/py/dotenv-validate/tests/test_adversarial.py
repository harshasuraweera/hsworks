from __future__ import annotations

import math
import time
from types import MappingProxyType
from typing import Any

import pytest
from hsworks.dotenv_validate import EnvIssue, EnvRule, parse_dotenv, validate_env


def test_parse_non_string_raises_type_error() -> None:
    for bad in (None, 42, True, b"A=1", {}, []):
        with pytest.raises(TypeError):
            parse_dotenv(bad)  # type: ignore[arg-type]


def test_parse_bom_and_whitespace() -> None:
    assert parse_dotenv("\ufeffA=1") == {"A": "1"}
    with pytest.raises(ValueError, match="parse_dotenv: invalid key at line 1"):
        parse_dotenv("\ufeff\ufeffA=1")
    with pytest.raises(ValueError, match="parse_dotenv: invalid key at line 1"):
        parse_dotenv(" \ufeffA=1")

    for ws in ("\v", "\f", "\u00a0", "\u2003", "\u3000"):
        with pytest.raises(ValueError, match="parse_dotenv: invalid key at line 1"):
            parse_dotenv(f"{ws}A=1")
        assert parse_dotenv(f"A={ws}x{ws}")["A"] == f"{ws}x{ws}"
        assert parse_dotenv(f"A=x{ws}#c")["A"] == f"x{ws}#c"


def test_parse_export_and_invalid_keys_and_line_numbers() -> None:
    assert parse_dotenv("export\tA=1\nexport=2\nexported=3\nexport_x=4") == {
        "A": "1",
        "export": "2",
        "exported": "3",
        "export_x": "4",
    }
    assert parse_dotenv("export   export=1") == {"export": "1"}

    for bad in ("export =1", "export   \nA=1", "export   # comment", "FOO-BAR=1", "Aé=1", "=1"):
        with pytest.raises(ValueError, match="parse_dotenv: invalid key at line 1"):
            parse_dotenv(bad)

    for bad in ("export", "EXPORT A=1"):
        with pytest.raises(ValueError, match="parse_dotenv: missing '=' at line 1"):
            parse_dotenv(bad)

    with pytest.raises(ValueError, match="parse_dotenv: missing '=' at line 5"):
        parse_dotenv("A=1\rB=2\r\nC=3\n\rD")

    with pytest.raises(
        ValueError,
        match="parse_dotenv: unexpected characters after quoted value at line 3",
    ):
        parse_dotenv('A="line1\r\nline2\rline3" trailing')

    with pytest.raises(ValueError, match="parse_dotenv: unterminated quote at line 1"):
        parse_dotenv("A='line1\nline2\r\nline3")

    with pytest.raises(ValueError, match="parse_dotenv: unterminated quote at line 1"):
        parse_dotenv('A="abc\\')


def test_parse_quotes_escapes_and_unquoted_literals() -> None:
    assert parse_dotenv('A="x\\\r\ny\\\nz\\\rw"')["A"] == "x\\\ny\\\nz\\\nw"

    parsed = parse_dotenv(
        "\n".join(
            [
                'Q1="a"#c',
                "Q2='b' \t # c",
                'Q3="c" \t  ',
                'U1=foo"bar"',
                "U2=foo'bar'",
                "U3=`cmd`",
                "U4=$(uname) ${HOME} $PATH",
                "U5=a   b   # comment",
            ]
        )
    )
    assert parsed == {
        "Q1": "a",
        "Q2": "b",
        "Q3": "c",
        "U1": 'foo"bar"',
        "U2": "foo'bar'",
        "U3": "`cmd`",
        "U4": "$(uname) ${HOME} $PATH",
        "U5": "a   b",
    }


def test_parse_linear_time_large_inputs() -> None:
    t0 = time.monotonic()
    big_val = "x" * 120_000
    r1 = parse_dotenv(f'BIG="{big_val}"\nRAW={big_val}   # comment')
    assert len(r1["BIG"]) == 120_000
    assert len(r1["RAW"]) == 120_000
    assert time.monotonic() - t0 < 30.0

    t1 = time.monotonic()
    many_lines = "\n".join(f"K_{idx}={idx}" for idx in range(100_000))
    r2 = parse_dotenv(many_lines)
    assert len(r2) == 100_000
    assert r2["K_99999"] == "99999"
    assert time.monotonic() - t1 < 30.0


@pytest.mark.parametrize(
    ("env", "schema", "error"),
    [
        (None, {}, TypeError),
        ([], {}, TypeError),
        ({}, None, TypeError),
        ({}, [], TypeError),
        ({}, {123: EnvRule()}, TypeError),
        ({}, {"1A": EnvRule()}, ValueError),
        ({}, {"A-B": EnvRule()}, ValueError),
        ({}, {"A": {}}, TypeError),
        ({}, {"A": EnvRule(type=123)}, TypeError),  # type: ignore[arg-type]
        ({}, {"A": EnvRule(type="url")}, ValueError),
        ({}, {"A": EnvRule(required="yes")}, TypeError),  # type: ignore[arg-type]
        ({}, {"A": EnvRule(allow_empty=1)}, TypeError),  # type: ignore[arg-type]
        ({}, {"A": EnvRule(default=123)}, TypeError),  # type: ignore[arg-type]
        ({}, {"A": EnvRule(min=1)}, ValueError),
        ({}, {"A": EnvRule(type="boolean", max=1)}, ValueError),
        ({}, {"A": EnvRule(type="integer", min="1")}, TypeError),  # type: ignore[arg-type]
        ({}, {"A": EnvRule(type="integer", min=True)}, TypeError),
        ({}, {"A": EnvRule(type="number", min=math.nan)}, ValueError),
        ({}, {"A": EnvRule(type="number", max=math.inf)}, ValueError),
        ({}, {"A": EnvRule(type="number", max=10**500)}, ValueError),
        ({}, {"A": EnvRule(type="integer", min=10, max=5)}, ValueError),
        ({}, {"A": EnvRule(type="integer", one_of=("1",))}, ValueError),
        ({}, {"A": EnvRule(one_of="dev")}, TypeError),  # type: ignore[arg-type]
        ({}, {"A": EnvRule(one_of=(1,))}, TypeError),  # type: ignore[arg-type]
        ({"A": 123}, {"A": EnvRule()}, TypeError),
    ],
)
def test_validate_invalid_arguments_and_schema(
    env: Any,
    schema: Any,
    error: type[Exception],
) -> None:
    with pytest.raises(error):
        validate_env(env, schema)


def test_validate_numbers_integers_and_hostile_digits() -> None:
    res = validate_env(
        {
            "NEG_ZERO_INT": "-0",
            "POS_ZERO_INT": "+0",
            "MAX_SAFE": "9007199254740991",
            "MIN_SAFE": "-9007199254740991",
            "OVER_SAFE": "9007199254740992",
            "UNDER_SAFE": "-9007199254740992",
            "LEADING_ZEROS": ("0" * 100_000) + "42",
            "HUGE_INT": "1" + ("0" * 100_000),
            "HEX": "0x10",
            "NEWLINE_INT": "5\n",
            "UNICODE_DIGIT": "٢",
            "DOT_LEAD": ".5",
            "DOT_TRAIL": "5.",
            "NEG_ZERO_NUM": "-0.0",
            "INF_NUM": "1e999",
            "HUGE_NUM": "9" * 100_000,
            "NAN_STR": "NaN",
            "UNDERSCORE": "1_000",
        },
        {
            "NEG_ZERO_INT": EnvRule(type="integer"),
            "POS_ZERO_INT": EnvRule(type="integer"),
            "MAX_SAFE": EnvRule(type="integer"),
            "MIN_SAFE": EnvRule(type="integer"),
            "OVER_SAFE": EnvRule(type="integer"),
            "UNDER_SAFE": EnvRule(type="integer"),
            "LEADING_ZEROS": EnvRule(type="integer"),
            "HUGE_INT": EnvRule(type="integer"),
            "HEX": EnvRule(type="integer"),
            "NEWLINE_INT": EnvRule(type="integer"),
            "UNICODE_DIGIT": EnvRule(type="integer"),
            "DOT_LEAD": EnvRule(type="number"),
            "DOT_TRAIL": EnvRule(type="number"),
            "NEG_ZERO_NUM": EnvRule(type="number"),
            "INF_NUM": EnvRule(type="number"),
            "HUGE_NUM": EnvRule(type="number"),
            "NAN_STR": EnvRule(type="number"),
            "UNDERSCORE": EnvRule(type="number"),
        },
    )
    assert res.ok is False
    assert res.values["NEG_ZERO_INT"] == 0
    assert res.values["POS_ZERO_INT"] == 0
    assert res.values["MAX_SAFE"] == 9007199254740991
    assert res.values["MIN_SAFE"] == -9007199254740991
    assert res.values["LEADING_ZEROS"] == 42
    assert res.values["DOT_LEAD"] == 0.5
    assert res.values["DOT_TRAIL"] == 5.0
    assert res.values["NEG_ZERO_NUM"] == 0.0
    assert math.copysign(1.0, float(res.values["NEG_ZERO_NUM"])) == 1.0

    assert [e.key for e in res.errors] == [
        "OVER_SAFE",
        "UNDER_SAFE",
        "HUGE_INT",
        "HEX",
        "NEWLINE_INT",
        "UNICODE_DIGIT",
        "INF_NUM",
        "HUGE_NUM",
        "NAN_STR",
        "UNDERSCORE",
    ]


def test_validate_booleans_mapping_proxy_and_boundaries() -> None:
    env = MappingProxyType(
        {
            "NONE_VAL": None,
            "BOOL_BAD_SPACE": " true",
            "BOOL_LONG": "t" * 100_000,
            "BOOL_KELVIN": "true\u212a",
            "AT_MIN": "1",
            "AT_MAX": "10",
            "EMPTY_INT": "",
        }
    )
    schema = MappingProxyType(
        {
            "NONE_VAL": EnvRule(required=False),
            "BOOL_BAD_SPACE": EnvRule(type="boolean"),
            "BOOL_LONG": EnvRule(type="boolean"),
            "BOOL_KELVIN": EnvRule(type="boolean"),
            "MODE": EnvRule(one_of=("Dev", "Prod"), default="dev"),
            "AT_MIN": EnvRule(type="integer", min=1, max=10),
            "AT_MAX": EnvRule(type="integer", min=1, max=10),
            "EMPTY_INT": EnvRule(type="integer", allow_empty=True),
        }
    )
    res = validate_env(env, schema)
    assert res.ok is False
    assert res.values == {"AT_MIN": 1, "AT_MAX": 10}
    assert res.errors == (
        EnvIssue(
            key="BOOL_BAD_SPACE", code="invalid_type", message="BOOL_BAD_SPACE must be a boolean"
        ),
        EnvIssue(key="BOOL_LONG", code="invalid_type", message="BOOL_LONG must be a boolean"),
        EnvIssue(key="BOOL_KELVIN", code="invalid_type", message="BOOL_KELVIN must be a boolean"),
        EnvIssue(key="MODE", code="not_allowed", message="MODE must be one of: Dev, Prod"),
        EnvIssue(key="EMPTY_INT", code="invalid_type", message="EMPTY_INT must be an integer"),
    )


def test_proto_like_keys_are_plain_data() -> None:
    parsed = parse_dotenv("__proto__=evil\nconstructor=c\nprototype=p\ntoString=s")
    assert list(parsed) == ["__proto__", "constructor", "prototype", "toString"]
    assert parsed["__proto__"] == "evil"
    result = validate_env(parsed, {"__proto__": EnvRule()})
    assert result.ok is True
    assert result.values == {"__proto__": "evil"}
