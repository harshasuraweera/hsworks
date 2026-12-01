# @hsworks/id-gen

[![npm](https://img.shields.io/npm/v/@hsworks/id-gen.svg)](https://www.npmjs.com/package/@hsworks/id-gen)
[![CI](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml/badge.svg)](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml)
[![license](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

Generate UUID v4/v7, ULID and nanoid-style IDs.

Zero dependencies. ESM and CommonJS. Fully typed. CSPRNG by default (`crypto.getRandomValues`).

## Install

```sh
npm install @hsworks/id-gen
```

## Usage

```ts
import { uuidV4, uuidV7, ulid, nanoid, uuidV7Generator, ulidGenerator } from '@hsworks/id-gen';

const fixed10 = () => new Uint8Array([0x0c, 0xc3, 0x18, 0xc4, 0xdc, 0x0c, 0x0c, 0x07, 0x39, 0x8f]);
const zeros10 = () => new Uint8Array(10);
const r6 = () => new Uint8Array([0, 1, 2, 3, 4, 5]);

uuidV4();                                                // '3b241101-e2bb-4255-8caf-4136c566a962' (random)
uuidV7({ now: () => 1645557742000, random: fixed10 });   // '017f22e2-79b0-7cc3-98c4-dc0c0c07398f'
ulid({ now: () => 0, random: zeros10 });                 // '00000000000000000000000000'
nanoid();                                                // 21 URL-safe characters
nanoid(5, { alphabet: 'abcd', random: r6 });             // 'abcda'

const nextV7 = uuidV7Generator();                        // monotonic: nextV7() < nextV7()
const nextUlid = ulidGenerator();                        // monotonic: nextUlid() < nextUlid()
```

## API

### Types & Constants

- `type RandomBytes = (length: number) => Uint8Array` — returns exactly `length` bytes.
- `interface IdOptions { now?: () => number; random?: RandomBytes; }` — `now` returns integer milliseconds in `[0, 2**48 - 1]` (defaults to `Date.now`). `random` defaults to chunked `crypto.getRandomValues`.
- `interface NanoidOptions { alphabet?: string; random?: RandomBytes; }`
- `DEFAULT_ALPHABET: string` — `'useandom-26T198340PX75pxJACKVERYMINDBUSHWOLF_GQZbfghjklqvwyzrict'` (64 characters).

### `uuidV4(options?: { random?: RandomBytes }): string`

Generates a random UUID v4 in lowercase `8-4-4-4-12` hex form (`random(16)` with version `4` and RFC variant `10xx`).

### `uuidV7(options?: IdOptions): string`

Generates an RFC 9562 section 5.7 UUID v7 in lowercase `8-4-4-4-12` hex form (48-bit big-endian millisecond timestamp + 74 random bits with version `7` and RFC variant `10xx`).

### `uuidV7Generator(options?: IdOptions): () => string`

Returns a stateful monotonic UUID v7 generator. If `now()` repeats or moves backwards, the 74-bit random field is incremented; on 74-bit overflow, the timestamp advances by 1 ms and fresh random bytes are drawn.

### `ulid(options?: IdOptions): string`

Generates a 26-character uppercase Crockford base32 ULID (10-character 48-bit timestamp + 16-character 80-bit randomness).

### `ulidGenerator(options?: IdOptions): () => string`

Returns a stateful monotonic ULID generator. If `now()` repeats or moves backwards, the 80-bit random field is incremented; on 80-bit overflow, throws `RangeError('ulid: randomness overflow')`.

### `nanoid(size = 21, options?: NanoidOptions): string`

Generates a random string of `size` characters (`1` to `65536`) using rejection sampling over `alphabet` (`2` to `95` distinct printable ASCII characters `0x20`–`0x7E`).

### Errors

- `TypeError`: `size` not an integer, `options` not an object, `now`/`random` not functions, `alphabet` not a string, `now()` not an integer, or `random()` returns wrong type or length.
- `RangeError`: `size` outside `[1, 65536]`, invalid `alphabet`, `now()` outside `[0, 2**48 - 1]`, timestamp overflow in `uuidV7Generator`, or randomness overflow in `ulidGenerator`.

## Runtime support

The default random source is `globalThis.crypto.getRandomValues`. On Node 18 without the global, `node:crypto` is used instead (ESM resolves it asynchronously at load, so call an ID function after the module has finished loading, or pass your own `random`). If no CSPRNG exists, the call throws `Error('id-gen: crypto.getRandomValues is not available')`.

## Python

A Python version with the same behaviour is available: `pip install hsworks-id-gen` ([source](https://github.com/harshasuraweera/hsworks/tree/main/packages/py/id-gen)).

Language differences: JS `now()` returns `number` and `random` returns `Uint8Array`; Python `now()` returns `int` and `random` returns `bytes`, and range/overflow errors raise `ValueError` instead of `RangeError`.

## License

MIT
