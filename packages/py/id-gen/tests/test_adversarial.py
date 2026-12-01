from __future__ import annotations

import time
from typing import Any

import pytest
from hsworks.id_gen import (
    DEFAULT_ALPHABET,
    nanoid,
    ulid,
    ulid_generator,
    uuid_v4,
    uuid_v7,
    uuid_v7_generator,
)


def test_nanoid_boundary_sizes_and_95_alphabet() -> None:
    assert len(nanoid(1)) == 1
    assert len(nanoid(65536)) == 65536

    ascii95 = "".join(chr(c) for c in range(0x20, 0x7F))
    assert len(ascii95) == 95
    large95 = nanoid(65536, alphabet=ascii95)
    assert len(large95) == 65536
    assert all(0x20 <= ord(ch) <= 0x7E for ch in large95)

    calls = 0

    def _retry_random(step: int) -> bytes:
        nonlocal calls
        assert step == 5
        calls += 1
        if calls == 1:
            return bytes([95, 127, 255, 100, 96])
        return bytes([0, 94, 126, 95, 1])

    assert nanoid(2, alphabet=ascii95, random=_retry_random) == " ~"
    assert calls == 2


def test_nanoid_binary_alphabet() -> None:
    res = nanoid(10, alphabet="01")
    assert len(res) == 10
    assert set(res) <= {"0", "1"}


def test_timestamp_boundaries() -> None:
    assert (
        uuid_v7(now=lambda: 2**48 - 1, random=lambda _: b"\xff" * 10)
        == "ffffffff-ffff-7fff-bfff-ffffffffffff"
    )
    assert (
        ulid(now=lambda: 2**48 - 1, random=lambda _: b"\x00" * 10) == "7ZZZZZZZZZ0000000000000000"
    )


def test_monotonic_clock_regression_and_random_call_count() -> None:
    u_calls = 0
    u_ts = 100

    def _u_rand(n: int) -> bytes:
        nonlocal u_calls
        assert n == 10
        u_calls += 1
        return b"\x00" * 10

    gen_u = ulid_generator(now=lambda: u_ts, random=_u_rand)
    u1 = gen_u()
    u_ts = 50
    u2 = gen_u()
    u_ts = 100
    u3 = gen_u()
    u_ts = 101
    u4 = gen_u()
    assert u_calls == 2
    assert u1 < u2 < u3 < u4

    v_calls = 0
    v_ts = 100

    def _v_rand(n: int) -> bytes:
        nonlocal v_calls
        assert n == 10
        v_calls += 1
        return b"\x00" * 10

    gen_v = uuid_v7_generator(now=lambda: v_ts, random=_v_rand)
    v1 = gen_v()
    v_ts = 90
    v2 = gen_v()
    v_ts = 100
    v3 = gen_v()
    v_ts = 101
    v4 = gen_v()
    assert v_calls == 2
    assert v1 < v2 < v3 < v4


def test_uuid_v7_rand_carry_and_timestamp_overflow() -> None:
    max_rand_b = bytes([0x00, 0x00, 0x3F]) + b"\xff" * 7
    gen = uuid_v7_generator(now=lambda: 10, random=lambda _: max_rand_b)
    assert gen() == "00000000-000a-7000-bfff-ffffffffffff"
    assert gen() == "00000000-000a-7001-8000-000000000000"

    max_gen = uuid_v7_generator(now=lambda: 2**48 - 1, random=lambda _: b"\xff" * 10)
    assert max_gen() == "ffffffff-ffff-7fff-bfff-ffffffffffff"
    with pytest.raises(ValueError, match="timestamp overflow"):
        max_gen()


def test_fixed_clock_1000_ulids_and_isolated_generators() -> None:
    g1 = ulid_generator(now=lambda: 42, random=lambda _: b"\x00" * 10)
    g2 = ulid_generator(now=lambda: 42, random=lambda _: b"\x00" * 10)
    prev = g1()
    for _ in range(1000):
        curr = g1()
        assert prev < curr
        prev = curr
    assert g2() == "000000001A0000000000000000"


