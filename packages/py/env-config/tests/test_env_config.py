# Shared test vectors and README examples for hsworks.env_config.
# Mirrors packages/js/env-config/test/index.test.ts.
from __future__ import annotations

from types import MappingProxyType
from typing import Any

import pytest
from hsworks.env_config import ConfigError, ConfigIssue, Field, load_config


def test_vector_integer_default() -> None:
    cfg = load_config({"port": Field(type="integer", default=3000)}, env={})
    assert dict(cfg) == {"port": 3000}


def test_vector_integer_override() -> None:
    cfg = load_config({"port": Field(type="integer", default=3000)}, env={"PORT": "8080"})
    assert dict(cfg) == {"port": 8080}


def test_vector_snake_and_camel_to_env() -> None:
    cfg = load_config({"db_url": Field()}, env={"DB_URL": "x"})
    assert dict(cfg) == {"db_url": "x"}
    cfg2 = load_config({"dbUrl": Field()}, env={"DB_URL": "x"})
    assert dict(cfg2) == {"dbUrl": "x"}


def test_vector_missing_required() -> None:
    with pytest.raises(ConfigError) as exc_info:
        load_config({"db_url": Field()}, env={})
    err = exc_info.value
    assert isinstance(err, ValueError)
    assert str(err) == "load_config: invalid configuration: DB_URL is required"
    assert err.issues == (ConfigIssue(env="DB_URL", code="missing", message="DB_URL is required"),)


def test_vector_boolean_off() -> None:
    cfg = load_config({"debug": Field(type="boolean", default=False)}, env={"DEBUG": "Off"})
    assert dict(cfg) == {"debug": False}


def test_vector_list() -> None:
    cfg = load_config({"hosts": Field(type="list", default=())}, env={"HOSTS": "a, b,,c"})
    assert dict(cfg) == {"hosts": ["a", "b", "c"]}


def test_vector_scientific_number() -> None:
    cfg = load_config({"n": Field(type="number")}, env={"N": "1.5e2"})
    assert dict(cfg) == {"n": 150.0}
    assert isinstance(cfg["n"], float)


def test_vector_aggregated_errors() -> None:
    with pytest.raises(ConfigError) as exc_info:
        load_config(
            {"p": Field(type="integer", max=10), "m": Field(one_of=("a", "b"))},
            env={"P": "11", "M": "c"},
        )
    err = exc_info.value
    assert (
        str(err)
        == "load_config: invalid configuration: P is out of range; M must be one of: a, b"
    )
    assert err.issues == (
        ConfigIssue(env="P", code="out_of_range", message="P is out of range"),
        ConfigIssue(env="M", code="not_allowed", message="M must be one of: a, b"),
    )


def test_vector_prefix() -> None:
    cfg = load_config(
        {"max_retries": Field(type="integer")},
        env={"APP_MAX_RETRIES": "3"},
        prefix="APP_",
    )
    assert dict(cfg) == {"max_retries": 3}


def test_vector_explicit_env_ignores_prefix() -> None:
    cfg = load_config(
        {"x": Field(env="CUSTOM", type="integer")},
        env={"CUSTOM": "7"},
        prefix="APP_",
    )
    assert dict(cfg) == {"x": 7}


def test_vector_optional_without_default() -> None:
    cfg = load_config({"x": Field(optional=True)}, env={})
    assert dict(cfg) == {"x": None}
    assert "x" in cfg


def test_vector_env_overrides_dotenv() -> None:
    cfg = load_config({"a": Field()}, dotenv="A=file", env={"A": "live"})
    assert dict(cfg) == {"a": "live"}


def test_vector_dotenv_fallback() -> None:
    cfg = load_config({"a": Field()}, dotenv="A=file", env={})
    assert dict(cfg) == {"a": "file"}


def test_vector_rejects_underscore_integer() -> None:
    with pytest.raises(ConfigError) as exc_info:
        load_config({"a": Field(type="integer")}, env={"A": "1_000"})
    assert str(exc_info.value) == "load_config: invalid configuration: A must be an integer"


def test_readme_primary_example() -> None:
    config = load_config(
        {
            "port": Field(type="integer", default=3000),
            "db_url": Field(),
            "debug": Field(type="boolean", default=False),
            "hosts": Field(type="list", default=()),
        },
        env={"PORT": "8080", "DB_URL": "pg://x", "HOSTS": "a, b,,c"},
    )
    assert isinstance(config, MappingProxyType)
    assert dict(config) == {
        "port": 8080,
        "db_url": "pg://x",
        "debug": False,
        "hosts": ["a", "b", "c"],
    }


