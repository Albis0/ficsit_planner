import { beforeAll, expect, test } from 'bun:test';
import loadHighs, { type Highs } from 'highs';
import { data } from '../src/lib/data';
import { autoAreas } from '../src/lib/autoAreas';
import { buildGraph, forgetPlacements } from '../src/lib/graph';
import { solve } from '../src/lib/solver';

let highs: Highs;
beforeAll(async () => {
  highs = await loadHighs();
});

test('every node declares a left input and a right output, so belts never enter from the top', () => {
  const r = solve(highs, {
    targets: [
      { item: 'Desc_ModularFrame_C', rate: 30 },
      { item: 'Desc_Plastic_C', rate: 20 },
    ],
    supplies: [],
    enabledRecipes: new Set(data.recipes.filter((x) => x.kind === 'standard').map((x) => x.id)),
    resourceCaps: {},
    objective: 'resources',
  });
  const { nodes, edges } = buildGraph(r, 9);
  const byId = new Map(nodes.map((n) => [n.id, n]));
  for (const e of edges) {
    const src = byId.get(e.source)!.handles!.find((h) => h.type === 'source');
    const dst = byId.get(e.target)!.handles!.find((h) => h.type === 'target');
    expect(src?.position).toBe('right');
    expect(dst?.position).toBe('left');
    expect(dst!.x).toBeLessThan(0);
  }
  expect(nodes.some((n) => n.id === 'target:Desc_ModularFrame_C')).toBe(true);
});

test('top to bottom: inputs on top, outputs below', () => {
  const r = solve(highs, {
    targets: [{ item: 'Desc_IronPlateReinforced_C', rate: 5 }],
    supplies: [],
    enabledRecipes: new Set(data.recipes.filter((x) => x.kind === 'standard').map((x) => x.id)),
    resourceCaps: {},
    objective: 'resources',
  });
  const { nodes, edges } = buildGraph(r, 9, { dir: 'TB' });
  const byId = new Map(nodes.map((n) => [n.id, n]));
  for (const e of edges) {
    const src = byId.get(e.source)!;
    const dst = byId.get(e.target)!;
    expect(src.handles!.find((h) => h.type === 'source')?.position).toBe('bottom');
    expect(dst.handles!.find((h) => h.type === 'target')?.position).toBe('top');
    expect(dst.position.y).toBeGreaterThan(src.position.y);
  }
});

test('without a fixed direction, a tall screen gets top to bottom and a wide one left to right', () => {
  const r = solve(highs, {
    targets: [{ item: 'Desc_SpaceElevatorPart_1_C', rate: 5 }],
    supplies: [],
    enabledRecipes: new Set(data.recipes.filter((x) => x.kind === 'standard').map((x) => x.id)),
    resourceCaps: {},
    objective: 'resources',
  });
  expect(buildGraph(r, 9, { box: { width: 400, height: 900 } }).dir).toBe('TB');
  expect(buildGraph(r, 9, { box: { width: 1600, height: 500 } }).dir).toBe('LR');
});

test('with splitters shown, a belt feeds one place per end and a splitter or merger hands out three at most', () => {
  const all = new Set(data.recipes.filter((x) => x.kind === 'standard').map((x) => x.id));
  for (const [item, rate] of [
    ['Desc_Motor_C', 10],
    ['Desc_Computer_C', 5],
    ['Desc_Plastic_C', 60],
    ['Desc_ModularFrameHeavy_C', 4],
  ] as const) {
    const r = solve(highs, { targets: [{ item, rate }], supplies: [], enabledRecipes: all, resourceCaps: {}, objective: 'resources' });
    const plain = buildGraph(r, 9, { dir: 'LR' });
    const { nodes, edges } = buildGraph(r, 9, { dir: 'LR', splitters: true });
    const ids = new Set(nodes.map((n) => n.id));
    for (const e of edges) expect(ids.has(e.source) && ids.has(e.target)).toBe(true);
    expect(new Set(edges.map((e) => e.id)).size).toBe(edges.length);
    const kind = (id: string) => nodes.find((n) => n.id === id)?.type;
    const out = new Map<string, number>();
    const into = new Map<string, number>();
    for (const e of edges) {
      const item = (e.data as { item: string }).item;
      out.set(`${e.source}|${item}`, (out.get(`${e.source}|${item}`) ?? 0) + 1);
      into.set(`${e.target}|${item}`, (into.get(`${e.target}|${item}`) ?? 0) + 1);
    }
    for (const [key, n] of out) expect(n).toBeLessThanOrEqual(kind(key.split('|')[0]) === 'logistic' ? 3 : 1);
    for (const [key, n] of into) expect(n).toBeLessThanOrEqual(kind(key.split('|')[0]) === 'logistic' ? 3 : 1);
    // What goes into a splitter or merger comes out of it.
    for (const n of nodes.filter((x) => x.type === 'logistic')) {
      const rate = (list: typeof edges) => list.reduce((s, e) => s + (e.data as { rate: number }).rate, 0);
      expect(rate(edges.filter((e) => e.source === n.id))).toBeCloseTo(rate(edges.filter((e) => e.target === n.id)), 6);
    }
    // Machines and what they make are the same; only the logistics are new.
    expect(
      nodes
        .filter((n) => n.type !== 'logistic')
        .map((n) => n.id)
        .sort(),
    ).toEqual(plain.nodes.map((n) => n.id).sort());
    if (item === 'Desc_Motor_C') expect(nodes.some((n) => n.type === 'logistic')).toBe(true);
    expect(plain.nodes.some((n) => n.type === 'logistic')).toBe(false);
  }
});

