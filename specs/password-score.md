# password-score

Status: specified, not built. npm `@hsworks/password-score`, PyPI `hsworks-password-score`, import `hsworks.password_score`.

## Purpose

Estimate password strength as a 0-4 score with a bit estimate and actionable feedback, using a small deterministic algorithm that needs no dictionaries beyond a 100-word built-in list. It is deliberately simpler (and cruder) than `zxcvbn` (npm/PyPI), which ships megabytes of data; use it for client-side hints, not for security decisions. Results are integers and identical in both languages.

## Draft README

Estimate password strength with actionable feedback. Zero dependencies, deterministic.

```sh
npm install @hsworks/password-score
pip install hsworks-password-score
```

```ts
import { scorePassword } from '@hsworks/password-score';

scorePassword('password');
// { score: 0, bits: 7, warning: 'This is a very common password.',
//   suggestions: ['Use at least 12 characters.', 'Mix uppercase, lowercase, digits and symbols.', 'Avoid common words and personal information.'] }
scorePassword('Tr0ub4dor&3').score;          // 4
scorePassword('john1985', { userInputs: ['John'] }).score;   // 1
```

Python: `score_password(password, *, user_inputs=())` returns a frozen dataclass `PasswordScore` with the same fields.

## API

### JavaScript

```ts
export interface PasswordScore { score: 0 | 1 | 2 | 3 | 4; bits: number; warning: string; suggestions: string[]; }
export interface ScoreOptions { userInputs?: string[]; }
export function scorePassword(password: string, options?: ScoreOptions): PasswordScore;
export const COMMON_PASSWORDS: readonly string[];   // the 100-entry list below
```

### Python

```python
@dataclass(frozen=True)
class PasswordScore:
    score: int; bits: int; warning: str; suggestions: tuple[str, ...]
def score_password(password: str, *, user_inputs: Sequence[str] = ()) -> PasswordScore: ...
COMMON_PASSWORDS: tuple[str, ...]
```

`suggestions` is an array in JS and a tuple in Python. `bits` is a non-negative integer.

## Behaviour

Operate on arrays of code points (JS: `Array.from(password)`), never UTF-16 units.
1. `lc` is the password with ASCII `A-Z` lowercased (no other characters changed). `m` is `lc` with each code point mapped by: `@`->`a`, `4`->`a`, `3`->`e`, `1`->`i`, `!`->`i`, `0`->`o`, `$`->`s`, `5`->`s`, `7`->`t`; other code points unchanged. `m` has the same length as `lc`.
2. Character classes of each code point: lower (`a-z`, 26), upper (`A-Z`, 26), digit (`0-9`, 10), symbol (other printable ASCII 0x20-0x7E, 33), other (everything else, 100). `pool` is the sum of sizes of the classes present. `bpc = bitLength(pool - 1)`, where `bitLength(n)` is the number of binary digits of `n` (`bitLength(0) = 0`, `bitLength(25) = 5`). The empty password has `bpc = 0`.
3. Dictionary entries: every `COMMON_PASSWORDS` word of length 4 or more with cost 7, and every `userInputs` entry (ASCII-lowercased as in rule 1) of length 3 to 64 code points with cost 5. Other entries are ignored.
4. Tokenize left to right from index `i`. Candidates at `i`:
   - dictionary: the longest entry `w` where `lc[i..i+len)` equals `w` or `m[i..i+len)` equals `w`; among equal lengths the lower cost wins. Priority 3.
   - sequence: a maximal run starting at `i` of length `s >= 3` in `lc` where every code point is in `a-z` (or every one is in `0-9`) and each step is +1 or each step is -1 in code point value. Cost `bpc + bitLength(s) + 1`. Priority 2.
   - repeat: a maximal run of the same `lc` code point of length `r >= 3`. Cost `bpc + bitLength(r)`. Priority 1.
   - otherwise a single code point, length 1, cost `bpc`, priority 0.
   Choose the candidate with the greatest length; ties go to the higher priority. Add its cost to `bits`, advance by its length.
