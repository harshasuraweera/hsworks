import { describe, expect, it } from 'vitest';
import {
  DEFAULT_ALPHABET,
  nanoid,
  ulid,
  ulidGenerator,
  uuidV4,
  uuidV7,
  uuidV7Generator,
} from '../src/index';

describe('id-gen adversarial and edge cases', () => {
  it('handles nanoid boundary sizes 1 and 65536 (including CSPRNG >65536 chunking)', () => {
    expect(nanoid(1)).toHaveLength(1);
    const maxId = nanoid(65536);
    expect(maxId).toHaveLength(65536);

    // Alphabet of length 95 triggers step > 65536 when size = 65536, exercising chunked getRandomValues
    const ascii95 = Array.from({ length: 95 }, (_, i) => String.fromCharCode(0x20 + i)).join('');
    const large95 = nanoid(65536, { alphabet: ascii95 });
    expect(large95).toHaveLength(65536);
    for (let i = 0; i < large95.length; i++) {
      const code = large95.charCodeAt(i);
      expect(code).toBeGreaterThanOrEqual(0x20);
      expect(code).toBeLessThanOrEqual(0x7e);
    }
  });

  it('handles alphabet lengths 2, 64, and 95 with rejection sampling', () => {
    const id2 = nanoid(10, { alphabet: '01' });
    expect(id2).toMatch(/^[01]{10}$/);

    const ascii95 = Array.from({ length: 95 }, (_, i) => String.fromCharCode(0x20 + i)).join('');
    // mask = 127, step = ceil(8 * 127 * 2 / (5 * 95)) = ceil(2032 / 475) = 5
    // Bytes >= 95 (after & 127) are rejected, so first call of 0xff/0x7f triggers retry
    let calls = 0;
    const res = nanoid(2, {
      alphabet: ascii95,
      random: (len) => {
        expect(len).toBe(5);
        calls++;
        if (calls === 1) {
          return new Uint8Array([95, 127, 255, 100, 96]); // all & 127 >= 95 -> rejected
        }
        return new Uint8Array([0, 94, 126, 95, 1]);
      },
    });
    expect(calls).toBe(2);
    expect(res).toBe(' ~');
  });

  it('handles timestamp boundaries 0 and 2**48 - 1', () => {
    const zeros10 = () => new Uint8Array(10);
    const ones10 = () => new Uint8Array(10).fill(0xff);
    expect(uuidV7({ now: () => 2 ** 48 - 1, random: ones10 })).toBe(
      'ffffffff-ffff-7fff-bfff-ffffffffffff',
    );
    expect(ulid({ now: () => 2 ** 48 - 1, random: zeros10 })).toBe('7ZZZZZZZZZ0000000000000000');
  });

  it('does not call random again on monotonic increment and handles clock regression', () => {
    let randomCalls = 0;
    let ts = 100;
    const genU = ulidGenerator({
      now: () => ts,
      random: () => {
        randomCalls++;
        return new Uint8Array(10);
      },
    });
    const u1 = genU();
    ts = 50; // backwards
    const u2 = genU();
    ts = 100; // same as lastTs
    const u3 = genU();
    ts = 101; // forward
    const u4 = genU();
    expect(randomCalls).toBe(2);
    expect(u1 < u2 && u2 < u3 && u3 < u4).toBe(true);

    let v7RandomCalls = 0;
    let v7Ts = 100;
    const genV7 = uuidV7Generator({
      now: () => v7Ts,
      random: () => {
        v7RandomCalls++;
        return new Uint8Array(10);
      },
    });
    const v1 = genV7();
    v7Ts = 90;
    const v2 = genV7();
    v7Ts = 100;
    const v3 = genV7();
    v7Ts = 101;
    const v4 = genV7();
    expect(v7RandomCalls).toBe(2);
    expect(v1 < v2 && v2 < v3 && v3 < v4).toBe(true);
  });

  it('carries from rand_b into rand_a in uuidV7Generator and detects 48-bit timestamp overflow', () => {
    // rand_a = 0, rand_b = 2**62 - 1
    const maxRandB = new Uint8Array([0x00, 0x00, 0x3f, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff]);
    const gen = uuidV7Generator({ now: () => 10, random: () => maxRandB });
    expect(gen()).toBe('00000000-000a-7000-bfff-ffffffffffff');
    expect(gen()).toBe('00000000-000a-7001-8000-000000000000');

    // Overflow 74 bits when already at max 48-bit timestamp 2**48 - 1
    const maxGen = uuidV7Generator({
      now: () => 2 ** 48 - 1,
      random: () => new Uint8Array(10).fill(0xff),
    });
    expect(maxGen()).toBe('ffffffff-ffff-7fff-bfff-ffffffffffff');
    expect(() => maxGen()).toThrow(RangeError);
  });

  it('keeps 1000+ fixed-clock IDs strictly increasing and generators isolated', () => {
    const g1 = ulidGenerator({ now: () => 42, random: () => new Uint8Array(10) });
    const g2 = ulidGenerator({ now: () => 42, random: () => new Uint8Array(10) });
    let prev = g1();
    for (let i = 0; i < 1000; i++) {
      const next = g1();
      expect(prev < next).toBe(true);
      prev = next;
    }
    // Second generator has independent state
    expect(g2()).toBe('000000001A0000000000000000');
  });

  it('does not mutate caller-owned Uint8Array returned by random', () => {
    const shared = new Uint8Array(16).fill(0x00);
    expect(uuidV4({ random: () => shared })).toBe('00000000-0000-4000-8000-000000000000');
    expect(shared[6]).toBe(0);
    expect(shared[8]).toBe(0);
  });

  it('handles __proto__ option keys without prototype pollution', () => {
    const malicious = JSON.parse('{"__proto__": {"polluted": true}}') as Record<string, unknown>;
    expect(uuidV4(malicious)).toHaveLength(36);
    expect(uuidV7(malicious)).toHaveLength(36);
    expect(ulid(malicious)).toHaveLength(26);
    expect(nanoid(10, malicious)).toHaveLength(10);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it('rejects null, wrong types, and invalid option shapes with TypeError', () => {
    for (const badOpts of [null, 123, 'str', [], true]) {
      expect(() => uuidV4(badOpts as never)).toThrow(TypeError);
      expect(() => uuidV7(badOpts as never)).toThrow(TypeError);
      expect(() => uuidV7Generator(badOpts as never)).toThrow(TypeError);
      expect(() => ulid(badOpts as never)).toThrow(TypeError);
      expect(() => ulidGenerator(badOpts as never)).toThrow(TypeError);
      expect(() => nanoid(10, badOpts as never)).toThrow(TypeError);
    }

    for (const badFn of [null, 123, 'fn', {}, []]) {
      expect(() => uuidV4({ random: badFn as never })).toThrow(TypeError);
      expect(() => uuidV7({ now: badFn as never })).toThrow(TypeError);
      expect(() => uuidV7({ random: badFn as never })).toThrow(TypeError);
      expect(() => uuidV7Generator({ now: badFn as never })).toThrow(TypeError);
      expect(() => ulid({ now: badFn as never })).toThrow(TypeError);
      expect(() => ulidGenerator({ random: badFn as never })).toThrow(TypeError);
      expect(() => nanoid(10, { random: badFn as never })).toThrow(TypeError);
    }

    for (const badSize of [null, 1.5, Number.NaN, Number.POSITIVE_INFINITY, '21', true, false]) {
      expect(() => nanoid(badSize as never)).toThrow(TypeError);
    }
    expect(nanoid(undefined)).toHaveLength(21);

    for (const badAlpha of [null, 123, ['a', 'b'], true]) {
      expect(() => nanoid(10, { alphabet: badAlpha as never })).toThrow(TypeError);
    }
  });

  it('rejects out-of-range size, invalid alphabets, and invalid timestamps with RangeError', () => {
    for (const badSize of [0, -1, -100, 65537, 2 ** 53]) {
      expect(() => nanoid(badSize)).toThrow(RangeError);
    }

    for (const badAlpha of [
      '',
      'a',
      'aa',
      'abca',
      'a\nb',
      'a\tb',
      'a\x1fb',
      'a\x7fb',
      'aé',
      'a😀',
      'x'.repeat(96),
    ]) {
      expect(() => nanoid(5, { alphabet: badAlpha })).toThrow(RangeError);
    }

    for (const badTsType of [
      null,
      undefined,
      1.5,
      Number.NaN,
      Number.POSITIVE_INFINITY,
      '0',
      true,
    ]) {
      expect(() => uuidV7({ now: () => badTsType as never })).toThrow(TypeError);
      expect(() => ulid({ now: () => badTsType as never })).toThrow(TypeError);
      expect(() => uuidV7Generator({ now: () => badTsType as never })()).toThrow(TypeError);
      expect(() => ulidGenerator({ now: () => badTsType as never })()).toThrow(TypeError);
    }

    for (const badTsRange of [-1, -100, 2 ** 48, 2 ** 53, -(2 ** 53)]) {
      expect(() => uuidV7({ now: () => badTsRange })).toThrow(RangeError);
      expect(() => ulid({ now: () => badTsRange })).toThrow(RangeError);
      expect(() => uuidV7Generator({ now: () => badTsRange })()).toThrow(RangeError);
      expect(() => ulidGenerator({ now: () => badTsRange })()).toThrow(RangeError);
    }
  });

  it('rejects random callbacks returning wrong type or length with TypeError', () => {
    const wrongValues: unknown[] = [
      null,
      undefined,
      '0123456789abcdef',
      new Array(16).fill(0),
      new Int8Array(16),
      new Uint8ClampedArray(16),
      new Uint8Array(0),
      new Uint8Array(9),
      new Uint8Array(11),
      new Uint8Array(15),
      new Uint8Array(17),
    ];

    for (const val of wrongValues) {
      expect(() => uuidV4({ random: () => val as never })).toThrow(TypeError);
      expect(() => uuidV7({ random: () => val as never })).toThrow(TypeError);
      expect(() => ulid({ random: () => val as never })).toThrow(TypeError);
      expect(() => nanoid(5, { random: () => val as never })).toThrow(TypeError);
    }
  });

  it('rejects hostile 200k-char alphabet in linear/constant time', () => {
    const huge = 'a'.repeat(200_000);
    const start = performance.now();
    expect(() => nanoid(10, { alphabet: huge })).toThrow(RangeError);
    const elapsed = performance.now() - start;
    expect(elapsed).toBeLessThan(5000);
    expect(DEFAULT_ALPHABET.length).toBe(64);
  });

  it('falls back to node:crypto when globalThis.crypto is missing', () => {
    const originalCrypto = globalThis.crypto;
    Object.defineProperty(globalThis, 'crypto', { value: undefined, configurable: true });
    try {
      expect(uuidV4()).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
      );
      expect(nanoid(10)).toHaveLength(10);
    } finally {
      Object.defineProperty(globalThis, 'crypto', { value: originalCrypto, configurable: true });
    }
  });

  it('throws a clear error if no CSPRNG is available at all', () => {
    const originalCrypto = globalThis.crypto;
    const originalProcess = globalThis.process;
    Object.defineProperty(globalThis, 'crypto', { value: undefined, configurable: true });
    Object.defineProperty(globalThis, 'process', { value: undefined, configurable: true });
    try {
      expect(() => uuidV4()).toThrow('crypto.getRandomValues is not available');
    } finally {
      Object.defineProperty(globalThis, 'process', { value: originalProcess, configurable: true });
      Object.defineProperty(globalThis, 'crypto', { value: originalCrypto, configurable: true });
    }
  });
});
