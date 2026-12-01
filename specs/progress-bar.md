# progress-bar

Status: specified, not built. npm `@hsworks/progress-bar`, PyPI `hsworks-progress-bar`, import `hsworks.progress_bar`.

## Purpose

A terminal progress bar whose rendering is a pure function of an explicit state (current, total, start time, now), plus a thin stateful wrapper with an injectable clock and writer. Nothing needs a TTY to be tested. It is a dependency-free alternative to `cli-progress`/`progress` (JS) and `tqdm`/`progress` (Python) for the common single-bar case, with identical output in both languages.

## Draft README

```sh
npm install @hsworks/progress-bar
pip install hsworks-progress-bar
```

```ts
import { renderBar, formatEta, createProgressBar } from '@hsworks/progress-bar';
renderBar({ current: 50, total: 100, startedAt: 0, now: 10000 }, { width: 10 });
// '█████░░░░░  50% 50/100 ETA 00:10'
formatEta(3661); // '1:01:01'
const out: string[] = [];
const bar = createProgressBar({ total: 4, width: 4, clock: () => 0, write: (f) => out.push(f) });
bar.tick(2); // out[0] === '\r██░░  50% 2/4 ETA --:--'
```

```python
from hsworks.progress_bar import render_bar, format_eta
render_bar(current=50, total=100, started_at=0, now=10000, width=10)   # '█████░░░░░  50% 50/100 ETA 00:10'
```

## API

### JavaScript

```ts
export interface BarState { current: number; total: number; startedAt: number; now: number; } // integers, ms for times
export interface RenderOptions { width?: number /* 20 */; complete?: string /* '█' */; incomplete?: string /* '░' */; format?: string /* ':bar :percent :current/:total ETA :eta' */; }
export function renderBar(state: BarState, options?: RenderOptions): string;
export function formatEta(seconds: number | null): string;
export interface ProgressBarOptions extends RenderOptions { total: number; clock?: () => number; write?: ((frame: string) => void) | null; }
export interface ProgressBar { tick(delta?: number): void; update(current: number): void; render(): string; readonly current: number; readonly done: boolean; }
export function createProgressBar(options: ProgressBarOptions): ProgressBar;
```

### Python

```python
def render_bar(*, current: int, total: int, started_at: int, now: int, width: int = 20, complete: str = "█", incomplete: str = "░", format: str = ":bar :percent :current/:total ETA :eta") -> str: ...
def format_eta(seconds: int | None) -> str: ...
def create_progress_bar(total: int, *, width: int = 20, complete: str = "█", incomplete: str = "░", format: str = "...", clock: Callable[[], int] | None = None, write: Callable[[str], None] | None = None) -> ProgressBar: ...
class ProgressBar: tick(delta: int = 1) -> None; update(current: int) -> None; render() -> str; current: int (property); done: bool (property)
```

Default clock is whole milliseconds (`Date.now()` / `int(time.time() * 1000)`).

## Behaviour

1. Validation: `current`, `total`, `startedAt`, `now` are integers (JS safe integers; Python `int`, not `bool`). `current >= 0`, `0 <= total <= 10**12`, `width` an integer from 1 to 1000. `complete` and `incomplete` are each exactly one code point (JS counts with `[...s].length`). `startedAt` and `now` are any integers.
2. Clamp: `current` above `total` is treated as `total`. All output uses the clamped value, including `:current`.
3. Percent: if `total == 0` it is 100; else `floor(current * 100 / total)` using exact integer arithmetic (`current * 100` is below 2^53 given the `total` limit; Python uses `//`). Rendered as the percent right-aligned in 3 characters followed by `%`, so 4 characters wide: `"  0%"`, `" 50%"`, `"100%"`.
4. Bar: `filled = width` if `total == 0`, else `floor(current * width / total)` (integer arithmetic). Cells: `complete` repeated `filled` times then `incomplete` repeated `width - filled` times. No brackets.
5. Elapsed: `max(0, now - startedAt)` milliseconds. `:elapsed` shows `floor(elapsed / 1000)` seconds through `formatEta`.
6. ETA seconds: if `current >= total` it is 0; else if `current == 0` or `elapsed == 0` it is unknown (`null`); else `ceil(elapsed * (total - current) / (current * 1000))` computed with exact integers (JS must use `BigInt` for the product and ceiling division `(a + b - 1) / b`; Python uses `-(-a // b)`).
7. `formatEta(seconds)`: `null` gives `--:--`. Below 3600 seconds: `MM:SS`, both zero-padded to 2. At 3600 and above: `H:MM:SS`, hours unpadded and uncapped, minutes and seconds padded. Negative or non-integer input is invalid.
8. Format template: scan left to right; at each `:` try, in order, the tokens `bar`, `percent`, `current`, `total`, `eta`, `elapsed`; the first that matches the following text is substituted and scanning continues after it (substituted text is never rescanned). A `:` that matches no token is kept. `:percentage` therefore yields the percent followed by `age`. `current` and `total` are plain decimal integers.
9. `createProgressBar`: reads `clock()` once at creation as `startedAt`. `tick(d)` is `update(current + d)`. `update(c)` clamps to `total`, rejects negative or non-integer values, then, unless `write` is `null`/`None`, calls `write("\r" + line)` once, where `line = renderBar(...)` with `now = clock()`; on the update that reaches `total` the frame is `"\r" + line + "\n"` and `done` becomes true. After `done`, `tick`/`update` do nothing (no write). `render()` returns the current line without writing. A bar created with `total == 0` is done immediately and writes nothing until the caller invokes `render`. Default `write`: stderr, but only when it is a TTY (otherwise a no-op); a custom `write` is always used.
10. All functions are synchronous and do no I/O except through `write`.

