from __future__ import annotations

import json
import math
import time
from collections.abc import Iterator, Mapping
from types import MappingProxyType
from typing import Any

import pytest
from hsworks.tiny_logger import create_logger

CLOCK_MS = 1_700_000_000_000
MAX_CLOCK_MS = 253_402_300_799_999


def test_clock_boundaries() -> None:
    lines: list[str] = []
    current: float = 0
    log = create_logger(clock=lambda: current, write=lines.append)

    current = 0
    log.info("min")
    current = -0.0
    log.info("neg-zero")
    current = 1700000000123.999
    log.info("frac")
    current = MAX_CLOCK_MS
    log.info("max")
    current = MAX_CLOCK_MS + 0.5
    log.info("max-frac")

    assert lines == [
        '{"time":"1970-01-01T00:00:00.000Z","level":"info","msg":"min"}',
        '{"time":"1970-01-01T00:00:00.000Z","level":"info","msg":"neg-zero"}',
        '{"time":"2023-11-14T22:13:20.123Z","level":"info","msg":"frac"}',
        '{"time":"9999-12-31T23:59:59.999Z","level":"info","msg":"max"}',
        '{"time":"9999-12-31T23:59:59.999Z","level":"info","msg":"max-frac"}',
    ]


@pytest.mark.parametrize(
    "bad_clock",
    [-0.5, -1, MAX_CLOCK_MS + 1, 10**20, 10**400, -(10**400)],
)
def test_out_of_range_clock_raises_value_error(bad_clock: float) -> None:
    log = create_logger(clock=lambda: bad_clock, write=lambda _: None)
    with pytest.raises(ValueError):
        log.info("x")


@pytest.mark.parametrize(
    "bad_clock",
    [math.nan, math.inf, -math.inf, "1700000000000", None, True, False],
)
def test_non_finite_or_non_number_clock_raises_type_error(bad_clock: Any) -> None:
    log = create_logger(clock=lambda: bad_clock, write=lambda _: None)
    with pytest.raises(TypeError):
        log.info("x")


def test_clock_and_write_exceptions_propagate() -> None:
    class ClockError(RuntimeError):
        pass

    class WriteError(RuntimeError):
        pass

    def bad_clock() -> float:
        raise ClockError("clock boom")

    def bad_write(_: str) -> None:
        raise WriteError("write boom")

    log1 = create_logger(clock=bad_clock, write=lambda _: None)
    with pytest.raises(ClockError, match="clock boom"):
        log1.info("x")

    log2 = create_logger(clock=lambda: CLOCK_MS, write=bad_write)
    with pytest.raises(WriteError, match="write boom"):
        log2.info("x")


def test_disabled_calls_never_read_clock_write_or_mapping_values() -> None:
    clock_calls = 0
    write_calls = 0
    mapping_reads = 0

    def clock() -> float:
        nonlocal clock_calls
        clock_calls += 1
        return CLOCK_MS

    def write(_: str) -> None:
        nonlocal write_calls
        write_calls += 1

    class LazyMapping(Mapping[str, object]):
        def __getitem__(self, key: str) -> object:
            nonlocal mapping_reads
            mapping_reads += 1
            return key

        def __iter__(self) -> Iterator[str]:
            nonlocal mapping_reads
            mapping_reads += 1
            return iter(["k"])

        def __len__(self) -> int:
            return 1

    log = create_logger(level="error", clock=clock, write=write)
    lazy = LazyMapping()
    log.trace("a", lazy)
    log.debug("b", lazy)
    log.info("c", lazy)
    log.warn("d", lazy)

    silent_log = create_logger(level="silent", clock=clock, write=write)
    silent_log.fatal("e", lazy)

    assert clock_calls == 0
    assert write_calls == 0
    assert mapping_reads == 0


def test_clock_and_write_called_once_per_emitted_call() -> None:
    clock_calls = 0
    write_calls = 0

    def clock() -> float:
        nonlocal clock_calls
        clock_calls += 1
        return CLOCK_MS

    def write(_: str) -> None:
        nonlocal write_calls
        write_calls += 1

    log = create_logger(clock=clock, write=write)
    log.info("one", {"a": 1})
    assert clock_calls == 1
    assert write_calls == 1


