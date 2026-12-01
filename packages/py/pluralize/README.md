# hsworks-pluralize

[![PyPI](https://img.shields.io/pypi/v/hsworks-pluralize.svg)](https://pypi.org/project/hsworks-pluralize/)
[![Python](https://img.shields.io/pypi/pyversions/hsworks-pluralize.svg)](https://pypi.org/project/hsworks-pluralize/)
[![CI](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml/badge.svg)](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml)
[![license](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

Pluralize and singularize English words, with irregulars.

Zero dependencies. Fully typed. Python 3.9+.

## Install

```sh
pip install hsworks-pluralize
```

## Usage

```python
from hsworks.pluralize import is_plural, plural, pluralize, singular

plural("person")  # 'people'
plural("Person")  # 'People'
plural("blue whale")  # 'blue whales'
plural("apple", 1)  # 'apple'
plural("apple", 2)  # 'apples'
singular("people")  # 'person'
singular("Cities")  # 'City'
singular("sheep")  # 'sheep'
is_plural("apples")  # True
pluralize("apple", 1, inclusive=True)  # '1 apple'
pluralize("apple", 3, inclusive=True)  # '3 apples'
pluralize("apple", 0)  # 'apples'
```

## API

### `plural(word: str, count: int | None = None) -> str`

Return the plural of `word`. If `count` is `1` or `-1`, return the singular instead. Raises `TypeError` if `word` is not a string or `count` is not a safe integer: `bool` and integers with an absolute value above 2**53 - 1 are rejected. `None` means no count.

### `singular(word: str) -> str`

Return the singular of `word`. Raises `TypeError` if `word` is not a string.

### `is_plural(word: str) -> bool` and `is_singular(word: str) -> bool`

Report whether `word` is plural or singular. Uncountable words give `True` for both; blank input gives `False` for both. Raise `TypeError` if `word` is not a string.

### `pluralize(word: str, count: int, *, inclusive: bool = False) -> str`

Return the singular for a `count` of `1` or `-1` and the plural otherwise (including `0`). With `inclusive=True`, prefix the count: `pluralize("apple", 3, inclusive=True)` is `'3 apples'`. Raises `TypeError` if `word` is not a string or `count` is not a safe integer (same rules as `plural`).

### Behaviour

- Language difference: in JS `count` is omitted with `undefined` and `null` is rejected; in Python `None` means no count. Python limits `count` to the JS safe-integer range for parity.
- Only the last whitespace-delimited word changes (whitespace is Unicode White_Space, identical in both languages); leading and trailing whitespace is kept.
- Casing follows the input word: `person` -> `people`, `Person` -> `People`, `PERSON` -> `PEOPLE`.
- Rules: `-es` after `s`, `x`, `z`, `ch`, `sh`; consonant + `y` -> `ies`; `-o` -> `-oes` for a short list (`hero`, `potato`, `tomato`, `echo`, `veto`, `torpedo`, `embargo`); otherwise `-s`.
- About 100 irregular pairs (`child`/`children`, `cactus`/`cacti`, `analysis`/`analyses`, `leaf`/`leaves`, `bus`/`buses`, `movie`/`movies` and more) and a list of uncountable words (`sheep`, `fish`, `series`, `species`, `information`, `equipment`, `rice`, `news` and more). Every table entry round-trips: `singular(plural(x)) == x`.
- `f`/`fe` -> `ves` applies only to listed words (`leaf`, `knife`, `wolf`, ...), so `roof` -> `roofs`.
- `plural` leaves a word unchanged when it already looks plural (for example `apples`). `singular` leaves a word unchanged when it already looks singular.
- Compounds follow the irregular tail: `-man` -> `-men` (`policeman`, `spokeswoman`), `-person` -> `-people`, `-child` -> `-children`, `-foot` -> `-feet` (so `bigfoot` -> `bigfeet`), `-tooth` -> `-teeth`, `-mouse` -> `-mice`, `-goose` -> `-geese`. Words that merely end this way take a plain `-s`: `human`, `german`, `roman`, `shaman`, `talisman`, `caiman`, `cayman`, `ottoman`, `walkman`, `desman`, `norman`, `dolman`, `pullman`, `mongoose`. Singular words ending in `-men` (`specimen`, `omen`, `abdomen`, ...) are left alone by `singular`.
- Words that need context are resolved to the most common reading (`bases` -> `basis`, `data` -> `datum`).
- Uncountable words are both plural and singular. Empty or blank input is neither, and is returned unchanged by `plural` and `singular`.


## JavaScript

A JavaScript/TypeScript version with the same behaviour is available: `npm install @hsworks/pluralize` ([source](https://github.com/harshasuraweera/hsworks/tree/main/packages/js/pluralize)).

## License

MIT