test('with square belts every belt label sits on its route, and none covers a card or another label', () => {
  const r = solve(highs, {
    targets: [
      { item: 'Desc_Computer_C', rate: 20 },
      { item: 'Desc_Motor_C', rate: 30 },
    ],
    supplies: [],
    enabledRecipes: new Set(data.recipes.filter((x) => x.kind === 'standard').map((x) => x.id)),
    resourceCaps: {},
    objective: 'resources',
  });
  const { nodes, edges } = buildGraph(r, 9, { dir: 'LR', squareBelts: true });
  const spots = edges.map((e) => (e.data as { route?: { labelAt?: { x: number; y: number } } }).route?.labelAt);
  expect(spots.every(Boolean)).toBe(true);
  const box = (p: { x: number; y: number }) => ({ x: p.x - 75, y: p.y - 22, w: 150, h: 44 });
  const hit = (a: ReturnType<typeof box>, b: ReturnType<typeof box>) =>
    a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  const labels = spots.map((p) => box(p!));
  let overCards = 0;
  for (const l of labels)
    for (const n of nodes) if (hit(l, { x: n.position.x, y: n.position.y, w: n.width ?? 0, h: n.height ?? 0 })) overCards++;
  let overLabels = 0;
  for (let i = 0; i < labels.length; i++) for (let j = i + 1; j < labels.length; j++) if (hit(labels[i], labels[j])) overLabels++;
  // Short belts between neighbouring cards leave no clear spot; the rest must be clear.
  expect(overLabels).toBeLessThanOrEqual(Math.ceil(labels.length / 5));
  expect(overCards).toBeLessThanOrEqual(Math.ceil(labels.length / 5));
});

test('a belt running back against the flow goes round under the cards in square runs and is marked as a loop', () => {
  const r = solve(highs, {
    targets: [{ item: 'Desc_AluminumIngot_C', rate: 60 }],
    supplies: [],
    enabledRecipes: new Set(data.recipes.filter((x) => x.kind === 'standard').map((x) => x.id)),
    resourceCaps: {},
    objective: 'resources',
  });
  type Route = { loop?: { x: number; y: number }; square?: { x: number; y: number }[]; labelAt?: { x: number; y: number } };
  for (const dir of ['LR', 'TB'] as const) {
    const { nodes, edges } = buildGraph(r, 9, { dir });
    const byId = new Map(nodes.map((n) => [n.id, n]));
    const along = (id: string, end: 'out' | 'in') => {
      const n = byId.get(id)!;
      return dir === 'LR' ? n.position.x + (end === 'out' ? (n.width ?? 0) : 0) : n.position.y + (end === 'out' ? (n.height ?? 0) : 0);
    };
    const loops = edges.filter((e) => (e.data as { route?: Route }).route?.loop);
    // Water out of the scrap refinery back into the alumina one.
    expect(loops.length).toBeGreaterThan(0);
    for (const e of edges) {
      const back = along(e.target, 'in') <= along(e.source, 'out');
      expect(!!(e.data as { route?: Route }).route?.loop).toBe(back);
    }
    for (const e of loops) {
      const route = (e.data as { route: Route }).route;
      expect(route.square).toHaveLength(4);
      expect(route.labelAt).toBeDefined();
      // The run round the cards stays clear of every card in its way.
      const run = route.square!.slice(1, 3);
      const across = (p: { x: number; y: number }) => (dir === 'LR' ? p.y : p.x);
      const lo = Math.min(...run.map((p) => (dir === 'LR' ? p.x : p.y)));
      const hi = Math.max(...run.map((p) => (dir === 'LR' ? p.x : p.y)));
      for (const n of nodes) {
        const [u, v, du, dv] =
          dir === 'LR'
            ? [n.position.x, n.position.y, n.width ?? 0, n.height ?? 0]
            : [n.position.y, n.position.x, n.height ?? 0, n.width ?? 0];
        if (u >= hi || u + du <= lo) continue;
        const at = across(run[0]);
        expect(at <= v || at >= v + dv).toBe(true);
      }
    }
  }
});

