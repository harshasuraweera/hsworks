from __future__ import annotations

import asyncio
from typing import Any

from hsworks.debounce_throttle import debounce, throttle


def test_usage_example() -> None:
    written: list[str] = []
    updates: list[int] = []
    searches: list[int] = []
    pushes: list[int] = []

    def write_to_disk(x: str) -> str:
        written.append(x)
        return x

    async def main() -> None:
        save = debounce(write_to_disk, 300)
        save("a")
        save("b")
        on_scroll = throttle(lambda: updates.append(1), 100)
        search = debounce(lambda: searches.append(1), 200, leading=True, trailing=False)
        sync = debounce(lambda: pushes.append(1), 500, max_wait_ms=2000)
        on_scroll()
        on_scroll()
        search()
        search()
        sync()
        assert save.pending() is True
        assert written == []
        await asyncio.sleep(0.8)
        assert written == ["b"]
        assert len(updates) == 2
        assert len(searches) == 1
        assert len(pushes) == 1
        save("c")
        assert save.flush() == "c"
        save("d")
        save.cancel()
        assert save.pending() is False
        await asyncio.sleep(0.5)
        assert written == ["b", "c"]

    asyncio.run(main())


def test_injected_scheduler_example() -> None:
    class Clock:
        def __init__(self) -> None:
            self.time = 0.0
            self.timers: list[tuple[float, Any]] = []

        def now(self) -> float:
            return self.time

        def set_timeout(self, callback: Any, ms: float) -> Any:
            timer = (self.time + ms, callback)
            self.timers.append(timer)
            return timer

        def clear_timeout(self, handle: Any) -> None:
            self.timers.remove(handle)

    calls: list[int] = []
    clock = Clock()
    d = debounce(lambda: calls.append(1), 100, scheduler=clock)
    d()
    assert len(clock.timers) == 1
    clock.time = 100
    clock.timers[0][1]()
    assert calls == [1]
