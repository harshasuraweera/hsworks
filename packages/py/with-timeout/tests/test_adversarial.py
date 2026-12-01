from __future__ import annotations

import asyncio
import sys
import time

import pytest
from hsworks.with_timeout import OperationTimeoutError, with_timeout

MESSAGE_VECTORS = [
    (100, "Operation timed out after 100ms"),
    (0, "Operation timed out after 0ms"),
    (1.5, "Operation timed out after 1.5ms"),
    (0.25, "Operation timed out after 0.25ms"),
    (1e-7, "Operation timed out after 1e-7ms"),
    (0.000001, "Operation timed out after 0.000001ms"),
    (123456.789, "Operation timed out after 123456.789ms"),
    (2**53 - 1, "Operation timed out after 9007199254740991ms"),
    (1e21, "Operation timed out after 1000000000000000000000ms"),
]


@pytest.mark.parametrize(("ms", "text"), MESSAGE_VECTORS)
def test_message_parity_with_js(ms: float, text: str) -> None:
    assert str(OperationTimeoutError(ms)) == text


def test_huge_float_formats_in_bounded_time() -> None:
    start = time.monotonic()
    for _ in range(1000):
        OperationTimeoutError(sys.float_info.max)
    assert time.monotonic() - start < 10
    assert str(OperationTimeoutError(sys.float_info.max)).startswith(
        "Operation timed out after 1797693134862"
    )


def test_unsafe_integers_rejected_without_other_exceptions() -> None:
    async def op() -> int:
        return 1

    for ms in (2**53, 10**400, -(10**400)):
        with pytest.raises(ValueError):
            asyncio.run(with_timeout(op, ms))
    assert asyncio.run(with_timeout(op, 2**53 - 1)) == 1
    assert asyncio.run(with_timeout(op, 1e300)) == 1


def test_large_message_and_many_concurrent_operations() -> None:
    message = "x" * 200_000

    async def main() -> None:
        async def value(i: int) -> int:
            return i

        results = await asyncio.gather(*(with_timeout(value(i), 1000) for i in range(2000)))
        assert results[1999] == 1999
        with pytest.raises(OperationTimeoutError) as info:
            await with_timeout(asyncio.sleep(10), 1, message=message)
        assert str(info.value) == message

    start = time.monotonic()
    asyncio.run(main())
    assert time.monotonic() - start < 20
