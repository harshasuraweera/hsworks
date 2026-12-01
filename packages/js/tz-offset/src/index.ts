/**
 * Time zone offset helpers using the platform time zone database.
 */

const MIN_INSTANT = -2_208_988_800_000;
const MAX_INSTANT = 7_258_118_400_000;
const DAY_MS = 86_400_000;
const MAX_TZ_LENGTH = 64;
const TZ_NAME_RE = /^[A-Za-z][A-Za-z0-9_+/-]*$/;
const DAYS_IN_MONTH = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31] as const;
const VALID_DISAMBIGUATIONS = new Set<string>(['compatible', 'earlier', 'later', 'reject']);

const formatterCache = new Map<string, Intl.DateTimeFormat>();

/** Local calendar fields and UTC offset at an instant. */
export interface LocalTime {
  /** Gregorian year. */
  year: number;
  /** Month of the year, 1-12. */
  month: number;
  /** Day of the month, 1-31. */
  day: number;
  /** Hour of the day, 0-23. */
  hour: number;
  /** Minute of the hour, 0-59. */
  minute: number;
  /** Second of the minute, 0-59. */
  second: number;
  /** Millisecond of the second, 0-999. */
  millisecond: number;
  /** Day of the week, 0 = Sunday .. 6 = Saturday. */
  weekday: number;
  /** UTC offset in minutes, east positive. */
  offsetMinutes: number;
}

/** Local date and optional time fields for converting back to an instant. */
export type LocalParts = {
  /** Gregorian year (1-9999). */
  year: number;
  /** Month of the year (1-12). */
  month: number;
  /** Day of the month (1-31). */
  day: number;
  /** Hour of the day (0-23). Default `0`. */
  hour?: number;
  /** Minute of the hour (0-59). Default `0`. */
  minute?: number;
  /** Second of the minute (0-59). Default `0`. */
  second?: number;
  /** Millisecond of the second (0-999). Default `0`. */
  millisecond?: number;
};

/** How to resolve DST gaps and overlaps in `fromLocal`. */
export type Disambiguation = 'compatible' | 'earlier' | 'later' | 'reject';

/** Options for `fromLocal`. */
export interface FromLocalOptions {
  /** How to resolve ambiguous or nonexistent local times. Default `'compatible'`. */
  disambiguation?: Disambiguation;
}

/** Options for `formatOffset`. */
export interface FormatOffsetOptions {
  /** Whether to include a colon between hours and minutes. Default `true`. */
  colon?: boolean;
}

interface FormattedParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
  offsetSeconds: number;
}

function getCachedFormatter(timeZone: string): Intl.DateTimeFormat | null {
  if (timeZone.length === 0 || timeZone.length > MAX_TZ_LENGTH || !TZ_NAME_RE.test(timeZone)) {
    return null;
  }
  const cached = formatterCache.get(timeZone);
  if (cached !== undefined) {
    return cached;
  }
  try {
    const formatter = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    formatterCache.set(timeZone, formatter);
    return formatter;
  } catch {
    return null;
  }
}

function assertInstantType(instant: number): void {
  if (typeof instant !== 'number') {
    throw new TypeError(
      `tz-offset: instant must be a number, got ${instant === null ? 'null' : typeof instant}`,
    );
  }
}

function assertInstantRange(instant: number): number {
  if (!Number.isInteger(instant) || instant < MIN_INSTANT || instant >= MAX_INSTANT) {
    throw new RangeError(
      `tz-offset: instant must be an integer in [${MIN_INSTANT}, ${MAX_INSTANT}), got ${instant}`,
    );
  }
  return instant === 0 ? 0 : instant;
}

function assertTimeZoneType(timeZone: string): void {
  if (typeof timeZone !== 'string') {
    throw new TypeError(
      `tz-offset: timeZone must be a string, got ${timeZone === null ? 'null' : typeof timeZone}`,
    );
  }
}

function resolveTimeZone(timeZone: string): Intl.DateTimeFormat | null {
  if (timeZone === 'UTC') {
    return null;
  }
  const formatter = getCachedFormatter(timeZone);
  if (formatter === null) {
    const label = timeZone.length > 64 ? `${timeZone.slice(0, 64)}...` : timeZone;
    throw new RangeError(`tz-offset: unknown or invalid time zone "${label}"`);
  }
  return formatter;
}

function formatPartsAt(flooredMs: number, formatter: Intl.DateTimeFormat): FormattedParts {
  let year = 0;
  let month = 0;
  let day = 0;
  let hour = 0;
  let minute = 0;
  let second = 0;
  for (const part of formatter.formatToParts(flooredMs)) {
    switch (part.type) {
      case 'year':
        year = Number(part.value);
        break;
      case 'month':
        month = Number(part.value);
        break;
      case 'day':
        day = Number(part.value);
        break;
      case 'hour':
        hour = Number(part.value);
        break;
      case 'minute':
        minute = Number(part.value);
        break;
      case 'second':
        second = Number(part.value);
        break;
    }
  }
  const localAsUtcMs = Date.UTC(year, month - 1, day, hour, minute, second, 0);
  const offsetSeconds = (localAsUtcMs - flooredMs) / 1000;
  return { year, month, day, hour, minute, second, offsetSeconds };
}

