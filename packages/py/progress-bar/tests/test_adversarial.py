# Adversarial tests. The parity checksum matches packages/js/progress-bar/test/adversarial.test.ts.
from __future__ import annotations

import time
from typing import Any

import pytest
from hsworks.progress_bar import create_progress_bar, format_eta, render_bar

PARITY_CHECKSUM = 743031061
PARITY_LINES = 3000


def parity_checksum() -> int:
    x = 12345
    h = 7

    def rnd() -> int:
        nonlocal x
        x = (x * 1103515245 + 12345) % 2147483648
        return x

    for _ in range(PARITY_LINES):
        total = rnd() % (10 ** (rnd() % 13) + 1)
        current = rnd() % (total + 5)
        started = rnd() % 1000 - 500
        now = started + rnd() % (10 ** (rnd() % 15))
        width = 1 + rnd() % 30
        line = render_bar(current=current, total=total, started_at=started, now=now, width=width)
        for ch in line:
            h = (h * 31 + ord(ch)) % 4294967296
    return h


def test_parity_checksum() -> None:
    assert parity_checksum() == PARITY_CHECKSUM


def test_hostile_format_is_linear() -> None:
    fmt = ":" * 200_000
    start = time.perf_counter()
    assert render_bar(current=1, total=2, started_at=0, now=0, format=fmt) == fmt
    mixed = ":bar:percent:" * 20_000
    render_bar(current=1, total=2, started_at=0, now=0, width=1, format=mixed)
    render_bar(current=1, total=2, started_at=0, now=0, format=":perc" * 40_000)
    assert time.perf_counter() - start < 20


def test_hostile_wrapper_input() -> None:
    out: list[str] = []
    bar = create_progress_bar(10**12, clock=lambda: 0, format=":" * 100_000, write=out.append)
    start = time.perf_counter()
    for _ in range(3):
        bar.tick()
    assert time.perf_counter() - start < 20
    assert len(out) == 3


def test_safe_integer_parity() -> None:
    limit = 2**53 - 1
    assert format_eta(limit) == "2501999792983:36:31"
    with pytest.raises(ValueError):
        format_eta(limit + 1)
    for field in ("started_at", "now"):
        kwargs: dict[str, Any] = {"current": 1, "total": 2, "started_at": 0, "now": 0}
        kwargs[field] = limit
        render_bar(**kwargs)
        kwargs[field] = limit + 1
        with pytest.raises(ValueError):
            render_bar(**kwargs)
        kwargs[field] = -limit - 1
        with pytest.raises(ValueError):
            render_bar(**kwargs)
    with pytest.raises(ValueError):
        render_bar(current=2**53, total=2, started_at=0, now=0)
    with pytest.raises(TypeError):
        render_bar(current=1e3, total=2, started_at=0, now=0)  # type: ignore[arg-type]
    with pytest.raises(ValueError):
        render_bar(current=1, total=2, started_at=0, now=0, width=10**30)


def test_no_unexpected_exception_types() -> None:
    values: list[Any] = [
        None,
        True,
        1.5,
        float("inf"),
        float("nan"),
        "1",
        [],
        {},
        10**400,
        -(10**400),
        b"1",
    ]
    for v in values:
        for field in ("current", "total", "started_at", "now", "width"):
            kwargs: dict[str, Any] = {"current": 1, "total": 2, "started_at": 0, "now": 0}
            kwargs[field] = v
            with pytest.raises((TypeError, ValueError)):
                render_bar(**kwargs)
        if v is not None:
            with pytest.raises((TypeError, ValueError)):
                format_eta(v)
        with pytest.raises((TypeError, ValueError)):
            create_progress_bar(v)


def test_huge_elapsed_with_max_total() -> None:
    line = render_bar(
        current=1, total=10**12, started_at=-(2**53 - 1), now=2**53 - 1, width=1, format=":eta"
    )
    assert line.count(":") == 2
