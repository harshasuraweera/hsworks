from __future__ import annotations

import math
import os
import time

import pytest
from hsworks.env_config import ConfigError, ConfigIssue, Field, load_config


def test_large_list_linear_time() -> None:
    raw = ",".join(f"item{i}" for i in range(100_000))
    start = time.monotonic()
    cfg = load_config({"items": Field(type="list")}, env={"ITEMS": raw})
    elapsed = time.monotonic() - start
    assert len(cfg["items"]) == 100_000
    assert cfg["items"][0] == "item0"
    assert cfg["items"][-1] == "item99999"
    assert elapsed < 30.0


def test_large_dotenv_linear_time() -> None:
    lines = "\n".join(f"K{i}=v{i}" for i in range(100_000))
    big_val = "x" * 120_000
    dotenv_text = f'{lines}\nBIG="{big_val}"\n'
    start = time.monotonic()
    cfg = load_config(
        {"k0": Field(), "k99999": Field(), "big": Field()},
        dotenv=dotenv_text,
        env={},
    )
    elapsed = time.monotonic() - start
    assert dict(cfg) == {"k0": "v0", "k99999": "v99999", "big": big_val}
    assert elapsed < 30.0


def test_huge_integer_and_number_do_not_leak_value_error_or_backtrack() -> None:
    digits = "9" * 100_000
    bad_num = ("1" * 100_000) + "x"
    start = time.monotonic()
    with pytest.raises(ConfigError) as exc_info:
        load_config(
            {"i": Field(type="integer"), "n": Field(type="number")},
            env={"I": digits, "N": bad_num},
        )
    elapsed = time.monotonic() - start
    assert exc_info.value.issues == (
        ConfigIssue(env="I", code="invalid_type", message="I must be an integer"),
        ConfigIssue(env="N", code="invalid_type", message="N must be a number"),
    )
    assert elapsed < 30.0


def test_forbidden_schema_keys_and_proto_env_name() -> None:
    for bad_key in ("__proto__", "constructor", "prototype"):
        with pytest.raises(ValueError):
            load_config({bad_key: Field()}, env={})

    cfg = load_config(
        {"proto_val": Field(env="__proto__")},
        dotenv="__proto__=from_dotenv",
        env={},
    )
    assert dict(cfg) == {"proto_val": "from_dotenv"}


def test_safe_integer_parity_and_finite_numbers() -> None:
    cfg = load_config(
        {"max_safe": Field(type="integer"), "min_safe": Field(type="integer")},
        env={"MAX_SAFE": "9007199254740991", "MIN_SAFE": "-9007199254740991"},
    )
    assert dict(cfg) == {"max_safe": 9007199254740991, "min_safe": -9007199254740991}

    for bad_int in ("9007199254740992", "-9007199254740992", "0x10", " 5", "5\n", "1e2"):
        with pytest.raises(ConfigError, match="X must be an integer"):
            load_config({"x": Field(type="integer")}, env={"X": bad_int})

    for bad_num in ("1e999", "NaN", "Infinity", "-Infinity", " 1.5", "1.5 ", "1_0.5"):
        with pytest.raises(ConfigError, match="X must be a number"):
            load_config({"x": Field(type="number")}, env={"X": bad_num})


def test_unicode_and_explicit_ascii_classes() -> None:
    # Non-ASCII digits must fail integer/number
    with pytest.raises(ConfigError):
        load_config({"x": Field(type="integer")}, env={"X": "٥"})
    with pytest.raises(ConfigError):
        load_config({"x": Field(type="number")}, env={"X": "٥"})

    # Non-space/tab whitespace is not trimmed in lists
    cfg = load_config({"l": Field(type="list")}, env={"L": "\u00a0a\t, b \n"})
    assert dict(cfg) == {"l": ["\u00a0a", "b \n"]}

    # Unicode passes through unchanged
    uni = load_config({"msg": Field()}, env={"MSG": "café 🚀 日本語 e\u0301"})
    assert dict(uni) == {"msg": "café 🚀 日本語 e\u0301"}

    # Non-ASCII dotenv key rejected
    with pytest.raises(ValueError, match="parse_dotenv: invalid key at line 1"):
        load_config({}, dotenv="aé=1", env={})

    # Unicode case-folding characters don't match ASCII booleans
    with pytest.raises(ConfigError):
        load_config({"b": Field(type="boolean")}, env={"B": "K"})


def test_dotenv_bom_escapes_and_error_lines() -> None:
    cfg = load_config(
        {"a": Field(), "b": Field(), "c": Field(), "d": Field()},
        dotenv='\ufeffA="1\\r\\t\\\\\\""\rB=\'x\r\ny\'\r\nC="p\\qz"\nD=val\u00a0',
        env={},
    )
    assert dict(cfg) == {"a": '1\r\t\\"', "b": "x\ny", "c": "p\\qz", "d": "val\u00a0"}

    with pytest.raises(ValueError, match="parse_dotenv: invalid key at line 1"):
        load_config({}, dotenv="\ufeff\ufeffA=1", env={})

    with pytest.raises(
        ValueError,
        match="parse_dotenv: unexpected characters after quoted value at line 2",
    ):
        load_config({}, dotenv='A="line1\nline2" extra', env={})

    with pytest.raises(ValueError, match="parse_dotenv: unterminated quote at line 2"):
        load_config({}, dotenv='X=1\r\nA="line2\nline3', env={})


def test_none_vs_empty_overlay_and_non_mutation() -> None:
    env: dict[str, str | None] = {"A": "", "B": None}
    default_hosts = ["localhost"]
    cfg = load_config(
        {
            "a": Field(default="fallback"),
            "b": Field(),
            "hosts": Field(type="list", default=default_hosts),
        },
        dotenv="A=from_file\nB=from_file",
        env=env,
    )
    assert dict(cfg) == {"a": "fallback", "b": "from_file", "hosts": ["localhost"]}
    assert cfg["hosts"] is not default_hosts
    assert env == {"A": "", "B": None}


def test_bool_and_nonfinite_rejected_in_numeric_field_options() -> None:
    with pytest.raises(TypeError):
        load_config({"a": Field(type="integer", min=True)}, env={})
    with pytest.raises(TypeError):
        load_config({"a": Field(type="number", max=False)}, env={})
    with pytest.raises(ValueError):
        load_config({"a": Field(type="number", min=math.inf)}, env={})
    with pytest.raises(ValueError):
        load_config({"a": Field(type="number", default=math.nan)}, env={})
    with pytest.raises(TypeError):
        load_config({"a": Field(type="integer", default=2**53)}, env={})
    with pytest.raises(TypeError):
        load_config({"a": Field()}, env={"A": 123})  # type: ignore[dict-item]


def test_os_environ_fallback() -> None:
    key = "HSWORKS_ENV_CONFIG_TEST_VAR"
    prev = os.environ.get(key)
    os.environ[key] = "hello"
    try:
        cfg = load_config({"val": Field(env=key)})
        assert dict(cfg) == {"val": "hello"}
    finally:
        if prev is None:
            os.environ.pop(key, None)
        else:
            os.environ[key] = prev
