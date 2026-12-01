// Spec:
//   plural(word, count?): string       plural form; count of 1 or -1 gives the singular
//   singular(word): string             singular form
//   isPlural(word) / isSingular(word)  uncountables are both; blank is neither
//   pluralize(word, count, inclusive?) singular for 1/-1 else plural; inclusive prefixes "<count> "
// Only the last whitespace-delimited word changes; casing (lower, Title, UPPER) is preserved.
// Errors: TypeError for a non-string word or a non-integer count.
// Same vectors as packages/py/pluralize/tests/test_pluralize.py.
import { describe, expect, it } from 'vitest';
import { COMPOUND_TAILS, ES_O, IRREGULAR, UNCOUNTABLE } from '../src/data';
import { isPlural, isSingular, plural, pluralize, singular } from '../src/index';

const pluralVectors: Array<[string, string]> = [
  ['apple', 'apples'],
  ['bus', 'buses'],
  ['box', 'boxes'],
  ['buzz', 'buzzes'],
  ['church', 'churches'],
  ['dish', 'dishes'],
  ['city', 'cities'],
  ['day', 'days'],
  ['key', 'keys'],
  ['boy', 'boys'],
  ['baby', 'babies'],
  ['wolf', 'wolves'],
  ['knife', 'knives'],
  ['roof', 'roofs'],
  ['chief', 'chiefs'],
  ['photo', 'photos'],
  ['piano', 'pianos'],
  ['hero', 'heroes'],
  ['shoe', 'shoes'],
  ['person', 'people'],
  ['Person', 'People'],
  ['PERSON', 'PEOPLE'],
  ['blue whale', 'blue whales'],
  ['Old Man', 'Old Men'],
  ['sheep', 'sheep'],
  ['fish', 'fish'],
  ['news', 'news'],
  ['Information', 'Information'],
  ['EQUIPMENT', 'EQUIPMENT'],
  ['iPhone', 'iPhones'],
  ['cactus', 'cacti'],
  ['class', 'classes'],
  ['quiz', 'quizzes'],
  ['ox', 'oxen'],
  ['tax', 'taxes'],
  ['lens', 'lenses'],
  ['analysis', 'analyses'],
  ['criterion', 'criteria'],
  ['toy', 'toys'],
  ['Mouse', 'Mice'],
  ['wish', 'wishes'],
  ['glass', 'glasses'],
  ['life', 'lives'],
  ['goose', 'geese'],
  ['tooth', 'teeth'],
  ['foot', 'feet'],
  ['woman', 'women'],
  ['child', 'children'],
  ['series', 'series'],
  ['species', 'species'],
  ['rice', 'rice'],
  ['DAY', 'DAYS'],
  ['apples', 'apples'],
  ['people', 'people'],
  ['A', 'As'],
  ['x', 'xes'],
  ['day2', 'day2s'],
  ['Ünicode', 'Ünicodes'],
  ['policeman', 'policemen'],
  ['Policeman', 'Policemen'],
  ['POLICEMAN', 'POLICEMEN'],
  ['PoliceMan', 'PoliceMen'],
  ['spokeswoman', 'spokeswomen'],
  ['salesperson', 'salespeople'],
  ['grandchild', 'grandchildren'],
  ['bigfoot', 'bigfeet'],
  ['eyetooth', 'eyeteeth'],
  ['dormouse', 'dormice'],
  ['fireman', 'firemen'],
  ['chairman', 'chairmen'],
  ['policemen', 'policemen'],
  ['human', 'humans'],
  ['German', 'Germans'],
  ['roman', 'romans'],
  ['shaman', 'shamans'],
  ['talisman', 'talismans'],
  ['caiman', 'caimans'],
  ['ottoman', 'ottomans'],
  ['walkman', 'walkmans'],
  ['cayman', 'caymans'],
  ['desman', 'desmans'],
  ['superhuman', 'superhumans'],
  ['mongoose', 'mongooses'],
  ['specimen', 'specimens'],
  ['omen', 'omens'],
  ['abdomen', 'abdomens'],
  ['good man', 'good men'],
  ['', ''],
  ['   ', '   '],
  ['apple ', 'apples '],
  ['  big dog', '  big dogs'],
  ['big  dog\n', 'big  dogs\n'],
];

