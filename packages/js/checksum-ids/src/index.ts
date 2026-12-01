/**
 * Validate Luhn (card), IBAN and ISBN check digits, and compute Luhn check digits.
 */

const MAX_INPUT_LENGTH = 256;
const MAX_LUHN_DIGITS = 64;
const MAX_IBAN_LENGTH = 33;

// Registered IBAN lengths per ISO 3166-1 alpha-2 country code (SWIFT IBAN Registry).
const IBAN_LENGTHS = new Map<string, number>([
  ['AD', 24],
  ['AE', 23],
  ['AL', 28],
  ['AT', 20],
  ['AZ', 28],
  ['BA', 20],
  ['BE', 16],
  ['BG', 22],
  ['BH', 22],
  ['BI', 27],
  ['BR', 29],
  ['BY', 28],
  ['CH', 21],
  ['CR', 22],
  ['CY', 28],
  ['CZ', 24],
  ['DE', 22],
  ['DJ', 27],
  ['DK', 18],
  ['DO', 28],
  ['EE', 20],
  ['EG', 29],
  ['ES', 24],
  ['FI', 18],
  ['FK', 18],
  ['FO', 18],
  ['FR', 27],
  ['GB', 22],
  ['GE', 22],
  ['GI', 23],
  ['GL', 18],
  ['GR', 27],
  ['GT', 28],
  ['HN', 28],
  ['HR', 21],
  ['HU', 28],
  ['IE', 22],
  ['IL', 23],
  ['IQ', 23],
  ['IS', 26],
  ['IT', 27],
  ['JO', 30],
  ['KW', 30],
  ['KZ', 20],
  ['LB', 28],
  ['LC', 32],
  ['LI', 21],
  ['LT', 20],
  ['LU', 20],
  ['LV', 21],
  ['LY', 25],
  ['MC', 27],
  ['MD', 24],
  ['ME', 22],
  ['MK', 19],
  ['MN', 20],
  ['MR', 27],
  ['MT', 31],
  ['MU', 30],
  ['NL', 18],
  ['NO', 15],
  ['OM', 23],
  ['PK', 24],
  ['PL', 28],
  ['PS', 29],
  ['PT', 25],
  ['QA', 29],
  ['RO', 24],
  ['RS', 22],
  ['RU', 33],
  ['SA', 24],
  ['SC', 31],
  ['SD', 18],
  ['SE', 24],
  ['SI', 19],
  ['SK', 24],
  ['SM', 27],
  ['SO', 23],
  ['ST', 25],
  ['SV', 28],
  ['TL', 23],
  ['TN', 24],
  ['TR', 26],
  ['UA', 29],
  ['VA', 22],
  ['VG', 24],
  ['XK', 20],
  ['YE', 30],
]);

function assertString(value: unknown, fnName: string): asserts value is string {
  if (typeof value !== 'string') {
    throw new TypeError(
      `${fnName}: expected a string, got ${value === null ? 'null' : typeof value}`,
    );
  }
}

function isAsciiDigit(code: number): boolean {
  return code >= 48 && code <= 57;
}

function scanLuhn(
  input: string,
  startDouble: boolean,
  maxDigits: number,
): { count: number; sum: number } | null {
  let sum = 0;
  let count = 0;
  let double = startDouble;

  for (let i = input.length - 1; i >= 0; i--) {
    const code = input.charCodeAt(i);
    if (code === 32 || code === 45) continue;
    if (!isAsciiDigit(code)) return null;
    count++;
    if (count > maxDigits) return null;
    let digit = code - 48;
    if (double) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
    double = !double;
  }

  return { count, sum };
}

/**
 * Validate a string using the Luhn (mod 10) checksum algorithm.
 *
 * Strips ASCII spaces and hyphens, then checks that 2 to 64 ASCII digits remain
 * and satisfy the Luhn checksum. Returns `false` immediately for strings longer
 * than 256 characters.
 *
 * @throws {TypeError} If `input` is not a string.
 */
export function isLuhn(input: string): boolean {
  assertString(input, 'isLuhn');
  if (input.length > MAX_INPUT_LENGTH) return false;
  const result = scanLuhn(input, false, MAX_LUHN_DIGITS);
  return result !== null && result.count >= 2 && result.sum % 10 === 0;
}

/**
 * Compute the Luhn check digit (`'0'`-`'9'`) for a digit payload.
 *
 * Strips ASCII spaces and hyphens, then checks that 1 to 63 ASCII digits remain
 * and returns the single check digit such that `payload + digit` passes `isLuhn`.
 *
 * @throws {TypeError} If `payload` is not a string.
 * @throws {RangeError} If the stripped payload is empty, longer than 63 digits, or contains a non-digit.
 */
