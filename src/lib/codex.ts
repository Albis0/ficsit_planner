import { useEffect, useState } from 'react';
import { nameNow, namesVersion } from './gameNames';
import type { ReactNode } from 'react';
import { type Cost, data, generatorById, producersOf, type Recipe, recipeById, recipeTier } from './data';
import type { Creature, FindCounts } from './finds';
import type { Insights } from './insights';
import mamIcons from '../data/mam-icons.json';
import { useStore } from '../store';
import { searchKey } from './text';

/**
 * The Codex: the game's own descriptions and everything the planner data doesn't carry (equipment,
 * vehicles, every building, milestones, MAM research, the AWESOME Shop), from scripts/extract-codex.mjs.
 * It's loaded on first visit, so the planner doesn't pay for it.
 */
export type ItemKind = 'resource' | 'part' | 'equipment' | 'consumable' | 'ammo';

export interface CodexItem {
  name: string;
  kind: ItemKind;
  desc: string;
  form: 'solid' | 'liquid' | 'gas';
  /** Per inventory slot; solids only. */
  stack?: number;
  sink: number;
  /** MJ per item, or per m³ for fluids. */
  energy?: number;
  radioactive?: number;
  alien?: boolean;
}

export type BuildingGroup = 'production' | 'extraction' | 'power' | 'logistics' | 'fluids' | 'storage' | 'transport' | 'special';
export type StatKey = 'power' | 'beltRate' | 'flow' | 'fluidStore' | 'slots' | 'sloopSlots' | 'storeMWh' | 'makes';

export interface CodexBuilding {
  name: string;
  group: BuildingGroup;
  desc: string;
  cost?: Cost[];
  /** Schematic that unlocks it. */
  unlock?: string;
  stats?: [StatKey, number][];
}

export interface CodexVehicle {
  name: string;
  desc: string;
  slots?: number;
  fluid?: boolean;
  cost?: Cost[];
  unlock?: string;
}

export interface Craft {
  id: string;
  name: string;
  inputs: Cost[];
  amount: number;
  unlock?: string;
}

export type SchematicType = 'hub' | 'milestone' | 'mam' | 'alternate' | 'shop';
export type Extra =
  | { k: 'slots' | 'arm'; n: number }
  | { k: 'scan'; items: string[] }
  | { k: 'overclock' | 'sloops' | 'map' | 'blueprints' | 'depot' };

export interface Schematic {
  id: string;
  name: string;
  type: SchematicType;
  tier: number;
  /** MAM tree or AWESOME Shop shelf. */
  group?: string;
  cost: Cost[];
  /** Seconds the HUB takes to ship a milestone, or the MAM to research. */
  time?: number;
  /** Planner recipes, building ids, item ids and vehicle ids it unlocks. */
  unlocks: string[];
  extras?: Extra[];
  /** Items it hands over (shop purchases). */
  gives?: Cost[];
  /** Schematics that must come first. */
  after: string[];
}

export interface CodexData {
  items: Record<string, CodexItem>;
  buildings: Record<string, CodexBuilding>;
  vehicles: Record<string, CodexVehicle>;
  crafts: Record<string, Craft[]>;
  handCraft: string[];
  recipeUnlock: Record<string, string>;
  schematics: Schematic[];
  /** From the world's level (scripts/extract-world.mjs): its creatures, and how many of each find it holds. */
  creatures: Creature[];
  counts: FindCounts;
  /** Worked out with the solver (scripts/codex-insights.ts): production lines, recipe comparisons, fuel costs. */
  insights: Insights;
  /** The Space Elevator's phases, from the game's GamePhase assets. */
  phases: Phase[];
  /** What a page's numbers are, by item or vehicle id (scripts/extract-stats.mjs): [key, value, unit, 'w' when from the wiki]. */
  stats: Record<string, [string, number, string, 'w'?][]>;
  /** The MAM's research trees as the game lays them out (scripts/extract-mam.mjs), by tree name. */
  mam: Record<string, MamTree>;
}

export interface MamNode {
  id: string;
  x: number;
  y: number;
  parents: string[];
  hiddenBy: string[];
  /** A line to a child: the grid cells it runs through, ending in the child's own cell. */
  roads: { to: string; points: [number, number][] }[];
}

export interface MamTree {
  cols: number;
  rows: number;
  nodes: MamNode[];
}

export interface Phase {
  phase: number;
  /** Delivering it opens the tiers up to this one. */
  lastTier: number;
  cost: Cost[];
}

export type Category =
  | 'parts'
  | 'resources'
  | 'buildings'
  | 'vehicles'
  | 'equipment'
  | 'milestones'
  | 'research'
  | 'alternates'
  | 'shop'
  | 'world'
  | 'creatures'
  | 'guides';
