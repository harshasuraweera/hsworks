// Same vectors as packages/py/lru-lite/tests/test_lru_lite.py.
import { describe, expect, it } from 'vitest';
import { LRUCache } from '../src/index';

type Ev = [string, number];

function make(maxSize = 2) {
  const evicted: Ev[] = [];
  const cache = new LRUCache<string, number>({
    maxSize,
    onEvict: (k, v) => {
      evicted.push([k, v]);
    },
  });
  return { cache, evicted };
}

describe('shared vectors', () => {
  it('walks the maxSize 2 scenario', () => {
    const { cache, evicted } = make();
    cache.set('a', 1).set('b', 2);
    expect(cache.keys()).toEqual(['b', 'a']);
    expect(cache.size).toBe(2);
    expect(cache.get('a')).toBe(1);
    expect(cache.keys()).toEqual(['a', 'b']);
    cache.set('c', 3);
    expect(evicted).toEqual([['b', 2]]);
    expect(cache.keys()).toEqual(['c', 'a']);
    expect(cache.has('b')).toBe(false);
    expect(cache.peek('a')).toBe(1);
    expect(cache.keys()).toEqual(['c', 'a']);
    cache.set('a', 9);
    expect(evicted).toHaveLength(1);
    expect(cache.keys()).toEqual(['a', 'c']);
    expect(cache.get('a')).toBe(9);
    expect(cache.delete('c')).toBe(true);
    expect(cache.delete('c')).toBe(false);
    expect(evicted).toHaveLength(1);
  });

  it('miss has no side effects', () => {
    const { cache } = make();
    cache.set('a', 1).set('b', 2);
    expect(cache.get('z')).toBeUndefined();
    expect(cache.peek('z')).toBeUndefined();
    expect(cache.keys()).toEqual(['b', 'a']);
  });

  it('maxSize 1 evicts the previous key', () => {
    const { cache, evicted } = make(1);
    cache.set('a', 1).set('b', 2);
    expect(evicted).toEqual([['a', 1]]);
    expect(cache.keys()).toEqual(['b']);
  });

  it('resize smaller evicts LRU first', () => {
    const { cache, evicted } = make(3);
    cache.set('a', 1).set('b', 2).set('c', 3);
    cache.resize(1);
    expect(evicted).toEqual([
      ['a', 1],
      ['b', 2],
    ]);
    expect(cache.keys()).toEqual(['c']);
    expect(cache.maxSize).toBe(1);
  });

  it('resize larger delays eviction', () => {
    const { cache, evicted } = make(3);
    cache.set('a', 1).set('b', 2).set('c', 3);
    cache.resize(5);
    cache.set('d', 4).set('e', 5);
    expect(evicted).toEqual([]);
    cache.set('f', 6);
    expect(evicted).toEqual([['a', 1]]);
    expect(cache.size).toBe(5);
    expect(cache.keys()).toEqual(['f', 'e', 'd', 'c', 'b']);
  });

  it('treats __proto__ as an ordinary key', () => {
    const cache = new LRUCache<string, number>({ maxSize: 5 });
    cache.set('__proto__', 1).set('constructor', 2).set('prototype', 3);
    expect(cache.get('__proto__')).toBe(1);
    expect(cache.get('constructor')).toBe(2);
    expect(cache.get('prototype')).toBe(3);
    expect(Object.getPrototypeOf({})).toBe(Object.prototype);
    expect(({} as Record<string, unknown>).constructor).toBe(Object);
    expect(Object.keys(Object.prototype)).toEqual([]);
  });

  it('stores undefined values', () => {
    const cache = new LRUCache<string, number | undefined>({ maxSize: 2 });
    cache.set('k', undefined);
    expect(cache.has('k')).toBe(true);
    expect(cache.get('k')).toBeUndefined();
    expect(cache.peek('k')).toBeUndefined();
  });

  it('clear empties without callbacks', () => {
    const { cache, evicted } = make();
    cache.set('a', 1).set('b', 2);
    cache.clear();
    expect(cache.size).toBe(0);
    expect(cache.keys()).toEqual([]);
    expect(evicted).toEqual([]);
  });

  it('propagates onEvict errors with consistent state', () => {
    const cache = new LRUCache<string, number>({
      maxSize: 2,
      onEvict: () => {
        throw new Error('boom');
      },
    });
    cache.set('a', 1).set('b', 2).get('a');
    expect(() => cache.set('c', 3)).toThrow('boom');
    expect(cache.keys()).toEqual(['c', 'a']);
  });

  it('keeps the newest entries after 100000 inserts', () => {
    const cache = new LRUCache<number, number>({ maxSize: 100 });
    for (let i = 0; i < 100000; i++) cache.set(i, i);
    expect(cache.size).toBe(100);
    expect(cache.keys()[0]).toBe(99999);
    expect(cache.keys()[99]).toBe(99900);
  });
});