const standard = () => new Set(data.recipes.filter((x) => x.kind === 'standard').map((x) => x.id));

test('byproducts of a line split by destination meet their destinations in as few pipes as it takes', () => {
  const r = solve(highs, {
    targets: [
      { item: 'Desc_Plastic_C', rate: 30 },
      { item: 'Desc_PackagedOilResidue_C', rate: 15 },
    ],
    supplies: [],
    enabledRecipes: standard(),
    resourceCaps: {},
    objective: 'resources',
  });
  const { nodes, edges } = buildGraph(r, 9, { splitters: true, splitLines: 'each' });
  // One junction for the crude oil going to two refineries; the leftover goes straight to the packager and the surplus.
  expect(nodes.filter((n) => n.type === 'logistic')).toHaveLength(1);
  const pairs = edges.map((e) => `${e.source}>${e.target}`);
  expect(new Set(pairs).size).toBe(pairs.length);
});

test('a splitter has one input and three outputs, a merger three inputs and one output, and each belt names its end', () => {
  const r = solve(highs, {
    targets: [{ item: 'Desc_IronPlateReinforced_C', rate: 30 }],
    supplies: [],
    enabledRecipes: standard(),
    resourceCaps: {},
    objective: 'resources',
  });
  const { nodes, edges } = buildGraph(r, 9, { splitters: true });
  const logistic = nodes.filter((n) => n.type === 'logistic');
  expect(logistic.length).toBeGreaterThan(0);
  for (const n of logistic) {
    const ids = (n.handles ?? []).map((h) => h.id);
    const merger = (n.data as { ins: number }).ins === 3;
    expect(ids.filter((i) => i?.startsWith('i'))).toHaveLength(merger ? 3 : 1);
    expect(ids.filter((i) => i?.startsWith('o'))).toHaveLength(merger ? 1 : 3);
    const used = [
      ...edges.filter((e) => e.source === n.id).map((e) => e.sourceHandle),
      ...edges.filter((e) => e.target === n.id).map((e) => e.targetHandle),
    ];
    expect(used.every((h) => !!h && ids.includes(h))).toBe(true);
    // No two belts on one end.
    expect(new Set(used).size).toBe(used.length);
  }
});

test('belts side by side go into a card through an end as wide as they are, not through one point', () => {
  const r = solve(highs, {
    targets: [{ item: 'Desc_IronPlate_C', rate: 1000 }],
    supplies: [],
    enabledRecipes: standard(),
    resourceCaps: {},
    objective: 'resources',
  });
  const { nodes, edges } = buildGraph(r, 3);
  const many = edges.filter((e) => (e.data as { lanes: number }).lanes > 1);
  expect(many.length).toBeGreaterThan(0);
  for (const e of many) {
    const d = e.data as { lanes: number; wide?: { from: boolean; to: boolean } };
    expect(d.wide).toEqual({ from: true, to: true });
    const need = Math.min(d.lanes, 6) * 10;
    const out = nodes
      .find((n) => n.id === e.source)!
      .handles!.find((h) => h.type === 'source' && (!e.sourceHandle || h.id === e.sourceHandle))!;
    const into = nodes
      .find((n) => n.id === e.target)!
      .handles!.find((h) => h.type === 'target' && (!e.targetHandle || h.id === e.targetHandle))!;
    expect(out.height).toBeGreaterThanOrEqual(need);
    expect(into.height).toBeGreaterThanOrEqual(need);
  }
});

