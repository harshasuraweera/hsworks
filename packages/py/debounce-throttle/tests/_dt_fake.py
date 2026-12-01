"""Deterministic scheduler for tests: advance_to runs due timers in order, ties by creation."""

from __future__ import annotations

from typing import Callable


class FakeScheduler:
    def __init__(self) -> None:
        self.time: float = 0
        self.last_ms: float | None = None
        self._next_id = 1
        self._timers: list[tuple[int, float, Callable[[], None]]] = []

    def now(self) -> float:
        return self.time

    def set_timeout(self, callback: Callable[[], None], ms: float) -> object:
        timer_id = self._next_id
        self._next_id += 1
        self.last_ms = ms
        self._timers.append((timer_id, self.time + ms, callback))
        return timer_id

    def clear_timeout(self, handle: object) -> None:
        self._timers = [t for t in self._timers if t[0] != handle]

    @property
    def timer_count(self) -> int:
        return len(self._timers)

    def advance_to(self, target: float) -> None:
        while True:
            best: tuple[int, float, Callable[[], None]] | None = None
            for t in self._timers:
                if t[1] <= target and (best is None or t[1] < best[1]):
                    best = t
            if best is None:
                break
            self._timers = [t for t in self._timers if t is not best]
            self.time = max(self.time, best[1])
            best[2]()
        self.time = target
