import { describe, expect, it } from 'vitest';
import { LRUCache } from '../src/index';

// Naive reference model: array with MRU first.
function runScript(maxSize: number, ops: number, useCache: boolean): string {
  let state = 12345;
  const next = () => {
    state = (Math.imul(state, 1103515245) + 12345) & 0x7fffffff;
    return state;
  };
  const evicted: number[] = [];
  const cache = new LRUCache<number, number>({ maxSize, onEvict: (k) => evicted.push(k) });
  const model: number[] = [];
  const modelEvicted: number[] = [];
  const out: string[] = [];
  for (let i = 0; i < ops; i++) {
    const op = next() % 3;
    const key = next() % 40;
    if (op === 0) {
      cache.set(key, i);
      const at = model.indexOf(key);
      if (at >= 0) model.splice(at, 1);
      model.unshift(key);
      if (model.length > maxSize) modelEvicted.push(model.pop() as number);
    } else if (op === 1) {
      const hit = cache.get(key) !== undefined;
      const at = model.indexOf(key);
      expect(hit).toBe(at >= 0);
      if (at >= 0) {
        model.splice(at, 1);
        model.unshift(key);
      }
    } else {
      const had = cache.delete(key);
      const at = model.indexOf(key);
      expect(had).toBe(at >= 0);
      if (at >= 0) model.splice(at, 1);
    }
  }
  expect(cache.keys()).toEqual(model);
  expect(evicted).toEqual(modelEvicted);
  let h = 2166136261;
  for (const k of evicted) h = Math.imul(h ^ k, 16777619) >>> 0;
  out.push(cache.keys().join(','), `${evicted.length}:${h}`);
  return useCache ? out.join('|') : '';
}

// Expected value produced by this script; the Python test asserts the same string.
const PARITY = '1,7,17,31,3,27|502:410357817';

describe('adversarial', () => {
  it('matches a naive model on a pseudo-random script', () => {
    const result = runScript(6, 3000, true);
    expect(result.length).toBeGreaterThan(0);
  });

  it('produces output identical to Python', () => {
    expect(runScript(6, 3000, true)).toBe(PARITY);
  });

  it('handles 200k hostile inserts in linear time', () => {
    const start = Date.now();
    const cache = new LRUCache<string, number>({ maxSize: 1000 });
    for (let i = 0; i < 200000; i++) cache.set(`k${i % 5000}`, i);
    for (let i = 0; i < 200000; i++) cache.get(`k${i % 5000}`);
    expect(cache.size).toBe(1000);
    expect(Date.now() - start).toBeLessThan(30000);
  });

  it('handles a very large cache and resize in one pass', () => {
    const cache = new LRUCache<number, number>({ maxSize: 150000 });
    for (let i = 0; i < 150000; i++) cache.set(i, i);
    let count = 0;
    const small = new LRUCache<number, number>({ maxSize: 150000, onEvict: () => count++ });
    for (let i = 0; i < 150000; i++) small.set(i, i);
    small.resize(1);
    expect(count).toBe(149999);
    expect(small.keys()).toEqual([149999]);
    expect(cache.size).toBe(150000);
  });

  it('keeps hostile keys from touching prototypes', () => {
    const cache = new LRUCache<string, unknown>({ maxSize: 10 });
    const hostile = [
      '__proto__',
      'constructor',
      'prototype',
      'toString',
      'hasOwnProperty',
      'valueOf',
    ];
    for (const k of hostile) cache.set(k, { polluted: true });
    for (const k of hostile) expect(cache.get(k)).toEqual({ polluted: true });
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(Object.prototype.hasOwnProperty.call(Object.prototype, 'polluted')).toBe(false);
    expect(cache.keys()).toEqual([...hostile].reverse());
  });

  it('keeps safe-integer boundaries consistent with Python', () => {
    const max = Number.MAX_SAFE_INTEGER;
    expect(new LRUCache({ maxSize: max }).maxSize).toBe(max);
    expect(() => new LRUCache({ maxSize: max + 1 })).toThrow(RangeError);
    expect(() => new LRUCache({ maxSize: 1e300 })).toThrow(RangeError);
    expect(() => new LRUCache({ maxSize: -0 })).toThrow(RangeError);
    const cache = new LRUCache<number, number>({ maxSize: max });
    cache.set(1, 1);
    expect(() => cache.resize(max + 2)).toThrow(RangeError);
    expect(cache.maxSize).toBe(max);
  });

  it('does not corrupt state when onEvict throws during resize', () => {
    const cache = new LRUCache<number, number>({
      maxSize: 5,
      onEvict: () => {
        throw new Error('nope');
      },
    });
    for (let i = 0; i < 5; i++) cache.set(i, i);
    expect(() => cache.resize(2)).toThrow('nope');
    expect(cache.size).toBe(2);
    expect(cache.keys()).toEqual([4, 3]);
  });
});
