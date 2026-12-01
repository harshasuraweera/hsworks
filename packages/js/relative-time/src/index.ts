/**
 * Format dates relative to now: "3 days ago", "in 2 hours".
 */

/** Options for {@link relativeTime}. */
export interface RelativeTimeOptions {
  /** Reference instant (`Date` or epoch ms). Default: current time (`Date.now()`). */
  now?: Date | number;
  /** Use full unit names (`"3 days ago"` instead of `"3d ago"`). Default `false`. */
  long?: boolean;
  /** Round to the nearest unit (halves round up) instead of truncating. Default `false`. */
  round?: boolean;
  /** Text returned when the difference is within the "now" threshold. Default `'just now'`. */
  nowText?: string;
}

interface UnitDef {
  short: string;
  size: number;
  name: string;
}

const MAX_EPOCH_MS = 8_640_000_000_000_000;

const MS_SECOND = 1_000;
const MS_MINUTE = 60 * MS_SECOND;
const MS_HOUR = 60 * MS_MINUTE;
const MS_DAY = 24 * MS_HOUR;

// Fixed unit sizes matching @hsworks/humanize-duration.
const UNITS: readonly UnitDef[] = [
  { short: 'y', size: 365 * MS_DAY, name: 'year' },
  { short: 'mo', size: 30 * MS_DAY, name: 'month' },
  { short: 'w', size: 7 * MS_DAY, name: 'week' },
  { short: 'd', size: MS_DAY, name: 'day' },
  { short: 'h', size: MS_HOUR, name: 'hour' },
  { short: 'm', size: MS_MINUTE, name: 'minute' },
  { short: 's', size: MS_SECOND, name: 'second' },
];

function toEpochMs(value: unknown, label: string): number {
  let ms: number;
  if (value instanceof Date || Object.prototype.toString.call(value) === '[object Date]') {
    ms = Date.prototype.getTime.call(value);
  } else if (typeof value === 'number') {
    ms = value;
  } else {
    throw new TypeError(`relativeTime: ${label} must be a Date or number`);
  }
  if (!Number.isFinite(ms)) {
    throw new RangeError(`relativeTime: ${label} must be a valid Date or finite number`);
  }
  const floored = Math.floor(ms);
  if (Math.abs(floored) > MAX_EPOCH_MS) {
    throw new RangeError(`relativeTime: ${label} must be within ±${MAX_EPOCH_MS} ms`);
  }
  return floored;
}

function computeCount(abs: number, size: number, round: boolean): number {
  // BigInt avoids float64 division rounding near Number.MAX_SAFE_INTEGER.
  const absBig = BigInt(abs);
  const sizeBig = BigInt(size);
  const count = Number(absBig / sizeBig);
  if (!round) return count;
  const remainder = Number(absBig % sizeBig);
  return 2 * remainder >= size ? count + 1 : count;
}

/**
 * Format `date` relative to `now` (defaulting to the current time).
 *
 * Uses fixed unit sizes (`y` = 365 days, `mo` = 30 days) matching
 * `@hsworks/humanize-duration`.
 *
 * @param date Target instant as a `Date` or epoch milliseconds.
 * @param options See {@link RelativeTimeOptions}.
 * @returns A relative time string such as `'3d ago'`, `'in 2 hours'`, or `'just now'`.
 * @throws {TypeError} If `date` or `options.now` is not a `Date` or number, `options` is not
 * an object, `long` or `round` is not a boolean, or `nowText` is not a string.
 * @throws {RangeError} If `date` or `options.now` is an invalid `Date`, non-finite, outside
 * `±8_640_000_000_000_000` ms, or `|date - now|` exceeds `Number.MAX_SAFE_INTEGER`.
 */
export function relativeTime(date: Date | number, options?: RelativeTimeOptions): string {
  const dateMs = toEpochMs(date, 'date');

  if (
    options !== undefined &&
    (options === null ||
      typeof options !== 'object' ||
      Array.isArray(options) ||
      options instanceof Date)
  ) {
    throw new TypeError('relativeTime: options must be an object');
  }

  const { now, long = false, round = false, nowText = 'just now' } = options ?? {};

  if (typeof long !== 'boolean') {
    throw new TypeError('relativeTime: long must be a boolean');
  }
  if (typeof round !== 'boolean') {
    throw new TypeError('relativeTime: round must be a boolean');
  }
  if (typeof nowText !== 'string') {
    throw new TypeError('relativeTime: nowText must be a string');
  }

  const nowMs = now === undefined ? Date.now() : toEpochMs(now, 'now');
  const diff = dateMs - nowMs;
  const abs = Math.abs(diff);

  if (abs > Number.MAX_SAFE_INTEGER) {
    throw new RangeError(
      'relativeTime: difference between date and now must not exceed Number.MAX_SAFE_INTEGER',
    );
  }

  if (abs < (round ? 500 : 1000)) {
    return nowText;
  }

  let unitIndex = UNITS.length - 1;
  for (let i = 0; i < UNITS.length; i++) {
    if ((UNITS[i] as UnitDef).size <= abs) {
      unitIndex = i;
      break;
    }
  }

  let unit = UNITS[unitIndex] as UnitDef;
  let count = computeCount(abs, unit.size, round);

  if (round && unitIndex > 0) {
    const neighbour = UNITS[unitIndex - 1] as UnitDef;
    if (count * unit.size >= neighbour.size) {
      unit = neighbour;
      count = computeCount(abs, unit.size, round);
    }
  }

  const body = long ? `${count} ${unit.name}${count === 1 ? '' : 's'}` : `${count}${unit.short}`;
  return diff > 0 ? `in ${body}` : `${body} ago`;
}