const singularVectors: Array<[string, string]> = [
  ['apples', 'apple'],
  ['buses', 'bus'],
  ['cases', 'case'],
  ['houses', 'house'],
  ['boxes', 'box'],
  ['churches', 'church'],
  ['babies', 'baby'],
  ['days', 'day'],
  ['movies', 'movie'],
  ['heroes', 'hero'],
  ['shoes', 'shoe'],
  ['toes', 'toe'],
  ['people', 'person'],
  ['PEOPLE', 'PERSON'],
  ['People', 'Person'],
  ['bacteria', 'bacterium'],
  ['quizzes', 'quiz'],
  ['buzzes', 'buzz'],
  ['glasses', 'glass'],
  ['classes', 'class'],
  ['class', 'class'],
  ['bus', 'bus'],
  ['apple', 'apple'],
  ['sheep', 'sheep'],
  ['wives', 'wife'],
  ['caves', 'cave'],
  ['sizes', 'size'],
  ['pies', 'pie'],
  ['Cities', 'City'],
  ['red cars', 'red car'],
  ['data', 'datum'],
  ['oxen', 'ox'],
  ['analyses', 'analysis'],
  ['scissors', 'scissors'],
  ['s', 's'],
  ['gas', 'gas'],
  ['potatoes', 'potato'],
  ['iPhones', 'iPhone'],
  ['trays', 'tray'],
  ['', ''],
  ['Blue Whales', 'Blue Whale'],
  ['policemen', 'policeman'],
  ['Policemen', 'Policeman'],
  ['POLICEMEN', 'POLICEMAN'],
  ['salespeople', 'salesperson'],
  ['grandchildren', 'grandchild'],
  ['spokeswomen', 'spokeswoman'],
  ['bigfeet', 'bigfoot'],
  ['eyeteeth', 'eyetooth'],
  ['dormice', 'dormouse'],
  ['humans', 'human'],
  ['Germans', 'German'],
  ['superhumans', 'superhuman'],
  ['mongooses', 'mongoose'],
  ['specimen', 'specimen'],
  ['omens', 'omen'],
  ['abdomens', 'abdomen'],
  ['policeman', 'policeman'],
];

const isVectors: Array<[string, boolean, boolean]> = [
  ['apples', true, false],
  ['apple', false, true],
  ['people', true, false],
  ['person', false, true],
  ['sheep', true, true],
  ['news', true, true],
  ['bus', false, true],
  ['buses', true, false],
  ['class', false, true],
  ['classes', true, false],
  ['blue whales', true, false],
  ['Blue Whale', false, true],
  ['', false, false],
  ['  ', false, false],
  ['CITIES', true, false],
];

const countVectors: Array<[string, number, string]> = [
  ['apple', 1, 'apple'],
  ['apples', 1, 'apple'],
  ['apple', -1, 'apple'],
  ['apple', 0, 'apples'],
  ['apple', 2, 'apples'],
  ['apple', -2, 'apples'],
  ['person', 1, 'person'],
  ['people', 1, 'person'],
  ['Person', 5, 'People'],
  ['sheep', 3, 'sheep'],
  ['apple', 1000000, 'apples'],
];

const inclusiveVectors: Array<[string, number, string]> = [
  ['apple', 1, '1 apple'],
  ['apple', 3, '3 apples'],
  ['apple', 0, '0 apples'],
  ['apple', -1, '-1 apple'],
  ['Person', 2, '2 People'],
  ['blue whale', 7, '7 blue whales'],
];

describe('plural', () => {
  it.each(pluralVectors)('%j -> %j', (input, expected) => {
    expect(plural(input)).toBe(expected);
  });

  it.each(countVectors)('plural(%j, %j) -> %j', (word, count, expected) => {
    expect(plural(word, count)).toBe(expected);
  });

  it('README example', () => {
    expect(plural('person')).toBe('people');
    expect(plural('Person')).toBe('People');
    expect(plural('blue whale')).toBe('blue whales');
    expect(plural('apple', 1)).toBe('apple');
    expect(plural('apple', 2)).toBe('apples');
  });

  it('handles very large input', () => {
    const prefix = 'a '.repeat(100_000);
    expect(plural(`${prefix}cat`)).toBe(`${prefix}cats`);
  });

  it('rejects invalid input', () => {
    expect(() => plural(1 as unknown as string)).toThrow(TypeError);
    expect(() => plural(null as unknown as string)).toThrow(/null/);
    expect(() => plural('a', 1.5)).toThrow(TypeError);
    expect(() => plural('a', Number.NaN)).toThrow(TypeError);
    expect(() => plural('a', '1' as unknown as number)).toThrow(TypeError);
    expect(() => plural('a', null as unknown as number)).toThrow(TypeError);
  });
});

