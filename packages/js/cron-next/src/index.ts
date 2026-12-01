/**
 * Parse standard 5-field cron expressions and compute next and previous run times.
 *
 * Evaluated in UTC or a fixed UTC offset using integer epoch milliseconds.
 */

const MS_PER_MINUTE = 60_000;
const MINUTES_PER_DAY = 1_440;
const MS_PER_DAY = 86_400_000;
const MAX_INSTANT = 8_640_000_000_000_000;
const MAX_OFFSET_MINUTES = 1_439;
const SEARCH_DAYS = 3_000;

/** Options for {@link nextRun}, {@link prevRun}, and {@link matches}. */
export interface CronOptions {
  /** Fixed UTC offset in minutes, integer in `-1439..1439`. Defaults to `0` (UTC). */
  offsetMinutes?: number;
}

/** Parsed representation of a 5-field cron expression. */
export interface CronSchedule {
  /** Sorted matching minutes (`0..59`). */
  readonly minutes: readonly number[];
  /** Sorted matching hours (`0..23`). */
  readonly hours: readonly number[];
  /** Sorted matching days of month (`1..31`). */
  readonly daysOfMonth: readonly number[];
  /** Sorted matching months (`1..12`). */
  readonly months: readonly number[];
  /** Sorted matching days of week (`0..6`, Sunday = `0`; `7` folded into `0`). */
  readonly daysOfWeek: readonly number[];
  /** `true` when the day-of-month field text does not start with `*`. */
  readonly domRestricted: boolean;
  /** `true` when the day-of-week field text does not start with `*`. */
  readonly dowRestricted: boolean;
}

interface InternalSchedule {
  readonly publicSchedule: CronSchedule;
  readonly minutes: readonly number[];
  readonly hours: readonly number[];
  readonly monthMask: readonly boolean[];
  readonly domMask: readonly boolean[];
  readonly dowMask: readonly boolean[];
  readonly domRestricted: boolean;
  readonly dowRestricted: boolean;
}

const MACROS = new Map<string, string>([
  ['@yearly', '0 0 1 1 *'],
  ['@annually', '0 0 1 1 *'],
  ['@monthly', '0 0 1 * *'],
  ['@weekly', '0 0 * * 0'],
  ['@daily', '0 0 * * *'],
  ['@midnight', '0 0 * * *'],
  ['@hourly', '0 * * * *'],
]);

const MONTH_NAMES = new Map<string, number>([
  ['jan', 1],
  ['feb', 2],
  ['mar', 3],
  ['apr', 4],
  ['may', 5],
  ['jun', 6],
  ['jul', 7],
  ['aug', 8],
  ['sep', 9],
  ['oct', 10],
  ['nov', 11],
  ['dec', 12],
]);

const DOW_NAMES = new Map<string, number>([
  ['sun', 0],
  ['mon', 1],
  ['tue', 2],
  ['wed', 3],
  ['thu', 4],
  ['fri', 5],
  ['sat', 6],
]);

function asciiLower(input: string): string {
  let out = '';
  let changed = false;
  for (let i = 0; i < input.length; i += 1) {
    const code = input.charCodeAt(i);
    if (code >= 65 && code <= 90) {
      if (!changed) {
        out = input.slice(0, i);
        changed = true;
      }
      out += String.fromCharCode(code + 32);
    } else if (changed) {
      out += input[i];
    }
  }
  return changed ? out : input;
}

function trimSpacesAndTabs(input: string): string {
  let start = 0;
  let end = input.length;
  while (start < end && (input[start] === ' ' || input[start] === '\t')) {
    start += 1;
  }
  while (end > start && (input[end - 1] === ' ' || input[end - 1] === '\t')) {
    end -= 1;
  }
  return input.slice(start, end);
}

function splitOnSpacesAndTabs(input: string): string[] {
  const fields: string[] = [];
  let i = 0;
  const len = input.length;
  while (i < len) {
    while (i < len && (input[i] === ' ' || input[i] === '\t')) {
      i += 1;
    }
    if (i >= len) {
      break;
    }
    const start = i;
    while (i < len && input[i] !== ' ' && input[i] !== '\t') {
      i += 1;
    }
    fields.push(input.slice(start, i));
  }
  return fields;
}

