# tz-offset

Status: specified, not built. npm `@hsworks/tz-offset`, PyPI `hsworks-tz-offset`, import `hsworks.tz_offset`.

## Purpose

Look up the UTC offset of an IANA time zone at an instant, convert an instant to local calendar fields, and convert local fields back to an instant with explicit rules for DST gaps and overlaps. It uses only the platform time zone database (`Intl` in JavaScript, `zoneinfo` in Python) and ships no data. Alternatives are `luxon`, `date-fns-tz`, `moment-timezone` and `pytz`; this library is a small, deterministic subset with identical semantics in both languages.

## Draft README

Time zone offset helpers using the platform time zone database. Zero dependencies, fully typed. Instants are integer epoch milliseconds.

```sh
npm install @hsworks/tz-offset
pip install hsworks-tz-offset
```

```ts
import { isValidTimeZone, getOffset, toLocal, fromLocal, formatOffset } from '@hsworks/tz-offset';

isValidTimeZone('Europe/Paris');                                  // true
getOffset(Date.UTC(2024, 6, 15, 12), 'America/New_York');         // -240
formatOffset(330);                                                // '+05:30'
toLocal(Date.UTC(2024, 2, 10, 7), 'America/New_York');
// { year: 2024, month: 3, day: 10, hour: 3, minute: 0, second: 0, millisecond: 0, weekday: 0, offsetMinutes: -240 }
fromLocal({ year: 2024, month: 3, day: 10, hour: 2, minute: 30 }, 'America/New_York'); // 1710055800000 (07:30Z)
fromLocal({ year: 2024, month: 11, day: 3, hour: 1, minute: 30 }, 'America/New_York', { disambiguation: 'later' });
// 2024-11-03T06:30:00Z
```

```python
from hsworks.tz_offset import get_offset, from_local, format_offset

get_offset(1721044800000, "America/New_York")   # -240
from_local({"year": 2024, "month": 11, "day": 3, "hour": 1, "minute": 30}, "America/New_York", disambiguation="earlier")
```

## API

### JavaScript

```ts
export interface LocalTime {
  year: number; month: number; day: number;          // month 1-12
  hour: number; minute: number; second: number; millisecond: number;
  weekday: number;                                   // 0 = Sunday .. 6
  offsetMinutes: number;
}
export type LocalParts = { year: number; month: number; day: number;
  hour?: number; minute?: number; second?: number; millisecond?: number };   // optional parts default 0
export type Disambiguation = 'compatible' | 'earlier' | 'later' | 'reject';
export function isValidTimeZone(timeZone: unknown): boolean;
export function getOffset(instant: number, timeZone: string): number;          // minutes, east positive
export function toLocal(instant: number, timeZone: string): LocalTime;
export function fromLocal(parts: LocalParts, timeZone: string, options?: { disambiguation?: Disambiguation }): number;
export function formatOffset(minutes: number, options?: { colon?: boolean }): string;   // colon default true
```

### Python

```python
@dataclass(frozen=True)
class LocalTime:
    year: int; month: int; day: int; hour: int; minute: int; second: int
    millisecond: int; weekday: int; offset_minutes: int
def is_valid_time_zone(time_zone: object) -> bool: ...
def get_offset(instant: int, time_zone: str) -> int: ...
def to_local(instant: int, time_zone: str) -> LocalTime: ...
def from_local(parts: Mapping[str, int] | LocalTime, time_zone: str, *, disambiguation: str = "compatible") -> int: ...
def format_offset(minutes: int, *, colon: bool = True) -> str: ...
```

## Behaviour