export const CATEGORIES: Category[] = [
  'parts',
  'resources',
  'buildings',
  'vehicles',
  'equipment',
  'milestones',
  'research',
  'alternates',
  'shop',
  'world',
  'creatures',
  'guides',
];

export type GuideId =
  | 'start'
  | 'numbers'
  | 'elevator'
  | 'power'
  | 'overclock'
  | 'sloops'
  | 'nodes'
  | 'fuel'
  | 'oil'
  | 'nuclear'
  | 'transport'
  | 'alternates'
  | 'world'
  | 'sink'
  | 'crashsites';
export const GUIDES: GuideId[] = [
  'start',
  'numbers',
  'elevator',
  'power',
  'overclock',
  'sloops',
  'nodes',
  'fuel',
  'oil',
  'nuclear',
  'transport',
  'alternates',
  'world',
  'sink',
  'crashsites',
];

/** A game icon for each guide. */
export const GUIDE_ICON: Record<GuideId, string> = {
  start: 'Build_TradingPost_C',
  numbers: 'Desc_CartridgeStandard_C',
  elevator: 'Desc_SpaceElevatorPart_1_C',
  power: 'Build_GeneratorCoal_C',
  oil: 'Desc_LiquidOil_C',
  nuclear: 'Desc_NuclearFuelRod_C',
  alternates: 'Desc_HardDrive_C',
  overclock: 'Desc_CrystalShard_C',
  sloops: 'Desc_WAT1_C',
  nodes: 'Build_MinerMk3_C',
  fuel: 'Build_GeneratorFuel_C',
  transport: 'Desc_FreightWagon_C',
  world: 'Build_RadarTower_C',
  sink: 'Build_ResourceSink_C',
  crashsites: 'Desc_HardDrive_C',
};

/** A Codex page: its home, a category, or one entry. Written into the address as #codex/<kind>/<id>. */
export type Page =
  | { kind: 'home' }
  | { kind: 'cat'; id: Category }
  | { kind: 'item' | 'building' | 'vehicle' | 'schematic' | 'creature'; id: string }
  | { kind: 'guide'; id: GuideId };

export const pageKey = (p: Page) => (p.kind === 'home' ? '' : `${p.kind}/${p.id}`);

export function parsePage(key: string | undefined): Page {
  const [kind, id] = (key ?? '').split('/');
  if (kind === 'cat' && CATEGORIES.includes(id as Category)) return { kind, id: id as Category };
  if (kind === 'guide' && GUIDES.includes(id as GuideId)) return { kind, id: id as GuideId };
  if ((kind === 'item' || kind === 'building' || kind === 'vehicle' || kind === 'schematic' || kind === 'creature') && id)
    return { kind, id };
  return { kind: 'home' };
}

let loaded: CodexData | undefined;
let loading: Promise<CodexData> | undefined;

export function loadCodex(): Promise<CodexData> {
  loading ??= Promise.all([
    import('../data/codex.json'),
    import('../data/creatures.json'),
    import('../data/insights.json'),
    import('../data/elevator.json'),
    import('../data/stats.json'),
    import('../data/mam.json'),
  ]).then(([m, c, i, e, s, mam]) => {
    loaded = {
      ...(m.default as unknown as Omit<CodexData, 'creatures' | 'counts' | 'insights' | 'phases' | 'stats' | 'mam'>),
      mam: mam.default as unknown as CodexData['mam'],
      ...(c.default as Pick<CodexData, 'creatures' | 'counts'>),
      insights: i.default as unknown as Insights,
      phases: e.default.phases,
      stats: s.default as unknown as CodexData['stats'],
    };
    nameNow([
      ...Object.values(loaded.items),
      ...Object.values(loaded.buildings),
      ...Object.values(loaded.vehicles),
      ...Object.values(loaded.crafts).flat(),
      ...loaded.schematics,
      ...loaded.creatures,
    ]);
    return loaded;
  });
  return loading;
}

/** The Codex data and its index, or undefined while the file is still on its way. */
export function useCodex(): CodexIndex | undefined {
  const [codex, setCodex] = useState(() => (loaded ? indexOf(loaded) : undefined));
  const lang = useStore((s) => s.lang);
  // biome-ignore lint/correctness/useExhaustiveDependencies: lang is only there to run this again when the language changes
  useEffect(() => {
    if (!codex) loadCodex().then((c) => setCodex(indexOf(c)));
    // The language changed: the entries copied the old names, so make them again.
    else if (codex.names !== namesVersion()) setCodex(indexOf(codex.data));
  }, [codex, lang]);
  return codex;
}

