# Spec: parse_dotenv(text: str) -> dict[str, str]
#       validate_env(env, schema) -> EnvResult
# Same vectors as packages/js/dotenv-validate/test/index.test.ts.
from __future__ import annotations

import pytest
from hsworks.dotenv_validate import EnvIssue, EnvRule, parse_dotenv, validate_env

PARSE_SUCCESS_VECTORS: list[tuple[str, dict[str, str]]] = [
    ("A=1\nB=two", {"A": "1", "B": "two"}),
    ("export A=1", {"A": "1"}),
    ("A = 1", {"A": "1"}),
    ('A="x y" # c', {"A": "x y"}),
    ("A=x#y", {"A": "x#y"}),
    ("A=x #y", {"A": "x"}),
    ('A="l1\\nl2"', {"A": "l1\nl2"}),
    ("A='l1\\nl2'", {"A": "l1\\nl2"}),
    ('A="a\nb"', {"A": "a\nb"}),
    ("A=$B", {"A": "$B"}),
    ("A=1\nA=2\nB=3", {"A": "2", "B": "3"}),
    ("A=  spaced  ", {"A": "spaced"}),
    ("A=", {"A": ""}),
    ("A=#c", {"A": ""}),
    ("# c\n\nB=1", {"B": "1"}),
    ("A=1\r\nB=2\r\n", {"A": "1", "B": "2"}),
]

PARSE_ERROR_VECTORS: list[tuple[str, str]] = [
    ('A="x" y', "parse_dotenv: unexpected characters after quoted value at line 1"),
    ("1A=x", "parse_dotenv: invalid key at line 1"),
    ("A", "parse_dotenv: missing '=' at line 1"),
    ('X=1\nA="x', "parse_dotenv: unterminated quote at line 2"),
]

VALIDATE_SCHEMA: dict[str, EnvRule] = {
    "PORT": EnvRule(type="integer", min=1, max=65535),
    "DEBUG": EnvRule(type="boolean", default="false"),
    "MODE": EnvRule(one_of=("dev", "prod")),
    "NAME": EnvRule(required=False),
}

VALIDATE_VECTORS: list[
    tuple[
        dict[str, str | None],
        bool,
        dict[str, str | int | float | bool],
        list[tuple[str, str]],
    ]
] = [
    ({"PORT": "8080", "MODE": "dev"}, True, {"PORT": 8080, "DEBUG": False, "MODE": "dev"}, []),
    ({}, False, {"DEBUG": False}, [("PORT", "missing"), ("MODE", "missing")]),
    (
        {"PORT": "0", "MODE": "x"},
        False,
        {"DEBUG": False},
        [("PORT", "out_of_range"), ("MODE", "not_allowed")],
    ),
    (
        {"PORT": "80a", "MODE": "dev"},
        False,
        {"DEBUG": False, "MODE": "dev"},
        [("PORT", "invalid_type")],
    ),
    ({"PORT": "", "MODE": "dev"}, False, {"DEBUG": False, "MODE": "dev"}, [("PORT", "missing")]),
    (
        {"PORT": " 80", "MODE": "dev"},
        False,
        {"DEBUG": False, "MODE": "dev"},
        [("PORT", "invalid_type")],
    ),
    (
        {"PORT": "+5", "MODE": "dev", "DEBUG": "YES"},
        True,
        {"PORT": 5, "DEBUG": True, "MODE": "dev"},
        [],
    ),
    (
        {"PORT": "9007199254740992", "MODE": "dev"},
        False,
        {"DEBUG": False, "MODE": "dev"},
        [("PORT", "invalid_type")],
    ),
]


@pytest.mark.parametrize(("text", "expected"), PARSE_SUCCESS_VECTORS)
def test_parse_vectors(text: str, expected: dict[str, str]) -> None:
    assert parse_dotenv(text) == expected


@pytest.mark.parametrize(("text", "message"), PARSE_ERROR_VECTORS)
def test_parse_error_vectors(text: str, message: str) -> None:
    with pytest.raises(ValueError, match=message):
        parse_dotenv(text)


def test_parse_preserves_first_key_order_on_duplicates() -> None:
    parsed = parse_dotenv("A=1\nB=2\nA=3")
    assert list(parsed.keys()) == ["A", "B"]
    assert parsed["A"] == "3"


def test_parse_empty_comments_and_bom() -> None:
    assert parse_dotenv("") == {}
    assert parse_dotenv("# comment\n  \n\t# second") == {}
    assert parse_dotenv("\ufeffA=1") == {"A": "1"}


def test_parse_escapes_and_multiline() -> None:
    parsed = parse_dotenv('A="\\r\\t\\"\\\\\\q"\nB=\'1\r\n2\r3\'')
    assert parsed["A"] == '\r\t"\\\\q'
    assert parsed["B"] == "1\n2\n3"


@pytest.mark.parametrize(("env", "ok", "values", "issue_codes"), VALIDATE_VECTORS)
def test_validate_vectors(
    env: dict[str, str | None],
    ok: bool,
    values: dict[str, str | int | float | bool],
    issue_codes: list[tuple[str, str]],
) -> None:
    result = validate_env(env, VALIDATE_SCHEMA)
    assert result.ok is ok
    assert result.values == values
    assert [(issue.key, issue.code) for issue in result.errors] == issue_codes


def test_readme_example() -> None:
    env = parse_dotenv('PORT=8080\nexport MODE="dev" # comment\n')
    assert env == {"PORT": "8080", "MODE": "dev"}

    r = validate_env(
        env,
        {
            "PORT": EnvRule(type="integer", min=1, max=65535),
            "MODE": EnvRule(one_of=("dev", "prod")),
            "DEBUG": EnvRule(type="boolean", default="false"),
        },
    )
    assert r.ok is True
    assert r.values == {"PORT": 8080, "MODE": "dev", "DEBUG": False}

    assert validate_env({}, {"PORT": EnvRule(type="integer")}).errors == (
        EnvIssue(key="PORT", code="missing", message="PORT is required"),
    )


def test_validate_types_and_extra_keys() -> None:
    res = validate_env(
        {
            "RATE": "0.5",
            "EXP": "-1.5e2",
            "FLAG_ON": "on",
            "FLAG_OFF": "off",
            "FLAG_ZERO": "0",
            "FLAG_ONE": "1",
            "FLAG_NO": "No",
            "EMPTY_OK": "",
            "EXTRA": "ignored",
        },
        {
            "RATE": EnvRule(type="number", min=0, max=1),
            "EXP": EnvRule(type="number"),
            "FLAG_ON": EnvRule(type="boolean"),
            "FLAG_OFF": EnvRule(type="boolean"),
            "FLAG_ZERO": EnvRule(type="boolean"),
            "FLAG_ONE": EnvRule(type="boolean"),
            "FLAG_NO": EnvRule(type="boolean"),
            "EMPTY_OK": EnvRule(allow_empty=True),
        },
    )
    assert res.ok is True
    assert res.values == {
        "RATE": 0.5,
        "EXP": -150.0,
        "FLAG_ON": True,
        "FLAG_OFF": False,
        "FLAG_ZERO": False,
        "FLAG_ONE": True,
        "FLAG_NO": False,
        "EMPTY_OK": "",
    }
    assert isinstance(res.values["EXP"], float)
