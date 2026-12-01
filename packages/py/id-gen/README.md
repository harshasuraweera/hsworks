# hsworks-id-gen

[![PyPI](https://img.shields.io/pypi/v/hsworks-id-gen.svg)](https://pypi.org/project/hsworks-id-gen/)
[![Python](https://img.shields.io/pypi/pyversions/hsworks-id-gen.svg)](https://pypi.org/project/hsworks-id-gen/)
[![CI](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml/badge.svg)](https://github.com/harshasuraweera/hsworks/actions/workflows/ci.yml)
[![license](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

Generate UUID v4/v7, ULID and nanoid-style IDs.

Zero dependencies. Fully typed. Python 3.9+. CSPRNG by default (`secrets.token_bytes`).

## Install

```sh
pip install hsworks-id-gen
```

## Usage

```python
from hsworks.id_gen import uuid_v4, uuid_v7, ulid, nanoid, uuid_v7_generator, ulid_generator

fixed10 = lambda _: bytes.fromhex("0CC318C4DC0C0C07398F")
zeros10 = lambda _: b"\x00" * 10
r6 = lambda _: bytes([0, 1, 2, 3, 4, 5])

uuid_v4()                                              # '3b241101-e2bb-4255-8caf-4136c566a962' (random)
uuid_v7(now=lambda: 1645557742000, random=fixed10)     # '017f22e2-79b0-7cc3-98c4-dc0c0c07398f'
ulid(now=lambda: 0, random=zeros10)                    # '00000000000000000000000000'
nanoid()                                               # 21 URL-safe characters
nanoid(5, alphabet="abcd", random=r6)                  # 'abcda'

next_v7 = uuid_v7_generator()                          # monotonic: next_v7() < next_v7()
next_ulid = ulid_generator()                           # monotonic: next_ulid() < next_ulid()
```

## API

### Types & Constants

- `RandomBytes = Callable[[int], bytes]` — returns exactly `length` bytes.
- `DEFAULT_ALPHABET: str` — `"useandom-26T198340PX75pxJACKVERYMINDBUSHWOLF_GQZbfghjklqvwyzrict"` (64 characters).
- Default `now` is `time.time_ns() // 1_000_000`; default `random` is `secrets.token_bytes`.

### `uuid_v4(*, random: RandomBytes | None = None) -> str`

Generates a random UUID v4 in lowercase `8-4-4-4-12` hex form (`random(16)` with version `4` and RFC variant `10xx`).

### `uuid_v7(*, now: Callable[[], int] | None = None, random: RandomBytes | None = None) -> str`

Generates an RFC 9562 section 5.7 UUID v7 in lowercase `8-4-4-4-12` hex form (48-bit big-endian millisecond timestamp + 74 random bits with version `7` and RFC variant `10xx`).

### `uuid_v7_generator(*, now: Callable[[], int] | None = None, random: RandomBytes | None = None) -> Callable[[], str]`

Returns a stateful monotonic UUID v7 generator. If `now()` repeats or moves backwards, the 74-bit random field is incremented; on 74-bit overflow, the timestamp advances by 1 ms and fresh random bytes are drawn.

### `ulid(*, now: Callable[[], int] | None = None, random: RandomBytes | None = None) -> str`

Generates a 26-character uppercase Crockford base32 ULID (10-character 48-bit timestamp + 16-character 80-bit randomness).

### `ulid_generator(*, now: Callable[[], int] | None = None, random: RandomBytes | None = None) -> Callable[[], str]`

Returns a stateful monotonic ULID generator. If `now()` repeats or moves backwards, the 80-bit random field is incremented; on 80-bit overflow, raises `ValueError("ulid: randomness overflow")`.

### `nanoid(size: int = 21, *, alphabet: str = DEFAULT_ALPHABET, random: RandomBytes | None = None) -> str`

Generates a random string of `size` characters (`1` to `65536`) using rejection sampling over `alphabet` (`2` to `95` distinct printable ASCII characters `0x20`-`0x7E`).

### Raises

- `TypeError`: `size` not an `int` (or is a `bool`), `now`/`random` not callable, `alphabet` not a `str`, `now()` not an `int`, or `random()` returns wrong type or length.
- `ValueError`: `size` outside `[1, 65536]`, invalid `alphabet`, `now()` outside `[0, 2**48 - 1]`, timestamp overflow in `uuid_v7_generator`, or randomness overflow in `ulid_generator`.

## JavaScript

A JavaScript/TypeScript version with the same behaviour is available: `npm install @hsworks/id-gen` ([source](https://github.com/harshasuraweera/hsworks/tree/main/packages/js/id-gen)).

Language differences: Python `now()` returns `int` and `random` returns `bytes`; JS `now()` returns `number` and `random` returns `Uint8Array`, and range/overflow errors throw `RangeError` instead of `ValueError`.

## License

MIT