def test_circular_structures_hit_max_depth() -> None:
    lines: list[str] = []
    circular: dict[str, object] = {"k": 1}
    circular["self"] = circular

    arr: list[object] = []
    arr.append(arr)

    log = create_logger(clock=lambda: CLOCK_MS, write=lines.append)
    log.info("circ", {"circular": circular, "arr": arr})

    parsed = json.loads(lines[0])
    cur = parsed["circular"]
    for _ in range(7):
        assert cur["k"] == 1
        cur = cur["self"]
    assert cur["self"] == "[MaxDepth]"

    cur_arr = parsed["arr"]
    for _ in range(7):
        cur_arr = cur_arr[0]
    assert cur_arr[0] == "[MaxDepth]"


def test_depth_8_vs_depth_9_boundaries() -> None:
    lines: list[str] = []
    log = create_logger(clock=lambda: CLOCK_MS, write=lines.append)

    depth8: dict[str, object] = {"leaf": 42}
    for _ in range(7):
        depth8 = {"a": depth8}
    log.info("d8", {"d": depth8})
    assert '"leaf":42' in lines[0]

    err8: object = ValueError("e8")
    for _ in range(7):
        err8 = {"a": err8}
    log.info("err8", {"d": err8})
    assert '{"name":"ValueError","message":"e8"}' in lines[1]

    err9: object = ValueError("e9")
    for _ in range(8):
        err9 = {"a": err9}
    log.info("err9", {"d": err9})
    assert '"a":"[MaxDepth]"' in lines[2]


def test_immutability_and_child_chaining() -> None:
    lines: list[str] = []
    base_fields: dict[str, Any] = {"a": 1, "nested": {"x": 1}, "list": [1, 2]}
    redact = ["secret"]
    root = create_logger(
        fields=base_fields,
        redact=redact,
        clock=lambda: CLOCK_MS,
        write=lines.append,
    )

    base_fields["a"] = 999
    base_fields["nested"]["x"] = 999
    base_fields["list"].append(999)
    redact.append("a")

    with pytest.raises(AttributeError):
        root.info = lambda *_: None  # type: ignore[method-assign]
    with pytest.raises(AttributeError):
        del root._format  # type: ignore[misc]

    c1 = root.child({"b": 2, "a": 10})
    c2 = c1.child({"c": 3, "secret": "top-secret"})

    root.info("r")
    c1.info("c1")
    c2.info("c2", {"b": 20, "d": 4})

    assert lines == [
        '{"time":"2023-11-14T22:13:20.000Z","level":"info","msg":"r","a":1,"nested":{"x":1},"list":[1,2]}',
        '{"time":"2023-11-14T22:13:20.000Z","level":"info","msg":"c1","a":10,"nested":{"x":1},"list":[1,2],"b":2}',
        '{"time":"2023-11-14T22:13:20.000Z","level":"info","msg":"c2","a":10,"nested":{"x":1},"list":[1,2],"b":20,"c":3,"secret":"[REDACTED]","d":4}',
    ]


def test_redact_exact_case_sensitive_top_level_only() -> None:
    lines: list[str] = []
    log = create_logger(
        redact=("Secret", "missing"),
        clock=lambda: CLOCK_MS,
        write=lines.append,
    )
    log.info("m", {"Secret": {"nested": 1}, "secret": "visible", "nested": {"Secret": "visible"}})
    assert lines == [
        '{"time":"2023-11-14T22:13:20.000Z","level":"info","msg":"m","Secret":"[REDACTED]","secret":"visible","nested":{"Secret":"visible"}}'
    ]


def test_control_chars_floats_tuples_mappings_and_unsupported_objects() -> None:
    lines: list[str] = []
    log = create_logger(name="", clock=lambda: CLOCK_MS, write=lines.append)

    class CustomObj:
        def __str__(self) -> str:
            return "custom-repr"

    controls = "".join(chr(i) for i in range(32)) + "\x7f"
    log.info(
        controls,
        MappingProxyType(
            {
                "tup": (1, "two", True),
                "nan": math.nan,
                "inf": math.inf,
                "ninf": -math.inf,
                "negZero": -0.0,
                "smallFloat": 1e-4,
                "tinyFloat": 1e-7,
                "largeIntFloat": 1e14,
                "hugeFloat": 1e21,
                "bigInt": 12345678901234567890,
                "custom": CustomObj(),
                "err": KeyError("missing"),
            }
        ),
    )

    line = lines[0]
    assert "\\u0001" in line
    assert "\x7f" in line
    assert '"tinyFloat":1e-7' in line
    assert '"hugeFloat":1e+21' in line
    assert '"largeIntFloat":100000000000000' in line
    assert '"negZero":0' in line
    assert '"nan":null' in line
    assert '"inf":null' in line
    assert '"ninf":null' in line

    parsed = json.loads(line)
    assert parsed["name"] == ""
    assert parsed["msg"] == controls
    assert parsed["tup"] == [1, "two", True]
    assert parsed["smallFloat"] == 0.0001
    assert parsed["bigInt"] == 12345678901234567890
    assert parsed["custom"] == "custom-repr"
    assert parsed["err"] == {"name": "KeyError", "message": "'missing'"}


