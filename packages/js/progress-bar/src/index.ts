/**
 * Terminal progress bar: a pure renderer plus a thin stateful wrapper.
 */

/** Explicit state for {@link renderBar}. All fields are safe integers; times are milliseconds. */
export interface BarState {
  current: number;
  total: number;
  startedAt: number;
  now: number;
}

/** Rendering options shared by {@link renderBar} and {@link createProgressBar}. */
export interface RenderOptions {
  /** Number of bar cells, 1 to 1000. Default 20. */
  width?: number;
  /** Single code point for filled cells. Default `'█'`. */
  complete?: string;
  /** Single code point for empty cells. Default `'░'`. */
  incomplete?: string;
  /** Template with `:bar :percent :current :total :eta :elapsed`. */
  format?: string;
}

/** Options for {@link createProgressBar}. */
export interface ProgressBarOptions extends RenderOptions {
  /** Total number of steps, an integer from 0 to 10**12. */
  total: number;
  /** Returns the current time in whole milliseconds. Default `Date.now`. */
  clock?: () => number;
  /** Receives each frame. `null` disables output. Default: stderr when it is a TTY. */
  write?: ((frame: string) => void) | null;
}

/** A stateful progress bar. */
export interface ProgressBar {
  /** Advances by `delta` (default 1). */
  tick(delta?: number): void;
  /** Sets the current value, clamped to `total`. */
  update(current: number): void;
  /** Returns the current line without writing it. */
  render(): string;
  /** The current (clamped) value. */
  readonly current: number;
  /** True once `current` has reached `total`. */
  readonly done: boolean;
}

const MAX_TOTAL = 1_000_000_000_000;
const MAX_INT = Number.MAX_SAFE_INTEGER;
const DEFAULT_FORMAT = ':bar :percent :current/:total ETA :eta';
const TOKENS = ['bar', 'percent', 'current', 'total', 'eta', 'elapsed'] as const;

function int(name: string, value: unknown, min: number, max: number): number {
  if (typeof value !== 'number' || Number.isNaN(value)) {
    throw new TypeError(`${name} must be an integer number`);
  }
  if (!Number.isSafeInteger(value)) {
    throw new RangeError(`${name} must be a safe integer`);
  }
  if (value < min || value > max) {
    throw new RangeError(`${name} must be between ${min} and ${max}`);
  }
  return value;
}

function codePoint(name: string, value: unknown, fallback: string): string {
  if (value === undefined) return fallback;
  if (typeof value !== 'string') throw new TypeError(`${name} must be a string`);
  if ([...value].length !== 1) throw new RangeError(`${name} must be exactly one code point`);
  return value;
}

interface Resolved {
  width: number;
  complete: string;
  incomplete: string;
  format: string;
}

function resolve(options: unknown): Resolved {
  if (typeof options !== 'object' || options === null) {
    throw new TypeError('options must be an object');
  }
  const o = options as RenderOptions;
  const format = o.format === undefined ? DEFAULT_FORMAT : o.format;
  if (typeof format !== 'string') throw new TypeError('format must be a string');
  return {
    width: o.width === undefined ? 20 : int('width', o.width, 1, 1000),
    complete: codePoint('complete', o.complete, '█'),
    incomplete: codePoint('incomplete', o.incomplete, '░'),
    format,
  };
}

const pad2 = (n: bigint): string => n.toString().padStart(2, '0');

function formatSeconds(s: bigint | null): string {
  if (s === null) return '--:--';
  if (s < 3600n) return `${pad2(s / 60n)}:${pad2(s % 60n)}`;
  return `${s / 3600n}:${pad2((s % 3600n) / 60n)}:${pad2(s % 60n)}`;
}

/**
 * Formats a number of seconds as `MM:SS`, or `H:MM:SS` from one hour up.
 *
 * @param seconds Non-negative safe integer, or `null` for unknown.
 * @returns `--:--` for `null`, otherwise the formatted time.
 * @throws {TypeError} If `seconds` is not a number or `null`.
 * @throws {RangeError} If `seconds` is negative, fractional or not a safe integer.
 */
export function formatEta(seconds: number | null): string {
  if (seconds === null) return '--:--';
  return formatSeconds(BigInt(int('seconds', seconds, 0, MAX_INT)));
}

// Exact floor division for non-negative safe integers (avoids float rounding).
const div = (a: number, b: number): number => (a - (a % b)) / b;

