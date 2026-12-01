// Adversarial tests for pluralize. Parity vectors are mirrored in
// packages/py/pluralize/tests/test_adversarial.py and must stay identical.
import { describe, expect, it } from 'vitest';
import { isPlural, isSingular, plural, pluralize, singular } from '../src/index';

// biome-ignore lint/suspicious/noExplicitAny: deliberately invalid arguments
type Loose = any;

// [input, plural(input), singular(input), isPlural(input), isSingular(input)]
const VECTORS: [string, string, string, boolean, boolean][] = [
  ['apple', 'apples', 'apple', false, true],
  ['Apple', 'Apples', 'Apple', false, true],
  ['APPLE', 'APPLES', 'APPLE', false, true],
  ['person', 'people', 'person', false, true],
  ['people', 'people', 'person', true, false],
  ['Person', 'People', 'Person', false, true],
  ['child', 'children', 'child', false, true],
  ['children', 'children', 'child', true, false],
  ['grandchild', 'grandchildren', 'grandchild', false, true],
  ['policeman', 'policemen', 'policeman', false, true],
  ['Policemen', 'Policemen', 'Policeman', true, false],
  ['salesperson', 'salespeople', 'salesperson', false, true],
  ['human', 'humans', 'human', false, true],
  ['humans', 'humans', 'human', true, false],
  ['german', 'germans', 'german', false, true],
  ['shaman', 'shamans', 'shaman', false, true],
  ['specimen', 'specimens', 'specimen', false, true],
  ['omen', 'omens', 'omen', false, true],
  ['mouse', 'mice', 'mouse', false, true],
  ['dormouse', 'dormice', 'dormouse', false, true],
  ['goose', 'geese', 'goose', false, true],
  ['mongoose', 'mongooses', 'mongoose', false, true],
  ['tooth', 'teeth', 'tooth', false, true],
  ['foot', 'feet', 'foot', false, true],
  ['ox', 'oxen', 'ox', false, true],
  ['cactus', 'cacti', 'cactus', false, true],
  ['cacti', 'cacti', 'cactus', true, false],
  ['analysis', 'analyses', 'analysis', false, true],
  ['basis', 'bases', 'basis', false, true],
  ['bases', 'bases', 'basis', true, false],
  ['crisis', 'crises', 'crisis', false, true],
  ['criterion', 'criteria', 'criterion', false, true],
  ['datum', 'data', 'datum', false, true],
  ['data', 'data', 'datum', true, false],
  ['sheep', 'sheep', 'sheep', true, true],
  ['fish', 'fish', 'fish', true, true],
  ['series', 'series', 'series', true, true],
  ['species', 'species', 'species', true, true],
  ['news', 'news', 'news', true, true],
  ['information', 'information', 'information', true, true],
  ['city', 'cities', 'city', false, true],
  ['cities', 'cities', 'city', true, false],
  ['day', 'days', 'day', false, true],
  ['boy', 'boys', 'boy', false, true],
  ['key', 'keys', 'key', false, true],
  ['toy', 'toys', 'toy', false, true],
  ['box', 'boxes', 'box', false, true],
  ['boxes', 'boxes', 'box', true, false],
  ['bus', 'buses', 'bus', false, true],
  ['quiz', 'quizzes', 'quiz', false, true],
  ['fez', 'fezzes', 'fez', false, true],
  ['whiz', 'whizzes', 'whiz', false, true],
  ['church', 'churches', 'church', false, true],
  ['dish', 'dishes', 'dish', false, true],
  ['knife', 'knives', 'knife', false, true],
  ['wife', 'wives', 'wife', false, true],
  ['leaf', 'leaves', 'leaf', false, true],
  ['roof', 'roofs', 'roof', false, true],
  ['hero', 'heroes', 'hero', false, true],
  ['potato', 'potatoes', 'potato', false, true],
  ['photo', 'photos', 'photo', false, true],
  ['piano', 'pianos', 'piano', false, true],
  ['blue whale', 'blue whales', 'blue whale', false, true],
  ['  apple  ', '  apples  ', '  apple  ', false, true],
  ['ice cream cone', 'ice cream cones', 'ice cream cone', false, true],
  ['a', 'as', 'a', false, true],
  ['', '', '', false, false],
  ['  ', '  ', '  ', false, false],
  ['café', 'cafés', 'café', false, true],
  ['naïve', 'naïves', 'naïve', false, true],
  ['sheep dog', 'sheep dogs', 'sheep dog', false, true],
];

