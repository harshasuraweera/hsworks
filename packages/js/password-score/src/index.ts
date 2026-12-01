/**
 * Estimate password strength with actionable feedback.
 *
 * Results are deterministic heuristics intended for client-side hints,
 * not security guarantees.
 */

/** Result returned by {@link scorePassword}. */
export interface PasswordScore {
  /** Strength score from `0` (very weak) to `4` (strong). */
  score: 0 | 1 | 2 | 3 | 4;
  /** Estimated guessability cost in bits (non-negative integer). */
  bits: number;
  /** Primary warning when a single token covers the whole password, else `""`. */
  warning: string;
  /** Actionable improvement suggestions, empty when `score === 4`. */
  suggestions: string[];
}

/** Options for {@link scorePassword}. */
export interface ScoreOptions {
  /** Additional personal/contextual terms (3–64 code points) to penalize. */
  userInputs?: readonly string[];
}

type TokenKind = 'common' | 'user' | 'sequence' | 'repeat' | 'single';

interface DictEntry {
  readonly cps: readonly number[];
  readonly cost: number;
  readonly kind: 'common' | 'user';
}

const MAX_PASSWORD_CODE_POINTS = 1024;
const MAX_USER_INPUTS = 100;
const MIN_USER_INPUT_LENGTH = 3;
const MAX_USER_INPUT_LENGTH = 64;
const COMMON_DICT_COST = 7;
const USER_DICT_COST = 5;

const WARNING_COMMON = 'This is a very common password.';
const WARNING_USER = 'This password is based on personal information.';
const WARNING_REPEAT = 'Repeated characters are easy to guess.';
const WARNING_SEQUENCE = 'Sequences like abc or 6543 are easy to guess.';

const SUGGEST_LENGTH = 'Use at least 12 characters.';
const SUGGEST_MIX = 'Mix uppercase, lowercase, digits and symbols.';
const SUGGEST_REPEAT = 'Avoid repeated characters.';
const SUGGEST_SEQUENCE = 'Avoid sequences like abc or 123.';
const SUGGEST_COMMON = 'Avoid common words and personal information.';

/** 100 common lowercase ASCII passwords used as the built-in dictionary. */
export const COMMON_PASSWORDS: readonly string[] = Object.freeze([
  'password',
  '123456',
  '12345678',
  '123456789',
  '1234567890',
  '1234567',
  '12345',
  '1234',
  '111111',
  '000000',
  '123123',
  '654321',
  '666666',
  '121212',
  '112233',
  '123321',
  '7777777',
  '987654321',
  'qwerty',
  'qwerty123',
  'qwertyuiop',
  'asdfgh',
  'asdfghjkl',
  'zxcvbnm',
  '1qaz2wsx',
  'qazwsx',
  'abc123',
  'abcd1234',
  'password1',
  'password123',
  'passw0rd',
  'admin',
  'admin123',
  'administrator',
  'root',
  'toor',
  'welcome',
  'welcome1',
  'login',
  'letmein',
  'master',
  'monkey',
  'dragon',
  'football',
  'baseball',
  'soccer',
  'hockey',
  'shadow',
  'sunshine',
  'princess',
  'iloveyou',
  'trustno1',
  'superman',
  'batman',
  'michael',
  'jordan',
  'charlie',
  'ashley',
  'jennifer',
  'hello',
  'freedom',
  'whatever',
  'starwars',
  'access',
  'secret',
  'changeme',
  'default',
  'test',
  'guest',
  'mustang',
  'computer',
  'internet',
  'cheese',
  'summer',
  'winter',
  'flower',
  'hunter',
  'ranger',
  'killer',
  'pepper',
  'cookie',
  'coffee',
  'banana',
  'orange',
  'purple',
  'silver',
  'golden',
  'tigger',
  'buster',
  'thomas',
  'robert',
  'daniel',
  'joshua',
  'matthew',
  'andrew',
  'hannah',
  'jessica',
  'letmein1',
  'qwertyui',
  '1q2w3e4r',
]);

function bitLength(n: number): number {
  return n <= 0 ? 0 : 32 - Math.clz32(n);
}

function asciiLowerCodePoint(cp: number): number {
  return cp >= 0x41 && cp <= 0x5a ? cp + 0x20 : cp;
}

function leetCodePoint(cp: number): number {
  switch (cp) {
    case 0x40: // '@' -> 'a'
    case 0x34: // '4' -> 'a'
      return 0x61;
    case 0x33: // '3' -> 'e'
      return 0x65;
    case 0x31: // '1' -> 'i'
    case 0x21: // '!' -> 'i'
      return 0x69;
    case 0x30: // '0' -> 'o'
      return 0x6f;
    case 0x24: // '$' -> 's'
    case 0x35: // '5' -> 's'
      return 0x73;
    case 0x37: // '7' -> 't'
      return 0x74;
    default:
      return cp;
  }
}