export function luhnCheckDigit(payload: string): string {
  assertString(payload, 'luhnCheckDigit');
  const result = scanLuhn(payload, true, MAX_LUHN_DIGITS - 1);
  if (result === null || result.count === 0) {
    throw new RangeError(
      'luhnCheckDigit: payload must contain 1 to 63 ASCII digits (spaces and hyphens allowed)',
    );
  }
  return String((10 - (result.sum % 10)) % 10);
}

/**
 * Validate an International Bank Account Number (IBAN) per ISO 13616 (mod 97).
 *
 * Strips ASCII spaces, uppercases ASCII `a`-`z`, checks the country code against
 * the registered length table, and verifies the incremental mod-97 checksum is 1.
 * Returns `false` immediately for strings longer than 256 characters.
 *
 * @throws {TypeError} If `input` is not a string.
 */
export function isIban(input: string): boolean {
  assertString(input, 'isIban');
  if (input.length > MAX_INPUT_LENGTH) return false;

  const codes: number[] = [];
  for (let i = 0; i < input.length; i++) {
    let code = input.charCodeAt(i);
    if (code === 32) continue;
    if (code >= 97 && code <= 122) code -= 32;
    if (!isAsciiDigit(code) && !(code >= 65 && code <= 90)) return false;
    codes.push(code);
    if (codes.length > MAX_IBAN_LENGTH) return false;
  }

  if (codes.length < 5) return false;
  const c0 = codes[0] ?? 0;
  const c1 = codes[1] ?? 0;
  const c2 = codes[2] ?? 0;
  const c3 = codes[3] ?? 0;
  if (c0 < 65 || c1 < 65 || !isAsciiDigit(c2) || !isAsciiDigit(c3)) {
    return false;
  }

  const country = String.fromCharCode(c0, c1);
  const expectedLength = IBAN_LENGTHS.get(country);
  if (expectedLength === undefined || codes.length !== expectedLength) {
    return false;
  }

  let rem = 0;
  for (let offset = 0; offset < codes.length; offset++) {
    const code = codes[(offset + 4) % codes.length] ?? 0;
    rem = isAsciiDigit(code) ? (rem * 10 + (code - 48)) % 97 : (rem * 100 + (code - 55)) % 97;
  }

  return rem === 1;
}

/**
 * Validate an ISBN-10 string.
 *
 * Strips ASCII hyphens and spaces, then checks for 10 characters (9 ASCII digits
 * followed by an ASCII digit or `'X'`/`'x'`) whose weighted mod-11 sum is 0.
 * Returns `false` immediately for strings longer than 256 characters.
 *
 * @throws {TypeError} If `input` is not a string.
 */
export function isIsbn10(input: string): boolean {
  assertString(input, 'isIsbn10');
  if (input.length > MAX_INPUT_LENGTH) return false;

  let count = 0;
  let sum = 0;
  for (let i = 0; i < input.length; i++) {
    const code = input.charCodeAt(i);
    if (code === 32 || code === 45) continue;
    if (count === 10) return false;

    let value: number;
    if (isAsciiDigit(code)) {
      value = code - 48;
    } else if (count === 9 && (code === 88 || code === 120)) {
      value = 10;
    } else {
      return false;
    }

    sum += value * (10 - count);
    count++;
  }

  return count === 10 && sum % 11 === 0;
}

/**
 * Validate an ISBN-13 string.
 *
 * Strips ASCII hyphens and spaces, then checks for 13 ASCII digits starting with
 * `'978'` or `'979'` whose alternating 1/3 weighted mod-10 sum is 0. Returns `false`
 * immediately for strings longer than 256 characters.
 *
 * @throws {TypeError} If `input` is not a string.
 */
export function isIsbn13(input: string): boolean {
  assertString(input, 'isIsbn13');
  if (input.length > MAX_INPUT_LENGTH) return false;

  let count = 0;
  let sum = 0;
  for (let i = 0; i < input.length; i++) {
    const code = input.charCodeAt(i);
    if (code === 32 || code === 45) continue;
    if (!isAsciiDigit(code) || count === 13) return false;

    const digit = code - 48;
    if (count === 0 && digit !== 9) return false;
    if (count === 1 && digit !== 7) return false;
    if (count === 2 && digit !== 8 && digit !== 9) return false;

    sum += count % 2 === 0 ? digit : digit * 3;
    count++;
  }

  return count === 13 && sum % 10 === 0;
}

/**
 * Validate either an ISBN-10 or an ISBN-13 string.
 *
 * Returns `false` immediately for strings longer than 256 characters.
 *
 * @throws {TypeError} If `input` is not a string.
 */
export function isIsbn(input: string): boolean {
  assertString(input, 'isIsbn');
  return isIsbn10(input) || isIsbn13(input);
}