function time(fn: () => unknown): number {
  const t = performance.now();
  fn();
  return performance.now() - t;
}

describe('README examples', () => {
  it('produces the documented output', () => {
    expect(plural('person')).toBe('people');
    expect(plural('Person')).toBe('People');
    expect(plural('blue whale')).toBe('blue whales');
    expect(plural('apple', 1)).toBe('apple');
    expect(plural('apple', 2)).toBe('apples');
    expect(singular('people')).toBe('person');
    expect(singular('Cities')).toBe('City');
    expect(singular('sheep')).toBe('sheep');
    expect(isPlural('apples')).toBe(true);
    expect(pluralize('apple', 1, true)).toBe('1 apple');
    expect(pluralize('apple', 3, true)).toBe('3 apples');
    expect(pluralize('apple', 0)).toBe('apples');
  });

  it('documents casing and compound behaviour', () => {
    expect(plural('PERSON')).toBe('PEOPLE');
    expect(plural('roof')).toBe('roofs');
    expect(plural('bigfoot')).toBe('bigfeet');
    expect(plural('policeman')).toBe('policemen');
    expect(plural('spokeswoman')).toBe('spokeswomen');
    for (const w of ['human', 'german', 'roman', 'shaman', 'talisman', 'caiman', 'cayman']) {
      expect(plural(w)).toBe(`${w}s`);
    }
    expect(plural('mongoose')).toBe('mongooses');
    for (const w of ['specimen', 'omen', 'abdomen']) expect(singular(w)).toBe(w);
    expect(singular('bases')).toBe('basis');
    expect(singular('data')).toBe('datum');
    for (const w of ['sheep', 'news', 'rice']) {
      expect(isPlural(w)).toBe(true);
      expect(isSingular(w)).toBe(true);
    }
    expect(isPlural('  ')).toBe(false);
    expect(isSingular('')).toBe(false);
  });
});

describe('boundaries', () => {
  it('handles count at the edges', () => {
    expect(plural('apple', 0)).toBe('apples');
    expect(plural('apple', -1)).toBe('apple');
    expect(plural('apple', -2)).toBe('apples');
    expect(plural('apple', Number.MAX_SAFE_INTEGER)).toBe('apples');
    expect(plural('apple', Number.MIN_SAFE_INTEGER)).toBe('apples');
    expect(plural('apple', -0)).toBe('apples');
    expect(pluralize('apple', -1, true)).toBe('-1 apple');
    expect(pluralize('apple', 0, true)).toBe('0 apples');
    expect(pluralize('apple', Number.MAX_SAFE_INTEGER, true)).toBe('9007199254740991 apples');
  });

  it('returns blank input unchanged', () => {
    for (const s of ['', ' ', '\t\n', ' ', '　']) {
      expect(plural(s)).toBe(s);
      expect(singular(s)).toBe(s);
      expect(isPlural(s)).toBe(false);
      expect(isSingular(s)).toBe(false);
    }
  });

  it('keeps single letters and acronyms stable', () => {
    expect(plural('a')).toBe('as');
    expect(plural('A')).toBe('As');
    expect(singular('s')).toBe('s');
    expect(singular('S')).toBe('S');
    expect(singular('as')).toBe('a');
  });
});

describe('wrong types', () => {
  const badWords: unknown[] = [
    null,
    undefined,
    1,
    true,
    {},
    [],
    ['apple'],
    Symbol('x'),
    1n,
    () => 'x',
  ];

  it('throws TypeError for non-string words in every function', () => {
    for (const w of badWords) {
      expect(() => plural(w as Loose)).toThrow(TypeError);
      expect(() => singular(w as Loose)).toThrow(TypeError);
      expect(() => isPlural(w as Loose)).toThrow(TypeError);
      expect(() => isSingular(w as Loose)).toThrow(TypeError);
      expect(() => pluralize(w as Loose, 2)).toThrow(TypeError);
    }
  });

  it('rejects a String object', () => {
    expect(() => plural(new String('apple') as Loose)).toThrow(TypeError);
  });

  it('throws TypeError for counts that are not safe integers', () => {
    const bad: unknown[] = [
      Number.NaN,
      Number.POSITIVE_INFINITY,
      Number.NEGATIVE_INFINITY,
      1.5,
      0.1,
      '1',
      null,
      true,
      2 ** 53,
      -(2 ** 53),
      1n,
      {},
      [],
    ];
    for (const c of bad) {
      expect(() => plural('apple', c as Loose)).toThrow(TypeError);
      expect(() => pluralize('apple', c as Loose)).toThrow(TypeError);
    }
    expect(() => pluralize('apple', undefined as Loose)).toThrow(TypeError);
  });

  it('treats an explicit undefined count as absent for plural', () => {
    expect(plural('apple', undefined)).toBe('apples');
  });
});