function toLowerCodePoints(str: string, maxLen?: number): number[] {
  const cps: number[] = [];
  for (let i = 0; i < str.length; ) {
    if (maxLen !== undefined && cps.length >= maxLen) {
      throw new RangeError(`scorePassword: password must be at most ${maxLen} code points`);
    }
    const cp = str.codePointAt(i) as number;
    cps.push(asciiLowerCodePoint(cp));
    i += cp > 0xffff ? 2 : 1;
  }
  return cps;
}

function buildCommonBuckets(): Map<number, DictEntry[]> {
  const buckets = new Map<number, DictEntry[]>();
  for (const word of COMMON_PASSWORDS) {
    const cps = toLowerCodePoints(word);
    const first = cps[0];
    if (cps.length < 4 || first === undefined) continue;
    const entry: DictEntry = { cps, cost: COMMON_DICT_COST, kind: 'common' };
    const list = buckets.get(first);
    if (list) {
      list.push(entry);
    } else {
      buckets.set(first, [entry]);
    }
  }
  for (const list of buckets.values()) {
    list.sort((a, b) => b.cps.length - a.cps.length);
  }
  return buckets;
}

const COMMON_BY_FIRST = buildCommonBuckets();

function parseUserEntries(userInputs: readonly string[]): DictEntry[] {
  const entries: DictEntry[] = [];
  for (const raw of userInputs) {
    if (typeof raw !== 'string') {
      throw new TypeError('scorePassword: userInputs must contain only strings');
    }
    const cps = toLowerCodePoints(raw);
    if (cps.length >= MIN_USER_INPUT_LENGTH && cps.length <= MAX_USER_INPUT_LENGTH) {
      entries.push({ cps, cost: USER_DICT_COST, kind: 'user' });
    }
  }
  return entries;
}

function matchesAt(arr: readonly number[], pos: number, target: readonly number[]): boolean {
  if (pos + target.length > arr.length) return false;
  for (let k = 0; k < target.length; k++) {
    if (arr[pos + k] !== target[k]) return false;
  }
  return true;
}

function findBestDictMatch(
  lc: readonly number[],
  m: readonly number[],
  pos: number,
  userEntries: readonly DictEntry[],
): DictEntry | undefined {
  let best: DictEntry | undefined;

  const checkBucket = (bucket: readonly DictEntry[] | undefined): void => {
    if (!bucket) return;
    for (const entry of bucket) {
      if (best && entry.cps.length <= best.cps.length) break;
      if (matchesAt(lc, pos, entry.cps) || matchesAt(m, pos, entry.cps)) {
        best = entry;
        break;
      }
    }
  };

  const lcCp = lc[pos] as number;
  const mCp = m[pos] as number;
  checkBucket(COMMON_BY_FIRST.get(lcCp));
  if (mCp !== lcCp) {
    checkBucket(COMMON_BY_FIRST.get(mCp));
  }

  for (const entry of userEntries) {
    if (best) {
      if (entry.cps.length < best.cps.length) continue;
      if (entry.cps.length === best.cps.length && entry.cost >= best.cost) continue;
    }
    if (matchesAt(lc, pos, entry.cps) || matchesAt(m, pos, entry.cps)) {
      best = entry;
    }
  }

  return best;
}

function sequenceLengthAt(lc: readonly number[], pos: number): number {
  const n = lc.length;
  if (pos + 2 >= n) return 0;

  const first = lc[pos] as number;
  let lo: number;
  let hi: number;
  if (first >= 0x61 && first <= 0x7a) {
    lo = 0x61;
    hi = 0x7a;
  } else if (first >= 0x30 && first <= 0x39) {
    lo = 0x30;
    hi = 0x39;
  } else {
    return 0;
  }

  const second = lc[pos + 1] as number;
  const step = second - first;
  if ((step !== 1 && step !== -1) || second < lo || second > hi) {
    return 0;
  }

  let end = pos + 2;
  let prev = second;
  while (end < n) {
    const cur = lc[end] as number;
    if (cur < lo || cur > hi || cur - prev !== step) break;
    prev = cur;
    end++;
  }
  const len = end - pos;
  return len >= 3 ? len : 0;
}

function repeatLengthAt(lc: readonly number[], pos: number): number {
  const n = lc.length;
  const ch = lc[pos];
  let end = pos + 1;
  while (end < n && lc[end] === ch) {
    end++;
  }
  const len = end - pos;
  return len >= 3 ? len : 0;
}

function scoreFromBits(bits: number): 0 | 1 | 2 | 3 | 4 {
  if (bits < 20) return 0;
  if (bits < 32) return 1;
  if (bits < 44) return 2;
  if (bits < 60) return 3;
  return 4;
}

function warningForSingleToken(kind: TokenKind): string {
  switch (kind) {
    case 'common':
      return WARNING_COMMON;
    case 'user':
      return WARNING_USER;
    case 'repeat':
      return WARNING_REPEAT;
    case 'sequence':
      return WARNING_SEQUENCE;
    case 'single':
      return '';
  }
}

