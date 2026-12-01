# Spec: specs/progress-bar.md. Same vectors as packages/js/progress-bar/test/index.test.ts.
from __future__ import annotations

from typing import Any

import pytest
from hsworks import progress_bar as pb
from hsworks.progress_bar import create_progress_bar, format_eta, render_bar

# (current, total, now, extra options, expected); width 10 and started_at 0 by default.
VECTORS: list[tuple[int, int, int, dict[str, Any], str]] = [
    (0, 100, 0, {}, "░░░░░░░░░░   0% 0/100 ETA --:--"),
    (50, 100, 10000, {}, "█████░░░░░  50% 50/100 ETA 00:10"),
    (100, 100, 5, {}, "██████████ 100% 100/100 ETA 00:00"),
    (1, 3, 1000, {}, "███░░░░░░░  33% 1/3 ETA 00:02"),
    (7, 10, 3001, {}, "███████░░░  70% 7/10 ETA 00:02"),
    (0, 0, 0, {}, "██████████ 100% 0/0 ETA 00:00"),
    (150, 100, 5, {}, "██████████ 100% 100/100 ETA 00:00"),
    (99, 1000, 0, {}, "░░░░░░░░░░   9% 99/1000 ETA --:--"),
    (
        1,
        2,
        5,
        {"width": 4, "complete": "#", "incomplete": "-", "format": ":percent|:bar"},
        " 50%|##--",
    ),
    (5, 10, 65000, {"format": ":elapsed"}, "01:05"),
    (5, 10, 1000, {"format": ":percentage ::eta"}, " 50%age :00:01"),
]

ETA_VECTORS: list[tuple[int | None, str]] = [
    (None, "--:--"),
    (0, "00:00"),
    (59, "00:59"),
    (3599, "59:59"),
    (3600, "1:00:00"),
    (3661, "1:01:01"),
    (360000, "100:00:00"),
]


def render(current: int, total: int, now: int, started_at: int = 0, **opts: Any) -> str:
    opts.setdefault("width", 10)
    return render_bar(current=current, total=total, started_at=started_at, now=now, **opts)


@pytest.mark.parametrize(("current", "total", "now", "opts", "expected"), VECTORS)
def test_render_vectors(
    current: int, total: int, now: int, opts: dict[str, Any], expected: str
) -> None:
    assert render(current, total, now, **opts) == expected


@pytest.mark.parametrize(("seconds", "expected"), ETA_VECTORS)
def test_format_eta_vectors(seconds: int | None, expected: str) -> None:
    assert format_eta(seconds) == expected


def test_readme_examples() -> None:
    assert (
        render_bar(current=50, total=100, started_at=0, now=10000, width=10)
        == "█████░░░░░  50% 50/100 ETA 00:10"
    )
    assert format_eta(3661) == "1:01:01"
    out: list[str] = []
    bar = create_progress_bar(4, width=4, clock=lambda: 0, write=out.append)
    bar.tick(2)
    assert out[0] == "\r██░░  50% 2/4 ETA --:--"
    bar.tick(2)
    assert out[1] == "\r████ 100% 4/4 ETA 00:00\n"
    assert bar.done is True
    bar.tick()
    assert len(out) == 2


def test_wrapper_vector() -> None:
    out: list[str] = []
    bar = create_progress_bar(4, width=4, clock=lambda: 0, write=out.append)
    assert bar.done is False
    bar.tick(2)
    assert out == ["\r██░░  50% 2/4 ETA --:--"]
    assert bar.current == 2
    bar.tick(2)
    assert out[1] == "\r████ 100% 4/4 ETA 00:00\n"
    assert bar.done is True
    bar.tick()
    bar.update(1)
    assert len(out) == 2
    assert bar.current == 4


def test_exact_big_math() -> None:
    line = render_bar(current=1, total=10**12, started_at=0, now=10**12, width=1, format=":eta")
    assert line == "277777777777500000:00:00"


def test_elapsed_clamped_and_unknown() -> None:
    assert render(5, 10, 0, 100, format=":elapsed|:eta") == "00:00|--:--"
    assert render(0, 10, 10**6, format=":eta") == "--:--"


def test_extreme_time_range_is_exact() -> None:
    big = 2**53 - 1
    assert render(1, 2, big, -big, format=":elapsed") == "5003999585:58:01"


def test_astral_complete_and_empty_format() -> None:
    assert (
        render(1, 2, 0, width=2, complete="\U0001f600", incomplete=".", format=":bar")
        == "\U0001f600."
    )
    assert render(1, 2, 0, format="") == ""
    assert render(1, 2, 0, format="no tokens") == "no tokens"
    assert render(1, 2, 0, format=":") == ":"
    assert render(1, 2, 0, format=":bar:bar", width=1) == "░░"


def test_width_bounds() -> None:
    assert render(1, 1, 0, width=1, format=":bar") == "█"
    assert render(1, 2, 0, width=1000, format=":bar") == "█" * 500 + "░" * 500


def test_format_substituted_text_not_rescanned() -> None:
    assert render(1, 2, 0, format=":bar", width=2, complete=":", incomplete="t") == ":t"