def test_pretty_format_raw_msg_and_trailing_spaces() -> None:
    lines: list[str] = []
    log = create_logger(
        format="pretty",
        name="svc",
        clock=lambda: CLOCK_MS,
        write=lines.append,
    )
    log.info('a"b\t   ')
    log.info("line1\n   ")
    log.info("with\t\t")
    assert lines == [
        '22:13:20.000 INFO  [svc] a"b\t',
        "22:13:20.000 INFO  [svc] line1\n",
        "22:13:20.000 INFO  [svc] with\t\t",
    ]


def test_large_input_linear_time() -> None:
    lines: list[str] = []
    pretty_log = create_logger(format="pretty", clock=lambda: CLOCK_MS, write=lines.append)
    json_log = create_logger(clock=lambda: CLOCK_MS, write=lines.append)

    big_msg = "a" * 50_000 + " " * 50_000
    big_fields: dict[str, int] = {f"k_{i}": i for i in range(1000)}

    start = time.perf_counter()
    pretty_log.info(big_msg, big_fields)
    json_log.info("x" * 100_000, big_fields)
    elapsed = time.perf_counter() - start

    assert len(lines) == 2
    assert lines[0].startswith("22:13:20.000 INFO  " + "a" * 50_000 + " " * 50_000 + " k_0=0")
    assert elapsed < 2.0


def test_validation_errors() -> None:
    with pytest.raises(TypeError):
        create_logger(level=None)  # type: ignore[arg-type]
    with pytest.raises(TypeError):
        create_logger(level=123)  # type: ignore[arg-type]
    with pytest.raises(ValueError):
        create_logger(level="unknown")

    with pytest.raises(TypeError):
        create_logger(format=None)  # type: ignore[arg-type]
    with pytest.raises(ValueError):
        create_logger(format="xml")

    with pytest.raises(TypeError):
        create_logger(name=123)  # type: ignore[arg-type]

    with pytest.raises(TypeError):
        create_logger(fields=[])  # type: ignore[arg-type]
    with pytest.raises(TypeError):
        create_logger(fields={1: "a"})  # type: ignore[dict-item]
    with pytest.raises(TypeError):
        create_logger(fields={"nested": {1: "a"}})

    with pytest.raises(TypeError):
        create_logger(redact=None)  # type: ignore[arg-type]
    with pytest.raises(TypeError):
        create_logger(redact="pw")
    with pytest.raises(TypeError):
        create_logger(redact=b"pw")  # type: ignore[arg-type]
    with pytest.raises(TypeError):
        create_logger(redact=[1])  # type: ignore[list-item]

    with pytest.raises(TypeError):
        create_logger(clock=123)  # type: ignore[arg-type]
    with pytest.raises(TypeError):
        create_logger(write="print")  # type: ignore[arg-type]

    log = create_logger(clock=lambda: CLOCK_MS, write=lambda _: None)
    with pytest.raises(TypeError):
        log.info(123)  # type: ignore[arg-type]
    with pytest.raises(TypeError):
        log.info("ok", [])  # type: ignore[arg-type]
    with pytest.raises(TypeError):
        log.info("ok", {1: "a"})  # type: ignore[dict-item]
    with pytest.raises(TypeError):
        log.info("ok", {"nested": {1: "a"}})
    with pytest.raises(TypeError):
        log.child(None)  # type: ignore[arg-type]
    with pytest.raises(TypeError):
        log.child({1: "a"})  # type: ignore[dict-item]
    with pytest.raises(TypeError):
        log.is_level_enabled(None)  # type: ignore[arg-type]
    with pytest.raises(ValueError):
        log.is_level_enabled("silent")
    with pytest.raises(ValueError):
        log.is_level_enabled("bad")