5. `score` is 0 if `bits < 20`, 1 if `< 32`, 2 if `< 44`, 3 if `< 60`, else 4.
6. `warning` is the first that applies, else the empty string, and only when a single token covers the whole password: dictionary token from the common list `This is a very common password.`; user-input token `This password is based on personal information.`; repeat token `Repeated characters are easy to guess.`; sequence token `Sequences like abc or 6543 are easy to guess.`
7. `suggestions` is empty when `score` is 4. Otherwise, in this order, add each that applies: `Use at least 12 characters.` (fewer than 12 code points); `Mix uppercase, lowercase, digits and symbols.` (fewer than 3 of the groups lower, upper, digit, and symbol-or-other are present); `Avoid repeated characters.` (a repeat token); `Avoid sequences like abc or 123.` (a sequence token); `Avoid common words and personal information.` (any dictionary token).
8. `COMMON_PASSWORDS` has exactly 100 distinct entries, hand-picked from widely published top-password lists (NCSC, SecLists), all lowercase ASCII, in this order: password 123456 12345678 123456789 1234567890 1234567 12345 1234 111111 000000 123123 654321 666666 121212 112233 123321 7777777 987654321 qwerty qwerty123 qwertyuiop asdfgh asdfghjkl zxcvbnm 1qaz2wsx qazwsx abc123 abcd1234 password1 password123 passw0rd admin admin123 administrator root toor welcome welcome1 login letmein master monkey dragon football baseball soccer hockey shadow sunshine princess iloveyou trustno1 superman batman michael jordan charlie ashley jennifer hello freedom whatever starwars access secret changeme default test guest mustang computer internet cheese summer winter flower hunter ranger killer pepper cookie coffee banana orange purple silver golden tigger buster thomas robert daniel joshua matthew andrew hannah jessica letmein1 qwertyui 1q2w3e4r.
9. Complexity is bounded: password length is limited to 1024 code points, `userInputs` to 100 entries, so work is at most about `1024 * (100 + 100) * 64` comparisons.

## Errors

| Condition | JS | Python |
| --- | --- | --- |
| `password` not a string; `userInputs` not an array of strings; `options` not an object | `TypeError` | `TypeError` |
| password longer than 1024 code points, or more than 100 user inputs | `RangeError` | `ValueError` |

## Edge cases

Empty password (score 0, bits 0, suggestions: length and mix), whitespace-only, emoji (counts as one `other` code point, an astral character must count once in JS), 1024 code points exactly and 1025, `userInputs` with an empty string or a 2-character string (ignored), user input longer than 64 (ignored), uppercase user input, a password that is exactly one user input, 100k-character input (`RangeError` quickly), lone surrogates (counted as one `other` code point), `COMMON_PASSWORDS` not mutable by callers (copy or freeze).

## Test vectors

| Password (user inputs) | score | bits | warning | suggestions |
| --- | --- | --- | --- | --- |
| `` (empty) | 0 | 0 | `` | length, mix |
| `password` | 0 | 7 | very common | length, mix, common |
| `P@ssw0rd!` | 0 | 14 | `` | length, common |
| `aaaaaa` | 0 | 8 | repeated | length, mix, repeated |
| `abcdef` | 0 | 9 | sequences | length, mix, sequences |
| `12345` | 0 | 7 | very common | length, mix, common |
| `john` (`John`) | 0 | 5 | personal information | length, mix, common |
| `john1985` (`John`) | 1 | 29 | `` | length, mix, common |
| `Zebra` | 1 | 30 | `` | length, mix |
| `qwerty123456` | 0 | 16 | `` | mix, sequences, common |
| `Tr0ub4dor&3` | 4 | 77 | `` | none |
| `X7#kLm9$Qp2z` | 4 | 73 | `` | none |
| `Zx9!Zx9!Zx9!` | 4 | 84 | `` | none |
| `correcthorsebatterystaple` | 4 | 125 | `` | none |
| `héllo wörld ünï` | 4 | 120 | `` | none |

These values were produced by an independent reference implementation of the rules above and must be reproduced exactly. In the `suggestions` column, `length`, `mix`, `repeated`, `sequences` and `common` stand for the five suggestion strings in rule 7 and must appear in rule 7 order. The `qwerty123456` row is `qwerty123` (dictionary, 7) plus `456` (sequence: `bpc` 6, `bitLength(3)` 2, plus 1 = 9).

## Language differences

None in results. Both implementations must use the explicit ASCII-only lowercase of rule 1 (not `str.lower()` or `toLowerCase()`) and code point arrays.

## Out of scope

Keyboard-walk, date and word-segmentation detection, large dictionaries, crack-time estimates, breach lookups (k-anonymity or otherwise), localized messages, passphrase detection, entropy claims. The score is a heuristic and must not be documented as a security guarantee.