/** One search hit or grid tile: what it is, what to call it and which icon to show. */
export interface Entry {
  page: Page;
  name: string;
  icon?: string;
  /** Short line under the name: a tier, a group, points. */
  note?: ReactNode;
  /** More words a search finds it by (the numbers it holds: health, damage, fuel ...), after the ones in its name. */
  words?: string;
}

/** What a player types to find a page by one of its numbers. */
const STAT_WORDS: Record<string, string> = {
  damage: 'damage hit dps',
  blastDamage: 'damage blast explosion',
  blastRadius: 'radius blast area explosion',
  pellets: 'pellets shotgun spread',
  fireRate: 'fire rate speed',
  dps: 'damage per second dps',
  magazine: 'magazine clip ammo',
  range: 'range distance',
  reload: 'reload',
  reach: 'reach range melee',
  scanRange: 'scan range detect',
  filter: 'filter gas radiation',
  hoverSpeed: 'hover speed',
  power: 'power mw',
  heals: 'heal health hp food',
  fuelUse: 'fuel use power consumption mw',
  footprint: 'size footprint width length dimensions space area',
  burn: 'fuel burn flight time jetpack',
};
const CREATURE_WORDS = 'health hp hit points speed run sprint drop spawn damage attack';

export interface CodexIndex {
  data: CodexData;
  /** Which set of game names the entries were made with. */
  names: number;
  schematic: Map<string, Schematic>;
  /** Recipes that take an item in. */
  usedIn: Map<string, Recipe[]>;
  /** Buildings, vehicles and equipment whose build cost includes an item. */
  builtWith: Map<string, { page: Page; amount: number }[]>;
  /** Schematics paid for with an item. */
  paidWith: Map<string, { id: string; amount: number }[]>;
  /** Shop purchases that hand over an item. */
  soldAs: Map<string, { id: string; amount: number }[]>;
  /** Schematic that unlocks a building, vehicle, equipment or recipe. */
  unlockOf: Map<string, string>;
  /** Everything searchable. */
  entries: Entry[];
}

let cached: CodexIndex | undefined;

/** Reverse lookups over the Codex and the planner data, built once. */
export function indexOf(codex: CodexData): CodexIndex {
  if (cached?.data === codex && cached.names === namesVersion()) return cached;
  const push = <V>(m: Map<string, V[]>, k: string, v: V) => {
    const list = m.get(k);
    if (list) list.push(v);
    else m.set(k, [v]);
  };
  const usedIn = new Map<string, Recipe[]>();
  for (const r of data.recipes) for (const i of r.inputs) push(usedIn, i.item, r);

  const builtWith = new Map<string, { page: Page; amount: number }[]>();
  for (const [id, b] of Object.entries(codex.buildings))
    for (const c of b.cost ?? []) push(builtWith, c.item, { page: { kind: 'building', id }, amount: c.amount });
  for (const [id, v] of Object.entries(codex.vehicles))
    for (const c of v.cost ?? []) push(builtWith, c.item, { page: { kind: 'vehicle', id }, amount: c.amount });
  for (const [id, crafts] of Object.entries(codex.crafts))
    for (const c of crafts[0].inputs) push(builtWith, c.item, { page: { kind: 'item', id }, amount: c.amount });

  const paidWith = new Map<string, { id: string; amount: number }[]>();
  const soldAs = new Map<string, { id: string; amount: number }[]>();
  const unlockOf = new Map<string, string>();
  for (const s of codex.schematics) {
    for (const c of s.cost) push(paidWith, c.item, { id: s.id, amount: c.amount });
    for (const g of s.gives ?? []) push(soldAs, g.item, { id: s.id, amount: g.amount });
    for (const u of s.unlocks) if (!unlockOf.has(u)) unlockOf.set(u, s.id);
  }

  const entries: Entry[] = [];
  const wordsOf = (id: string) =>
    [...new Set((codex.stats[id] ?? []).map(([key]) => STAT_WORDS[key.split(':')[0]]).filter(Boolean))].join(' ') || undefined;
  for (const [id, it] of Object.entries(codex.items))
    entries.push({ page: { kind: 'item', id }, name: it.name, icon: id, words: wordsOf(id) });
  for (const [id, b] of Object.entries(codex.buildings))
    entries.push({ page: { kind: 'building', id }, name: b.name, icon: id, words: wordsOf(id) });
  for (const [id, v] of Object.entries(codex.vehicles))
    entries.push({ page: { kind: 'vehicle', id }, name: v.name, icon: id, words: `slots inventory ${wordsOf(id) ?? ''}`.trim() });
  for (const s of codex.schematics) entries.push({ page: { kind: 'schematic', id: s.id }, name: s.name, icon: schematicIcon(s, codex) });
  for (const c of codex.creatures) entries.push({ page: { kind: 'creature', id: c.id }, name: c.name, icon: c.id, words: CREATURE_WORDS });

  cached = {
    data: codex,
    names: namesVersion(),
    schematic: new Map(codex.schematics.map((s) => [s.id, s])),
    usedIn,
    builtWith,
    paidWith,
    soldAs,
    unlockOf,
    entries,
  };
  return cached;
}