def test_readme_dotenv_prefix_example() -> None:
    config = load_config(
        {
            "port": Field(type="integer", min=1, max=65535),
            "mode": Field(one_of=("dev", "prod")),
            "note": Field(optional=True),
        },
        dotenv='APP_PORT=4000\nAPP_MODE="dev" # comment\n',
        env={"APP_PORT": "8080"},
        prefix="APP_",
    )
    assert dict(config) == {"port": 8080, "mode": "dev", "note": None}


def test_dotenv_grammar_vectors() -> None:
    assert dict(load_config({"a": Field(), "b": Field()}, dotenv="A=1\nB=two", env={})) == {
        "a": "1",
        "b": "two",
    }
    assert dict(
        load_config(
            {"a": Field(), "b": Field(), "exp": Field(env="export")},
            dotenv="export A=1\nB = 2\nexport=3",
            env={},
        )
    ) == {"a": "1", "b": "2", "exp": "3"}
    assert dict(load_config({"a": Field()}, dotenv='A="x y" # c', env={})) == {"a": "x y"}
    assert dict(load_config({"a": Field(), "b": Field()}, dotenv="A=x#y\nB=x #y", env={})) == {
        "a": "x#y",
        "b": "x",
    }
    assert dict(
        load_config(
            {"a": Field(), "b": Field(), "c": Field()},
            dotenv='A="l1\\nl2"\nB=\'l1\\nl2\'\nC="a\nb"',
            env={},
        )
    ) == {"a": "l1\nl2", "b": "l1\\nl2", "c": "a\nb"}
    assert dict(load_config({"a": Field(), "b": Field()}, dotenv="A=$B\nB=${A}", env={})) == {
        "a": "$B",
        "b": "${A}",
    }
    assert dict(load_config({"a": Field(), "b": Field()}, dotenv="A=1\nA=2\nB=3", env={})) == {
        "a": "2",
        "b": "3",
    }
    assert dict(
        load_config(
            {"a": Field(), "b": Field(allow_empty=True), "c": Field(allow_empty=True)},
            dotenv="A=  spaced  \nB=\nC=#c",
            env={},
        )
    ) == {"a": "spaced", "b": "", "c": ""}
    assert dict(
        load_config({"a": Field(), "b": Field()}, dotenv="# c\r\n\r\nA=1\r\nB=2\r\n", env={})
    ) == {"a": "1", "b": "2"}


@pytest.mark.parametrize(
    ("dotenv_text", "expected_message"),
    [
        ('A="x" y', "parse_dotenv: unexpected characters after quoted value at line 1"),
        ("1A=x", "parse_dotenv: invalid key at line 1"),
        ("A", "parse_dotenv: missing '=' at line 1"),
        ('X=1\nA="x', "parse_dotenv: unterminated quote at line 2"),
    ],
)
def test_dotenv_malformed_vectors(dotenv_text: str, expected_message: str) -> None:
    with pytest.raises(ValueError) as exc_info:
        load_config({}, dotenv=dotenv_text, env={})
    assert str(exc_info.value) == expected_message


def test_empty_schema_and_immutability() -> None:
    cfg = load_config({}, env={"EXTRA": "ignored"})
    assert isinstance(cfg, MappingProxyType)
    assert dict(cfg) == {}
    with pytest.raises(TypeError):
        cfg["x"] = 1  # type: ignore[index]


def test_name_conversions_and_order() -> None:
    cfg = load_config(
        {
            "maxRetries": Field(type="integer"),
            "dbURL": Field(),
            "http2Port": Field(type="integer"),
            "db_url": Field(),
        },
        env={"MAX_RETRIES": "2", "DB_URL": "pg://", "HTTP2_PORT": "443"},
    )
    assert list(cfg.keys()) == ["maxRetries", "dbURL", "http2Port", "db_url"]
    assert dict(cfg) == {
        "maxRetries": 2,
        "dbURL": "pg://",
        "http2Port": 443,
        "db_url": "pg://",
    }