function offsetSecondsAt(instant: number, formatter: Intl.DateTimeFormat | null): number {
  if (formatter === null) {
    return 0;
  }
  const flooredMs = Math.floor(instant / 1000) * 1000;
  return formatPartsAt(flooredMs, formatter).offsetSeconds;
}

function truncDiv60(seconds: number): number {
  const minutes = Math.trunc(seconds / 60);
  return minutes === 0 ? 0 : minutes;
}

function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

function daysInMonth(year: number, month: number): number {
  if (month === 2 && isLeapYear(year)) {
    return 29;
  }
  return DAYS_IN_MONTH[month - 1] ?? 0;
}

function readPart(parts: Record<string, unknown>, key: string, required: boolean): number {
  const value = parts[key];
  if (value === undefined) {
    if (required) {
      throw new TypeError(`tz-offset: missing required part "${key}"`);
    }
    return 0;
  }
  if (typeof value !== 'number' || !Number.isInteger(value)) {
    throw new TypeError(`tz-offset: part "${key}" must be an integer`);
  }
  return value === 0 ? 0 : value;
}

function assertPartRange(name: string, value: number, min: number, max: number): void {
  if (value < min || value > max) {
    throw new RangeError(`tz-offset: "${name}" must be in ${min}..${max}, got ${value}`);
  }
}

/**
 * Check whether `timeZone` is a valid, supported IANA time zone name.
 *
 * Returns `false` for non-strings, malformed names, offset-style names such as
 * `'+05:00'`, and unknown zones instead of throwing. `'UTC'` is always valid.
 */
export function isValidTimeZone(timeZone: unknown): boolean {
  if (typeof timeZone !== 'string') {
    return false;
  }
  if (timeZone === 'UTC') {
    return true;
  }
  return getCachedFormatter(timeZone) !== null;
}

/**
 * Return the UTC offset in minutes (east positive) of `timeZone` at `instant`.
 *
 * @throws {TypeError} If `instant` is not a number or `timeZone` is not a string.
 * @throws {RangeError} If `instant` is not an integer in `[1900-01-01, 2200-01-01)`,
 *   or if `timeZone` is unknown or invalid.
 */
export function getOffset(instant: number, timeZone: string): number {
  assertInstantType(instant);
  assertTimeZoneType(timeZone);
  const ms = assertInstantRange(instant);
  const formatter = resolveTimeZone(timeZone);
  return truncDiv60(offsetSecondsAt(ms, formatter));
}

/**
 * Convert `instant` (epoch milliseconds) to local calendar fields in `timeZone`.
 *
 * @throws {TypeError} If `instant` is not a number or `timeZone` is not a string.
 * @throws {RangeError} If `instant` is not an integer in `[1900-01-01, 2200-01-01)`,
 *   or if `timeZone` is unknown or invalid.
 */
export function toLocal(instant: number, timeZone: string): LocalTime {
  assertInstantType(instant);
  assertTimeZoneType(timeZone);
  const ms = assertInstantRange(instant);
  const formatter = resolveTimeZone(timeZone);

  const flooredMs = Math.floor(ms / 1000) * 1000;
  const millisecond = ms - flooredMs;

  if (formatter === null) {
    const d = new Date(flooredMs);
    return {
      year: d.getUTCFullYear(),
      month: d.getUTCMonth() + 1,
      day: d.getUTCDate(),
      hour: d.getUTCHours(),
      minute: d.getUTCMinutes(),
      second: d.getUTCSeconds(),
      millisecond,
      weekday: d.getUTCDay(),
      offsetMinutes: 0,
    };
  }

  const fields = formatPartsAt(flooredMs, formatter);
  const weekday = new Date(Date.UTC(fields.year, fields.month - 1, fields.day)).getUTCDay();
  return {
    year: fields.year,
    month: fields.month,
    day: fields.day,
    hour: fields.hour,
    minute: fields.minute,
    second: fields.second,
    millisecond,
    weekday,
    offsetMinutes: truncDiv60(fields.offsetSeconds),
  };
}

/**
 * Convert local calendar `parts` in `timeZone` back to an epoch millisecond instant.
 *
 * Resolves DST gaps and overlaps according to `options.disambiguation`
 * (default `'compatible'`). Extra properties on `parts` are ignored.
 *
 * @throws {TypeError} If `parts` is not an object, is missing a required part, has a
 *   non-integer part, `timeZone` is not a string, or `options` / `disambiguation` has the wrong type.
 * @throws {RangeError} If any part is out of range, the date does not exist in the Gregorian
 *   calendar, `timeZone` or `disambiguation` is invalid, `disambiguation` is `'reject'` on a
 *   gap or overlap, or the resulting instant lies outside `[1900-01-01, 2200-01-01)`.
 */