/**
 * Where a part first becomes makeable with a standard recipe: a milestone tier, or a MAM tree for
 * parts like Caterium Ingot that research unlocks. Undefined for parts no standard recipe makes.
 */
export function partSource(id: string, index: Pick<CodexIndex, 'data' | 'schematic'>): { tier: number } | { mam: string } | undefined {
  const tiers: number[] = [];
  const trees: string[] = [];
  const standard = (producersOf.get(id) ?? []).filter((r) => r.kind === 'standard');
  // Its own recipe first: Silica comes from Quartz research, not as Alumina Solution's leftover.
  const own = standard.filter((r) => r.outputs[0].item === id);
  for (const r of own.length ? own : standard) {
    const unlock = index.data.recipeUnlock[r.id];
    const s = unlock ? index.schematic.get(unlock) : undefined;
    if (s?.type === 'mam') trees.push(s.group ?? '');
    else tiers.push(recipeTier(r));
  }
  if (tiers.length) return { tier: Math.min(...tiers) };
  if (trees.length) return { mam: trees[0] };
  return undefined;
}

/** A picture for a schematic, which has none of its own: what it unlocks or hands over, else what it costs. */
export function schematicIcon(s: Schematic, codex: CodexData): string | undefined {
  // A research wears the picture the game gives it (scripts/extract-mam.mjs).
  if (s.id in mamIcons) return s.id;
  for (const u of s.unlocks) {
    const r = recipeById.get(u);
    if (r) return r.outputs[0].item;
    if (codex.buildings[u] || codex.vehicles[u] || codex.items[u]) return u;
  }
  return s.gives?.[0]?.item ?? s.cost[0]?.item ?? SCHEMATIC_ICON[s.type];
}

/** Where a schematic comes from, as a picture, for the ones that neither cost nor give anything to show. */
const SCHEMATIC_ICON: Record<SchematicType, string> = {
  hub: 'Build_TradingPost_C',
  milestone: 'Build_TradingPost_C',
  mam: 'Build_Mam_C',
  alternate: 'Desc_HardDrive_C',
  shop: 'Desc_ResourceSinkCoupon_C',
};

/** Where an id lives in the Codex. */
export function pageOf(id: string, codex: CodexData): Page | undefined {
  if (recipeById.has(id)) return { kind: 'item', id: recipeById.get(id)!.outputs[0].item };
  if (codex.items[id]) return { kind: 'item', id };
  if (codex.buildings[id]) return { kind: 'building', id };
  if (codex.vehicles[id]) return { kind: 'vehicle', id };
  return undefined;
}

export function nameOf(id: string, codex: CodexData): string {
  return (
    codex.items[id]?.name ??
    codex.buildings[id]?.name ??
    codex.vehicles[id]?.name ??
    data.items[id]?.name ??
    recipeById.get(id)?.name ??
    generatorById.get(id)?.name ??
    id
  );
}

/** Search across every page, and the guides by their titles in the reader's language; names that start with the text first. */
export function search(index: CodexIndex, text: string, guides: Entry[] = [], limit = 60): Entry[] {
  const q = searchKey(text.trim());
  if (!q) return [];
  const inName = (e: Entry) => searchKey(e.name).includes(q);
  const hits = [...guides, ...index.entries].filter((e) => inName(e) || (e.words && searchKey(e.words).includes(q)));
  // A name match first, one that starts with it before one that only holds it, then the ones found by a number.
  const rank = (e: Entry) => (searchKey(e.name).startsWith(q) ? 0 : inName(e) ? 1 : 2);
  hits.sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
  return hits.slice(0, limit);
}

/** Standard recipes first, then alternates, each by the tier they arrive at. */
export function recipesFor(item: string): Recipe[] {
  return [...(producersOf.get(item) ?? [])]
    .filter((r) => r.kind !== 'power')
    .sort(
      (a, b) =>
        Number(a.kind === 'alternate') - Number(b.kind === 'alternate') || recipeTier(a) - recipeTier(b) || a.name.localeCompare(b.name),
    );
}