function parseAsciiDigits(token: string, min: number, max: number, label: string): number {
  if (token.length < 1 || token.length > 2) {
    throw new SyntaxError(`cron-next: invalid ${label} number "${token}"`);
  }
  let value = 0;
  for (let i = 0; i < token.length; i += 1) {
    const code = token.charCodeAt(i);
    if (code < 48 || code > 57) {
      throw new SyntaxError(`cron-next: invalid ${label} token "${token}"`);
    }
    value = value * 10 + (code - 48);
  }
  if (value < min || value > max) {
    throw new SyntaxError(`cron-next: ${label} value ${value} out of range (${min}..${max})`);
  }
  return value;
}

function parseFieldValue(
  token: string,
  min: number,
  max: number,
  names: Map<string, number> | null,
  label: string,
): number {
  if (token.length === 0) {
    throw new SyntaxError(`cron-next: empty ${label} value`);
  }
  const firstCode = token.charCodeAt(0);
  if (firstCode >= 48 && firstCode <= 57) {
    return parseAsciiDigits(token, min, max, label);
  }
  if (names !== null && token.length === 3) {
    const mapped = names.get(asciiLower(token));
    if (mapped !== undefined) {
      return mapped;
    }
  }
  throw new SyntaxError(`cron-next: invalid ${label} value "${token}"`);
}

function parseField(
  rawField: string,
  min: number,
  starMax: number,
  valueMax: number,
  names: Map<string, number> | null,
  foldSevenToZero: boolean,
  label: string,
): { values: number[]; mask: boolean[] } {
  const maskSize = (foldSevenToZero ? starMax : valueMax) + 1;
  const mask = new Array<boolean>(maskSize).fill(false);

  let itemStart = 0;
  const len = rawField.length;
  while (itemStart <= len) {
    let commaIdx = rawField.indexOf(',', itemStart);
    if (commaIdx === -1) {
      commaIdx = len;
    }
    const item = rawField.slice(itemStart, commaIdx);
    if (item.length === 0) {
      throw new SyntaxError(`cron-next: empty item in ${label} field "${rawField}"`);
    }

    const slashIdx = item.indexOf('/');
    let rangePart = item;
    let step = 1;
    const hasStep = slashIdx !== -1;
    if (hasStep) {
      if (item.indexOf('/', slashIdx + 1) !== -1) {
        throw new SyntaxError(`cron-next: multiple slashes in ${label} item "${item}"`);
      }
      rangePart = item.slice(0, slashIdx);
      const stepStr = item.slice(slashIdx + 1);
      step = parseAsciiDigits(stepStr, 1, 99, `${label} step`);
    }

    let rangeStart: number;
    let rangeEnd: number;
    if (rangePart === '*') {
      rangeStart = min;
      rangeEnd = starMax;
    } else {
      const dashIdx = rangePart.indexOf('-');
      if (dashIdx !== -1) {
        if (rangePart.indexOf('-', dashIdx + 1) !== -1) {
          throw new SyntaxError(`cron-next: invalid range in ${label} item "${item}"`);
        }
        const aStr = rangePart.slice(0, dashIdx);
        const bStr = rangePart.slice(dashIdx + 1);
        if (aStr.length === 0 || bStr.length === 0) {
          throw new SyntaxError(`cron-next: invalid range in ${label} item "${item}"`);
        }
        rangeStart = parseFieldValue(aStr, min, valueMax, names, label);
        rangeEnd = parseFieldValue(bStr, min, valueMax, names, label);
        if (rangeStart > rangeEnd) {
          throw new SyntaxError(
            `cron-next: range start ${rangeStart} exceeds end ${rangeEnd} in ${label}`,
          );
        }
      } else {
        if (hasStep) {
          throw new SyntaxError(`cron-next: step requires '*' or range in ${label} item "${item}"`);
        }
        const single = parseFieldValue(rangePart, min, valueMax, names, label);
        rangeStart = single;
        rangeEnd = single;
      }
    }

    for (let v = rangeStart; v <= rangeEnd; v += step) {
      const stored = foldSevenToZero && v === 7 ? 0 : v;
      mask[stored] = true;
    }

    if (commaIdx === len) {
      break;
    }
    itemStart = commaIdx + 1;
  }

  const values: number[] = [];
  for (let i = min; i < mask.length; i += 1) {
    if (mask[i]) {
      values.push(i);
    }
  }
  return { values, mask };
}

