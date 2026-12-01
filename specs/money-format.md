# money-format

Status: specified, not built. npm `@hsworks/money-format`, PyPI `hsworks-money-format`, import `hsworks.money_format`.

## Purpose

Format, parse and split money held as integer minor units (cents, pence, yen) with no floating-point arithmetic anywhere. Currency precision comes from a fixed ISO 4217 table, and splitting an amount among parties uses a defined largest-remainder rule so the parts always add up to the whole. It is a small alternative to `dinero.js` and `currency.js` (JS) and `py-moneyed`/`babel.numbers` (Python), with no locale database and identical results in both languages.

## Draft README

```sh
npm install @hsworks/money-format
pip install hsworks-money-format
```

```ts
import { formatMoney, parseMoney, allocate, minorUnitDigits } from '@hsworks/money-format';
formatMoney(123456, 'USD', { symbol: '$' });   // '$1,234.56'
formatMoney(1234567, 'JPY');                   // '1,234,567'
formatMoney(123456, 'EUR', { symbol: '€', symbolPosition: 'suffix', group: '.', decimal: ',' }); // '1.234,56 €'
parseMoney('-12.5', 'USD');                    // -1250n
allocate(100, [1, 1, 1]);                      // [34n, 33n, 33n]
minorUnitDigits('BHD');                        // 3
```

```python
from hsworks.money_format import format_money, parse_money, allocate
format_money(123456, "USD", symbol="$")   # '$1,234.56'
allocate(100, [1, 1, 1])                  # [34, 33, 33]
```

## API

### JavaScript

```ts
export type Amount = number | bigint;   // a number must be a safe integer
export interface FormatMoneyOptions { symbol?: string /* '' */; symbolPosition?: 'prefix' | 'suffix' /* 'prefix' */; group?: string /* ',' ('' disables) */; decimal?: string /* '.' */; }
export function minorUnitDigits(currency: string): number;
export function formatMoney(amount: Amount, currency: string, options?: FormatMoneyOptions): string;
export function parseMoney(text: string, currency: string): bigint;
export function allocate(amount: Amount, ratios: readonly Amount[]): bigint[];
```

All arithmetic results are `bigint`; numbers are accepted only as input.

### Python

```python
def minor_unit_digits(currency: str) -> int: ...
def format_money(amount: int, currency: str, *, symbol: str = "", symbol_position: str = "prefix", group: str = ",", decimal: str = ".") -> str: ...
def parse_money(text: str, currency: str) -> int: ...
def allocate(amount: int, ratios: Sequence[int]) -> list[int]: ...
```

Python accepts `int` only (not `bool`, not `float`).

## Behaviour

1. Currency codes are exactly three uppercase ASCII letters from this table (code and minor-unit digits). 0 digits: `CLP ISK JPY KRW PYG UGX VND`. 2 digits: `AED AUD BRL CAD CHF CNY CZK DKK EUR GBP HKD HUF IDR ILS INR LKR MXN MYR NOK NZD PHP PLN RUB SAR SEK SGD THB TRY USD ZAR`. 3 digits: `BHD JOD KWD OMR TND`. 4 digits: `CLF`. Any other string, including lowercase, is a `RangeError`/`ValueError`. The table is closed; there is no registration function.
2. `formatMoney`: let `d = minorUnitDigits(currency)`, `a = abs(amount)`, `major = a div 10^d`, `minor = a mod 10^d` zero-padded to `d` digits. The integer part is `major` in decimal with `group` inserted between every three digits counted from the right (when `group` is not empty). If `d > 0`, append `decimal` and the minor digits. No rounding exists because the input is already minor units.
3. Symbol and sign: with `symbolPosition: 'prefix'` the text is `sign + symbol + number`; with `'suffix'` it is `sign + number + " " + symbol` (one ASCII space, only when `symbol` is not empty). The sign is `-` when `amount < 0` and nothing otherwise; zero never has a sign.
4. `group` and `decimal` are strings; `decimal` must not be empty; if `group` is not empty it must differ from `decimal`. Neither may contain an ASCII digit. They may be multi-character.
5. `parseMoney`: text must match `[+-]?[0-9]+(\.[0-9]+)?` entirely (ASCII digits; Python `fullmatch`). The number of fraction digits must be at most `d`; fewer is padded with zeros (`"12.3"` USD is 1230). More is an error (never rounded). `JPY` accepts `"12"` but not `"12.0"`. The result is the signed minor-unit integer; `"-0.00"` gives `0`. No grouping, symbols or whitespace are accepted. Input over 1000 characters is a `RangeError`/`ValueError`.
6. `allocate(amount, ratios)`: `ratios` has 1 to 1000 entries, each a non-negative integer (safe integer if a JS number), and their sum `R` is greater than zero. Let `a = abs(amount)` and for each `i`: `q_i = (a * r_i) div R` and `rem_i = (a * r_i) mod R` (exact integer arithmetic; JS `BigInt`). `left = a - sum(q_i)`, which is always between 0 and `n - 1`. Give one extra minor unit to the `left` entries with the largest `rem_i`, ties broken by the lowest index. Entries with ratio 0 never receive anything. If `amount` is negative every part is negated afterwards. The parts sum exactly to `amount`.
7. Splitting equally into `n` parts is `allocate(amount, [1] * n)`; no separate function.
8. Everything is linear in the digit count except `allocate`, which is O(n log n) for sorting `n` entries (sort by `rem` descending then index ascending; the sort must be deterministic).
9. Amounts are unbounded in size; JS uses `bigint` internally, Python `int`. `-0` does not exist.
10. Error messages start with the function name, for example `formatMoney: unknown currency "XYZ"`.