1. Instants are integers in `[-2_208_988_800_000, 7_258_118_400_000)` (1900-01-01T00:00:00Z inclusive to 2200-01-01T00:00:00Z exclusive). Anything else is a `RangeError`/`ValueError`. This keeps results inside what both platform databases model and avoids pre-1900 local mean time.
2. A time zone name must match `^[A-Za-z][A-Za-z0-9_+/-]*$` (explicit ASCII classes), be at most 64 characters, and be accepted by the platform (`new Intl.DateTimeFormat('en-US', {timeZone})` in JS, `zoneinfo.ZoneInfo(name)` in Python). The name `UTC` is always valid and means offset 0 without consulting the database. Offset-style names such as `+05:00` are invalid in both languages. `isValidTimeZone` returns false for non-strings instead of throwing.
3. Internally every offset is computed in whole seconds: JS reads the zone's local year, month, day, hour, minute and second with `Intl.DateTimeFormat(..., { hourCycle: 'h23' }).formatToParts` and subtracts the instant floored to its second; Python uses `datetime.utcoffset()` on a UTC datetime converted to the zone (build the UTC datetime from epoch plus `timedelta(milliseconds=...)`, never float timestamps). Parsing `GMT+...` names is not allowed.
4. `getOffset` returns the internal offset in seconds divided by 60, truncated toward zero. East of UTC is positive (`Asia/Kolkata` is `330`).
5. `toLocal` returns local calendar fields at that instant. `millisecond` is `floor-mod(instant, 1000)` (offsets are whole seconds). `weekday` comes from the local date (Sunday 0). `offsetMinutes` equals `getOffset`.
6. `fromLocal` first validates the parts: `year` 1 to 9999, `month` 1 to 12, `day` a real calendar day (Gregorian), `hour` 0 to 23, `minute` 0 to 59, `second` 0 to 59, `millisecond` 0 to 999, all integers; optional parts default to 0. Extra properties (such as `weekday` from `toLocal`) are ignored. There is no `24:00` and no leap second.
7. Let `L` be the parts read as if they were UTC (epoch ms). Let `oA` be the offset in seconds at instant `L - 86_400_000` and `oB` at `L + 86_400_000`. Candidates are `tA = L - oA*1000` and `tB = L - oB*1000`; a candidate is valid if the offset at that candidate equals the offset used to build it. Remove duplicate candidates.
8. Two valid candidates (a clock overlap, "fall back"): `compatible` and `earlier` return the smaller instant, `later` the larger, `reject` throws. One valid candidate: return it for every mode. No valid candidate (a gap, "spring forward"): `compatible` and `later` return `tA` (the pre-transition offset, so the time moves forward by the gap length), `earlier` returns `tB` (the post-transition offset, moving back by the gap length), `reject` throws. This matches the Temporal `disambiguation` definitions.
9. The result must lie in the instant range of rule 1 or `RangeError`/`ValueError`.
10. `formatOffset(minutes)`: integer in -1439..1439; sign `+` for 0 and above, `-` below; hours and minutes of the absolute value, both two digits. `colon` true gives `+05:30`, false `+0530`.
11. Behaviour depends on the installed tz data version. Results must be tested only with dates from 2000 onwards and with zones whose rules are stable for that period.
12. Only one transition within the 48-hour window around `L` is handled; zones with two transitions inside 48 hours do not exist in current data.
13. Time zone lookups may be cached per name; caching must not change results.

## Errors

| Condition | JS | Python |
| --- | --- | --- |
| `instant` not a number / not an `int` (or a `bool`) | `TypeError` | `TypeError` |
| `instant` not an integer or out of range | `RangeError` | `ValueError` |
| `timeZone` not a string | `TypeError` | `TypeError` |
| unknown, malformed or unavailable time zone | `RangeError` | `ValueError` |
| `parts` not an object/mapping, missing required part, non-integer part | `TypeError` | `TypeError` |
| part out of range, impossible date | `RangeError` | `ValueError` |
| unknown `disambiguation` | `RangeError` | `ValueError` |
| gap or overlap with `reject` | `RangeError` | `ValueError` |
| `formatOffset` argument not an integer in range | `TypeError` / `RangeError` | `TypeError` / `ValueError` |

## Edge cases

