import { describe, expect, test } from 'bun:test';
import { merge3 } from '../src/lib/merge';

const node = (id: string, x = 0, extra: object = {}) => ({ id, k: 'machine', recipe: 'iron', x, y: 0, ...extra });
const link = (id: string, a: string, b: string) => ({ id, a, ap: 0, b, bp: 0 });
const model = (nodes: object[], links: object[], seq: number) => ({ v: 1, calc: 'basic', nodes, links, seq });

describe('merge3', () => {
  test('a side that did not change takes the other side', () => {
    const base = { a: 1, b: [1, 2] };
    expect(merge3(base, base, { a: 2, b: [1, 2] })).toEqual({ value: { a: 2, b: [1, 2] }, clashes: 0 });
    expect(merge3(base, { a: 3, b: [1, 2] }, base)).toEqual({ value: { a: 3, b: [1, 2] }, clashes: 0 });
  });

  test('different fields of one object both come through', () => {
    const r = merge3({ a: 1, b: 1 }, { a: 2, b: 1 }, { a: 1, b: 9 });
    expect(r).toEqual({ value: { a: 2, b: 9 }, clashes: 0 });
  });

  test('the same field changed on both sides: mine stands and it is counted', () => {
    const r = merge3({ tier: 3 }, { tier: 5 }, { tier: 7 });
    expect(r).toEqual({ value: { tier: 5 }, clashes: 1 });
  });

  test('both changing a field to the same thing is no clash', () => {
    expect(merge3({ t: 1 }, { t: 2 }, { t: 2 }).clashes).toBe(0);
  });

  test('lists of objects with an id merge by id: each side’s additions and edits are kept', () => {
    const base = { plans: [{ id: 'p1', name: 'A' }] };
    const mine = {
      plans: [
        { id: 'p1', name: 'A2' },
        { id: 'p2', name: 'Mine' },
      ],
    };
    const theirs = {
      plans: [
        { id: 'p1', name: 'A' },
        { id: 'p3', name: 'Theirs' },
      ],
    };
    const r = merge3(base, mine, theirs);
    expect(r.value.plans.map((p) => p.id)).toEqual(['p1', 'p2', 'p3']);
    expect(r.value.plans[0].name).toBe('A2');
    expect(r.clashes).toBe(0);
  });

  test('removed on one side and untouched on the other goes; changed on the other it stays and is counted', () => {
    const base = {
      l: [
        { id: 'a', v: 1 },
        { id: 'b', v: 1 },
      ],
    };
    const r = merge3(
      base,
      { l: [{ id: 'b', v: 1 }] },
      {
        l: [
          { id: 'a', v: 1 },
          { id: 'b', v: 1 },
        ],
      },
    );
    expect(r.value.l.map((x) => x.id)).toEqual(['b']);
    expect(r.clashes).toBe(0);
    const edited = merge3(
      base,
      {
        l: [
          { id: 'a', v: 2 },
          { id: 'b', v: 1 },
        ],
      },
      { l: [{ id: 'b', v: 1 }] },
    );
    expect(edited.value.l.map((x) => x.id)).toEqual(['a', 'b']);
    expect(edited.clashes).toBe(1);
    // This side removed it and they edited it: it stays removed.
    const gone = merge3(
      base,
      { l: [{ id: 'b', v: 1 }] },
      {
        l: [
          { id: 'a', v: 5 },
          { id: 'b', v: 1 },
        ],
      },
    );
    expect(gone.value.l.map((x) => x.id)).toEqual(['b']);
    expect(gone.clashes).toBe(1);
  });

  test('products and things on hand (no id, named by their item) merge by item', () => {
    const base = { targets: [{ item: 'a', rate: 1 }] };
    const mine = {
      targets: [
        { item: 'a', rate: 1 },
        { item: 'b', rate: 2 },
      ],
    };
    const theirs = {
      targets: [
        { item: 'a', rate: 9 },
        { item: 'c', rate: 3 },
      ],
    };
    const r = merge3(base, mine, theirs);
    expect(r.value.targets).toEqual([
      { item: 'a', rate: 9 },
      { item: 'b', rate: 2 },
      { item: 'c', rate: 3 },
    ]);
    expect(r.clashes).toBe(0);
  });

  test('lists of words merge as sets', () => {
    const r = merge3({ unlocked: ['a', 'b'] }, { unlocked: ['a', 'b', 'c'] }, { unlocked: ['b', 'd'] });
    expect(r.value.unlocked.sort()).toEqual(['b', 'c', 'd']);
    expect(r.clashes).toBe(0);
  });

  test('other lists (positions) are one value', () => {
    const r = merge3({ p: [1, 2] }, { p: [3, 2] }, { p: [1, 9] });
    expect(r.value.p).toEqual([3, 2]);
    expect(r.clashes).toBe(1);
  });

  test('a hand-built floor: cards and belts added on both devices are all there, and belts follow their cards', () => {
    const base = model([node('n1')], [], 2);
    // Both devices hand out n2 and l1 to different things.
    const mine = model([node('n1'), node('n2', 10, { recipe: 'copper' })], [link('l1', 'n1', 'n2')], 3);
    const theirs = model([node('n1'), node('n2', 99, { recipe: 'steel' }), node('n3')], [link('l1', 'n2', 'n3')], 4);
    const { value, clashes } = merge3(base, mine, theirs);
    expect(clashes).toBe(0);
    expect(value.nodes.length).toBe(4);
    expect(value.seq).toBe(4);
    const ids = new Set(value.nodes.map((n) => n.id as string));
    expect(ids.size).toBe(4);
    // Mine stays n2; theirs moved aside, and its belt now joins the moved card to n3.
    expect(value.nodes.find((n) => n.id === 'n2')).toMatchObject({ recipe: 'copper' });
    const steel = value.nodes.find((n) => n.recipe === 'steel')!;
    expect(steel.id).not.toBe('n2');
    expect(value.links.length).toBe(2);
    expect(value.links.every((l) => ids.has(l.a as string) && ids.has(l.b as string))).toBe(true);
    expect(value.links.some((l) => l.a === steel.id && l.b === 'n3')).toBe(true);
  });

  test('two people moving different cards of one floor both keep their moves', () => {
    const base = model([node('n1', 0), node('n2', 0)], [link('l1', 'n1', 'n2')], 3);
    const mine = model([node('n1', 50), node('n2', 0)], [link('l1', 'n1', 'n2')], 3);
    const theirs = model([node('n1', 0), node('n2', 70)], [link('l1', 'n1', 'n2')], 3);
    const { value, clashes } = merge3(base, mine, theirs);
    expect(clashes).toBe(0);
    expect(value.nodes.map((n) => n.x)).toEqual([50, 70]);
  });
});