describe('singular', () => {
  it.each(singularVectors)('%j -> %j', (input, expected) => {
    expect(singular(input)).toBe(expected);
  });

  it('README example', () => {
    expect(singular('people')).toBe('person');
    expect(singular('Cities')).toBe('City');
    expect(singular('sheep')).toBe('sheep');
  });

  it('rejects non-strings', () => {
    expect(() => singular(undefined as unknown as string)).toThrow(TypeError);
  });
});

describe('round trip', () => {
  it.each(IRREGULAR)('%s <-> %s', (s, p) => {
    expect(plural(s)).toBe(p);
    expect(singular(p)).toBe(s);
    expect(plural(p)).toBe(p);
    expect(singular(s)).toBe(s);
    expect(isSingular(s)).toBe(true);
    expect(isPlural(p)).toBe(true);
    expect(plural(s.toUpperCase())).toBe(p.toUpperCase());
    expect(singular(`Big ${p}`)).toBe(`Big ${s}`);
  });

  it.each([...UNCOUNTABLE])('%s is uncountable', (w) => {
    expect(plural(w)).toBe(w);
    expect(singular(w)).toBe(w);
    expect(isPlural(w)).toBe(true);
    expect(isSingular(w)).toBe(true);
  });

  it.each([...ES_O])('%s takes -es', (w) => {
    expect(plural(w)).toBe(`${w}es`);
    expect(singular(`${w}es`)).toBe(w);
  });

  it.each(COMPOUND_TAILS)('compound tail %s <-> %s', (s, p) => {
    expect(plural(`super${s}`)).toBe(`super${p}`);
    expect(singular(`super${p}`)).toBe(`super${s}`);
    expect(plural(`Super${s}`)).toBe(`Super${p}`);
    expect(isPlural(`super${p}`)).toBe(true);
    expect(isSingular(`super${s}`)).toBe(true);
  });

  it('has disjoint tables', () => {
    for (const [s, p] of IRREGULAR) {
      expect(UNCOUNTABLE.has(s)).toBe(false);
      expect(UNCOUNTABLE.has(p)).toBe(false);
    }
  });
});

describe('isPlural / isSingular', () => {
  it.each(isVectors)('%j -> plural %j, singular %j', (input, pl, sg) => {
    expect(isPlural(input)).toBe(pl);
    expect(isSingular(input)).toBe(sg);
  });

  it('README example', () => {
    expect(isPlural('apples')).toBe(true);
    expect(isSingular('apples')).toBe(false);
    expect(isSingular('sheep')).toBe(true);
  });

  it('rejects non-strings', () => {
    expect(() => isPlural(1 as unknown as string)).toThrow(TypeError);
    expect(() => isSingular(1 as unknown as string)).toThrow(TypeError);
  });
});

describe('pluralize', () => {
  it.each(countVectors)('pluralize(%j, %j) -> %j', (word, count, expected) => {
    expect(pluralize(word, count)).toBe(expected);
  });

  it.each(inclusiveVectors)('inclusive %j %j -> %j', (word, count, expected) => {
    expect(pluralize(word, count, true)).toBe(expected);
  });

  it('README example', () => {
    expect(pluralize('apple', 1, true)).toBe('1 apple');
    expect(pluralize('apple', 3, true)).toBe('3 apples');
    expect(pluralize('apple', 0)).toBe('apples');
  });

  it('rejects invalid input', () => {
    expect(() => pluralize(1 as unknown as string, 1)).toThrow(TypeError);
    expect(() => pluralize('a', 1.5)).toThrow(TypeError);
    expect(() => pluralize('a', undefined as unknown as number)).toThrow(TypeError);
    expect(() => pluralize('a', Number.POSITIVE_INFINITY)).toThrow(TypeError);
  });
});
