/**
 * Add and count business days on calendar dates (`YYYY-MM-DD`) with custom weekends and holidays.
 */

/** Options for configuring weekend days and holidays. */
export interface BusinessDayOptions {
  /** Weekday numbers treated as weekend (`0` = Sunday .. `6` = Saturday). Default `[0, 6]`. */
  weekend?: readonly number[];
  /** Holiday dates as `'YYYY-MM-DD'` strings. Default `[]`. */
  holidays?: readonly string[];
}

const MIN_DAY = -719162; // 0001-01-01
const MAX_DAY = 2932896; // 9999-12-31
const MAX_DAYS_OFFSET = 1_000_000;
const DEFAULT_WEEKEND_MASK = (1 << 0) | (1 << 6);
const ALL_WEEKEND_MASK = 0b1111111;
const DAYS_IN_MONTH = [0, 31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31] as const;
const DATE_RE = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/;
const DIRECT_STEP_THRESHOLD = 100;

interface ParsedOptions {
  weekendMask: number;
  weekendCount: number;
  holidaySet: Set<number>;
}

function daysFromCivil(year: number, month: number, day: number): number {
  const y = year - (month <= 2 ? 1 : 0);
  const era = Math.floor(y / 400);
  const yoe = y - era * 400;
  const doy = Math.floor((153 * (month + (month > 2 ? -3 : 9)) + 2) / 5) + day - 1;
  const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
  return era * 146097 + doe - 719468;
}

