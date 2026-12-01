# @hsworks/money-format

[![npm](https://img.shields.io/npm/v/@hsworks/money-format.svg)](https://www.npmjs.com/package/@hsworks/money-format)
[![CI](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml/badge.svg)](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml)
[![license](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

Format, parse and split money held as integer minor units, with exact integer arithmetic and no locale database.

Zero dependencies. ESM and CommonJS. Fully typed.

## Install

```sh
npm install @hsworks/money-format
```

## Usage

```ts
import { formatMoney, parseMoney, allocate, minorUnitDigits } from '@hsworks/money-format';

formatMoney(123456, 'USD', { symbol: '$' }); // '$1,234.56'
formatMoney(1234567, 'JPY'); // '1,234,567'
formatMoney(123456, 'EUR', { symbol: '€', symbolPosition: 'suffix', group: '.', decimal: ',' }); // '1.234,56 €'
parseMoney('-12.5', 'USD'); // -1250n
allocate(100, [1, 1, 1]); // [34n, 33n, 33n]
minorUnitDigits('BHD'); // 3
```

## API

All amounts are integer minor units (cents, pence, yen). A `number` amount must be a safe integer; a `bigint` may be any size. Results are `bigint` or string. Currency codes are three uppercase letters from a closed ISO 4217 table:

- 0 digits: `CLP ISK JPY KRW PYG UGX VND`
- 2 digits: `AED AUD BRL CAD CHF CNY CZK DKK EUR GBP HKD HUF IDR ILS INR LKR MXN MYR NOK NZD PHP PLN RUB SAR SEK SGD THB TRY USD ZAR`
- 3 digits: `BHD JOD KWD OMR TND`
- 4 digits: `CLF`

Error messages start with the function name, for example `formatMoney: unknown currency "XYZ"`.

### `minorUnitDigits(currency: string): number`

Returns the number of minor-unit digits (0, 2, 3 or 4). Throws `TypeError` if `currency` is not a string and `RangeError` if the code is not in the table.

### `formatMoney(amount: Amount, currency: string, options?: FormatMoneyOptions): string`

Formats minor units as decimal text. No rounding occurs because the input is already in minor units.

- `symbol` (default `''`): currency symbol.
- `symbolPosition` (default `'prefix'`): `'prefix'` gives `-$1.00`; `'suffix'` gives `1.00 $` (one space, only when a symbol is set).
- `group` (default `','`): thousands separator, inserted every three digits. `''` disables grouping.
- `decimal` (default `'.'`): decimal separator. Not used for zero-digit currencies.

`group` and `decimal` may be multi-character and must not contain ASCII digits. `decimal` must not be empty, and a non-empty `group` must differ from `decimal`. Zero never has a sign.

Throws `TypeError` for a wrong argument or option type, and `RangeError` for an unsafe number, unknown currency, bad `symbolPosition`, or invalid `group`/`decimal`.

### `parseMoney(text: string, currency: string): bigint`

Parses plain decimal text matching `[+-]?[0-9]+(\.[0-9]+)?` into signed minor units. Fewer fraction digits than the currency allows are padded (`'12.3'` USD is `1230n`); more are an error and are never rounded. `'-0.00'` gives `0n`. Grouping, symbols, whitespace and non-ASCII digits are rejected.

Throws `TypeError` for non-string arguments, `RangeError` for an unknown currency, text over 1000 characters, or too many fraction digits, and `SyntaxError` for malformed text.

### `allocate(amount: Amount, ratios: readonly Amount[]): bigint[]`

Splits `amount` by `ratios` (1 to 1000 non-negative integers with a positive sum) using the largest-remainder rule: each part is `floor(|amount| * ratio / sum)`, and the leftover units go one each to the entries with the largest remainders, ties to the lowest index. Zero ratios never receive anything. A negative amount negates every part. The parts always sum exactly to `amount`. To split equally into `n` parts use `allocate(amount, new Array(n).fill(1))`.

Throws `TypeError` if `ratios` is not an array or a value has the wrong type, and `RangeError` for an unsafe number, empty or oversize ratios, a negative ratio, or an all-zero sum.

## Differences from the Python version

JavaScript returns `bigint` where Python returns `int`, and accepts a `number` only if it is a safe integer (`2.0` is the integer 2, `1.5` is a `RangeError`). Python rejects every `float` and `bool` with `TypeError`. Output text is identical.

## Scope

No currency conversion, locale data, rounding, tax or percentage helpers, Money value class, or parsing of symbols and grouped input.

## Python

A Python version with the same behaviour is available: `pip install hsworks-money-format` ([source](https://github.com/harshasuraweera/hsworks/tree/main/packages/py/money-format)).

## License

MIT
