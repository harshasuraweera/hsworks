/** Unit names accepted by {@link HumanizeDurationOptions.units}. */
export type DurationUnit = 'y' | 'mo' | 'w' | 'd' | 'h' | 'm' | 's' | 'ms';

/** Options for {@link humanizeDuration}. */
export interface HumanizeDurationOptions {
  /** Maximum number of (non-zero) units to show. Must be a positive integer. */
  largest?: number;
  /** Units allowed in the output. Default: `y, mo, w, d, h, m, s` (plus `ms` below one second). */
  units?: DurationUnit[];
  /** Use full unit names ("2 hours, 5 minutes"). Default `false`. */
  long?: boolean;
  /** Separator between units. Default `' '` (short) or `', '` (long). */
  delimiter?: string;
  /** Round the smallest shown unit instead of truncating. Default `false`. */
  round?: boolean;
}

interface UnitDef {
  short: DurationUnit;
  size: number;
  name: string;
}

const MS_SECOND = 1000;
const MS_MINUTE = 60 * MS_SECOND;
const MS_HOUR = 60 * MS_MINUTE;
const MS_DAY = 24 * MS_HOUR;

const SIZES: readonly UnitDef[] = [
  { short: 'y', size: 365 * MS_DAY, name: 'year' },
  { short: 'mo', size: 30 * MS_DAY, name: 'month' },
  { short: 'w', size: 7 * MS_DAY, name: 'week' },
  { short: 'd', size: MS_DAY, name: 'day' },
  { short: 'h', size: MS_HOUR, name: 'hour' },
  { short: 'm', size: MS_MINUTE, name: 'minute' },
  { short: 's', size: MS_SECOND, name: 'second' },
  { short: 'ms', size: 1, name: 'millisecond' },
];

const DEFAULT_UNITS: readonly string[] = ['y', 'mo', 'w', 'd', 'h', 'm', 's'];

function decompose(total: number, active: readonly UnitDef[]): number[] {
  let rest = total;
  return active.map((u) => {
    const v = Math.floor(rest / u.size);
    rest -= v * u.size;
    return v;
  });
}

/**
 * Format a duration in milliseconds as human-readable text such as `"2h 5m"`.
 *
 * Units are `y` (365 days), `mo` (30 days), `w`, `d`, `h`, `m`, `s` and `ms`.
 * Zero-valued units are skipped. Negative durations get a leading `-`.
 *
 * @param ms Duration in milliseconds (finite number, fractions allowed).
 * @param options See {@link HumanizeDurationOptions}.
 * @returns The formatted duration.
 * @throws {TypeError} If `ms` is not a number, `units` is not an array of strings,
 * `largest` is not a number, or `delimiter` is not a string.
 * @throws {RangeError} If `ms` is NaN or infinite, its absolute value exceeds `Number.MAX_SAFE_INTEGER`, a unit name is unknown or `units` is
 * empty, or `largest` is not a positive integer.
 */
export function humanizeDuration(ms: number, options: HumanizeDurationOptions = {}): string {
  if (typeof ms !== 'number') {
    throw new TypeError('ms must be a number');
  }
  if (!Number.isFinite(ms)) {
    throw new RangeError('ms must be a finite number');
  }
  if (Math.abs(ms) > Number.MAX_SAFE_INTEGER) {
    throw new RangeError('ms must not exceed Number.MAX_SAFE_INTEGER in absolute value');
  }
  const { largest, units, long = false, delimiter, round = false } = options;
  if (largest !== undefined) {
    if (typeof largest !== 'number') {
      throw new TypeError('largest must be a number');
    }
    if (!Number.isInteger(largest) || largest < 1) {
      throw new RangeError('largest must be a positive integer');
    }
  }
  if (delimiter !== undefined && typeof delimiter !== 'string') {
    throw new TypeError('delimiter must be a string');
  }
  const abs = Math.abs(ms);
  let wanted: readonly string[];
  if (units === undefined) {
    wanted = abs > 0 && abs < MS_SECOND ? [...DEFAULT_UNITS, 'ms'] : DEFAULT_UNITS;
  } else {
    if (!Array.isArray(units)) {
      throw new TypeError('units must be an array of strings');
    }
    if (units.length === 0) {
      throw new RangeError('units must not be empty');
    }
    for (const u of units) {
      if (typeof u !== 'string') {
        throw new TypeError('units must be an array of strings');
      }
      if (!SIZES.some((s) => s.short === u)) {
        throw new RangeError(`unknown unit: ${u}`);
      }
    }
    wanted = units;
  }

  const active = SIZES.filter((s) => wanted.includes(s.short));
  let values = decompose(abs, active);
  const nonZero: number[] = [];
  values.forEach((v, k) => {
    if (v > 0) nonZero.push(k);
  });
  const cut =
    largest !== undefined && nonZero.length > largest
      ? (nonZero[largest - 1] as number)
      : active.length - 1;

  if (round) {
    const cutUnit = active[cut] as UnitDef;
    let higher = 0;
    for (let k = 0; k < cut; k++) {
      higher += (values[k] as number) * (active[k] as UnitDef).size;
    }
    const kept = values[cut] as number;
    const bump = abs - higher - kept * cutUnit.size >= cutUnit.size / 2 ? 1 : 0;
    values = decompose(higher + (kept + bump) * cutUnit.size, active);
  }
  for (let k = cut + 1; k < values.length; k++) values[k] = 0;

  const parts: string[] = [];
  values.forEach((v, k) => {
    if (v === 0 || (largest !== undefined && parts.length >= largest)) return;
    const u = active[k] as UnitDef;
    parts.push(long ? `${v} ${u.name}${v === 1 ? '' : 's'}` : `${v}${u.short}`);
  });
  if (parts.length === 0) {
    const last = active[active.length - 1] as UnitDef;
    return long ? `0 ${last.name}s` : `0${last.short}`;
  }
  const sep = delimiter ?? (long ? ', ' : ' ');
  return (ms < 0 ? '-' : '') + parts.join(sep);
}