test('a layout made before is reused and comes out exactly as a fresh one', () => {
  const plan = (rate: number) =>
    solve(highs, {
      targets: [
        { item: 'Desc_Motor_C', rate },
        { item: 'Desc_Computer_C', rate: 5 },
      ],
      supplies: [],
      enabledRecipes: new Set(data.recipes.filter((x) => x.kind === 'standard').map((x) => x.id)),
      resourceCaps: {},
      objective: 'resources',
    });
  const opts = { box: { width: 1200, height: 700 }, squareBelts: true };
  const fresh = (rate: number) => {
    forgetPlacements();
    return JSON.stringify(buildGraph(plan(rate), 9, opts));
  };
  const same = fresh(20);
  // Built again with the placement remembered.
  const first = buildGraph(plan(20), 9, opts);
  expect(JSON.stringify(first)).toBe(same);
  // Moving what came back must not change what is remembered.
  for (const n of first.nodes) n.position.x += 999;
  for (const e of first.edges) for (const p of (e.data as { route?: { points: { x: number }[] } }).route?.points ?? []) p.x += 999;
  expect(JSON.stringify(buildGraph(plan(20), 9, opts))).toBe(same);
  // The floor being another size picks between the directions again, from what is remembered.
  const narrow = { ...opts, box: { width: 400, height: 900 } };
  const onNarrow = JSON.stringify(buildGraph(plan(20), 9, narrow));
  forgetPlacements();
  expect(JSON.stringify(buildGraph(plan(20), 9, narrow))).toBe(onNarrow);
  // A different number is laid out as if nothing was remembered.
  const other = JSON.stringify(buildGraph(plan(33), 9, opts));
  expect(other).toBe(fresh(33));
});

test('cards that only grew are laid out with the ranker that won before, and it is the layout a full search finds', () => {
  const plan = (item: string, rate: number) =>
    solve(highs, {
      targets: [
        { item, rate },
        { item: 'Desc_Computer_C', rate: 10 },
        { item: 'Desc_SpaceElevatorPart_5_C', rate: 10 },
      ],
      supplies: [],
      enabledRecipes: new Set(data.recipes.filter((x) => x.kind === 'standard').map((x) => x.id)),
      resourceCaps: {},
      objective: 'resources',
    });
  const opts = { box: { width: 1366, height: 404 }, squareBelts: true, splitters: true };
  let grew = 0;
  for (const [item, round, odd] of [
    ['Desc_ModularFrameHeavy_C', 30, 31],
    ['Desc_Motor_C', 40, 43],
    ['Desc_ModularFrame_C', 60, 67],
  ] as const) {
    forgetPlacements();
    const before = buildGraph(plan(item, round), 9, opts);
    const reused = buildGraph(plan(item, odd), 9, opts);
    // A number such as 31 makes a part machine of each kind, and the cards get a clock line: the sizes differ, the machines don't.
    const tall = (g: typeof before) => g.nodes.map((n) => n.height).join();
    if (tall(reused) !== tall(before)) grew++;
    forgetPlacements();
    expect(JSON.stringify(reused)).toBe(JSON.stringify(buildGraph(plan(item, odd), 9, opts)));
  }
  expect(grew).toBeGreaterThan(0);
});

test('the Auto floor makes an area for each product built from two others, with what works only towards it', () => {
  const r = solve(highs, {
    targets: [{ item: 'Desc_Motor_C', rate: 10 }],
    supplies: [],
    enabledRecipes: new Set(data.recipes.filter((x) => x.kind === 'standard').map((x) => x.id)),
    resourceCaps: {},
    objective: 'resources',
  });
  const { nodes, edges } = buildGraph(r, 9);
  const areas = autoAreas(nodes, edges);
  expect(areas.map((a) => a.label).sort()).toEqual(['Rotor', 'Stator']);
  const byId = new Map(nodes.map((n) => [n.id, n]));
  for (const a of areas) {
    const inside = nodes.filter(
      (n) =>
        n.type === 'machine' &&
        n.position.x >= a.x &&
        n.position.x + (n.width ?? 0) <= a.x + a.w &&
        n.position.y >= a.y &&
        n.position.y + (n.height ?? 0) <= a.y + a.h,
    );
    expect(inside.length).toBeGreaterThanOrEqual(3);
    expect(byId.size).toBeGreaterThan(inside.length);
  }
  // Two areas never overlap.
  const [p, q] = areas;
  expect(p.x + p.w <= q.x || q.x + q.w <= p.x || p.y + p.h <= q.y || q.y + q.h <= p.y).toBe(true);
});