- Half-hour and 45-minute zones: `Asia/Kolkata` 330, `Asia/Kathmandu` 345, `Pacific/Chatham` 825 or 765.
- Southern hemisphere DST (`Australia/Sydney`, `Pacific/Auckland`) has inverted seasons.
- Exactly on a transition instant, the new offset applies; one millisecond earlier, the old.
- `fromLocal` for a time exactly at the start of a gap (`02:00` on spring-forward) is in the gap; the first valid local time after a fall-back overlap's end is unique.
- `Etc/GMT+5` means UTC-5 (the platform's POSIX-style sign); the library reports the platform's value.
- `'  UTC'`, `''`, `'Europe/Paris\u0000'`, `'../etc/passwd'` and non-ASCII names are invalid.
- Python on a system without tz data (typical on Windows without `tzdata`): every name except `UTC` is invalid, and `getOffset` raises `ValueError` with a message saying the database is unavailable. The library does not depend on `tzdata`.

## Test vectors

All instants are UTC. Offsets in minutes.

| call | result |
| --- | --- |
| `getOffset(2024-01-15T12:00Z, 'America/New_York')` | `-300` |
| `getOffset(2024-07-15T12:00Z, 'America/New_York')` | `-240` |
| `getOffset(2024-01-15T12:00Z, 'Asia/Kolkata')` | `330` |
| `getOffset(2024-01-15T12:00Z, 'Asia/Kathmandu')` | `345` |
| `getOffset(2024-01-15T12:00Z, 'Europe/London')` / July | `0` / `60` |
| `getOffset(2024-01-15T12:00Z, 'Australia/Sydney')` / July | `660` / `600` |
| `getOffset(2024-01-15T12:00Z, 'Australia/Lord_Howe')` / July | `660` / `630` |
| `getOffset(2024-01-15T12:00Z, 'Pacific/Chatham')` / July | `825` / `765` |
| `getOffset(2024-01-15T12:00Z, 'America/St_Johns')` | `-210` |
| `getOffset(2024-03-10T06:59:59.999Z, 'America/New_York')` | `-300` |
| `getOffset(2024-03-10T07:00:00.000Z, 'America/New_York')` | `-240` |
| `getOffset(0, 'UTC')` | `0` |
| `toLocal(2024-03-10T07:00:00Z, 'America/New_York')` | 2024-03-10 03:00:00.000, weekday 0, offset -240 |
| `toLocal(2024-03-10T06:59:59.999Z, 'America/New_York')` | 2024-03-10 01:59:59.999, weekday 0, offset -300 |
| `fromLocal(2024-06-01 12:00, 'America/New_York')` | `2024-06-01T16:00:00Z` |
| `fromLocal(2024-01-01 00:00, 'Asia/Kolkata')` | `2023-12-31T18:30:00Z` |
| `fromLocal(2024-03-10 02:30, 'America/New_York')` (gap, compatible) | `2024-03-10T07:30:00Z` |
| same, `later` / `earlier` / `reject` | `2024-03-10T07:30:00Z` / `2024-03-10T06:30:00Z` / error |
| `fromLocal(2024-11-03 01:30, 'America/New_York')` (overlap, compatible) | `2024-11-03T05:30:00Z` |
| same, `earlier` / `later` / `reject` | `2024-11-03T05:30:00Z` / `2024-11-03T06:30:00Z` / error |
| `fromLocal(2024-04-07 02:30, 'Australia/Sydney')` compatible / `later` | `2024-04-06T15:30:00Z` / `2024-04-06T16:30:00Z` |
| `fromLocal(2024-10-06 02:30, 'Australia/Sydney')` compatible / `earlier` | `2024-10-05T16:30:00Z` / `2024-10-05T15:30:00Z` |
| `formatOffset(330)` / `formatOffset(-210)` / `formatOffset(0)` | `+05:30` / `-03:30` / `+00:00` |
| `formatOffset(-5)` / `formatOffset(0, {colon:false})` | `-00:05` / `+0000` |
| `isValidTimeZone('Europe/Paris')` / `'Mars/Phobos'` / `''` / `'+05:00'` / `42` | `true` / `false` / `false` / `false` / `false` |
| `getOffset(0, 'Mars/Phobos')` | `RangeError` / `ValueError` |
| `getOffset(-2_208_988_800_001, 'UTC')`, `getOffset(7_258_118_400_000, 'UTC')` | `RangeError` / `ValueError` |
| `fromLocal({year:2024, month:2, day:30}, 'UTC')` | `RangeError` / `ValueError` |

## Language differences

- Letter case and alias names (`Asia/Calcutta`, `US/Eastern`, `america/new_york`) are accepted or rejected according to each platform; tests use canonical names in canonical case only. Names accepted by only one runtime are not a library bug.
- The time zone data version can differ between Node's ICU and the Python system database, so far-future or recently changed rules may disagree.
- Python needs a system tz database (see Edge cases); JS `Intl` always has one in supported runtimes.
- `from_local` takes a mapping with the keys `year`, `month`, `day`, `hour`, `minute`, `second`, `millisecond` (all single words, so identical in both languages) or a `LocalTime`; JS takes an object with the same keys.

## Out of scope

Listing all time zones, formatting dates for display, parsing date strings, abbreviations (`EST`), historical offsets before 1900, leap seconds, repeating DST rules, calendar arithmetic across zones, and shipping or updating time zone data.