describe('Unicode', () => {
  it('only changes the final ASCII suffix and keeps combining marks, emoji and RTL text', () => {
    expect(plural('café')).toBe('cafés');
    expect(plural('café')).toBe('cafés');
    expect(plural('😀')).toBe('😀s');
    expect(plural('😀 box')).toBe('😀 boxes');
    expect(plural('كتاب')).toBe('كتابs');
    expect(plural('שלום')).toBe('שלוםs');
    expect(plural('日本 book')).toBe('日本 books');
    expect(singular('日本 books')).toBe('日本 book');
  });

  it('preserves surrounding Unicode whitespace', () => {
    expect(plural(' box ')).toBe(' boxes ');
    expect(plural('box ')).toBe('boxes ');
    expect(plural('box　')).toBe('boxes　');
    expect(plural('box ')).toBe('boxes ');
    expect(plural('  box  ')).toBe('  boxes  ');
    expect(singular('\tbig\nbuses')).toBe('\tbig\nbus');
  });

  it('does not throw on lone surrogates', () => {
    expect(plural('a\ud800')).toBe('a\ud800s');
    expect(singular('\udfffs')).toBe('\udfff');
  });

  it('keeps casing for Turkish dotted capital I and German sharp s', () => {
    expect(plural('İstanbul')).toBe('İstanbuls');
    expect(plural('straße')).toBe('straßes');
  });
});

describe('very large inputs', () => {
  it('handles a one-million character word and one-million spaces', () => {
    const word = 'a'.repeat(1_000_000);
    expect(plural(word)).toBe(`${word}s`);
    expect(singular(`${word}s`)).toBe(word);
    expect(plural(' '.repeat(1_000_000))).toBe(' '.repeat(1_000_000));
    expect(plural(`${' '.repeat(500_000)}box${' '.repeat(500_000)}`)).toBe(
      `${' '.repeat(500_000)}boxes${' '.repeat(500_000)}`,
    );
  });

  it('handles many short words', () => {
    const text = 'w '.repeat(200_000);
    expect(plural(`${text}cat`)).toBe(`${text}cats`);
    expect(isPlural(`${text}cats`)).toBe(true);
  });

  it('stays linear for one long token followed by a short word', () => {
    // Measured well under 50 ms; the bound leaves generous headroom for slow CI machines.
    expect(time(() => plural(`${'a'.repeat(200_000)} b`))).toBeLessThan(2000);
  });
});

describe('table additions', () => {
  it('pluralizes basis, fez and whiz', () => {
    expect(plural('basis')).toBe('bases');
    expect(singular('bases')).toBe('basis');
    expect(plural('fez')).toBe('fezzes');
    expect(singular('fezzes')).toBe('fez');
    expect(plural('whiz')).toBe('whizzes');
    expect(singular('whizzes')).toBe('whiz');
  });
});

describe('whitespace definition parity', () => {
  // Unicode White_Space includes U+0085 but not U+001C..U+001F or U+FEFF.
  it('does not treat U+001C as whitespace', () => {
    expect(plural('apple')).toBe('apples');
  });

  it('treats U+0085 as trailing whitespace', () => {
    expect(plural('apple')).toBe('apples');
  });

  it('does not treat U+FEFF as whitespace', () => {
    expect(plural('apple﻿')).toBe('apple﻿s');
  });
});

describe('cross-language parity vectors', () => {
  it('matches the expected outputs shared with Python', () => {
    for (const [word, pl, sg, isP, isS] of VECTORS) {
      expect([word, plural(word), singular(word), isPlural(word), isSingular(word)]).toEqual([
        word,
        pl,
        sg,
        isP,
        isS,
      ]);
    }
  });

  it('round-trips regular and irregular table entries', () => {
    for (const w of [
      'person',
      'child',
      'cactus',
      'analysis',
      'leaf',
      'bus',
      'movie',
      'mouse',
      'goose',
      'tooth',
      'foot',
      'man',
      'woman',
    ]) {
      expect(singular(plural(w))).toBe(w);
    }
  });
});
