/**
 * Format, parse and split money held as integer minor units, with exact integer arithmetic.
 */

/** An integer amount. A `number` must be a safe integer; a `bigint` may be any size. */
export type Amount = number | bigint;

/** Options for {@link formatMoney}. */
export interface FormatMoneyOptions {
  /** Currency symbol. Default `''`. */
  symbol?: string;
  /** Where the symbol goes. Default `'prefix'`. */
  symbolPosition?: 'prefix' | 'suffix';
  /** Thousands separator. Default `','`. `''` disables grouping. */
  group?: string;
  /** Decimal separator. Default `'.'`. Must not be empty. */
  decimal?: string;
}

const CURRENCIES: ReadonlyMap<string, number> = new Map<string, number>([
  ...'CLP ISK JPY KRW PYG UGX VND'.split(' ').map((c): [string, number] => [c, 0]),
  ...(
    'AED AUD BRL CAD CHF CNY CZK DKK EUR GBP HKD HUF IDR ILS INR LKR MXN MYR NOK NZD PHP PLN ' +
    'RUB SAR SEK SGD THB TRY USD ZAR'
  )
    .split(' ')
    .map((c): [string, number] => [c, 2]),
  ...'BHD JOD KWD OMR TND'.split(' ').map((c): [string, number] => [c, 3]),
  ['CLF', 4],
]);

const MAX_TEXT = 1000;
const MAX_RATIOS = 1000;
const PARSE_RE = /^[+-]?[0-9]+(\.[0-9]+)?$/;
const ASCII_DIGIT_RE = /[0-9]/;

function preview(value: string): string {
  return JSON.stringify(value.length > 40 ? `${value.slice(0, 40)}...` : value);
}

function toBig(fn: string, name: string, value: unknown): bigint {
  if (typeof value === 'bigint') return value;
  if (typeof value === 'number') {
    if (!Number.isSafeInteger(value)) {
      throw new RangeError(`${fn}: ${name} must be a safe integer, got ${String(value)}`);
    }
    return BigInt(value);
  }
  throw new TypeError(`${fn}: ${name} must be a number or bigint`);
}

function digitsOf(fn: string, currency: unknown): number {
  if (typeof currency !== 'string') throw new TypeError(`${fn}: currency must be a string`);
  const d = CURRENCIES.get(currency);
  if (d === undefined) throw new RangeError(`${fn}: unknown currency ${preview(currency)}`);
  return d;
}

/**
 * Number of minor-unit digits for an ISO 4217 currency code in the built-in table.
 *
 * @param currency Three uppercase ASCII letters, for example `'USD'`.
 * @returns 0, 2, 3 or 4.
 * @throws {TypeError} If `currency` is not a string.
 * @throws {RangeError} If the code is not in the table.
 */
export function minorUnitDigits(currency: string): number {
  return digitsOf('minorUnitDigits', currency);
}

function optString(fn: string, name: string, value: unknown, fallback: string): string {
  if (value === undefined) return fallback;
  if (typeof value !== 'string') throw new TypeError(`${fn}: ${name} must be a string`);
  return value;
}

/**
 * Format an integer amount of minor units as a decimal string.
 *
 * @param amount Integer minor units; a `number` must be a safe integer.
 * @param currency Currency code from the built-in table.
 * @param options Symbol and separator options.
 * @returns The formatted text, for example `'$1,234.56'`.
 * @throws {TypeError} If an argument or option has the wrong type.
 * @throws {RangeError} If the amount is an unsafe number, the currency is unknown, or an option is invalid.
 */
export function formatMoney(
  amount: Amount,
  currency: string,
  options?: FormatMoneyOptions,
): string {
  const fn = 'formatMoney';
  const value = toBig(fn, 'amount', amount);
  const d = digitsOf(fn, currency);
  if (options !== undefined && (options === null || typeof options !== 'object')) {
    throw new TypeError(`${fn}: options must be an object`);
  }
  const symbol = optString(fn, 'symbol', options?.symbol, '');
  const position: unknown = options?.symbolPosition;
  const group = optString(fn, 'group', options?.group, ',');
  const decimal = optString(fn, 'decimal', options?.decimal, '.');
  if (position !== undefined && typeof position !== 'string') {
    throw new TypeError(`${fn}: symbolPosition must be a string`);
  }
  if (position !== undefined && position !== 'prefix' && position !== 'suffix') {
    throw new RangeError(`${fn}: symbolPosition must be "prefix" or "suffix"`);
  }
  if (decimal === '') throw new RangeError(`${fn}: decimal must not be empty`);
  if (ASCII_DIGIT_RE.test(group) || ASCII_DIGIT_RE.test(decimal)) {
    throw new RangeError(`${fn}: group and decimal must not contain digits`);
  }
  if (group !== '' && group === decimal) {
    throw new RangeError(`${fn}: group and decimal must differ`);
  }

  const negative = value < 0n;
  let digits = (negative ? -value : value).toString();
  let minor = '';
  if (d > 0) {
    digits = digits.padStart(d + 1, '0');
    minor = digits.slice(digits.length - d);
    digits = digits.slice(0, digits.length - d);
  }
  if (group !== '' && digits.length > 3) {
    const parts: string[] = [];
    let end = digits.length;
    while (end > 3) {
      parts.push(digits.slice(end - 3, end));
      end -= 3;
    }
    parts.push(digits.slice(0, end));
    digits = parts.reverse().join(group);
  }
  const number = d > 0 ? digits + decimal + minor : digits;
  const sign = negative ? '-' : '';
  if (position === 'suffix') return sign + number + (symbol === '' ? '' : ` ${symbol}`);
  return sign + symbol + number;
}