@pytest.mark.parametrize("field", ["current", "total", "started_at", "now"])
@pytest.mark.parametrize("bad", ["1", 1.5, None, True, float("nan")])
def test_state_type_errors(field: str, bad: Any) -> None:
    kwargs: dict[str, Any] = {"current": 1, "total": 2, "started_at": 0, "now": 0}
    kwargs[field] = bad
    with pytest.raises(TypeError):
        render_bar(**kwargs)


@pytest.mark.parametrize(
    ("kwargs"),
    [
        {"current": -1},
        {"total": -1},
        {"total": 10**12 + 1},
        {"current": 2**53},
        {"started_at": 2**53},
        {"now": -(2**53)},
        {"width": 0},
        {"width": 1001},
        {"complete": ""},
        {"complete": "ab"},
        {"incomplete": ""},
        {"incomplete": "ab"},
    ],
)
def test_range_errors(kwargs: dict[str, Any]) -> None:
    base: dict[str, Any] = {"current": 1, "total": 2, "started_at": 0, "now": 0}
    base.update(kwargs)
    with pytest.raises(ValueError):
        render_bar(**base)


@pytest.mark.parametrize(
    "kwargs",
    [
        {"width": "1"},
        {"width": 1.5},
        {"width": True},
        {"complete": 1},
        {"incomplete": None},
        {"format": 1},
        {"format": None},
    ],
)
def test_option_type_errors(kwargs: dict[str, Any]) -> None:
    with pytest.raises(TypeError):
        render_bar(current=1, total=2, started_at=0, now=0, **kwargs)


def test_format_eta_errors() -> None:
    for bad in ("1", 1.5, True, float("nan")):
        with pytest.raises(TypeError):
            format_eta(bad)  # type: ignore[arg-type]
    for bad_int in (-1, 2**53):
        with pytest.raises(ValueError):
            format_eta(bad_int)


def test_wrapper_total_zero_is_done() -> None:
    out: list[str] = []
    bar = create_progress_bar(0, width=3, clock=lambda: 0, write=out.append)
    assert bar.done is True
    bar.tick()
    bar.update(0)
    assert out == []
    assert bar.render() == "███ 100% 0/0 ETA 00:00"


def test_wrapper_repeated_update_writes_again_and_clamps() -> None:
    now = [0]
    out: list[str] = []
    bar = create_progress_bar(10, width=2, clock=lambda: now[0], write=out.append)
    now[0] = 1000
    bar.update(5)
    bar.update(5)
    assert out == ["\r█░  50% 5/10 ETA 00:01"] * 2
    assert bar.render() == "█░  50% 5/10 ETA 00:01"
    assert len(out) == 2
    bar.update(99)
    assert out[2] == "\r██ 100% 10/10 ETA 00:00\n"
    assert bar.current == 10


def test_wrapper_write_none_is_silent() -> None:
    bar = create_progress_bar(2, clock=lambda: 0, write=None)
    bar.tick()
    bar.tick()
    assert bar.done is True


def test_wrapper_input_errors() -> None:
    clock = lambda: 0  # noqa: E731
    bar = create_progress_bar(5, clock=clock, write=None)
    for call in (lambda: bar.tick("1"), lambda: bar.update(1.5), lambda: bar.update(True)):  # type: ignore[arg-type]
        with pytest.raises(TypeError):
            call()
    for call in (lambda: bar.tick(-1), lambda: bar.update(-1), lambda: bar.update(2**53)):
        with pytest.raises(ValueError):
            call()
    with pytest.raises(TypeError):
        create_progress_bar("5")  # type: ignore[arg-type]
    with pytest.raises(ValueError):
        create_progress_bar(10**12 + 1)
    with pytest.raises(TypeError):
        create_progress_bar(5, clock=None)  # type: ignore[arg-type]
    with pytest.raises(TypeError):
        create_progress_bar(5, write="x")  # type: ignore[arg-type]
    with pytest.raises(TypeError):
        create_progress_bar(5, format=3)  # type: ignore[arg-type]
    with pytest.raises(TypeError):
        create_progress_bar(5, clock=lambda: "0", write=None)  # type: ignore[arg-type,return-value]
    with pytest.raises(ValueError):
        create_progress_bar(5, clock=lambda: 2**60, write=None)


class FakeStream:
    def __init__(self, tty: bool) -> None:
        self.tty = tty
        self.data: list[str] = []
        self.flushed = 0

    def isatty(self) -> bool:
        return self.tty

    def write(self, s: str) -> int:
        self.data.append(s)
        return len(s)

    def flush(self) -> None:
        self.flushed += 1


def test_default_writer_tty_only(monkeypatch: pytest.MonkeyPatch) -> None:
    tty = FakeStream(True)
    monkeypatch.setattr("sys.stderr", tty)
    bar = create_progress_bar(2, width=2, clock=lambda: 0)
    bar.tick()
    assert tty.data == ["\r█░  50% 1/2 ETA --:--"]
    assert tty.flushed == 1
    plain = FakeStream(False)
    monkeypatch.setattr("sys.stderr", plain)
    bar.tick()
    assert plain.data == []
    monkeypatch.setattr("sys.stderr", None)
    create_progress_bar(2, clock=lambda: 0).tick()


def test_default_clock_is_whole_milliseconds() -> None:
    bar = create_progress_bar(2, write=None)
    assert isinstance(pb._default_clock(), int)
    assert bar.render().endswith("ETA --:--") or bar.render().endswith("ETA 00:00")
