/**
 * Generate UUID v4/v7, ULID and nanoid-style IDs.
 */

/** A function that returns `length` random bytes as a `Uint8Array`. */
export type RandomBytes = (length: number) => Uint8Array;

/** Options for timestamped ID generators (`uuidV7`, `ulid`, and monotonic generators). */
export interface IdOptions {
  /** Clock function returning non-negative integer milliseconds below `2**48`. Defaults to `Date.now`. */
  now?: () => number;
  /** Random byte source. Defaults to `crypto.getRandomValues`. */
  random?: RandomBytes;
}

/** Options for `nanoid`. */
export interface NanoidOptions {
  /** Alphabet of 2 to 95 distinct printable ASCII characters (`0x20`–`0x7E`). Defaults to `DEFAULT_ALPHABET`. */
  alphabet?: string;
  /** Random byte source. Defaults to `crypto.getRandomValues`. */
  random?: RandomBytes;
}

/** Default URL-safe 64-character alphabet used by `nanoid`. */
export const DEFAULT_ALPHABET = 'useandom-26T198340PX75pxJACKVERYMINDBUSHWOLF_GQZbfghjklqvwyzrict';

const CROCKFORD_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const HEX_TABLE: readonly string[] = Array.from({ length: 256 }, (_, i) =>
  i.toString(16).padStart(2, '0'),
);

const MAX_TIMESTAMP = 2 ** 48;
const MAX_RANDOM_CHUNK = 65536;
const MAX_NANOID_SIZE = 65536;
const MASK_74_BITS = (1n << 74n) - 1n;
const MASK_62_BITS = (1n << 62n) - 1n;
const MASK_80_BITS = (1n << 80n) - 1n;

function defaultNow(): number {
  return Date.now();
}

interface CryptoLike {
  getRandomValues(array: Uint8Array): Uint8Array;
}

interface NodeLike {
  versions?: { node?: string };
  getBuiltinModule?: (id: string) => { webcrypto?: CryptoLike } | undefined;
}

declare const module: { require?: (id: string) => unknown } | undefined;

let nodeCrypto: CryptoLike | undefined;
let nodeCryptoRequested = false;

/**
 * Resolve a CSPRNG when `globalThis.crypto` is missing (Node 18 without the global).
 * Tries `process.getBuiltinModule` (Node 20.16+), then CommonJS `module.require`, and for
 * Node 18 ESM starts a background `import('node:crypto')` that is ready after the first
 * microtask turns (so only a call made synchronously during module evaluation can miss it).
 */
/* v8 ignore start -- @preserve: which branch runs depends on the Node version */
function resolveNodeCrypto(): CryptoLike | undefined {
  const proc = (globalThis as { process?: NodeLike }).process;
  if (proc === undefined || typeof proc.versions?.node !== 'string') return undefined;
  if (nodeCrypto !== undefined) return nodeCrypto;
  try {
    if (typeof proc.getBuiltinModule === 'function') {
      nodeCrypto = proc.getBuiltinModule('node:crypto')?.webcrypto;
    } else if (typeof module !== 'undefined' && typeof module?.require === 'function') {
      nodeCrypto = (module.require('node:crypto') as { webcrypto?: CryptoLike }).webcrypto;
    }
  } catch {
    // fall through to the dynamic import below
  }
  if (nodeCrypto === undefined && !nodeCryptoRequested) {
    nodeCryptoRequested = true;
    const specifier = 'node:crypto';
    import(/* @vite-ignore */ /* webpackIgnore: true */ specifier).then(
      (m: { webcrypto?: CryptoLike }) => {
        nodeCrypto = m.webcrypto;
      },
      () => undefined,
    );
  }
  return nodeCrypto;
}
/* v8 ignore stop -- @preserve */

if (typeof globalThis.crypto?.getRandomValues !== 'function') {
  // Start resolving early so Node 18 ESM is ready before the first call.
  resolveNodeCrypto();
}

function defaultRandom(length: number): Uint8Array {
  let cryptoObj: CryptoLike | undefined = globalThis.crypto;
  if (cryptoObj === undefined || typeof cryptoObj.getRandomValues !== 'function') {
    cryptoObj = resolveNodeCrypto();
  }
  if (cryptoObj === undefined || typeof cryptoObj.getRandomValues !== 'function') {
    throw new Error('id-gen: crypto.getRandomValues is not available');
  }
  const buf = new Uint8Array(length);
  for (let offset = 0; offset < length; offset += MAX_RANDOM_CHUNK) {
    const end = Math.min(offset + MAX_RANDOM_CHUNK, length);
    cryptoObj.getRandomValues(buf.subarray(offset, end));
  }
  return buf;
}

