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

const fixed10Bytes = new Uint8Array([0x0c, 0xc3, 0x18, 0xc4, 0xdc, 0x0c, 0x0c, 0x07, 0x39, 0x8f]);
const fixed10 = () => fixed10Bytes;
const zeros10 = () => new Uint8Array(10);
const ones10 = () => new Uint8Array(10).fill(0xff);
const zeros16 = () => new Uint8Array(16);
const ones16 = () => new Uint8Array(16).fill(0xff);

describe('id-gen shared vectors', () => {
  it('generates uuidV4 from fixed bytes', () => {
    expect(uuidV4({ random: zeros16 })).toBe('00000000-0000-4000-8000-000000000000');
    expect(uuidV4({ random: ones16 })).toBe('ffffffff-ffff-4fff-bfff-ffffffffffff');
  });

  it('generates uuidV7 matching RFC 9562 appendix A.6 and boundary vector', () => {
    expect(uuidV7({ now: () => 1645557742000, random: fixed10 })).toBe(
      '017f22e2-79b0-7cc3-98c4-dc0c0c07398f',
    );
    expect(uuidV7({ now: () => 0, random: zeros10 })).toBe('00000000-0000-7000-8000-000000000000');
  });

  it('generates monotonic uuidV7 values with uuidV7Generator', () => {
    const gen1 = uuidV7Generator({ now: () => 5, random: zeros10 });
    expect(gen1()).toBe('00000000-0005-7000-8000-000000000000');
    expect(gen1()).toBe('00000000-0005-7000-8000-000000000001');
    expect(gen1()).toBe('00000000-0005-7000-8000-000000000002');

    let clock = 5;
    const gen2 = uuidV7Generator({ now: () => clock, random: zeros10 });
    expect(gen2()).toBe('00000000-0005-7000-8000-000000000000');
    clock = 4;
    expect(gen2()).toBe('00000000-0005-7000-8000-000000000001');

    let call = 0;
    const gen3 = uuidV7Generator({
      now: () => 5,
      random: () => (call++ === 0 ? ones10() : zeros10()),
    });
    expect(gen3()).toBe('00000000-0005-7fff-bfff-ffffffffffff');
    expect(gen3()).toBe('00000000-0006-7000-8000-000000000000');
  });

  it('generates ulid matching spec vectors', () => {
    expect(ulid({ now: () => 0, random: zeros10 })).toBe('00000000000000000000000000');
    expect(ulid({ now: () => 1469918176385, random: zeros10 })).toBe('01ARYZ6S410000000000000000');
    expect(ulid({ now: () => 2 ** 48 - 1, random: ones10 })).toBe('7ZZZZZZZZZZZZZZZZZZZZZZZZZ');
    expect(ulid({ now: () => 1, random: zeros10 })).toBe('00000000010000000000000000');
    expect(() => ulid({ now: () => 2 ** 48 })).toThrow(RangeError);
  });

  it('generates monotonic ulid values and raises on overflow', () => {
    const gen = ulidGenerator({ now: () => 1, random: zeros10 });
    expect(gen()).toBe('00000000010000000000000000');
    expect(gen()).toBe('00000000010000000000000001');
    expect(gen()).toBe('00000000010000000000000002');

    const overflowGen = ulidGenerator({ now: () => 1, random: ones10 });
    expect(overflowGen()).toBe('0000000001ZZZZZZZZZZZZZZZZ');
    expect(() => overflowGen()).toThrow(RangeError);
    expect(() => overflowGen()).toThrow('ulid: randomness overflow');
  });

  it('generates nanoid matching spec vectors', () => {
    const r6 = (n: number) => {
      expect(n).toBe(6);
      return new Uint8Array([0x00, 0x01, 0x02, 0x03, 0x04, 0x05]);
    };
    expect(nanoid(5, { alphabet: 'abcd', random: r6 })).toBe('abcda');

    const r7 = (n: number) => {
      expect(n).toBe(7);
      return new Uint8Array([0x07, 0x05, 0x00, 0x06, 0x01, 0x02, 0x03]);
    };
    expect(nanoid(3, { alphabet: 'abcde', random: r7 })).toBe('abc');
  });

  it('uses real CSPRNG by default', () => {
    const v4 = uuidV4();
    expect(v4).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);

    const v7 = uuidV7();
    expect(v7).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);

    const u = ulid();
    expect(u).toMatch(/^[0-7][0-9A-HJKMNP-TV-Z]{25}$/);

    const nid = nanoid(21);
    expect(nid).toHaveLength(21);
    for (const ch of nid) {
      expect(DEFAULT_ALPHABET.includes(ch)).toBe(true);
    }
    expect(DEFAULT_ALPHABET).toHaveLength(64);
  });

  it('satisfies monotonic property over 10000 generated IDs', () => {
    let t1 = 1000;
    const v7Gen = uuidV7Generator({ now: () => Math.floor(t1++ / 10) });
    let prevV7 = v7Gen();
    for (let i = 1; i < 10000; i++) {
      const curr = v7Gen();
      expect(prevV7 < curr).toBe(true);
      prevV7 = curr;
    }

    let t2 = 1000;
    const ulidGen = ulidGenerator({ now: () => Math.floor(t2++ / 10) });
    let prevUlid = ulidGen();
    for (let i = 1; i < 10000; i++) {
      const curr = ulidGen();
      expect(prevUlid < curr).toBe(true);
      prevUlid = curr;
    }
  });
});

describe('README examples', () => {
  it('runs every README usage snippet', () => {
    const r6 = () => new Uint8Array([0, 1, 2, 3, 4, 5]);

    const id4 = uuidV4();
    expect(id4).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(uuidV7({ now: () => 1645557742000, random: fixed10 })).toBe(
      '017f22e2-79b0-7cc3-98c4-dc0c0c07398f',
    );
    expect(ulid({ now: () => 0, random: zeros10 })).toBe('00000000000000000000000000');
    expect(nanoid()).toHaveLength(21);
    expect(nanoid(5, { alphabet: 'abcd', random: r6 })).toBe('abcda');

    const nextV7 = uuidV7Generator();
    const v7a = nextV7();
    const v7b = nextV7();
    expect(v7a < v7b).toBe(true);

    const nextUlid = ulidGenerator();
    const u1 = nextUlid();
    const u2 = nextUlid();
    expect(u1 < u2).toBe(true);
  });
});
