# @hsworks/smart-truncate

[![npm](https://img.shields.io/npm/v/@hsworks/smart-truncate.svg)](https://www.npmjs.com/package/@hsworks/smart-truncate)
[![CI](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml/badge.svg)](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml)
[![license](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

Truncate text at word boundaries with a configurable ellipsis.

Zero dependencies. ESM and CommonJS. Fully typed.

## Install

```sh
npm install @hsworks/smart-truncate
```

## Usage

```ts
import { truncate } from '@hsworks/smart-truncate';

truncate('The quick brown fox jumps', 15);                              // 'The quick…'
truncate('The quick brown fox', 12, { ellipsis: '...' });                // 'The quick...'
truncate('The quick brown fox', 9, { position: 'start' });               // '…fox'
truncate('The quick brown fox jumps over', 20, { position: 'middle' });  // 'The quick…over'
truncate('The quick brown', 12, { wordBoundary: false });                // 'The quick b…'
```

## API

### `truncate(text: string, maxLength: number, options?: TruncateOptions): string`

Shortens `text` to at most `maxLength` code points, ellipsis included.

Length is counted in Unicode code points, and the ellipsis counts towards the limit, so the result never exceeds the maximum. Surrogate pairs are never split. Text that already fits is returned unchanged.

With word boundaries enabled, the cut falls on the last whitespace that fits. Trailing whitespace and punctuation (`, . ; : ! ? - – — … / ( ) [ ] { } " ' « » “ ” ‘ ’` and CJK equivalents) are dropped before the ellipsis. If no boundary fits, the text is hard-cut. For `middle`, the head gets the extra code point when the budget is odd, and each side is cut at its own word boundary. If the ellipsis is longer than the maximum, the ellipsis truncated to the maximum is returned.

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `ellipsis` | `string` | `'…'` | Marker inserted where text was removed. May be empty. |
| `position` | `'end' | 'start' | 'middle'` | `'end'` | Which part of the text is removed. |
| `wordBoundary` | `boolean` | `true` | Cut at whitespace instead of mid-word when possible. |

Errors:

- `TypeError` if `text` or `ellipsis` is not a string.
- `RangeError` if `maxLength` is not a non-negative integer or `position` is not one of the allowed values.

## Python

A Python version with the same behaviour is available: `pip install hsworks-smart-truncate` ([source](https://github.com/harshasuraweera/hsworks/tree/main/packages/py/smart-truncate)).

## License

MIT