## Errors

| Condition | JS | Python |
| --- | --- | --- |
| `amount`/ratio not a number or bigint (Python: not an `int`, including `bool` and `float`), `currency`/`text`/option of the wrong type, `ratios` not an array | `TypeError` | `TypeError` |
| JS number that is not a safe integer (`1.5`, `NaN`, `Infinity`, `2**53`) | `RangeError` | (not reachable) |
| unknown currency, ratios empty/over 1000/negative/all zero, bad `symbolPosition`, bad `group`/`decimal`, too many fraction digits, text too long | `RangeError` | `ValueError` |
| malformed `parseMoney` text | `SyntaxError` | `ValueError` |

## Edge cases

Zero and negative amounts, including `-1` for JPY and `-5` for USD (`-0.05`). Amounts beyond 2^53 as `bigint`. Zero-digit, three-digit and four-digit currencies. Empty `group`. Multi-character separators. Ratios with zeros at the start, middle and end. A single ratio. `allocate(0, ...)`. Amounts smaller than the number of parts. Equal remainders (tie-break). 1000 ratios. `"12."`, `".5"`, `"1,000"`, `" 1"`, full-width digits, lowercase currency.

## Test vectors

`formatMoney` (default options unless noted):

| Amount, currency, options | Output |
| --- | --- |
| `123456`, USD, symbol `$` | `$1,234.56` |
| `-123456`, USD, symbol `$` | `-$1,234.56` |
| `-5`, USD | `-0.05` |
| `0`, USD | `0.00` |
| `100000`, USD | `1,000.00` |
| `999`, USD | `9.99` |
| `1234567`, JPY | `1,234,567` |
| `-1`, JPY | `-1` |
| `1234`, BHD | `1.234` |
| `5`, CLF | `0.0005` |
| `100`, USD, group `""` | `1.00` |
| `12`, USD, decimal `,` | `0,12` |
| `123456`, EUR, symbol `€`, suffix, group `.`, decimal `,` | `1.234,56 €` |
| `1234567890123456789012n`, USD | `12,345,678,901,234,567,890.12` |
| `100`, `usd` or `XYZ` | `RangeError` / `ValueError` |

`parseMoney`: `("12.34", USD)` gives `1234`; `("12", USD)` gives `1200`; `("12.3", USD)` gives `1230`; `("-0.05", USD)` gives `-5`; `("+5", USD)` gives `500`; `("-0.00", USD)` gives `0`; `("12", JPY)` gives `12`; `("1.234", BHD)` gives `1234`. Errors: `("12.345", USD)`, `("12.0", JPY)`, `("1,234.00", USD)`, `("12.", USD)`, `(".5", USD)`, `(" 1", USD)`, `("", USD)`.

`allocate`:

| Amount, ratios | Result |
| --- | --- |
| `100`, `[1,1,1]` | `[34,33,33]` |
| `5`, `[1,1]` | `[3,2]` |
| `5`, `[1,2]` | `[2,3]` |
| `100`, `[70,30]` | `[70,30]` |
| `101`, `[70,30]` | `[71,30]` |
| `1`, `[1,1,1]` | `[1,0,0]` |
| `-100`, `[1,1,1]` | `[-34,-33,-33]` |
| `0`, `[1,2]` | `[0,0]` |
| `10`, `[0,1]` | `[0,10]` |
| `10`, `[]` or `[0,0]` or `[-1,2]` | `RangeError` / `ValueError` |

## Language differences

JS returns `bigint` where Python returns `int`; tests compare `34n` with `34`. A JS `number` such as `2.0` is accepted as the integer 2 and `1.5` is a `RangeError`, whereas Python rejects every `float` with `TypeError`; the types cannot be told apart in JS.

## Out of scope

Currency conversion and exchange rates, locale-aware formatting and symbols, `Intl` or `babel` usage, rounding of fractional amounts, percentage or tax calculation, a Money value class with operators, currencies outside the table, parsing of symbols and grouped input, cash-rounding rules (for example CHF 0.05), non-ISO or historical codes.
