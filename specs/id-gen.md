# id-gen

Status: specified, not built. npm `@hsworks/id-gen`, PyPI `hsworks-id-gen`, import `hsworks.id_gen`.

## Purpose

Generate UUID v4, UUID v7 (RFC 9562), ULID and nanoid-style IDs with one tiny API, with an injectable clock and random source so output is testable. It replaces `uuid`, `ulid` and `nanoid` (npm) and `uuid`, `python-ulid` and `nanoid` (PyPI) when only generation is needed. Randomness always comes from a CSPRNG by default.

## Draft README

Generate UUID v4/v7, ULID and nanoid-style IDs. Zero dependencies, CSPRNG by default.

```sh
npm install @hsworks/id-gen
pip install hsworks-id-gen
```

```ts
import { uuidV4, uuidV7, ulid, nanoid, ulidGenerator } from '@hsworks/id-gen';

uuidV4();                        // '3b241101-e2bb-4255-8caf-4136c566a962' (random)
uuidV7({ now: () => 1645557742000, random: fixed10 }); // '017f22e2-79b0-7cc3-98c4-dc0c0c07398f'
ulid({ now: () => 0, random: zeros10 });               // '00000000000000000000000000'
nanoid();                        // 21 URL-safe characters
nanoid(5, { alphabet: 'abcd', random: r6 });           // 'abcda'
const next = ulidGenerator();    // monotonic: next() < next() as strings
```

The Python README mirrors this with `uuid_v4()`, `uuid_v7()`, `ulid()`, `nanoid()`, `ulid_generator()`.

## API

### JavaScript

```ts
export type RandomBytes = (length: number) => Uint8Array;   // must return exactly `length` bytes
export interface IdOptions { now?: () => number; random?: RandomBytes; }  // now: integer ms since Unix epoch
export interface NanoidOptions { alphabet?: string; random?: RandomBytes; }
export function uuidV4(options?: { random?: RandomBytes }): string;
export function uuidV7(options?: IdOptions): string;
export function uuidV7Generator(options?: IdOptions): () => string;  // monotonic
export function ulid(options?: IdOptions): string;
export function ulidGenerator(options?: IdOptions): () => string;    // monotonic
export function nanoid(size?: number, options?: NanoidOptions): string; // size default 21
export const DEFAULT_ALPHABET: string;
```

Defaults: `now` is `Date.now`; `random` fills bytes with `crypto.getRandomValues` (chunks of at most 65536 bytes).

### Python

```python
RandomBytes = Callable[[int], bytes]
def uuid_v4(*, random: RandomBytes | None = None) -> str: ...
def uuid_v7(*, now: Callable[[], int] | None = None, random: RandomBytes | None = None) -> str: ...
def uuid_v7_generator(*, now=None, random=None) -> Callable[[], str]: ...
def ulid(*, now=None, random=None) -> str: ...
def ulid_generator(*, now=None, random=None) -> Callable[[], str]: ...
def nanoid(size: int = 21, *, alphabet: str = DEFAULT_ALPHABET, random=None) -> str: ...
```

Defaults: `now` is `time.time_ns() // 1_000_000`; `random` is `secrets.token_bytes`. `Math.random` and Python's `random` module are never used.

## Behaviour

1. UUIDs are lowercase hex in `8-4-4-4-12` form. ULIDs are uppercase Crockford base32.
2. `uuidV4`: call `random(16)` once. Set byte 6 to `(b & 0x0f) | 0x40` and byte 8 to `(b & 0x3f) | 0x80`.
3. `uuidV7` (RFC 9562 section 5.7): call `now()` once, then `random(10)` once. Bytes 0-5 are the 48-bit big-endian timestamp. The 10 random bytes fill bytes 6-15; byte 6 becomes `(b & 0x0f) | 0x70` and byte 8 becomes `(b & 0x3f) | 0x80`. So rand_a is 12 bits and rand_b is 62 bits.
4. `uuidV7Generator` keeps state `(lastTs, lastRand)`, where `rand` is the 74-bit integer formed by rand_a (12 bits) followed by rand_b (62 bits) after masking. On each call, `ts = now()`. If `lastTs` exists and `ts <= lastTs` (equal, or the clock went backwards) then `ts = lastTs` and `rand = lastRand + 1`; if that exceeds 74 bits then `ts = lastTs + 1` and `rand` is fresh from `random(10)`. Otherwise `rand` is fresh from `random(10)`. Store state, then format with version and variant bits. `random` is called only when a fresh value is needed.
5. `ulid`: call `now()` once, then `random(10)` once. The result is 10 characters encoding the 48-bit timestamp (5 bits per character, most significant first, so the first character is at most `7`), then 16 characters encoding the 80 random bits the same way. Alphabet: `0123456789ABCDEFGHJKMNPQRSTVWXYZ`.
6. `ulidGenerator`: same state rule as rule 4 with 80-bit randomness. On a repeated or earlier timestamp keep `lastTs` and add 1 to the previous randomness; on overflow of 80 bits raise (message `ulid: randomness overflow`). Output strings are strictly increasing.
7. `nanoid(size, {alphabet})`: let `n = len(alphabet)`, `mask = (2 << floor(log2(n - 1))) - 1` (Python: `(2 << ((n - 1).bit_length() - 1)) - 1`), and `step = ceil(8 * mask * size / (5 * n))` using integer arithmetic only, `(8*mask*size + 5*n - 1) // (5*n)`. Loop: call `random(step)`; for each byte `b` in order, `i = b & mask`; if `i < n` append `alphabet[i]`; stop as soon as `size` characters exist. If bytes run out, call `random(step)` again.
8. `DEFAULT_ALPHABET` is `useandom-26T198340PX75pxJACKVERYMINDBUSHWOLF_GQZbfghjklqvwyzrict` (64 distinct characters).
9. Alphabet must be 2 to 95 distinct printable ASCII characters (0x20-0x7E). `size` must be an integer from 1 to 65536.
10. `now()` must return a non-negative integer below `2**48`. JS accepts only safe integers; Python rejects `bool`, floats and ints above `2**53 - 1` for parity.
11. A `random` that returns the wrong type or length raises `TypeError`.
12. Generators are per-closure state; they are not thread-safe or process-safe.

