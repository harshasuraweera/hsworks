// Spec: groupBy / countBy
// Same shared vectors as packages/py/group-by-multi/tests/test_group_by_multi.py.
import { describe, expect, it } from 'vitest';
import { countBy, groupBy } from '../src/index';

interface VecRow {
  t: string;
  y?: number;
}

const r1: VecRow = { t: 'a', y: 1 };
const r2: VecRow = { t: 'b', y: 1 };
const r3: VecRow = { t: 'a', y: 2 };
const r4: VecRow = { t: 'a' };

describe('group-by-multi shared vectors', () => {
  it("groupBy([r1,r2,r3], ['t'])", () => {
    const res = groupBy([r1, r2, r3], ['t']);
    expect(Array.from(res.entries())).toEqual([
      ['a', [r1, r3]],
      ['b', [r2]],
    ]);
  });

  it("groupBy([r1,r2,r3], ['t','y'])", () => {
    const res = groupBy([r1, r2, r3], ['t', 'y']);
    expect(Array.from(res.keys())).toEqual(['a', 'b']);
    expect(Array.from((res.get('a') as Map<string, VecRow[]>).entries())).toEqual([
      ['1', [r1]],
      ['2', [r3]],
    ]);
    expect(Array.from((res.get('b') as Map<string, VecRow[]>).entries())).toEqual([['1', [r2]]]);
  });

  it("groupBy([r1,r2,r3], ['y','t'])", () => {
    const res = groupBy([r1, r2, r3], ['y', 't']);
    expect(Array.from(res.keys())).toEqual(['1', '2']);
    expect(Array.from((res.get('1') as Map<string, VecRow[]>).entries())).toEqual([
      ['a', [r1]],
      ['b', [r2]],
    ]);
    expect(Array.from((res.get('2') as Map<string, VecRow[]>).entries())).toEqual([['a', [r3]]]);
  });

  it("groupBy([], ['t'])", () => {
    const res = groupBy([], ['t']);
    expect(res).toBeInstanceOf(Map);
    expect(res.size).toBe(0);
  });

  it("groupBy([r1,r3], [r => r.y % 2 ? 'odd' : 'even'])", () => {
    const res = groupBy([r1, r3], [(r) => ((r.y ?? 0) % 2 ? 'odd' : 'even')]);
    expect(Array.from(res.entries())).toEqual([
      ['odd', [r1]],
      ['even', [r3]],
    ]);
  });

  it("groupBy([r1,r4], ['y'], {missingKey:'none'})", () => {
    const res = groupBy([r1, r4], ['y'], { missingKey: 'none' });
    expect(Array.from(res.entries())).toEqual([
      ['1', [r1]],
      ['none', [r4]],
    ]);
  });

  it("countBy([r1,r2,r3,r4], ['t'], {missingKey:'x'})", () => {
    const res = countBy([r1, r2, r3, r4], ['t'], { missingKey: 'x' });
    expect(Array.from(res.entries())).toEqual([
      ['a', 3],
      ['b', 1],
    ]);
  });

  it("countBy([r1,r2,r3], ['t','y'])", () => {
    const res = countBy([r1, r2, r3], ['t', 'y']);
    expect(Array.from(res.keys())).toEqual(['a', 'b']);
    expect(Array.from((res.get('a') as Map<string, number>).entries())).toEqual([
      ['1', 1],
      ['2', 1],
    ]);
    expect(Array.from((res.get('b') as Map<string, number>).entries())).toEqual([['1', 1]]);
  });

  it("groupBy([{k:'1'},{k:1}], ['k'])", () => {
    const items = [{ k: '1' }, { k: 1 }];
    const res = groupBy(items, ['k']);
    expect(Array.from(res.entries())).toEqual([['1', [items[0], items[1]]]]);
  });

  it("groupBy([r4], ['y']) throws TypeError", () => {
    expect(() => groupBy([r4], ['y'])).toThrow(TypeError);
  });

  it("groupBy([{k:1.5}], ['k']) throws TypeError", () => {
    expect(() => groupBy([{ k: 1.5 }], ['k'])).toThrow(TypeError);
  });

  it("groupBy([{k:true}], ['k']) throws TypeError", () => {
    expect(() => groupBy([{ k: true }], ['k'])).toThrow(TypeError);
  });

  it('groupBy([r1], []) throws RangeError', () => {
    expect(() => groupBy([r1], [])).toThrow(RangeError);
  });
});

describe('group-by-multi README examples', () => {
  it('matches all README examples', () => {
    const rows = [
      { team: 'a', year: 2023, n: 1 },
      { team: 'b', year: 2023, n: 2 },
      { team: 'a', year: 2024, n: 3 },
    ];

    const byTeam = groupBy(rows, ['team']);
    expect(Array.from(byTeam.entries())).toEqual([
      ['a', [rows[0], rows[2]]],
      ['b', [rows[1]]],
    ]);

    const byTeamYear = groupBy(rows, ['team', 'year']);
    expect(Array.from(byTeamYear.keys())).toEqual(['a', 'b']);
    expect(
      Array.from((byTeamYear.get('a') as Map<string, (typeof rows)[number][]>).entries()),
    ).toEqual([
      ['2023', [rows[0]]],
      ['2024', [rows[2]]],
    ]);
    expect(
      Array.from((byTeamYear.get('b') as Map<string, (typeof rows)[number][]>).entries()),
    ).toEqual([['2023', [rows[1]]]]);

    const counted = countBy(rows, ['team', (r) => (r.n > 1 ? 'big' : 'small')]);
    expect(Array.from(counted.keys())).toEqual(['a', 'b']);
    expect(Array.from((counted.get('a') as Map<string, number>).entries())).toEqual([
      ['small', 1],
      ['big', 1],
    ]);
    expect(Array.from((counted.get('b') as Map<string, number>).entries())).toEqual([['big', 1]]);
  });
});