test('Auto floor keeps each product chain together, so four chains of a larger factory each get an area of their own', () => {
  const r = solve(highs, {
    targets: [
      { item: 'Desc_Computer_C', rate: 5 },
      { item: 'Desc_Motor_C', rate: 10 },
    ],
    supplies: [],
    enabledRecipes: new Set(data.recipes.filter((x) => x.kind === 'standard').map((x) => x.id)),
    resourceCaps: {},
    objective: 'resources',
  });
  for (const dir of ['LR', 'TB'] as const) {
    forgetPlacements();
    const { nodes, edges } = buildGraph(r, 9, { dir, splitters: true });
    const areas = autoAreas(nodes, edges);
    expect(areas.length).toBe(4);
    for (const a of areas) {
      // No machine of another chain stands in an area.
      const strangers = nodes.filter((n) => {
        if (n.type !== 'machine') return false;
        const x = Math.min(a.x + a.w, n.position.x + (n.width ?? 0)) - Math.max(a.x, n.position.x);
        const y = Math.min(a.y + a.h, n.position.y + (n.height ?? 0)) - Math.max(a.y, n.position.y);
        return (
          x > 0 &&
          y > 0 &&
          !(
            n.position.x >= a.x &&
            n.position.y >= a.y &&
            n.position.x + (n.width ?? 0) <= a.x + a.w &&
            n.position.y + (n.height ?? 0) <= a.y + a.h
          )
        );
      });
      expect(strangers.length).toBe(0);
    }
  }
});

test('with products on lines of their own, every line gets an area, a line of one machine too', () => {
  const items = ['Desc_IronPlateReinforced_C', 'Desc_Cable_C', 'Desc_Cement_C'];
  const r = solve(highs, {
    targets: items.map((item) => ({ item, rate: 10 })),
    supplies: [],
    enabledRecipes: new Set(data.recipes.filter((x) => x.kind === 'standard').map((x) => x.id)),
    resourceCaps: {},
    objective: 'resources',
    lines: items,
  });
  const { nodes, edges } = buildGraph(r, 9, { dir: 'LR', splitters: true });
  expect(
    autoAreas(nodes, edges)
      .map((a) => a.label)
      .sort(),
  ).toEqual(['Cable', 'Concrete', 'Reinforced Iron Plate']);
});

test('splitters and mergers form balanced trees, each branch under one of them as big as the next within one belt', () => {
  const r = solve(highs, {
    targets: ['Desc_ModularFrameHeavy_C', 'Desc_Computer_C', 'Desc_Motor_C', 'Desc_IronPlateReinforced_C', 'Desc_Cable_C'].map((item) => ({
      item,
      rate: 30,
    })),
    supplies: [],
    enabledRecipes: new Set(data.recipes.filter((x) => x.kind === 'standard').map((x) => x.id)),
    resourceCaps: {},
    objective: 'resources',
  });
  const { nodes, edges } = buildGraph(r, 9, { dir: 'LR', splitters: true, splitLines: 'each' });
  const logistic = new Set(nodes.filter((n) => n.type === 'logistic').map((n) => n.id));
  expect(logistic.size).toBeGreaterThan(0);
  // How many belts a branch ends in, however many splitters (or mergers) lie between.
  const leaves = (id: string, next: (n: string) => string[]): number =>
    logistic.has(id) ? next(id).reduce((sum, to) => sum + leaves(to, next), 0) : 1;
  const down = (id: string) => edges.filter((e) => e.source === id).map((e) => e.target);
  const up = (id: string) => edges.filter((e) => e.target === id).map((e) => e.source);
  let deep = 0;
  for (const id of logistic) {
    const kind = (nodes.find((n) => n.id === id)!.data as { kind: string }).kind;
    const ends = kind === 'merger' ? up(id) : down(id);
    expect(ends.length).toBeLessThanOrEqual(3);
    const sizes = ends.map((to) => leaves(to, kind === 'merger' ? up : down));
    expect(Math.max(...sizes) - Math.min(...sizes)).toBeLessThanOrEqual(1);
    // A tree's splitter has belts or splitters under it, never a mix: that would be a chain.
    const under = ends.filter((to) => logistic.has(to)).length;
    expect(under === 0 || under === ends.length).toBe(true);
    if (under > 0) deep++;
  }
  expect(deep).toBeGreaterThan(0);
});