function draw(current: number, total: number, startedAt: number, now: number, r: Resolved): string {
  const cur = Math.min(current, total);
  const percent = total === 0 ? 100 : div(cur * 100, total);
  const filled = total === 0 ? r.width : div(cur * r.width, total);
  const elapsed = BigInt(now) - BigInt(startedAt);
  const elapsedMs = elapsed > 0n ? elapsed : 0n;
  let eta: bigint | null;
  if (cur >= total) {
    eta = 0n;
  } else if (cur === 0 || elapsedMs === 0n) {
    eta = null;
  } else {
    const a = elapsedMs * BigInt(total - cur);
    const b = BigInt(cur) * 1000n;
    eta = (a + b - 1n) / b;
  }
  const fmt = r.format;
  let out = '';
  let i = 0;
  for (;;) {
    const colon = fmt.indexOf(':', i);
    if (colon === -1) return out + fmt.slice(i);
    out += fmt.slice(i, colon);
    i = colon + 1;
    const hit = TOKENS.find((t) => fmt.startsWith(t, i));
    if (hit === undefined) {
      out += ':';
      continue;
    }
    i += hit.length;
    if (hit === 'bar') out += r.complete.repeat(filled) + r.incomplete.repeat(r.width - filled);
    else if (hit === 'percent') out += `${String(percent).padStart(3)}%`;
    else if (hit === 'current') out += String(cur);
    else if (hit === 'total') out += String(total);
    else if (hit === 'eta') out += formatSeconds(eta);
    else out += formatSeconds(elapsedMs / 1000n);
  }
}

/**
 * Renders one progress line as a pure function of the state.
 *
 * @param state Current, total, start time and now (safe integers, times in ms).
 * @param options Width, cell characters and format template.
 * @returns The rendered line without a carriage return or newline.
 * @throws {TypeError} If an argument has the wrong type (including `NaN`).
 * @throws {RangeError} If a number is not a safe integer or is out of range
 * (`current` below 0, `total` outside 0..10**12, `width` outside 1..1000), or
 * `complete`/`incomplete` is not exactly one code point.
 */
export function renderBar(state: BarState, options: RenderOptions = {}): string {
  if (typeof state !== 'object' || state === null) throw new TypeError('state must be an object');
  const current = int('current', state.current, 0, MAX_INT);
  const total = int('total', state.total, 0, MAX_TOTAL);
  const startedAt = int('startedAt', state.startedAt, -MAX_INT, MAX_INT);
  const now = int('now', state.now, -MAX_INT, MAX_INT);
  return draw(current, total, startedAt, now, resolve(options));
}

function defaultWrite(frame: string): void {
  const stream = typeof process === 'undefined' ? undefined : process.stderr;
  if (stream?.isTTY) stream.write(frame);
}

/**
 * Creates a stateful progress bar with an injectable clock and writer.
 *
 * @param options `total` plus render options, `clock` and `write`.
 * @returns A {@link ProgressBar}. It is done immediately when `total` is 0.
 * @throws {TypeError} If an option has the wrong type.
 * @throws {RangeError} If a number or code point option is out of range.
 */
export function createProgressBar(options: ProgressBarOptions): ProgressBar {
  const r = resolve(options);
  const total = int('total', options.total, 0, MAX_TOTAL);
  const clock = options.clock === undefined ? Date.now : options.clock;
  if (typeof clock !== 'function') throw new TypeError('clock must be a function');
  const write = options.write === undefined ? defaultWrite : options.write;
  if (write !== null && typeof write !== 'function') {
    throw new TypeError('write must be a function or null');
  }
  const readClock = (): number => int('clock()', clock(), -MAX_INT, MAX_INT);
  const startedAt = readClock();
  let current = 0;
  let done = total === 0;
  const line = (): string => draw(current, total, startedAt, readClock(), r);

  const update = (value: number): void => {
    const next = Math.min(int('current', value, 0, MAX_INT), total);
    if (done) return;
    current = next;
    done = current >= total;
    if (write !== null) write(`\r${line()}${done ? '\n' : ''}`);
  };

  return {
    tick(delta = 1): void {
      const d = int('delta', delta, 0, MAX_INT);
      update(Math.min(current + d, total));
    },
    update,
    render: line,
    get current(): number {
      return current;
    },
    get done(): boolean {
      return done;
    },
  };
}
