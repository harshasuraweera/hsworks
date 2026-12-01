# hsworks-password-score

[![PyPI](https://img.shields.io/pypi/v/hsworks-password-score.svg)](https://pypi.org/project/hsworks-password-score/)
[![Python](https://img.shields.io/pypi/pyversions/hsworks-password-score.svg)](https://pypi.org/project/hsworks-password-score/)
[![CI](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml/badge.svg)](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml)
[![license](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

Estimate password strength with actionable feedback.

Zero dependencies. Deterministic. Fully typed. Python 3.9+.

> **Note:** Results are a deterministic heuristic intended for client-side hints, not a security guarantee.

## Install

```sh
pip install hsworks-password-score
```

## Usage

```python
from hsworks.password_score import score_password

score_password("password")
# PasswordScore(
#     score=0,
#     bits=7,
#     warning="This is a very common password.",
#     suggestions=(
#         "Use at least 12 characters.",
#         "Mix uppercase, lowercase, digits and symbols.",
#         "Avoid common words and personal information.",
#     ),
# )

score_password("Tr0ub4dor&3").score                    # 4
score_password("john1985", user_inputs=["John"]).score  # 1
```

## API

### `score_password(password, *, user_inputs=()) -> PasswordScore`

Evaluates `password` by Unicode code points and returns a frozen `PasswordScore` dataclass with a strength score from `0` to `4`, an integer bit estimate, an optional warning, and actionable suggestions.

| Parameter | Type | Default | Description |
| --- | --- | --- | --- |
| `password` | `str` | required | Password string to evaluate (at most 1024 code points). |
| `user_inputs` | `Sequence[str]` | `()` | Personal or contextual terms (3–64 code points after ASCII lowercasing) to penalize at cost 5. |

`PasswordScore` fields:

| Field | Type | Description |
| --- | --- | --- |
| `score` | `int` | Strength bucket (`0`–`4`) from `bits`: `0` (`< 20`), `1` (`< 32`), `2` (`< 44`), `3` (`< 60`), `4` (`>= 60`). |
| `bits` | `int` | Non-negative integer estimate of guessability cost. |
| `warning` | `str` | Set when a single dictionary, repeat, or sequence token covers the entire password; otherwise `""`. |
| `suggestions` | `tuple[str, ...]` | Ordered improvement hints; always `()` when `score == 4`. |

### `COMMON_PASSWORDS: tuple[str, ...]`

100-entry tuple of common lowercase ASCII passwords used as the built-in dictionary.

Raises:

- `TypeError` if `password` is not a `str`, or `user_inputs` is not a sequence of strings.
- `ValueError` if `password` exceeds 1024 code points or `user_inputs` contains more than 100 items.

## JavaScript

A JavaScript/TypeScript version with identical behaviour is available: `npm install @hsworks/password-score` ([source](https://github.com/harshasuraweera/hsworks/tree/main/packages/js/password-score)).

## License

MIT