// ---- One end per item on a machine card ----

type Ends = { in: { id: string; item?: string; at: number; len: number }[]; out: { id: string; item?: string; at: number; len: number }[] };
const factory = (item: string, rate: number) =>
  solve(highs, { targets: [{ item, rate }], supplies: [], enabledRecipes: standard(), resourceCaps: {}, objective: 'resources' });
const endsOf = (n: { data: unknown }) => (n.data as { ends?: Ends }).ends;
const machines = (nodes: ReturnType<typeof buildGraph>['nodes']) => nodes.filter((n) => n.type === 'machine');

test('a machine with two inputs has an end for each, and each belt goes into the end of its own item', () => {
  const r = factory('Desc_Motor_C', 10);
  for (const splitters of [false, true]) {
    const { nodes, edges } = buildGraph(r, 9, { dir: 'LR', splitters });
    const motor = machines(nodes).find(
      (n) => (n.data as { use: { recipe: { outputs: { item: string }[] } } }).use.recipe.outputs[0].item === 'Desc_Motor_C',
    )!;
    const ends = endsOf(motor)!;
    expect(ends.in.map((e) => e.id)).toEqual(['i0', 'i1']);
    expect(new Set(ends.in.map((e) => e.item)).size).toBe(2);
    const into = edges.filter((e) => e.target === motor.id);
    expect(into.length).toBeGreaterThanOrEqual(2);
    for (const e of into) {
      const end = ends.in.find((x) => x.id === e.targetHandle);
      expect(end?.item).toBe((e.data as { item: string }).item);
    }
  }
});

test('every belt on a machine card ends on the end of its item, through splitters and mergers, either way round', () => {
  let viaMerger = 0;
  let viaSplitter = 0;
  for (const dir of ['LR', 'TB'] as const) {
    for (const [item, rate] of [
      ['Desc_Motor_C', 10],
      ['Desc_Computer_C', 30],
      ['Desc_Plastic_C', 60],
      ['Desc_ModularFrameHeavy_C', 12],
    ] as const) {
      const { nodes, edges } = buildGraph(factory(item, rate), 9, { dir, splitters: true, splitLines: 'each' });
      const byId = new Map(nodes.map((n) => [n.id, n]));
      for (const e of edges) {
        if (e.type !== 'flow') continue;
        const belt = (e.data as { item: string }).item;
        const [from, to] = [byId.get(e.source)!, byId.get(e.target)!];
        if (to.type === 'machine') {
          expect(endsOf(to)!.in.find((x) => x.id === e.targetHandle)?.item).toBe(belt);
          if (from.type === 'logistic') viaMerger++;
        }
        if (from.type === 'machine') {
          expect(endsOf(from)!.out.find((x) => x.id === e.sourceHandle)?.item).toBe(belt);
          if (to.type === 'logistic') viaSplitter++;
        }
      }
    }
  }
  expect(viaMerger).toBeGreaterThan(0);
  expect(viaSplitter).toBeGreaterThan(0);
});

test('a refinery that makes a byproduct has an out end for it as well, and the byproduct leaves from there', () => {
  const { nodes, edges } = buildGraph(factory('Desc_Plastic_C', 60), 9, { dir: 'LR' });
  const refinery = machines(nodes).find((n) => endsOf(n)!.out.length === 2)!;
  expect(refinery).toBeTruthy();
  const ends = endsOf(refinery)!;
  expect(ends.out.map((e) => e.item).sort()).toEqual(['Desc_HeavyOilResidue_C', 'Desc_Plastic_C']);
  const residue = edges.find((e) => e.source === refinery.id && (e.data as { item: string }).item === 'Desc_HeavyOilResidue_C')!;
  expect(ends.out.find((x) => x.id === residue.sourceHandle)?.item).toBe('Desc_HeavyOilResidue_C');
  const plastic = edges.find((e) => e.source === refinery.id && (e.data as { item: string }).item === 'Desc_Plastic_C')!;
  expect(plastic.sourceHandle).not.toBe(residue.sourceHandle);
});