function civilFromDays(dayNumber: number): [number, number, number] {
  const z = dayNumber + 719468;
  const era = Math.floor(z / 146097);
  const doe = z - era * 146097;
  const yoe = Math.floor(
    (doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365,
  );
  let y = yoe + era * 400;
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
  const mp = Math.floor((5 * doy + 2) / 153);
  const d = doy - Math.floor((153 * mp + 2) / 5) + 1;
  const m = mp + (mp < 10 ? 3 : -9);
  y += m <= 2 ? 1 : 0;
  return [y, m, d];
}

function formatDate(dayNumber: number): string {
  const [y, m, d] = civilFromDays(dayNumber);
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

function parseDate(value: unknown, context: string): number {
  if (typeof value !== 'string') {
    throw new TypeError(
      `${context} must be a string, got ${value === null ? 'null' : typeof value}`,
    );
  }
  if (value.length !== 10 || !DATE_RE.test(value)) {
    throw new RangeError(`${context} must be a valid YYYY-MM-DD date string`);
  }
  const year = Number(value.slice(0, 4));
  const month = Number(value.slice(5, 7));
  const day = Number(value.slice(8, 10));
  if (year < 1 || year > 9999 || month < 1 || month > 12) {
    throw new RangeError(`${context} has out-of-range year or month: ${value}`);
  }
  const isLeap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const maxDay = month === 2 && isLeap ? 29 : (DAYS_IN_MONTH[month] ?? 0);
  if (day < 1 || day > maxDay) {
    throw new RangeError(`${context} is not a real calendar date: ${value}`);
  }
  return daysFromCivil(year, month, day);
}

function weekdayOf(dayNumber: number): number {
  return (((dayNumber + 4) % 7) + 7) % 7;
}

function isWeekendDay(dayNumber: number, weekendMask: number): boolean {
  return (weekendMask & (1 << weekdayOf(dayNumber))) !== 0;
}

function parseOptions(options: BusinessDayOptions | undefined, fnName: string): ParsedOptions {
  if (
    options !== undefined &&
    (typeof options !== 'object' || options === null || Array.isArray(options))
  ) {
    throw new TypeError(`${fnName}: options must be an object`);
  }

  let weekendMask = DEFAULT_WEEKEND_MASK;
  let weekendCount = 2;
  const weekend = options?.weekend;
  if (weekend !== undefined) {
    if (!Array.isArray(weekend)) {
      throw new TypeError(`${fnName}: weekend must be an array of integers`);
    }
    weekendMask = 0;
    weekendCount = 0;
    for (const entry of weekend) {
      if (typeof entry !== 'number') {
        throw new TypeError(`${fnName}: weekend entries must be numbers`);
      }
      if (!Number.isInteger(entry) || entry < 0 || entry > 6) {
        throw new RangeError(`${fnName}: weekend entries must be integers from 0 to 6`);
      }
      const bit = 1 << entry;
      if ((weekendMask & bit) === 0) {
        weekendMask |= bit;
        weekendCount += 1;
      }
    }
    if (weekendMask === ALL_WEEKEND_MASK) {
      throw new RangeError(`${fnName}: weekend cannot contain all 7 days`);
    }
  }

  const holidaySet = new Set<number>();
  const holidays = options?.holidays;
  if (holidays !== undefined) {
    if (!Array.isArray(holidays)) {
      throw new TypeError(`${fnName}: holidays must be an array of date strings`);
    }
    for (const h of holidays) {
      holidaySet.add(parseDate(h, `${fnName}: holiday`));
    }
  }

  return { weekendMask, weekendCount, holidaySet };
}

function countNonWeekend(
  lo: number,
  hi: number,
  weekendMask: number,
  weekendCount: number,
): number {
  const total = hi - lo;
  const fullWeeks = Math.floor(total / 7);
  const rem = total - fullWeeks * 7;
  let count = fullWeeks * (7 - weekendCount);
  for (let i = 0; i < rem; i++) {
    if (!isWeekendDay(lo + i, weekendMask)) {
      count += 1;
    }
  }
  return count;
}

function countBusinessRange(
  lo: number,
  hi: number,
  weekendMask: number,
  weekendCount: number,
  holidaySet: Set<number>,
): number {
  if (lo >= hi) return 0;
  const total = hi - lo;
  if (total <= holidaySet.size) {
    let count = 0;
    for (let d = lo; d < hi; d++) {
      if (!isWeekendDay(d, weekendMask) && !holidaySet.has(d)) {
        count += 1;
      }
    }
    return count;
  }
  let count = countNonWeekend(lo, hi, weekendMask, weekendCount);
  for (const h of holidaySet) {
    if (h >= lo && h < hi && !isWeekendDay(h, weekendMask)) {
      count -= 1;
    }
  }
  return count;
}

function lowerBound(arr: readonly number[], target: number): number {
  let lo = 0;
  let hi = arr.length;
  while (lo < hi) {
    const mid = lo + ((hi - lo) >> 1);
    if ((arr[mid] as number) < target) {
      lo = mid + 1;
    } else {
      hi = mid;
    }
  }
  return lo;
}

/**
 * Return `true` if `date` is a business day (not in `weekend` and not in `holidays`).
 *
 * @throws {TypeError} If `date` or a holiday is not a string, or `options`/`weekend`/`holidays` has an invalid type.
 * @throws {RangeError} If any date is malformed or out of range (`0001`..`9999`), or `weekend` is invalid or lists all 7 days.
 */
export function isBusinessDay(date: string, options?: BusinessDayOptions): boolean {
  const dayNumber = parseDate(date, 'isBusinessDay: date');
  const { weekendMask, holidaySet } = parseOptions(options, 'isBusinessDay');
  return !isWeekendDay(dayNumber, weekendMask) && !holidaySet.has(dayNumber);
}

/**
 * Add (or subtract, if negative) `days` business days to `date`.
 *
 * When `days` is `0`, `date` is returned unchanged even if it falls on a weekend or holiday.
 *
 * @throws {TypeError} If `date` or a holiday is not a string, `days` is not a number, or options have an invalid type.
 * @throws {RangeError} If any date is invalid, `days` is not an integer with `|days| <= 1_000_000`, `weekend` is invalid, or the result leaves years `0001`..`9999`.
 */
export function addBusinessDays(date: string, days: number, options?: BusinessDayOptions): string {
  const startDay = parseDate(date, 'addBusinessDays: date');
  if (typeof days !== 'number') {
    throw new TypeError('addBusinessDays: days must be a number');
  }
  if (!Number.isInteger(days) || Math.abs(days) > MAX_DAYS_OFFSET) {
    throw new RangeError(
      'addBusinessDays: days must be an integer with absolute value at most 1000000',
    );
  }
  const { weekendMask, weekendCount, holidaySet } = parseOptions(options, 'addBusinessDays');

  if (days === 0) {
    return date;
  }

  if (Math.abs(days) <= DIRECT_STEP_THRESHOLD) {
    const step = days > 0 ? 1 : -1;
    let remaining = Math.abs(days);
    let cur = startDay;
    while (remaining > 0) {
      cur += step;
      if (cur < MIN_DAY || cur > MAX_DAY) {
        throw new RangeError('addBusinessDays: resulting date leaves range 0001..9999');
      }
      if (!isWeekendDay(cur, weekendMask) && !holidaySet.has(cur)) {
        remaining -= 1;
      }
    }
    return formatDate(cur);
  }

  const sortedHolidays: number[] = [];
  for (const h of holidaySet) {
    if (!isWeekendDay(h, weekendMask)) {
      sortedHolidays.push(h);
    }
  }
  sortedHolidays.sort((a, b) => a - b);

  const countFast = (lo: number, hi: number): number =>
    countNonWeekend(lo, hi, weekendMask, weekendCount) -
    (lowerBound(sortedHolidays, hi) - lowerBound(sortedHolidays, lo));

  if (days > 0) {
    if (startDay >= MAX_DAY || countFast(startDay + 1, MAX_DAY + 1) < days) {
      throw new RangeError('addBusinessDays: resulting date leaves range 0001..9999');
    }
    let lo = startDay + 1;
    let hi = MAX_DAY;
    while (lo < hi) {
      const mid = lo + ((hi - lo) >> 1);
      if (countFast(startDay + 1, mid + 1) >= days) {
        hi = mid;
      } else {
        lo = mid + 1;
      }
    }
    return formatDate(lo);
  }

  const target = -days;
  if (startDay <= MIN_DAY || countFast(MIN_DAY, startDay) < target) {
    throw new RangeError('addBusinessDays: resulting date leaves range 0001..9999');
  }
  let lo = MIN_DAY;
  let hi = startDay - 1;
  while (lo < hi) {
    const mid = lo + ((hi - lo + 1) >> 1);
    if (countFast(mid, startDay) >= target) {
      lo = mid;
    } else {
      hi = mid - 1;
    }
  }
  return formatDate(lo);
}

/**
 * Count business days `d` with `start <= d < end` (or the negative count for `[end, start)` if `end < start`).
 *
 * @throws {TypeError} If `start`, `end`, or a holiday is not a string, or options have an invalid type.
 * @throws {RangeError} If any date is invalid or `weekend` is invalid or lists all 7 days.
 */
export function businessDaysBetween(
  start: string,
  end: string,
  options?: BusinessDayOptions,
): number {
  const startDay = parseDate(start, 'businessDaysBetween: start');
  const endDay = parseDate(end, 'businessDaysBetween: end');
  const { weekendMask, weekendCount, holidaySet } = parseOptions(options, 'businessDaysBetween');

  if (startDay === endDay) return 0;
  if (startDay < endDay) {
    return countBusinessRange(startDay, endDay, weekendMask, weekendCount, holidaySet);
  }
  const count = countBusinessRange(endDay, startDay, weekendMask, weekendCount, holidaySet);
  return count === 0 ? 0 : -count;
}