function parseInternal(expression: string): InternalSchedule {
  if (typeof expression !== 'string') {
    throw new TypeError(`cron-next: expression must be a string, got ${describeType(expression)}`);
  }

  let trimmed = trimSpacesAndTabs(expression);
  if (trimmed.length === 0) {
    throw new SyntaxError('cron-next: expression must not be empty');
  }

  if (trimmed[0] === '@') {
    const expanded = MACROS.get(asciiLower(trimmed));
    if (expanded === undefined) {
      throw new SyntaxError(`cron-next: unsupported macro "${trimmed}"`);
    }
    trimmed = expanded;
  }

  const fields = splitOnSpacesAndTabs(trimmed);
  if (fields.length !== 5) {
    throw new SyntaxError(`cron-next: expected 5 fields, got ${fields.length}`);
  }

  const [minField, hourField, domField, monthField, dowField] = fields;
  if (
    minField === undefined ||
    hourField === undefined ||
    domField === undefined ||
    monthField === undefined ||
    dowField === undefined
  ) {
    throw new SyntaxError('cron-next: expected 5 fields');
  }
  const minParsed = parseField(minField, 0, 59, 59, null, false, 'minute');
  const hourParsed = parseField(hourField, 0, 23, 23, null, false, 'hour');
  const domParsed = parseField(domField, 1, 31, 31, null, false, 'day-of-month');
  const monthParsed = parseField(monthField, 1, 12, 12, MONTH_NAMES, false, 'month');
  const dowParsed = parseField(dowField, 0, 6, 7, DOW_NAMES, true, 'day-of-week');

  const domRestricted = domField[0] !== '*';
  const dowRestricted = dowField[0] !== '*';

  return {
    publicSchedule: {
      minutes: minParsed.values,
      hours: hourParsed.values,
      daysOfMonth: domParsed.values,
      months: monthParsed.values,
      daysOfWeek: dowParsed.values,
      domRestricted,
      dowRestricted,
    },
    minutes: minParsed.values,
    hours: hourParsed.values,
    monthMask: monthParsed.mask,
    domMask: domParsed.mask,
    dowMask: dowParsed.mask,
    domRestricted,
    dowRestricted,
  };
}

function describeType(value: unknown): string {
  if (value === null) {
    return 'null';
  }
  return typeof value;
}

function validateInstant(value: number, name: string): number {
  if (typeof value !== 'number') {
    throw new TypeError(`cron-next: ${name} must be an integer, got ${describeType(value)}`);
  }
  if (!Number.isInteger(value)) {
    throw new RangeError(`cron-next: ${name} must be a finite integer`);
  }
  if (Math.abs(value) > MAX_INSTANT) {
    throw new RangeError(`cron-next: ${name} must be within -${MAX_INSTANT}..${MAX_INSTANT}`);
  }
  return value === 0 ? 0 : value;
}

function validateOptions(options: CronOptions | undefined): number {
  if (options === undefined) {
    return 0;
  }
  if (typeof options !== 'object' || options === null || Array.isArray(options)) {
    throw new TypeError(`cron-next: options must be an object, got ${describeType(options)}`);
  }
  const rawOffset = options.offsetMinutes;
  if (rawOffset === undefined) {
    return 0;
  }
  if (typeof rawOffset !== 'number') {
    throw new TypeError(
      `cron-next: offsetMinutes must be an integer, got ${describeType(rawOffset)}`,
    );
  }
  if (
    !Number.isInteger(rawOffset) ||
    rawOffset < -MAX_OFFSET_MINUTES ||
    rawOffset > MAX_OFFSET_MINUTES
  ) {
    throw new RangeError(
      `cron-next: offsetMinutes must be an integer in -${MAX_OFFSET_MINUTES}..${MAX_OFFSET_MINUTES}`,
    );
  }
  return rawOffset === 0 ? 0 : rawOffset;
}

