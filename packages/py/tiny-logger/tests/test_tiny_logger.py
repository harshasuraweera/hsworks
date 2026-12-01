# Spec: create_logger(level, format, name, fields, redact, clock, write) -> Logger
# Same vectors as packages/js/tiny-logger/test/index.test.ts.
from __future__ import annotations

from unittest.mock import patch

import pytest
from hsworks.tiny_logger import Logger, create_logger

CLOCK_MS = 1_700_000_000_000


def _make_deep_9() -> dict[str, object]:
    obj: dict[str, object] = {}
    for _ in range(8):
        obj = {"a": obj}
    return obj


def test_vector_1_default_info() -> None:
    lines: list[str] = []
    log = create_logger(clock=lambda: CLOCK_MS, write=lines.append)
    log.info("hello")
    assert lines == ['{"time":"2023-11-14T22:13:20.000Z","level":"info","msg":"hello"}']


def test_vector_2_name_and_fields() -> None:
    lines: list[str] = []
    log = create_logger(
        name="app",
        fields={"a": 1},
        clock=lambda: CLOCK_MS,
        write=lines.append,
    )
    log.info("hi", {"b": "x"})
    assert lines == [
        '{"time":"2023-11-14T22:13:20.000Z","level":"info","name":"app","msg":"hi","a":1,"b":"x"}'
    ]


def test_vector_3_default_level_drops_debug() -> None:
    lines: list[str] = []
    log = create_logger(clock=lambda: CLOCK_MS, write=lines.append)
    log.debug("x")
    assert lines == []


def test_vector_4_level_trace() -> None:
    lines: list[str] = []
    log = create_logger(level="trace", clock=lambda: CLOCK_MS, write=lines.append)
    log.trace("t")
    assert lines == ['{"time":"2023-11-14T22:13:20.000Z","level":"trace","msg":"t"}']


def test_vector_5_level_silent() -> None:
    lines: list[str] = []
    log = create_logger(level="silent", clock=lambda: CLOCK_MS, write=lines.append)
    log.fatal("x")
    assert lines == []


def test_vector_6_clock_millis() -> None:
    lines: list[str] = []
    log = create_logger(clock=lambda: 1_700_000_000_123, write=lines.append)
    log.info("m")
    assert lines == ['{"time":"2023-11-14T22:13:20.123Z","level":"info","msg":"m"}']


def test_vector_7_escapes_quote_and_newline() -> None:
    lines: list[str] = []
    log = create_logger(clock=lambda: CLOCK_MS, write=lines.append)
    log.info('a"b\n')
    assert lines == ['{"time":"2023-11-14T22:13:20.000Z","level":"info","msg":"a\\"b\\n"}']


def test_vector_8_raw_non_ascii_and_astral() -> None:
    lines: list[str] = []
    log = create_logger(clock=lambda: CLOCK_MS, write=lines.append)
    log.info("é😀")
    assert lines == ['{"time":"2023-11-14T22:13:20.000Z","level":"info","msg":"é😀"}']


def test_vector_9_exception_encoding() -> None:
    lines: list[str] = []
    log = create_logger(clock=lambda: CLOCK_MS, write=lines.append)

    class Error(Exception):
        pass

    log.info("e", {"err": Error("boom")})
    assert lines == [
        '{"time":"2023-11-14T22:13:20.000Z","level":"info","msg":"e","err":{"name":"Error","message":"boom"}}'
    ]


def test_vector_10_redact_and_null() -> None:
    lines: list[str] = []
    log = create_logger(redact=["password"], clock=lambda: CLOCK_MS, write=lines.append)
    log.info("m", {"password": "x", "n": None})
    assert lines == [
        '{"time":"2023-11-14T22:13:20.000Z","level":"info","msg":"m","password":"[REDACTED]","n":null}'
    ]


def test_vector_11_child_override_keeps_position() -> None:
    lines: list[str] = []
    root = create_logger(fields={"a": 1}, clock=lambda: CLOCK_MS, write=lines.append)
    root.child({"a": 2, "c": 3}).info("m")
    assert lines == ['{"time":"2023-11-14T22:13:20.000Z","level":"info","msg":"m","a":2,"c":3}']


