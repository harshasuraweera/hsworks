# @hsworks/pluralize

[![npm](https://img.shields.io/npm/v/@hsworks/pluralize.svg)](https://www.npmjs.com/package/@hsworks/pluralize)
[![CI](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml/badge.svg)](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml)
[![license](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

Pluralize and singularize English words, with irregulars.

Zero dependencies. ESM and CommonJS. Fully typed.

## Install

```sh
npm install @hsworks/pluralize
```

## Usage

```ts
import { plural, singular, isPlural, pluralize } from '@hsworks/pluralize';

plural('person'); // 'people'
plural('Person'); // 'People'
plural('blue whale'); // 'blue whales'
plural('apple', 1); // 'apple'
plural('apple', 2); // 'apples'
singular('people'); // 'person'
singular('Cities'); // 'City'
singular('sheep'); // 'sheep'
isPlural('apples'); // true
pluralize('apple', 1, true); // '1 apple'
pluralize('apple', 3, true); // '3 apples'
pluralize('apple', 0); // 'apples'
```

## API

### `plural(word: string, count?: number): string`

Return the plural of `word`. If `count` is `1` or `-1`, return the singular instead. Throws `TypeError` if `word` is not a string or `count` is not a safe integer.

### `singular(word: string): string`

Return the singular of `word`. Throws `TypeError` if `word` is not a string.

### `isPlural(word: string): boolean` and `isSingular(word: string): boolean`

Report whether `word` is plural or singular. Uncountable words give `true` for both; blank input gives `false` for both. Throw `TypeError` if `word` is not a string.

### `pluralize(word: string, count: number, inclusive = false): string`

Return the singular for a `count` of `1` or `-1` and the plural otherwise (including `0`). With `inclusive`, prefix the count: `pluralize('apple', 3, true)` is `'3 apples'`. Throws `TypeError` if `word` is not a string or `count` is not a safe integer.

### Behaviour

- Language difference: in JS `count` is omitted with `undefined` and `null` is rejected; in Python `None` means no count.
- Only the last whitespace-delimited word changes (whitespace is Unicode White_Space, identical in both languages); leading and trailing whitespace is kept.
- Casing follows the input word: `person` -> `people`, `Person` -> `People`, `PERSON` -> `PEOPLE`.
- Rules: `-es` after `s`, `x`, `z`, `ch`, `sh`; consonant + `y` -> `ies`; `-o` -> `-oes` for a short list (`hero`, `potato`, `tomato`, `echo`, `veto`, `torpedo`, `embargo`); otherwise `-s`.
- About 100 irregular pairs (`child`/`children`, `cactus`/`cacti`, `analysis`/`analyses`, `leaf`/`leaves`, `bus`/`buses`, `movie`/`movies` and more) and a list of uncountable words (`sheep`, `fish`, `series`, `species`, `information`, `equipment`, `rice`, `news` and more). Every table entry round-trips: `singular(plural(x)) === x`.
- `f`/`fe` -> `ves` applies only to listed words (`leaf`, `knife`, `wolf`, ...), so `roof` -> `roofs`.
- `plural` leaves a word unchanged when it already looks plural (for example `apples`). `singular` leaves a word unchanged when it already looks singular.
- Compounds follow the irregular tail: `-man` -> `-men` (`policeman`, `spokeswoman`), `-person` -> `-people`, `-child` -> `-children`, `-foot` -> `-feet` (so `bigfoot` -> `bigfeet`), `-tooth` -> `-teeth`, `-mouse` -> `-mice`, `-goose` -> `-geese`. Words that merely end this way take a plain `-s`: `human`, `german`, `roman`, `shaman`, `talisman`, `caiman`, `cayman`, `ottoman`, `walkman`, `desman`, `norman`, `dolman`, `pullman`, `mongoose`. Singular words ending in `-men` (`specimen`, `omen`, `abdomen`, ...) are left alone by `singular`.
- Words that need context are resolved to the most common reading (`bases` -> `basis`, `data` -> `datum`).
- Uncountable words are both plural and singular. Empty or blank input is neither, and is returned unchanged by `plural` and `singular`.


## Python

A Python version with the same behaviour is available: `pip install hsworks-pluralize` ([source](https://github.com/harshasuraweera/hsworks/tree/main/packages/py/pluralize)).

## License

MIT
