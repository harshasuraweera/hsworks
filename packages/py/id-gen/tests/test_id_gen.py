from __future__ import annotations

import re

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

FIXED_10_BYTES = bytes.fromhex("0CC318C4DC0C0C07398F")
ZEROS_10 = b"\x00" * 10
ONES_10 = b"\xff" * 10
ZEROS_16 = b"\x00" * 16
ONES_16 = b"\xff" * 16


def _fixed10(n: int) -> bytes:
    assert n == 10
    return FIXED_10_BYTES


def _zeros10(n: int) -> bytes:
    assert n == 10
    return ZEROS_10


def _ones10(n: int) -> bytes:
    assert n == 10
    return ONES_10


def _zeros16(n: int) -> bytes:
    assert n == 16
    return ZEROS_16


def _ones16(n: int) -> bytes:
    assert n == 16
    return ONES_16


def test_uuid_v4_vectors() -> None:
    assert uuid_v4(random=_zeros16) == "00000000-0000-4000-8000-000000000000"
    assert uuid_v4(random=_ones16) == "ffffffff-ffff-4fff-bfff-ffffffffffff"


def test_uuid_v7_vectors() -> None:
    assert (
        uuid_v7(now=lambda: 1645557742000, random=_fixed10)
        == "017f22e2-79b0-7cc3-98c4-dc0c0c07398f"
    )
    assert uuid_v7(now=lambda: 0, random=_zeros10) == "00000000-0000-7000-8000-000000000000"


def test_uuid_v7_generator_vectors() -> None:
    gen1 = uuid_v7_generator(now=lambda: 5, random=_zeros10)
    assert gen1() == "00000000-0005-7000-8000-000000000000"
    assert gen1() == "00000000-0005-7000-8000-000000000001"
    assert gen1() == "00000000-0005-7000-8000-000000000002"

    clock = 5
    gen2 = uuid_v7_generator(now=lambda: clock, random=_zeros10)
    assert gen2() == "00000000-0005-7000-8000-000000000000"
    clock = 4
    assert gen2() == "00000000-0005-7000-8000-000000000001"

    calls = 0

    def _one_then_zero(n: int) -> bytes:
        nonlocal calls
        assert n == 10
        calls += 1
        return ONES_10 if calls == 1 else ZEROS_10

    gen3 = uuid_v7_generator(now=lambda: 5, random=_one_then_zero)
    assert gen3() == "00000000-0005-7fff-bfff-ffffffffffff"
    assert gen3() == "00000000-0006-7000-8000-000000000000"


def test_ulid_vectors() -> None:
    assert ulid(now=lambda: 0, random=_zeros10) == "00000000000000000000000000"
    assert ulid(now=lambda: 1469918176385, random=_zeros10) == "01ARYZ6S410000000000000000"
    assert ulid(now=lambda: 2**48 - 1, random=_ones10) == "7ZZZZZZZZZZZZZZZZZZZZZZZZZ"
    assert ulid(now=lambda: 1, random=_zeros10) == "00000000010000000000000000"
    with pytest.raises(ValueError):
        ulid(now=lambda: 2**48)


def test_ulid_generator_vectors() -> None:
    gen = ulid_generator(now=lambda: 1, random=_zeros10)
    assert gen() == "00000000010000000000000000"
    assert gen() == "00000000010000000000000001"
    assert gen() == "00000000010000000000000002"

    overflow_gen = ulid_generator(now=lambda: 1, random=_ones10)
    assert overflow_gen() == "0000000001ZZZZZZZZZZZZZZZZ"
    with pytest.raises(ValueError, match="ulid: randomness overflow"):
        overflow_gen()


def test_nanoid_vectors() -> None:
    def _r6(n: int) -> bytes:
        assert n == 6
        return bytes([0x00, 0x01, 0x02, 0x03, 0x04, 0x05])

    assert nanoid(5, alphabet="abcd", random=_r6) == "abcda"

    def _r7(n: int) -> bytes:
        assert n == 7
        return bytes([0x07, 0x05, 0x00, 0x06, 0x01, 0x02, 0x03])

    assert nanoid(3, alphabet="abcde", random=_r7) == "abc"


def test_default_csprng() -> None:
    v4 = uuid_v4()
    assert re.fullmatch(
        r"[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}",
        v4,
    )

    v7 = uuid_v7()
    assert re.fullmatch(
        r"[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}",
        v7,
    )

    u = ulid()
    assert re.fullmatch(r"[0-7][0-9A-HJKMNP-TV-Z]{25}", u)

    nid = nanoid(21)
    assert len(nid) == 21
    assert all(ch in DEFAULT_ALPHABET for ch in nid)
    assert len(DEFAULT_ALPHABET) == 64


def test_monotonic_properties_10000() -> None:
    t1 = 1000

    def _clock1() -> int:
        nonlocal t1
        val = t1 // 10
        t1 += 1
        return val

    v7_gen = uuid_v7_generator(now=_clock1)
    prev_v7 = v7_gen()
    for _ in range(9999):
        curr = v7_gen()
        assert prev_v7 < curr
        prev_v7 = curr

    t2 = 1000

    def _clock2() -> int:
        nonlocal t2
        val = t2 // 10
        t2 += 1
        return val

    u_gen = ulid_generator(now=_clock2)
    prev_u = u_gen()
    for _ in range(9999):
        curr = u_gen()
        assert prev_u < curr
        prev_u = curr


def test_readme_examples() -> None:
    id4 = uuid_v4()
    assert re.fullmatch(
        r"[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}",
        id4,
    )
    assert (
        uuid_v7(now=lambda: 1645557742000, random=_fixed10)
        == "017f22e2-79b0-7cc3-98c4-dc0c0c07398f"
    )
    assert ulid(now=lambda: 0, random=_zeros10) == "00000000000000000000000000"
    assert len(nanoid()) == 21
    assert nanoid(5, alphabet="abcd", random=lambda _: bytes([0, 1, 2, 3, 4, 5])) == "abcda"

    next_v7 = uuid_v7_generator()
    assert next_v7() < next_v7()

    next_ulid = ulid_generator()
    assert next_ulid() < next_ulid()