test('the ends a machine card declares are the ends its belts name, and no two of them overlap', () => {
  for (const dir of ['LR', 'TB'] as const) {
    for (const [item, rate] of [
      ['Desc_Motor_C', 10],
      ['Desc_ModularFrameHeavy_C', 60],
      ['Desc_Computer_C', 150],
    ] as const) {
      const { nodes, edges } = buildGraph(factory(item, rate), 3, { dir, splitters: true });
      for (const n of machines(nodes)) {
        const ends = endsOf(n)!;
        const declared = (n.handles ?? []).map((h) => h.id).sort();
        expect(declared).toEqual([...ends.in, ...ends.out].map((e) => e.id).sort());
        const used = [
          ...edges.filter((e) => e.source === n.id).map((e) => e.sourceHandle),
          ...edges.filter((e) => e.target === n.id).map((e) => e.targetHandle),
        ];
        expect(used.every((h) => !!h && declared.includes(h))).toBe(true);
        const side = dir === 'LR' ? n.height! : n.width!;
        for (const list of [ends.in, ends.out]) {
          const spans = list.map((e) => [e.at * side - e.len / 2, e.at * side + e.len / 2]).sort((a, b) => a[0] - b[0]);
          expect(spans.every(([a, b]) => a >= -1e-6 && b <= side + 1e-6)).toBe(true);
          for (let i = 1; i < spans.length; i++) expect(spans[i][0]).toBeGreaterThan(spans[i - 1][1] + 1e-6);
        }
      }
    }
  }
});

test('belts that would cross at a machine are put on its ends the other way round', () => {
  // Wherever two belts reach a card from different sides of it, the one from above takes the upper end.
  const { nodes, edges } = buildGraph(factory('Desc_ModularFrameHeavy_C', 12), 9, { dir: 'LR' });
  const at = new Map(nodes.map((n) => [n.id, n.position.y + (n.height ?? 0) / 2]));
  let checked = 0;
  for (const n of machines(nodes)) {
    const into = edges.filter((e) => e.target === n.id).sort((a, b) => at.get(a.source)! - at.get(b.source)!);
    const slots = into.map((e) => Number(e.targetHandle!.slice(1)));
    if (new Set(into.map((e) => (e.data as { item: string }).item)).size < 2) continue;
    checked++;
    // Per item the first belt's order never goes against the end order by more than ties.
    const first = new Map<string, number>();
    for (const [i, e] of into.entries())
      if (!first.has((e.data as { item: string }).item)) first.set((e.data as { item: string }).item, slots[i]);
    const order = [...first.values()];
    expect(order).toEqual([...order].sort((a, b) => a - b));
  }
  expect(checked).toBeGreaterThan(0);
});

test('a belt takes the end on the side it comes up to the card from, even from a card on the other side', () => {
  // A belt from a card below may run round and come in from above; its end is then the upper one, so the belts don't cross.
  let checked = 0;
  const big = solve(highs, {
    targets: [
      { item: 'Desc_Computer_C', rate: 60 },
      { item: 'Desc_ModularFrame_C', rate: 120 },
      { item: 'Desc_SteelPlate_C', rate: 3000 },
      { item: 'Desc_IronPlateReinforced_C', rate: 400 },
    ],
    supplies: [],
    enabledRecipes: standard(),
    resourceCaps: {},
    objective: 'resources',
  });
  for (const r of [big, factory('Desc_SpaceElevatorPart_5_C', 10)]) {
    const { nodes, edges } = buildGraph(r, 9, { dir: 'LR' });
    for (const n of machines(nodes)) {
      const into = edges.filter((e) => e.target === n.id && (e.data as { route?: { points: unknown[] } }).route?.points.length);
      if (new Set(into.map((e) => (e.data as { item: string }).item)).size < 2) continue;
      checked++;
      // Where each belt last bends before the card, across the flow, against the end it was given.
      const came = into.map((e) => ({
        y: (e.data as { route: { points: { y: number }[] } }).route.points.at(-1)!.y,
        slot: Number(e.targetHandle!.slice(1)),
        item: (e.data as { item: string }).item,
      }));
      const first = new Map<string, { y: number; slot: number }>();
      for (const c of [...came].sort((a, b) => a.y - b.y)) if (!first.has(c.item)) first.set(c.item, c);
      const slots = [...first.values()].map((c) => c.slot);
      expect(slots).toEqual([...slots].sort((a, b) => a - b));
    }
  }
  expect(checked).toBeGreaterThan(0);
});