/**
 * Parse plain decimal text into integer minor units. Never rounds.
 *
 * @param text Text matching `[+-]?[0-9]+(\.[0-9]+)?`, at most 1000 characters.
 * @param currency Currency code from the built-in table.
 * @returns Signed minor units as a `bigint`.
 * @throws {TypeError} If `text` or `currency` is not a string.
 * @throws {RangeError} If the currency is unknown, the text is too long, or it has too many fraction digits.
 * @throws {SyntaxError} If the text is malformed.
 */
export function parseMoney(text: string, currency: string): bigint {
  const fn = 'parseMoney';
  if (typeof text !== 'string') throw new TypeError(`${fn}: text must be a string`);
  const d = digitsOf(fn, currency);
  if (text.length > MAX_TEXT) {
    throw new RangeError(`${fn}: text is longer than ${MAX_TEXT} characters`);
  }
  if (!PARSE_RE.test(text)) throw new SyntaxError(`${fn}: malformed amount ${preview(text)}`);
  const first = text.charCodeAt(0);
  const negative = first === 45;
  const body = negative || first === 43 ? text.slice(1) : text;
  const dot = body.indexOf('.');
  const whole = dot === -1 ? body : body.slice(0, dot);
  const frac = dot === -1 ? '' : body.slice(dot + 1);
  if (frac.length > d) {
    throw new RangeError(`${fn}: ${currency} allows at most ${d} fraction digits`);
  }
  const value = BigInt(whole + frac.padEnd(d, '0'));
  return negative ? -value : value;
}

/**
 * Split an amount among parties by ratio so the parts always add up to the whole.
 * Uses the largest-remainder rule; ties go to the lowest index.
 *
 * @param amount Integer minor units; a `number` must be a safe integer.
 * @param ratios 1 to 1000 non-negative integers whose sum is greater than zero.
 * @returns One `bigint` part per ratio, summing exactly to `amount`.
 * @throws {TypeError} If `amount`, `ratios` or a ratio has the wrong type.
 * @throws {RangeError} If a number is unsafe, ratios are empty, too many, negative or all zero.
 */
export function allocate(amount: Amount, ratios: readonly Amount[]): bigint[] {
  const fn = 'allocate';
  const value = toBig(fn, 'amount', amount);
  if (!Array.isArray(ratios)) throw new TypeError(`${fn}: ratios must be an array`);
  const n = ratios.length;
  if (n === 0 || n > MAX_RATIOS) {
    throw new RangeError(`${fn}: ratios must have between 1 and ${MAX_RATIOS} entries`);
  }
  const rs: bigint[] = [];
  let total = 0n;
  for (let i = 0; i < n; i++) {
    const r = toBig(fn, `ratios[${i}]`, ratios[i]);
    if (r < 0n) throw new RangeError(`${fn}: ratios[${i}] must not be negative`);
    rs.push(r);
    total += r;
  }
  if (total === 0n) throw new RangeError(`${fn}: ratios must not all be zero`);

  const negative = value < 0n;
  const a = negative ? -value : value;
  const parts: bigint[] = [];
  const rems: bigint[] = [];
  let given = 0n;
  for (const r of rs) {
    const product = a * r;
    const q = product / total;
    parts.push(q);
    rems.push(product % total);
    given += q;
  }
  const left = Number(a - given);
  if (left > 0) {
    const order = rs.map((_, i) => i);
    order.sort((x, y) => {
      const rx = rems[x] as bigint;
      const ry = rems[y] as bigint;
      if (rx !== ry) return rx > ry ? -1 : 1;
      return x - y;
    });
    for (let k = 0; k < left; k++) {
      const i = order[k] as number;
      parts[i] = (parts[i] as bigint) + 1n;
    }
  }
  return negative ? parts.map((p) => -p) : parts;
}