export function fromLocal(
  parts: LocalParts,
  timeZone: string,
  options: FromLocalOptions = {},
): number {
  if (typeof parts !== 'object' || parts === null || Array.isArray(parts)) {
    throw new TypeError('tz-offset: parts must be an object');
  }
  const record = parts as unknown as Record<string, unknown>;
  const year = readPart(record, 'year', true);
  const month = readPart(record, 'month', true);
  const day = readPart(record, 'day', true);
  const hour = readPart(record, 'hour', false);
  const minute = readPart(record, 'minute', false);
  const second = readPart(record, 'second', false);
  const millisecond = readPart(record, 'millisecond', false);

  assertTimeZoneType(timeZone);

  if (typeof options !== 'object' || options === null || Array.isArray(options)) {
    throw new TypeError('tz-offset: options must be an object');
  }
  const disambiguation =
    options.disambiguation === undefined ? 'compatible' : options.disambiguation;
  if (typeof disambiguation !== 'string') {
    throw new TypeError('tz-offset: disambiguation must be a string');
  }

  assertPartRange('year', year, 1, 9999);
  assertPartRange('month', month, 1, 12);
  assertPartRange('day', day, 1, daysInMonth(year, month));
  assertPartRange('hour', hour, 0, 23);
  assertPartRange('minute', minute, 0, 59);
  assertPartRange('second', second, 0, 59);
  assertPartRange('millisecond', millisecond, 0, 999);

  if (!VALID_DISAMBIGUATIONS.has(disambiguation)) {
    throw new RangeError(`tz-offset: unknown disambiguation "${disambiguation}"`);
  }

  const formatter = resolveTimeZone(timeZone);

  const utcDate = new Date(0);
  utcDate.setUTCFullYear(year, month - 1, day);
  utcDate.setUTCHours(hour, minute, second, millisecond);
  const localAsUtc = utcDate.getTime();

  if (localAsUtc < MIN_INSTANT - 2 * DAY_MS || localAsUtc >= MAX_INSTANT + 2 * DAY_MS) {
    throw new RangeError('tz-offset: resulting instant is out of range');
  }

  let result: number;
  if (formatter === null) {
    result = localAsUtc;
  } else {
    const oA = offsetSecondsAt(localAsUtc - DAY_MS, formatter);
    const oB = offsetSecondsAt(localAsUtc + DAY_MS, formatter);
    const tA = localAsUtc - oA * 1000;
    const tB = localAsUtc - oB * 1000;

    const candidates: number[] = [];
    if (offsetSecondsAt(tA, formatter) === oA) {
      candidates.push(tA);
    }
    if (tB !== tA && offsetSecondsAt(tB, formatter) === oB) {
      candidates.push(tB);
    }

    if (candidates.length === 1) {
      result = candidates[0] as number;
    } else if (candidates.length === 2) {
      if (disambiguation === 'reject') {
        throw new RangeError('tz-offset: ambiguous local time (DST overlap)');
      }
      const c0 = candidates[0] as number;
      const c1 = candidates[1] as number;
      result = disambiguation === 'later' ? Math.max(c0, c1) : Math.min(c0, c1);
    } else {
      if (disambiguation === 'reject') {
        throw new RangeError('tz-offset: nonexistent local time (DST gap)');
      }
      result = disambiguation === 'earlier' ? tB : tA;
    }
  }

  if (result < MIN_INSTANT || result >= MAX_INSTANT) {
    throw new RangeError('tz-offset: resulting instant is out of range');
  }
  return result === 0 ? 0 : result;
}

/**
 * Format a UTC offset in minutes as `+HH:MM` / `-HH:MM` (or `+HHMM` / `-HHMM` when `colon` is `false`).
 *
 * @throws {TypeError} If `minutes` is not a number, or `options` / `options.colon` has the wrong type.
 * @throws {RangeError} If `minutes` is not an integer in `-1439..1439`.
 */
export function formatOffset(minutes: number, options: FormatOffsetOptions = {}): string {
  if (typeof minutes !== 'number') {
    throw new TypeError(
      `tz-offset: minutes must be a number, got ${minutes === null ? 'null' : typeof minutes}`,
    );
  }
  if (!Number.isInteger(minutes) || minutes < -1439 || minutes > 1439) {
    throw new RangeError(`tz-offset: minutes must be an integer in -1439..1439, got ${minutes}`);
  }
  if (typeof options !== 'object' || options === null || Array.isArray(options)) {
    throw new TypeError('tz-offset: options must be an object');
  }
  const colon = options.colon === undefined ? true : options.colon;
  if (typeof colon !== 'boolean') {
    throw new TypeError('tz-offset: colon must be a boolean');
  }

  const sign = minutes < 0 ? '-' : '+';
  const absMinutes = Math.abs(minutes);
  const hh = String(Math.trunc(absMinutes / 60)).padStart(2, '0');
  const mm = String(absMinutes % 60).padStart(2, '0');
  return colon ? `${sign}${hh}:${mm}` : `${sign}${hh}${mm}`;
}
