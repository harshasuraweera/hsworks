# @hsworks/password-score

[![npm](https://img.shields.io/npm/v/@hsworks/password-score.svg)](https://www.npmjs.com/package/@hsworks/password-score)
[![CI](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml/badge.svg)](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml)
[![license](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

Estimate password strength with actionable feedback.

Zero dependencies. Deterministic. ESM and CommonJS. Fully typed.

> **Note:** Results are a deterministic heuristic intended for client-side hints, not a security guarantee.

## Install

```sh
npm install @hsworks/password-score
```

## Usage

```ts
import { scorePassword } from '@hsworks/password-score';

scorePassword('password');
// {
//   score: 0,
//   bits: 7,
//   warning: 'This is a very common password.',
//   suggestions: [
//     'Use at least 12 characters.',
//     'Mix uppercase, lowercase, digits and symbols.',
//     'Avoid common words and personal information.',
//   ],
// }

scorePassword('Tr0ub4dor&3').score;                         // 4
scorePassword('john1985', { userInputs: ['John'] }).score;  // 1
```

## API

### `scorePassword(password: string, options?: ScoreOptions): PasswordScore`

Evaluates `password` by Unicode code points and returns a strength score from `0` to `4`, an integer bit estimate, an optional warning, and actionable suggestions.

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `userInputs` | `readonly string[]` | `[]` | Personal or contextual terms (3–64 code points after ASCII lowercasing) to penalize at cost 5. |

Returns a `PasswordScore` object:

| Field | Type | Description |
| --- | --- | --- |
| `score` | `0 \| 1 \| 2 \| 3 \| 4` | Strength bucket from `bits`: `0` (`< 20`), `1` (`< 32`), `2` (`< 44`), `3` (`< 60`), `4` (`>= 60`). |
| `bits` | `number` | Non-negative integer estimate of guessability cost. |
| `warning` | `string` | Set when a single dictionary, repeat, or sequence token covers the entire password; otherwise `""`. |
| `suggestions` | `string[]` | Ordered improvement hints; always `[]` when `score === 4`. |

### `COMMON_PASSWORDS: readonly string[]`

Frozen 100-entry list of common lowercase ASCII passwords used as the built-in dictionary.

Errors:

- `TypeError` if `password` is not a string, `options` is not a plain object, or `options.userInputs` is not an array of strings.
- `RangeError` if `password` exceeds 1024 code points or `options.userInputs` has more than 100 entries.

## Python

A Python version with identical behaviour is available: `pip install hsworks-password-score` ([source](https://github.com/harshasuraweera/hsworks/tree/main/packages/py/password-score)).

## License

MIT