describe('errors', () => {
  it.each([0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, 2 ** 53])(
    'maxSize %s throws RangeError',
    (n) => {
      expect(() => new LRUCache({ maxSize: n })).toThrow(RangeError);
      expect(() => new LRUCache({ maxSize: 1 }).resize(n)).toThrow(RangeError);
    },
  );

  it('accepts the largest safe integer', () => {
    expect(new LRUCache({ maxSize: 2 ** 53 - 1 }).maxSize).toBe(2 ** 53 - 1);
  });

  it.each(['3', null, undefined, true, {}])('maxSize %j throws TypeError', (v) => {
    expect(() => new LRUCache({ maxSize: v as never })).toThrow(TypeError);
    expect(() => new LRUCache({ maxSize: 1 }).resize(v as never)).toThrow(TypeError);
  });

  it('rejects bad options and onEvict', () => {
    expect(() => new LRUCache(undefined as never)).toThrow(TypeError);
    expect(() => new LRUCache(null as never)).toThrow(TypeError);
    expect(() => new LRUCache({ maxSize: 1, onEvict: 'x' as never })).toThrow(TypeError);
    expect(() => new LRUCache({ maxSize: 1, onEvict: null as never })).toThrow(TypeError);
    expect(() => new LRUCache({ maxSize: 1, onEvict: undefined })).not.toThrow();
  });
});

describe('edge cases', () => {
  it('replacing the LRU key promotes it without eviction', () => {
    const { cache, evicted } = make();
    cache.set('a', 1).set('b', 2).set('a', 5);
    expect(cache.keys()).toEqual(['a', 'b']);
    expect(evicted).toEqual([]);
  });

  it('delete the LRU then set does not evict', () => {
    const { cache, evicted } = make();
    cache.set('a', 1).set('b', 2);
    cache.delete('a');
    cache.set('c', 3);
    expect(evicted).toEqual([]);
    expect(cache.keys()).toEqual(['c', 'b']);
  });

  it('callback may read and write the cache', () => {
    const seen: unknown[] = [];
    const cache: LRUCache<string, number> = new LRUCache<string, number>({
      maxSize: 2,
      onEvict: (k) => {
        seen.push(cache.keys(), cache.has(k), cache.size);
      },
    });
    cache.set('a', 1).set('b', 2).set('c', 3);
    expect(seen).toEqual([['c', 'b'], false, 2]);
  });

  it('uses Map key semantics', () => {
    const cache = new LRUCache<unknown, string>({ maxSize: 10 });
    const obj = {};
    cache.set(Number.NaN, 'x').set(-0, 'z').set(obj, 'o');
    expect(cache.get(Number.NaN)).toBe('x');
    expect(cache.get(0)).toBe('z');
    expect(cache.get({})).toBeUndefined();
    expect(cache.get(obj)).toBe('o');
    expect(cache.values()).toEqual(['o', 'z', 'x']);
    expect(cache.entries()[0]).toEqual([obj, 'o']);
  });

  it('snapshots are independent', () => {
    const { cache } = make();
    cache.set('a', 1);
    const keys = cache.keys();
    keys.push('zzz');
    expect(cache.keys()).toEqual(['a']);
  });
});

describe('README example', () => {
  it('matches the documented output', () => {
    const log: unknown[] = [];
    const cache = new LRUCache<string, number>({
      maxSize: 2,
      onEvict: (k, v) => log.push(['evicted', k, v]),
    });
    cache.set('a', 1).set('b', 2);
    expect(cache.get('a')).toBe(1);
    cache.set('c', 3);
    expect(log).toEqual([['evicted', 'b', 2]]);
    expect(cache.keys()).toEqual(['c', 'a']);
    expect(cache.entries()).toEqual([
      ['c', 3],
      ['a', 1],
    ]);
    expect(cache.values()).toEqual([3, 1]);
    cache.resize(1);
    expect(cache.keys()).toEqual(['c']);
  });
});