function assertOptionsObject(fnName: string, options: unknown): Record<string, unknown> {
  if (options === undefined) {
    return {};
  }
  if (options === null || typeof options !== 'object' || Array.isArray(options)) {
    throw new TypeError(`${fnName}: options must be an object`);
  }
  return options as Record<string, unknown>;
}

function resolveRandom(fnName: string, random: unknown): RandomBytes {
  if (random === undefined) {
    return defaultRandom;
  }
  if (typeof random !== 'function') {
    throw new TypeError(`${fnName}: random must be a function`);
  }
  return random as RandomBytes;
}

function resolveNow(fnName: string, now: unknown): () => number {
  if (now === undefined) {
    return defaultNow;
  }
  if (typeof now !== 'function') {
    throw new TypeError(`${fnName}: now must be a function`);
  }
  return now as () => number;
}

function readTimestamp(fnName: string, nowFn: () => number): number {
  const ts = nowFn();
  if (typeof ts !== 'number' || !Number.isInteger(ts)) {
    throw new TypeError(`${fnName}: now() must return an integer`);
  }
  if (ts < 0 || ts >= MAX_TIMESTAMP) {
    throw new RangeError(`${fnName}: now() must return an integer in [0, 2**48 - 1]`);
  }
  return ts;
}

function readRandomBytes(fnName: string, randomFn: RandomBytes, length: number): Uint8Array {
  const bytes = randomFn(length);
  if (!(bytes instanceof Uint8Array)) {
    throw new TypeError(`${fnName}: random(${length}) must return a Uint8Array`);
  }
  if (bytes.length !== length) {
    throw new TypeError(
      `${fnName}: random(${length}) must return ${length} bytes, got ${bytes.length}`,
    );
  }
  return bytes;
}

function formatUuidBytes(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < 16; i++) {
    if (i === 4 || i === 6 || i === 8 || i === 10) {
      out += '-';
    }
    const byte = bytes[i] ?? 0;
    out += HEX_TABLE[byte] ?? '00';
  }
  return out;
}

function writeTimestamp48(target: Uint8Array, ts: number): void {
  const hi16 = Math.floor(ts / 0x1_0000_0000);
  const lo32 = ts >>> 0;
  target[0] = (hi16 >>> 8) & 0xff;
  target[1] = hi16 & 0xff;
  target[2] = (lo32 >>> 24) & 0xff;
  target[3] = (lo32 >>> 16) & 0xff;
  target[4] = (lo32 >>> 8) & 0xff;
  target[5] = lo32 & 0xff;
}

function bytesToRand74(bytes: Uint8Array): bigint {
  const randA = BigInt((((bytes[0] ?? 0) & 0x0f) << 8) | (bytes[1] ?? 0));
  let randB = BigInt((bytes[2] ?? 0) & 0x3f);
  for (let i = 3; i < 10; i++) {
    randB = (randB << 8n) | BigInt(bytes[i] ?? 0);
  }
  return (randA << 62n) | randB;
}

function formatUuidV7FromState(ts: number, rand74: bigint): string {
  const out = new Uint8Array(16);
  writeTimestamp48(out, ts);
  const randA = Number((rand74 >> 62n) & 0xfffn);
  const randB = rand74 & MASK_62_BITS;
  out[6] = 0x70 | ((randA >> 8) & 0x0f);
  out[7] = randA & 0xff;
  out[8] = 0x80 | Number((randB >> 56n) & 0x3fn);
  for (let i = 9; i < 16; i++) {
    out[i] = Number((randB >> BigInt((15 - i) * 8)) & 0xffn);
  }
  return formatUuidBytes(out);
}

function bytesToUint80(bytes: Uint8Array): bigint {
  let value = 0n;
  for (let i = 0; i < 10; i++) {
    value = (value << 8n) | BigInt(bytes[i] ?? 0);
  }
  return value;
}