## Errors

| Condition | JS | Python |
| --- | --- | --- |
| `size` not an integer, `now` or `random` not functions, alphabet not a string, `now()` not an integer, `random` returns wrong type or length | `TypeError` | `TypeError` |
| `size` out of range, alphabet length or duplicates or non-printable-ASCII, `now()` negative or at or above `2**48` | `RangeError` | `ValueError` |
| ULID randomness overflow in generator | `RangeError` | `ValueError` |

## Edge cases

`size` 1 and 65536; alphabets of length 2, 64 and 95 (mask 127, many rejected bytes); `now()` equal to 0 and to `2**48 - 1`; clock moving backwards in a monotonic generator; 1000 IDs from one generator at a fixed time; `random` returning all `0x00` and all `0xff`; `__proto__` as an option key; a `random` that returns fewer bytes than asked.

## Test vectors

`fixed10` is `random(10)` returning bytes `0C C3 18 C4 DC 0C 0C 07 39 8F`. `zeros10` and `ones10` are ten bytes of `00` and `ff`.

| Call | Result |
| --- | --- |
| `uuidV7({now: ()=>1645557742000, random: fixed10})` | `017f22e2-79b0-7cc3-98c4-dc0c0c07398f` (RFC 9562 appendix A.6 value) |
| `uuidV4({random: zeros16})` | `00000000-0000-4000-8000-000000000000` |
| `uuidV4({random: ones16})` | `ffffffff-ffff-4fff-bfff-ffffffffffff` |
| `uuidV7({now: ()=>0, random: zeros10})` | `00000000-0000-7000-8000-000000000000` |
| `uuidV7Generator`, now fixed 5, `random` zeros, 3 calls | `00000000-0005-7000-8000-000000000000`, then `...-000000000001`, then `...-000000000002` |
| `uuidV7Generator`, call 1 at now 5, call 2 at now 4 (zeros) | call 2 is `00000000-0005-7000-8000-000000000001` |
| `uuidV7Generator`, call 1 at now 5 with `ones10`, call 2 at now 5 with `zeros10` | `00000000-0005-7fff-bfff-ffffffffffff`, then `00000000-0006-7000-8000-000000000000` |
| `ulid({now: ()=>0, random: zeros10})` | `00000000000000000000000000` |
| `ulid({now: ()=>1469918176385, random: zeros10})` | `01ARYZ6S410000000000000000` |
| `ulid({now: ()=>2**48-1, random: ones10})` | `7ZZZZZZZZZZZZZZZZZZZZZZZZZ` |
| `ulid({now: ()=>1, random: zeros10})` | `00000000010000000000000000` |
| `ulidGenerator`, now fixed 1, zeros, 3 calls | `00000000010000000000000000`, `00000000010000000000000001`, `00000000010000000000000002` |
| `ulidGenerator`, call 1 `ones10`, call 2 same timestamp | second call raises overflow |
| `ulid({now: ()=>2**48})` | RangeError / ValueError |
| `nanoid(5, {alphabet:'abcd', random})`, `random(6)` = `00 01 02 03 04 05` | `abcda` |
| `nanoid(3, {alphabet:'abcde', random})`, `random(7)` = `07 05 00 06 01 02 03` | `abc` |
| `nanoid(21)` (real CSPRNG) | length 21, every character in `DEFAULT_ALPHABET` |
| `uuidV4()` (real CSPRNG) | matches `^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$` |

`01ARYZ6S41` is the verified encoding of 1469918176385 (the ULID spec example), so the 26-character result is that prefix followed by 16 zeros. Property tests: 10000 `uuidV7Generator` values from a counter clock sort in generation order; 10000 `ulidGenerator` values are strictly increasing.

## Language differences

JS `now()` returns a `number`, Python an `int`. `random` returns `Uint8Array` in JS and `bytes` in Python. Output is otherwise identical for identical inputs.

## Out of scope

UUID v1, v3, v5, v6 and v8; UUID parsing or validation; ULID decoding; binary or base-encoded UUID forms; snowflake IDs; non-ASCII nanoid alphabets; security guarantees when a custom `random` is supplied.