## Errors

| Condition | JS | Python |
| --- | --- | --- |
| a state field, `width`, `total`, `delta` or `current` is not a number/int (including `bool`, `NaN`) | `TypeError` | `TypeError` |
| `format`, `complete`, `incomplete`, `clock` or `write` has the wrong type | `TypeError` | `TypeError` |
| non-integer or out-of-range number, `total > 10**12`, negative `current`, `width` outside 1..1000, `complete`/`incomplete` not one code point, negative or fractional `formatEta` input | `RangeError` | `ValueError` |

## Edge cases

`total` 0. `current` above `total`. `now` before `startedAt`. `current` 0 with large elapsed. `elapsed` 0. `total` of exactly 10**12 with `elapsed` of 10**12 ms (exact `BigInt` math). Astral `complete` character (one code point, two UTF-16 units). Empty `format` (returns `""`). Template with no tokens. `width` 1 and 1000. Repeated `update` to the same value (writes again; no dedup). `tick` after done.

## Test vectors

`renderBar` with `width: 10`, `startedAt: 0` unless noted.

| current, total, now | Output |
| --- | --- |
| 0, 100, 0 | `░░░░░░░░░░   0% 0/100 ETA --:--` |
| 50, 100, 10000 | `█████░░░░░  50% 50/100 ETA 00:10` |
| 100, 100, 5 | `██████████ 100% 100/100 ETA 00:00` |
| 1, 3, 1000 | `███░░░░░░░  33% 1/3 ETA 00:02` |
| 7, 10, 3001 | `███████░░░  70% 7/10 ETA 00:02` |
| 0, 0, 0 | `██████████ 100% 0/0 ETA 00:00` |
| 150, 100, 5 | `██████████ 100% 100/100 ETA 00:00` |
| 99, 1000, 0 | `░░░░░░░░░░   9% 99/1000 ETA --:--` |
| 1, 2, 5 with width 4, `#`/`-`, format `:percent\|:bar` | ` 50%\|##--` |
| 5, 10, 65000 with format `:elapsed` | `01:05` |
| 5, 10, 1000 with format `:percentage ::eta` | ` 50%age :00:01` |

`formatEta`: `null` gives `--:--`, `0` gives `00:00`, `59` gives `00:59`, `3599` gives `59:59`, `3600` gives `1:00:00`, `3661` gives `1:01:01`, `360000` gives `100:00:00`.

Wrapper: `createProgressBar({total:4, width:4, clock: () => 0, write})`; `tick(2)` writes `\r██░░  50% 2/4 ETA --:--`; `tick(2)` writes `\r████ 100% 4/4 ETA 00:00\n` and `done` is true; a further `tick()` writes nothing.

## Language differences

None in output. JS needs `BigInt` (Node 18+ and browsers support it) for rule 6; Python integers are arbitrary precision. `process.stderr.isTTY` versus `sys.stderr.isatty()` for the default writer.

## Out of scope

Multiple bars, cursor movement or line clearing beyond `\r`, colours, spinners, terminal width detection, rate display, human units (bytes/s), throttling, `NO_COLOR` handling.