function encodeCrockford(value: bigint, length: number): string {
  const chars = new Array<string>(length);
  let remaining = value;
  for (let i = length - 1; i >= 0; i--) {
    const idx = Number(remaining & 31n);
    chars[i] = CROCKFORD_ALPHABET[idx] ?? '0';
    remaining >>= 5n;
  }
  return chars.join('');
}

function formatUlid(ts: number, rand80: bigint): string {
  return encodeCrockford(BigInt(ts), 10) + encodeCrockford(rand80, 16);
}

function validateAlphabet(alphabet: unknown): string {
  if (typeof alphabet !== 'string') {
    throw new TypeError('nanoid: alphabet must be a string');
  }
  if (alphabet.length < 2 || alphabet.length > 95) {
    throw new RangeError('nanoid: alphabet length must be between 2 and 95');
  }
  const seen = new Uint8Array(128);
  for (let i = 0; i < alphabet.length; i++) {
    const code = alphabet.charCodeAt(i);
    if (code < 0x20 || code > 0x7e) {
      throw new RangeError('nanoid: alphabet must contain only printable ASCII characters');
    }
    if (seen[code] === 1) {
      throw new RangeError('nanoid: alphabet characters must be distinct');
    }
    seen[code] = 1;
  }
  return alphabet;
}

/**
 * Generate a random UUID v4 string in lowercase `8-4-4-4-12` hex format.
 *
 * @throws {TypeError} If `options` is not an object, `random` is not a function,
 *   or `random(16)` does not return a 16-byte `Uint8Array`.
 */
export function uuidV4(options?: { random?: RandomBytes }): string {
  const opts = assertOptionsObject('uuidV4', options);
  const randomFn = resolveRandom('uuidV4', opts.random);
  const raw = readRandomBytes('uuidV4', randomFn, 16);
  const bytes = new Uint8Array(raw);
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x40;
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;
  return formatUuidBytes(bytes);
}

/**
 * Generate a time-ordered UUID v7 string (RFC 9562 section 5.7) in lowercase `8-4-4-4-12` hex format.
 *
 * @throws {TypeError} If `options` is not an object, `now` or `random` is not a function,
 *   `now()` does not return an integer, or `random(10)` does not return a 10-byte `Uint8Array`.
 * @throws {RangeError} If `now()` returns a negative integer or an integer `>= 2**48`.
 */
export function uuidV7(options?: IdOptions): string {
  const opts = assertOptionsObject('uuidV7', options);
  const nowFn = resolveNow('uuidV7', opts.now);
  const randomFn = resolveRandom('uuidV7', opts.random);
  const ts = readTimestamp('uuidV7', nowFn);
  const randBytes = readRandomBytes('uuidV7', randomFn, 10);
  const out = new Uint8Array(16);
  writeTimestamp48(out, ts);
  out.set(randBytes, 6);
  out[6] = ((out[6] ?? 0) & 0x0f) | 0x70;
  out[8] = ((out[8] ?? 0) & 0x3f) | 0x80;
  return formatUuidBytes(out);
}

/**
 * Create a monotonic UUID v7 generator function with per-closure state.
 *
 * When `now()` returns a timestamp less than or equal to the previous timestamp,
 * the 74-bit random field is incremented; on 74-bit overflow, the timestamp
 * advances by 1 ms and fresh random bytes are drawn.
 *
 * @throws {TypeError} If `options` is not an object, `now` or `random` is not a function,
 *   or (when called) `now()` / `random(10)` return an invalid type or length.
 * @throws {RangeError} When called, if `now()` is outside `[0, 2**48 - 1]` or timestamp overflows 48 bits.
 */
export function uuidV7Generator(options?: IdOptions): () => string {
  const opts = assertOptionsObject('uuidV7Generator', options);
  const nowFn = resolveNow('uuidV7Generator', opts.now);
  const randomFn = resolveRandom('uuidV7Generator', opts.random);
  let lastTs: number | undefined;
  let lastRand = 0n;

  return (): string => {
    let ts = readTimestamp('uuidV7Generator', nowFn);
    let rand: bigint;
    if (lastTs !== undefined && ts <= lastTs) {
      const nextRand = lastRand + 1n;
      if (nextRand <= MASK_74_BITS) {
        ts = lastTs;
        rand = nextRand;
      } else {
        ts = lastTs + 1;
        if (ts >= MAX_TIMESTAMP) {
          throw new RangeError('uuidV7: timestamp overflow');
        }
        rand = bytesToRand74(readRandomBytes('uuidV7Generator', randomFn, 10));
      }
    } else {
      rand = bytesToRand74(readRandomBytes('uuidV7Generator', randomFn, 10));
    }
    lastTs = ts;
    lastRand = rand;
    return formatUuidV7FromState(ts, rand);
  };
}