def test_allow_empty_and_list_constraints() -> None:
    assert dict(load_config({"a": Field(allow_empty=True)}, env={"A": ""})) == {"a": ""}
    assert dict(load_config({"a": Field(default="fallback")}, env={"A": ""})) == {
        "a": "fallback"
    }
    assert dict(load_config({"items": Field(type="list")}, env={"ITEMS": " , "})) == {"items": []}
    assert dict(
        load_config(
            {"items": Field(type="list", min=1, max=3, one_of=("dev", "prod"))},
            env={"ITEMS": "dev, prod"},
        )
    ) == {"items": ["dev", "prod"]}

    with pytest.raises(ConfigError):
        load_config({"items": Field(type="list", max=1)}, env={"ITEMS": "a,b"})
    with pytest.raises(ConfigError, match="ITEMS must be one of: dev"):
        load_config({"items": Field(type="list", one_of=("dev",))}, env={"ITEMS": "dev,qa"})


def test_defaults_used_as_is_without_range_check() -> None:
    cfg = load_config(
        {
            "n": Field(type="integer", min=10, default=1),
            "s": Field(one_of=("a",), default="z"),
            "l": Field(type="list", min=2, default=("only",)),
        },
        env={},
    )
    assert dict(cfg) == {"n": 1, "s": "z", "l": ["only"]}


def test_booleans_and_numeric_forms() -> None:
    for v in ("true", "TRUE", "1", "yes", "Yes", "on", "ON"):
        assert load_config({"b": Field(type="boolean")}, env={"B": v})["b"] is True
    for v in ("false", "FALSE", "0", "no", "No", "off", "OFF"):
        assert load_config({"b": Field(type="boolean")}, env={"B": v})["b"] is False
    with pytest.raises(ConfigError, match="B must be a boolean"):
        load_config({"b": Field(type="boolean")}, env={"B": "maybe"})

    cfg = load_config(
        {
            "i1": Field(type="integer"),
            "i2": Field(type="integer"),
            "n1": Field(type="number"),
            "n2": Field(type="number"),
        },
        env={"I1": "-0", "I2": "+5", "N1": "-0", "N2": ".5"},
    )
    assert cfg["i1"] == 0 and isinstance(cfg["i1"], int)
    assert cfg["i2"] == 5
    assert cfg["n1"] == 0.0 and isinstance(cfg["n1"], float)
    assert cfg["n2"] == 0.5


@pytest.mark.parametrize(
    ("call", "err_type"),
    [
        (lambda: load_config(None), TypeError),  # type: ignore[arg-type]
        (lambda: load_config([]), TypeError),  # type: ignore[arg-type]
        (lambda: load_config({}, env=[]), TypeError),  # type: ignore[arg-type]
        (lambda: load_config({}, dotenv=123), TypeError),  # type: ignore[arg-type]
        (lambda: load_config({}, prefix=None), TypeError),  # type: ignore[arg-type]
        (lambda: load_config({1: Field()}), TypeError),  # type: ignore[dict-item]
        (lambda: load_config({"a": {}}), TypeError),  # type: ignore[dict-item]
        (lambda: load_config({"a": Field(type="integer", default="3000")}, env={}), TypeError),
        (lambda: load_config({"a": Field(type="integer", default=1.5)}, env={}), TypeError),
        (lambda: load_config({"a": Field(type="integer", default=True)}, env={}), TypeError),
        (lambda: load_config({"a": Field(type="boolean", default=1)}, env={}), TypeError),
        (lambda: load_config({"a": Field(type="list", default="a")}, env={}), TypeError),
        (lambda: load_config({"1bad": Field()}), ValueError),
        (lambda: load_config({"a-b": Field()}), ValueError),
        (lambda: load_config({"a": Field(type="float")}), ValueError),
        (lambda: load_config({"a": Field(env="")}), ValueError),
        (lambda: load_config({"a": Field(type="string", min=1)}), ValueError),
        (lambda: load_config({"a": Field(type="boolean", max=1)}), ValueError),
        (lambda: load_config({"a": Field(type="integer", min=10, max=5)}), ValueError),
        (lambda: load_config({"a": Field(type="integer", one_of=("1",))}), ValueError),
        (lambda: load_config({"a": Field(type="number", one_of=("1",))}), ValueError),
        (lambda: load_config({"a": Field(type="boolean", one_of=("true",))}), ValueError),
    ],
)
def test_invalid_inputs(call: Any, err_type: type[Exception]) -> None:
    with pytest.raises(err_type):
        call()