function floorDiv(a: number, b: number): number {
  const rem = a % b;
  const mod = rem < 0 ? rem + b : rem;
  const q = (a - mod) / b;
  return q === 0 ? 0 : q;
}

function floorMod(a: number, b: number): number {
  const rem = a % b;
  const mod = rem < 0 ? rem + b : rem;
  return mod === 0 ? 0 : mod;
}

/**
 * Howard Hinnant's civil-from-days algorithm using integer floor arithmetic.
 * Returns `[month (1..12), dayOfMonth (1..31)]`.
 */
function monthAndDayFromDays(days: number): [number, number] {
  const z = days + 719468;
  const era = floorDiv(z, 146097);
  const doe = z - era * 146097;
  const yoe = Math.floor(
    (doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365,
  );
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
  const mp = Math.floor((5 * doy + 2) / 153);
  const dom = doy - Math.floor((153 * mp + 2) / 5) + 1;
  const month = mp + (mp < 10 ? 3 : -9);
  return [month, dom];
}

function dayMatches(schedule: InternalSchedule, days: number): boolean {
  const [month, dom] = monthAndDayFromDays(days);
  if (schedule.monthMask[month] !== true) {
    return false;
  }
  const dow = floorMod(days + 4, 7);
  const domOk = schedule.domMask[dom] === true;
  const dowOk = schedule.dowMask[dow] === true;
  if (schedule.domRestricted && schedule.dowRestricted) {
    return domOk || dowOk;
  }
  return domOk && dowOk;
}

/**
 * Parse a standard 5-field cron expression (or supported `@` macro) into a {@link CronSchedule}.
 *
 * @throws {TypeError} If `expression` is not a string.
 * @throws {SyntaxError} If `expression` has invalid syntax, unknown names, or out-of-range field values.
 */
export function parseCron(expression: string): CronSchedule {
  return parseInternal(expression).publicSchedule;
}

/**
 * Compute the smallest matching whole-minute epoch millisecond strictly greater than `after`.
 *
 * Searches the local calendar day of `after` and the following 3,000 days.
 * Returns `null` if nothing matches in that window or if the result exceeds the valid instant range.
 *
 * @throws {TypeError} If `expression` is not a string, `after` is not a number, or `options`/`offsetMinutes` has the wrong type.
 * @throws {SyntaxError} If `expression` is invalid.
 * @throws {RangeError} If `after` is not an integer within `±8_640_000_000_000_000`, or `offsetMinutes` is not an integer in `-1439..1439`.
 */
export function nextRun(expression: string, after: number, options?: CronOptions): number | null {
  const schedule = parseInternal(expression);
  const validAfter = validateInstant(after, 'after');
  const offsetMinutes = validateOptions(options);
  const offsetMs = offsetMinutes * MS_PER_MINUTE;

  const local = validAfter + offsetMs;
  const startMinute = floorDiv(local, MS_PER_MINUTE) + 1;
  const startDay = floorDiv(local, MS_PER_DAY);

  const { hours, minutes } = schedule;
  for (let offset = 0; offset <= SEARCH_DAYS; offset += 1) {
    const day = startDay + offset;
    const dayStartUtc = day * MS_PER_DAY - offsetMs;
    if (dayStartUtc > MAX_INSTANT) {
      return null;
    }
    if (!dayMatches(schedule, day)) {
      continue;
    }

    const dayBaseMinute = day * MINUTES_PER_DAY;
    const minMinuteOfDay = startMinute > dayBaseMinute ? startMinute - dayBaseMinute : 0;
    if (minMinuteOfDay >= MINUTES_PER_DAY) {
      continue;
    }

    const minHour = Math.floor(minMinuteOfDay / 60);
    const minMinute = minMinuteOfDay % 60;
    const firstMinute = minutes[0] ?? 0;

    for (const h of hours) {
      if (h < minHour) {
        continue;
      }
      if (h > minHour) {
        const candidate = (dayBaseMinute + h * 60 + firstMinute) * MS_PER_MINUTE - offsetMs;
        return Math.abs(candidate) <= MAX_INSTANT ? candidate : null;
      }
      for (const m of minutes) {
        if (m >= minMinute) {
          const candidate = (dayBaseMinute + h * 60 + m) * MS_PER_MINUTE - offsetMs;
          return Math.abs(candidate) <= MAX_INSTANT ? candidate : null;
        }
      }
    }
  }

  return null;
}

/**
 * Compute the largest matching whole-minute epoch millisecond strictly less than `before`.
 *
 * Searches the local calendar day of `before` and the preceding 3,000 days.
 * Returns `null` if nothing matches in that window or if the result exceeds the valid instant range.
 *
 * @throws {TypeError} If `expression` is not a string, `before` is not a number, or `options`/`offsetMinutes` has the wrong type.
 * @throws {SyntaxError} If `expression` is invalid.
 * @throws {RangeError} If `before` is not an integer within `±8_640_000_000_000_000`, or `offsetMinutes` is not an integer in `-1439..1439`.
 */
export function prevRun(expression: string, before: number, options?: CronOptions): number | null {
  const schedule = parseInternal(expression);
  const validBefore = validateInstant(before, 'before');
  const offsetMinutes = validateOptions(options);
  const offsetMs = offsetMinutes * MS_PER_MINUTE;

  const local = validBefore + offsetMs;
  const endMinute = floorDiv(local - 1, MS_PER_MINUTE);
  const startDay = floorDiv(local, MS_PER_DAY);

  const { hours, minutes } = schedule;
  for (let offset = 0; offset <= SEARCH_DAYS; offset += 1) {
    const day = startDay - offset;
    const dayEndUtc = (day * MINUTES_PER_DAY + (MINUTES_PER_DAY - 1)) * MS_PER_MINUTE - offsetMs;
    if (dayEndUtc < -MAX_INSTANT) {
      return null;
    }
    if (!dayMatches(schedule, day)) {
      continue;
    }

    const dayBaseMinute = day * MINUTES_PER_DAY;
    const maxMinuteOfDay = day === startDay ? endMinute - dayBaseMinute : MINUTES_PER_DAY - 1;
    if (maxMinuteOfDay < 0) {
      continue;
    }

    const maxHour = Math.floor(maxMinuteOfDay / 60);
    const maxMinute = maxMinuteOfDay % 60;
    const lastMinute = minutes[minutes.length - 1] ?? 0;

    for (let hi = hours.length - 1; hi >= 0; hi -= 1) {
      const h = hours[hi];
      if (h === undefined || h > maxHour) {
        continue;
      }
      if (h < maxHour) {
        const candidate = (dayBaseMinute + h * 60 + lastMinute) * MS_PER_MINUTE - offsetMs;
        return Math.abs(candidate) <= MAX_INSTANT ? candidate : null;
      }
      for (let mi = minutes.length - 1; mi >= 0; mi -= 1) {
        const m = minutes[mi];
        if (m !== undefined && m <= maxMinute) {
          const candidate = (dayBaseMinute + h * 60 + m) * MS_PER_MINUTE - offsetMs;
          return Math.abs(candidate) <= MAX_INSTANT ? candidate : null;
        }
      }
    }
  }

  return null;
}

/**
 * Test whether `instant` (floored to its local minute) matches the cron expression.
 *
 * @throws {TypeError} If `expression` is not a string, `instant` is not a number, or `options`/`offsetMinutes` has the wrong type.
 * @throws {SyntaxError} If `expression` is invalid.
 * @throws {RangeError} If `instant` is not an integer within `±8_640_000_000_000_000`, or `offsetMinutes` is not an integer in `-1439..1439`.
 */
export function matches(expression: string, instant: number, options?: CronOptions): boolean {
  const schedule = parseInternal(expression);
  const validInstant = validateInstant(instant, 'instant');
  const offsetMinutes = validateOptions(options);

  const local = validInstant + offsetMinutes * MS_PER_MINUTE;
  const totalMinutes = floorDiv(local, MS_PER_MINUTE);
  const day = floorDiv(totalMinutes, MINUTES_PER_DAY);
  if (!dayMatches(schedule, day)) {
    return false;
  }

  const minuteOfDay = totalMinutes - day * MINUTES_PER_DAY;
  const hour = Math.floor(minuteOfDay / 60);
  const minute = minuteOfDay % 60;

  return schedule.hours.includes(hour) && schedule.minutes.includes(minute);
}