/**
 * Generate a 26-character uppercase Crockford base32 ULID string.
 *
 * @throws {TypeError} If `options` is not an object, `now` or `random` is not a function,
 *   `now()` does not return an integer, or `random(10)` does not return a 10-byte `Uint8Array`.
 * @throws {RangeError} If `now()` returns a negative integer or an integer `>= 2**48`.
 */
export function ulid(options?: IdOptions): string {
  const opts = assertOptionsObject('ulid', options);
  const nowFn = resolveNow('ulid', opts.now);
  const randomFn = resolveRandom('ulid', opts.random);
  const ts = readTimestamp('ulid', nowFn);
  const randBytes = readRandomBytes('ulid', randomFn, 10);
  return formatUlid(ts, bytesToUint80(randBytes));
}

/**
 * Create a monotonic ULID generator function with per-closure state.
 *
 * When `now()` returns a timestamp less than or equal to the previous timestamp,
 * the 80-bit random field is incremented; on 80-bit overflow, a `RangeError` is thrown.
 *
 * @throws {TypeError} If `options` is not an object, `now` or `random` is not a function,
 *   or (when called) `now()` / `random(10)` return an invalid type or length.
 * @throws {RangeError} When called, if `now()` is outside `[0, 2**48 - 1]` or 80-bit randomness overflows.
 */
export function ulidGenerator(options?: IdOptions): () => string {
  const opts = assertOptionsObject('ulidGenerator', options);
  const nowFn = resolveNow('ulidGenerator', opts.now);
  const randomFn = resolveRandom('ulidGenerator', opts.random);
  let lastTs: number | undefined;
  let lastRand = 0n;

  return (): string => {
    let ts = readTimestamp('ulidGenerator', nowFn);
    let rand: bigint;
    if (lastTs !== undefined && ts <= lastTs) {
      ts = lastTs;
      const nextRand = lastRand + 1n;
      if (nextRand > MASK_80_BITS) {
        throw new RangeError('ulid: randomness overflow');
      }
      rand = nextRand;
    } else {
      rand = bytesToUint80(readRandomBytes('ulidGenerator', randomFn, 10));
    }
    lastTs = ts;
    lastRand = rand;
    return formatUlid(ts, rand);
  };
}

/**
 * Generate a URL-safe nanoid-style random string of `size` characters (default `21`).
 *
 * Uses rejection sampling over `alphabet` (2 to 95 distinct printable ASCII characters)
 * for uniform distribution.
 *
 * @throws {TypeError} If `size` is not an integer, `options` is not an object,
 *   `alphabet` is not a string, `random` is not a function, or `random(step)` returns
 *   an invalid type or length.
 * @throws {RangeError} If `size` is outside `[1, 65536]`, or `alphabet` does not have
 *   2 to 95 distinct printable ASCII characters (`0x20`–`0x7E`).
 */
export function nanoid(size = 21, options?: NanoidOptions): string {
  if (typeof size !== 'number' || !Number.isInteger(size)) {
    throw new TypeError('nanoid: size must be an integer');
  }
  if (size < 1 || size > MAX_NANOID_SIZE) {
    throw new RangeError('nanoid: size must be between 1 and 65536');
  }
  const opts = assertOptionsObject('nanoid', options);
  const alphabet = opts.alphabet === undefined ? DEFAULT_ALPHABET : validateAlphabet(opts.alphabet);
  const randomFn = resolveRandom('nanoid', opts.random);

  const n = alphabet.length;
  const mask = (2 << (31 - Math.clz32(n - 1))) - 1;
  const step = Math.floor((8 * mask * size + 5 * n - 1) / (5 * n));

  const out: string[] = [];
  while (out.length < size) {
    const bytes = readRandomBytes('nanoid', randomFn, step);
    for (let j = 0; j < bytes.length; j++) {
      const idx = (bytes[j] ?? 0) & mask;
      if (idx < n) {
        out.push(alphabet[idx] ?? '');
        if (out.length === size) {
          return out.join('');
        }
      }
    }
  }
  /* c8 ignore next */
  return out.join('');
}