def test_vector_12_reserved_keys_dropped() -> None:
    lines: list[str] = []
    log = create_logger(clock=lambda: CLOCK_MS, write=lines.append)
    log.info("m", {"msg": "x", "time": 1, "level": "fatal", "name": "bad", "k": True})
    assert lines == ['{"time":"2023-11-14T22:13:20.000Z","level":"info","msg":"m","k":true}']


def test_vector_13_numbers_arrays_objects() -> None:
    lines: list[str] = []
    log = create_logger(clock=lambda: CLOCK_MS, write=lines.append)
    log.info("m", {"n": 1.5, "i": 2.0, "l": [1, "a"], "o": {"p": False}})
    assert lines == [
        '{"time":"2023-11-14T22:13:20.000Z","level":"info","msg":"m","n":1.5,"i":2,"l":[1,"a"],"o":{"p":false}}'
    ]


def test_vector_14_max_depth() -> None:
    lines: list[str] = []
    log = create_logger(clock=lambda: CLOCK_MS, write=lines.append)
    log.info("m", {"d": _make_deep_9()})
    assert lines == [
        '{"time":"2023-11-14T22:13:20.000Z","level":"info","msg":"m","d":{"a":{"a":{"a":{"a":{"a":{"a":{"a":{"a":"[MaxDepth]"}}}}}}}}}'
    ]


def test_vector_15_pretty_with_name_and_fields() -> None:
    lines: list[str] = []
    log = create_logger(
        format="pretty",
        name="app",
        fields={"a": 1},
        clock=lambda: CLOCK_MS,
        write=lines.append,
    )
    log.warn("hi", {"b": "x"})
    assert lines == ['22:13:20.000 WARN  [app] hi a=1 b="x"']


def test_vector_16_pretty_without_name() -> None:
    lines: list[str] = []
    log = create_logger(format="pretty", clock=lambda: CLOCK_MS, write=lines.append)
    log.error("boom", {"code": 5})
    assert lines == ["22:13:20.000 ERROR boom code=5"]


def test_vector_17_pretty_empty_msg() -> None:
    lines: list[str] = []
    log = create_logger(format="pretty", clock=lambda: CLOCK_MS, write=lines.append)
    log.info("")
    assert lines == ["22:13:20.000 INFO"]


def test_vector_18_negative_clock() -> None:
    log = create_logger(clock=lambda: -1, write=lambda _: None)
    with pytest.raises(ValueError):
        log.info("m")


def test_readme_examples() -> None:
    lines: list[str] = []
    log = create_logger(
        name="app",
        fields={"v": 1},
        clock=lambda: 1700000000000,
        write=lines.append,
    )
    assert isinstance(log, Logger)
    log.info("hi", {"user": "ann"})
    assert lines[0] == (
        '{"time":"2023-11-14T22:13:20.000Z","level":"info",'
        '"name":"app","msg":"hi","v":1,"user":"ann"}'
    )

    log.child({"req": 7}).warn("slow")
    assert lines[1] == (
        '{"time":"2023-11-14T22:13:20.000Z","level":"warn",'
        '"name":"app","msg":"slow","v":1,"req":7}'
    )

    pretty_lines: list[str] = []
    create_logger(
        format="pretty",
        clock=lambda: 1700000000000,
        write=pretty_lines.append,
    ).error("boom", {"code": 5})
    assert pretty_lines[0] == "22:13:20.000 ERROR boom code=5"


def test_all_levels_and_is_level_enabled() -> None:
    levels = ("trace", "debug", "info", "warn", "error", "fatal")
    lines: list[str] = []
    log = create_logger(
        level="warn",
        format="pretty",
        clock=lambda: CLOCK_MS,
        write=lines.append,
    )

    assert [log.is_level_enabled(lvl) for lvl in levels] == [
        False,
        False,
        False,
        True,
        True,
        True,
    ]

    log.trace("1")
    log.debug("2")
    log.info("3")
    log.warn("4")
    log.error("5")
    log.fatal("6")

    assert lines == [
        "22:13:20.000 WARN  4",
        "22:13:20.000 ERROR 5",
        "22:13:20.000 FATAL 6",
    ]


def test_default_write_and_clock(capsys: pytest.CaptureFixture[str]) -> None:
    with patch("hsworks.tiny_logger.time.time", return_value=1_700_000_000.0):
        log = create_logger()
        log.info("stdout")
    captured = capsys.readouterr()
    assert captured.out == '{"time":"2023-11-14T22:13:20.000Z","level":"info","msg":"stdout"}\n'
    assert captured.err == ""