def test_ulid_overflow_does_not_corrupt_higher_timestamp() -> None:
    ts = 10
    gen = ulid_generator(
        now=lambda: ts, random=lambda _: b"\xff" * 10 if ts == 10 else b"\x00" * 10
    )
    assert gen() == "000000000A" + "Z" * 16
    with pytest.raises(ValueError, match="ulid: randomness overflow"):
        gen()
    ts = 11
    assert gen() == "000000000B" + "0" * 16


def test_invalid_parameter_types_raise_type_error() -> None:
    for bad_fn in (123, "fn", {}, []):
        bad: Any = bad_fn
        with pytest.raises(TypeError):
            uuid_v4(random=bad)
        with pytest.raises(TypeError):
            uuid_v7(now=bad)
        with pytest.raises(TypeError):
            uuid_v7(random=bad)
        with pytest.raises(TypeError):
            uuid_v7_generator(now=bad)
        with pytest.raises(TypeError):
            ulid(now=bad)
        with pytest.raises(TypeError):
            ulid_generator(random=bad)
        with pytest.raises(TypeError):
            nanoid(10, random=bad)

    for bad_size in (None, 1.5, float("nan"), float("inf"), "21", True, False):
        with pytest.raises(TypeError):
            nanoid(bad_size)  # type: ignore[arg-type]

    for bad_alpha in (None, 123, ["a", "b"], True):
        with pytest.raises(TypeError):
            nanoid(10, alphabet=bad_alpha)  # type: ignore[arg-type]


def test_invalid_ranges_and_alphabets_raise_value_error() -> None:
    for bad_size in (0, -1, -100, 65537, 2**53, -(2**53)):
        with pytest.raises(ValueError):
            nanoid(bad_size)

    for bad_alpha in (
        "",
        "a",
        "aa",
        "abca",
        "a\nb",
        "a\tb",
        "a\x1fb",
        "a\x7fb",
        "aé",
        "a😀",
        "x" * 96,
    ):
        with pytest.raises(ValueError):
            nanoid(5, alphabet=bad_alpha)


def test_invalid_now_return_values() -> None:
    for bad_ts_type in (None, 1.5, float("nan"), float("inf"), "0", True, False):
        bad: Any = bad_ts_type
        with pytest.raises(TypeError):
            uuid_v7(now=lambda v=bad: v)
        with pytest.raises(TypeError):
            ulid(now=lambda v=bad: v)
        with pytest.raises(TypeError):
            uuid_v7_generator(now=lambda v=bad: v)()
        with pytest.raises(TypeError):
            ulid_generator(now=lambda v=bad: v)()

    for bad_ts_range in (-1, -100, 2**48, 2**53, -(2**53), 10**30):
        with pytest.raises(ValueError):
            uuid_v7(now=lambda v=bad_ts_range: v)
        with pytest.raises(ValueError):
            ulid(now=lambda v=bad_ts_range: v)
        with pytest.raises(ValueError):
            uuid_v7_generator(now=lambda v=bad_ts_range: v)()
        with pytest.raises(ValueError):
            ulid_generator(now=lambda v=bad_ts_range: v)()


def test_invalid_random_return_values() -> None:
    wrong_values: list[Any] = [
        None,
        "0123456789abcdef",
        bytearray(16),
        memoryview(b"\x00" * 16),
        [0] * 16,
        b"",
        b"\x00" * 9,
        b"\x00" * 11,
        b"\x00" * 15,
        b"\x00" * 17,
    ]
    for val in wrong_values:
        with pytest.raises(TypeError):
            uuid_v4(random=lambda _, v=val: v)
        with pytest.raises(TypeError):
            uuid_v7(random=lambda _, v=val: v)
        with pytest.raises(TypeError):
            ulid(random=lambda _, v=val: v)
        with pytest.raises(TypeError):
            nanoid(5, random=lambda _, v=val: v)


def test_hostile_200k_alphabet_fast_rejection() -> None:
    huge = "a" * 200_000
    start = time.monotonic()
    with pytest.raises(ValueError):
        nanoid(10, alphabet=huge)
    elapsed = time.monotonic() - start
    assert elapsed < 0.1
    assert len(DEFAULT_ALPHABET) == 64