/**
 * Estimate the strength of `password` as a 0–4 score with a bit estimate
 * and actionable feedback.
 *
 * @throws {TypeError} If `password` is not a string, `options` is not a plain object,
 *   or `options.userInputs` is not an array of strings.
 * @throws {RangeError} If `password` exceeds 1024 code points or `options.userInputs`
 *   contains more than 100 entries.
 */
export function scorePassword(password: string, options: ScoreOptions = {}): PasswordScore {
  if (typeof password !== 'string') {
    throw new TypeError(
      `scorePassword: expected password to be a string, got ${password === null ? 'null' : typeof password}`,
    );
  }
  if (options === null || typeof options !== 'object' || Array.isArray(options)) {
    throw new TypeError('scorePassword: options must be an object');
  }
  const { userInputs = [] } = options;
  if (!Array.isArray(userInputs)) {
    throw new TypeError('scorePassword: userInputs must be an array of strings');
  }
  if (userInputs.length > MAX_USER_INPUTS) {
    throw new RangeError(
      `scorePassword: userInputs must contain at most ${MAX_USER_INPUTS} entries`,
    );
  }
  const userEntries = parseUserEntries(userInputs);

  let hasLower = false;
  let hasUpper = false;
  let hasDigit = false;
  let hasSymbol = false;
  let hasOther = false;
  const lc: number[] = [];
  const m: number[] = [];

  for (let i = 0; i < password.length; ) {
    if (lc.length >= MAX_PASSWORD_CODE_POINTS) {
      throw new RangeError(
        `scorePassword: password must be at most ${MAX_PASSWORD_CODE_POINTS} code points`,
      );
    }
    const cp = password.codePointAt(i) as number;
    i += cp > 0xffff ? 2 : 1;

    if (cp >= 0x61 && cp <= 0x7a) {
      hasLower = true;
    } else if (cp >= 0x41 && cp <= 0x5a) {
      hasUpper = true;
    } else if (cp >= 0x30 && cp <= 0x39) {
      hasDigit = true;
    } else if (cp >= 0x20 && cp <= 0x7e) {
      hasSymbol = true;
    } else {
      hasOther = true;
    }

    const lowered = asciiLowerCodePoint(cp);
    lc.push(lowered);
    m.push(leetCodePoint(lowered));
  }

  const pool =
    (hasLower ? 26 : 0) +
    (hasUpper ? 26 : 0) +
    (hasDigit ? 10 : 0) +
    (hasSymbol ? 33 : 0) +
    (hasOther ? 100 : 0);
  const bpc = pool === 0 ? 0 : bitLength(pool - 1);

  let bits = 0;
  let tokenCount = 0;
  let lastKind: TokenKind = 'single';
  let hasRepeat = false;
  let hasSequence = false;
  let hasDict = false;

  for (let pos = 0; pos < lc.length; ) {
    const dictMatch = findBestDictMatch(lc, m, pos, userEntries);
    const seqLen = sequenceLengthAt(lc, pos);
    const repLen = repeatLengthAt(lc, pos);

    let bestLen = 0;
    let bestCost = 0;
    let bestKind: TokenKind = 'single';

    if (dictMatch) {
      bestLen = dictMatch.cps.length;
      bestCost = dictMatch.cost;
      bestKind = dictMatch.kind;
    }
    if (seqLen > bestLen) {
      bestLen = seqLen;
      bestCost = bpc + bitLength(seqLen) + 1;
      bestKind = 'sequence';
    }
    if (repLen > bestLen) {
      bestLen = repLen;
      bestCost = bpc + bitLength(repLen);
      bestKind = 'repeat';
    }
    if (bestLen === 0) {
      bestLen = 1;
      bestCost = bpc;
      bestKind = 'single';
    }

    bits += bestCost;
    tokenCount++;
    lastKind = bestKind;
    if (bestKind === 'repeat') hasRepeat = true;
    else if (bestKind === 'sequence') hasSequence = true;
    else if (bestKind === 'common' || bestKind === 'user') hasDict = true;

    pos += bestLen;
  }

  const score = scoreFromBits(bits);
  const warning = tokenCount === 1 ? warningForSingleToken(lastKind) : '';

  const suggestions: string[] = [];
  if (score < 4) {
    if (lc.length < 12) suggestions.push(SUGGEST_LENGTH);
    const groupCount =
      (hasLower ? 1 : 0) +
      (hasUpper ? 1 : 0) +
      (hasDigit ? 1 : 0) +
      (hasSymbol || hasOther ? 1 : 0);
    if (groupCount < 3) suggestions.push(SUGGEST_MIX);
    if (hasRepeat) suggestions.push(SUGGEST_REPEAT);
    if (hasSequence) suggestions.push(SUGGEST_SEQUENCE);
    if (hasDict) suggestions.push(SUGGEST_COMMON);
  }

  return { score, bits, warning, suggestions };
}
