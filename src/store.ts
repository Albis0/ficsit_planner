import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { data } from './lib/data';
import { guessLang, isLang, type Lang } from './lib/lang';
import { jsonPlanStorage } from './lib/safeStorage';
import { DEFAULT_EXTRACTION, type ExtractionSettings } from './lib/extraction';
import type { Aim } from './lib/solution';
import { generatorById, recipeById } from './lib/data';
import { PLANT_NAMES, type Plant, type SizeBy, sizable } from './lib/power';
import { POOL, suppliesOf } from './lib/pool';
import { cleanChoice, cleanNumber, cleanPlan, cleanPowerPlan, cleanSettings, gridToPower, splitFloors } from './lib/sanitize';
import { DEFAULT_SETTINGS, type Settings } from './lib/settings';
import type { RecipeMod, Target } from './lib/solver';
import { cleanMapFilter, DEFAULT_MAP_FILTER, type MapFilter } from './lib/world';
import { autoScope, forget, powerScope, record, redo, undo } from './lib/model/history';
import { floorTargets, sameTargets } from './lib/model/targets';
import { cleanSkipped, setSkipped } from './lib/unlocks';
import { emptyModel, type Model } from './lib/model/types';
import type { Carrier } from './lib/transport';
import type { SaveInfo } from './lib/save/apply';
import { cleanGrids, cleanSaveMap, type SaveGrid } from './lib/save/map';
import { FIRST_WORLD, forgetSave } from './lib/save/store-idb';
import type { GameRules } from './lib/game';

export const MAX_TIER = Math.max(...data.recipes.map((r) => r.tier ?? 0));

export const defaultEnabled = () => data.recipes.filter((r) => r.kind === 'standard').map((r) => r.id);

export { POOL };

/** An item a factory gets instead of making it: on hand (a train, storage), taken from another factory tab, or from the pool. */
export interface Supply extends Target {
  /** The factory tab it comes from, which makes it on top of its own targets; or POOL, which makes nothing extra. */
  from?: string;
}

export interface Plan {
  id: string;
  name: string;
  targets: Target[];
  supplies: Supply[];
  enabled: string[];
  caps: Record<string, number>;
  /** Raw resources pinned to an exact amount from the graph; targets scale to fit them. */
  fixed: Record<string, number>;
  /** Per-recipe clock speed and somersloops. */
  mods: Record<string, RecipeMod>;
  /** Which miner, node purity and clock to count extractors with. */
  extraction: ExtractionSettings;
  /** How each input arrives and each output leaves ("in:<item>", "out:<item>"); belts or pipes when not set. */
  transport?: Record<string, Route>;
  /** What kind of factory this is, for good: built by hand on a floor of its own, or (unset) worked out from the targets. */
  floor?: 'manual';
  /** The hand-built floor of a Manual factory. */
  model?: Model;
  /** The coloured areas drawn on the Auto floor, kept as a model with nothing but areas in it. */
  areas?: Model;
  /** Recipes whose machines are built in the game, ticked from the Auto floor; Manual cards start from them. */
  built?: string[];
  /** Targets (by item) made on a line of their own, apart from the others; unset: everything is one line. */
  separate?: string[];
  /** Targets (by item) offered to the pool: what they make is added to what the factory leaves over; unset: none are. */
  pooled?: string[];
  /** What a raw resource costs this plan when the cost is set by hand (Resources › Cost › Custom). */
  weights?: Record<string, number>;
  /** The Products panel is on "I have": the pinned inputs are what is on hand and the products show the most they allow. */
  have?: true;
  /** The picture on its tab, picked by the player: an icon id, "pattern:<name>" or "own:<id>"; unset shows what it makes. */
  icon?: string;
}

/** A carrier chosen for one input or output, and how far it goes one way, in metres. */
export interface Route {
  by: Carrier;
  distance: number;
}

const uid = () => Math.random().toString(36).slice(2, 10);

/**
 * A power plant tab: its generators (any mix of buildings and fuels), what it's sized to, and the
 * plan that makes its fuel. Each one is worked out on its own, like a factory tab.
 */
export interface PowerPlan {
  id: string;
  name: string;
  /** Still the name it was created with; the first generator added renames it ("Coal plant"). */
  autoName?: boolean;
  /** Rows of generators, each one building burning one fuel. */
  plants: Plant[];
  sizeBy: SizeBy;
  /** 'have': what there is to burn, raw or made, per minute; some of it may come from the pool. */
  have: Supply[];
  /** 'want': MW to put on the grid. */
  want: number;
  /** 'factories': the factory tabs it powers, or every one of them. */
  factories: string[] | 'all';
  /** MW for what the planner doesn't see: trains, drones, lights, the HUB. */
  extra: number;
  /** Spare capacity kept on top of the factories, 0.1 = 10%. */
  headroom: number;
  /** Whether the plant also runs its own fuel chain: refineries, miners, pumps. */
  ownLoad: boolean;
  /** Minutes the batteries should carry the whole load for when generation stops. */
  backup: number;
  /** Recipes, limits, fuel on hand and extraction for the factory that makes the fuel. */
  chain: Plan;
}

export const newPowerPlan = (name: string, factories: PowerPlan['factories'] = 'all'): PowerPlan => {
  const id = uid();
  return {
    id,
    name,
    autoName: true,
    plants: [],
    sizeBy: 'factories',
    have: [],
    want: 1000,
    factories,
    extra: 0,
    headroom: 0.1,
    ownLoad: true,
    backup: 0,
    chain: { ...newPlan(name), id: `chain-${id}` },
  };
};

/** The factory tabs a power plant feeds. */
export const poweredBy = (pp: Pick<PowerPlan, 'factories'>, plans: Pick<Plan, 'id'>[]): Set<string> =>
  new Set(pp.factories === 'all' ? plans.map((p) => p.id) : pp.factories);

/** The plan's built ticks with one recipe ticked or unticked; for `updatePlan`. */
export const toggleBuilt =
  (recipe: string) =>
  (p: Plan): Partial<Plan> => {
    const on = p.built ?? [];
    const next = on.includes(recipe) ? on.filter((id) => id !== recipe) : [...on, recipe];
    return { built: next.length ? next : undefined };
  };

/** The plan's separate lines with one product put on a line of its own or taken off it; for `updatePlan`. */
export const toggleLine =
  (item: string) =>
  (p: Plan): Partial<Plan> => {
    const on = p.separate ?? [];
    const next = on.includes(item) ? on.filter((x) => x !== item) : [...on, item];
    return { separate: next.length ? next : undefined };
  };

/**
 * The targets as they were scaled to the pinned inputs become the real targets and the pins are let go, so the plan
 * keeps making what it showed, and the "I have" mode ends with them; for `updatePlan`. A target's rate is rounded to three places.
 */
export const keepScaled =
  (scaled: { item: string; rate: number }[]) =>
  (p: Plan): Partial<Plan> => ({
    targets: p.targets.map((x) => {
      const hit = scaled.find((y) => y.item === x.item);
      return hit ? { ...x, rate: Math.round(hit.rate * 1000) / 1000 } : x;
    }),
    fixed: {},
    have: undefined,
  });

/**
 * "I have": the raw inputs the factory uses now (water is everywhere) become what is on hand, unless one is pinned
 * already, and the products turn into the most they allow; for `updatePlan`.
 */
export const haveOn =
  (raw: { item: string; rate: number }[]) =>
  (p: Plan): Partial<Plan> => ({
    have: true,
    fixed: {
      ...Object.fromEntries(raw.filter((x) => x.item !== 'Desc_Water_C').map((x) => [x.item, Math.round(x.rate * 100) / 100])),
      ...p.fixed,
    },
  });

/** Back to "I want": the pins go and the products are the amounts that were typed, as they always were; for `updatePlan`. */
export const haveOff = (): Partial<Plan> => ({ fixed: {}, have: undefined });

/** The plan's products offered to the pool with one put in or taken out; for `updatePlan`. */
export const togglePooled =
  (item: string) =>
  (p: Plan): Partial<Plan> => {
    const on = p.pooled ?? [];
    const next = on.includes(item) ? on.filter((x) => x !== item) : [...on, item];
    return { pooled: next.length ? next : undefined };
  };

/**
 * A product made from what the factory leaves over: the recipe takes `surplus` (`left` a minute of it), and its main
 * output goes on the targets for as much as that leftover makes, offered to the pool. A product already targeted
 * gets the amount added; for `updatePlan`.
 */
export const makeFromLeftover =
  (recipe: string, surplus: string, left: number, line?: string[]) =>
  (p: Plan): Partial<Plan> => {
    const r = recipeById.get(recipe);
    const taken = r?.inputs.find((s) => s.item === surplus);
    const made = r?.outputs.find((s) => s.item !== surplus);
    if (!r || !taken || !made || taken.rate <= 0) return {};
    const rate = Math.floor(((left * made.rate) / taken.rate) * 100) / 100;
    if (rate <= 0) return {};
    const has = p.targets.some((t) => t.item === made.item);
    return {
      targets: has
        ? p.targets.map((t) => (t.item === made.item ? { ...t, rate: Math.round((t.rate + rate) * 100) / 100 } : t))
        : [...p.targets, { item: made.item, rate }],
      enabled: p.enabled.includes(recipe) ? p.enabled : [...p.enabled, recipe],
      // The line the leftover comes from stops being a line of its own, so the new product is made with it, from its
      // leftover, and not on a line of its own with oil of its own.
      ...(line?.some((i) => p.separate?.includes(i))
        ? { separate: p.separate?.filter((i) => !line.includes(i)).length ? p.separate?.filter((i) => !line.includes(i)) : undefined }
        : {}),
      pooled: p.pooled?.includes(made.item) ? p.pooled : [...(p.pooled ?? []), made.item],
    };
  };

/** A blank factory tab: the standard recipes (less the ones switched off on the All page), plus the ones marked as unlocked there. */
export const newPlan = (name: string, unlocked: string[] = [], off: string[] = []): Plan => ({
  id: uid(),
  name,
  targets: [],
  supplies: [],
  enabled: [...defaultEnabled().filter((id) => !off.includes(id)), ...unlocked],
  caps: {},
  fixed: {},
  mods: {},
  extraction: DEFAULT_EXTRACTION,
});

/** What one world keeps apart from the others; the open world's copy of these sits at the top level of the store. */
export interface WorldData {
  plans: Plan[];
  active: string;
  power: PowerPlan[];
  activePower: string;
  tier: number;
  unlocked: string[];
  standardOff: string[];
  skipped: string[];
  inventory: { sloops: number; shards: number };
  save?: SaveInfo;
  /** `settings.game` of the world. */
  game: GameRules;
  /** The game was started with random resource nodes: the planner's map is not this world's. */
  randomNodes?: true;
}

/** A world apart from the open one. */
export interface ParkedWorld {
  id: string;
  name: string;
  data: WorldData;
}

export const MAX_WORLDS = 12;
/** Longest tab or world name. */
const NAME_MAX = 80;

interface State {
  lang: Lang;
  /** What's on screen: the factory planner, the power planner, the Codex or the world map. */
  mode: 'factory' | 'power' | 'codex' | 'map';
  /** World map: resources left off it, and which node purities show (0 impure, 1 normal, 2 pure). */
  mapFilter: MapFilter;
  /** A resource the map was just asked to show (from the Codex or the resources panel). Not persisted. */
  mapFocus?: string;
  /** Codex page on screen, as in the address: '' for its home, 'item/Desc_Motor_C' for a part. */
  codexPage: string;
  /** The open world. Its tabs, progress, inventory and followed save are the fields below; the other worlds are parked in `worlds`. */
  world: { id: string; name: string };
  // shortcut: parked worlds live in localStorage with everything else, so many large Manual factories can fill it; move them to IndexedDB if that happens.
  worlds: ParkedWorld[];
  /** The open world has random resource nodes; see `WorldData`. */
  randomNodes?: true;
  /** Power plant tabs, and the one on screen. */
  power: PowerPlan[];
  activePower: string;
  settings: Settings;
  /** Open modal. Not persisted. */
  dialog?: 'settings' | 'report' | 'save' | 'newWorld';
  /** The Settings section to open on, when something else than the usual is asked for. Not persisted. */
  settingsAt?: 'save';
  /** The game save last imported and what it said; unset until the first import. Never in a backup or a shared link. */
  save?: SaveInfo;
  /** Highest milestone tier the player has unlocked in their save. Recipes and buildings above it sit out. */
  tier: number;
  /** Alternate and converter recipes the player has unlocked in the game: every new factory starts with them on. */
  unlocked: string[];
  /** Standard recipes switched off on the All page: every new factory starts without them. */
  standardOff: string[];
  /** Milestones of the tiers above the player has not bought: what they open stays locked. Ids in lib/unlocks. */
  skipped: string[];
  /** Which page of "All" is on screen. Not persisted. */
  overviewTab?: 'factories' | 'recipes';
  /** Every raw resource costs the plan the same, for mods that let you build nodes anywhere. */
  equalWeights: boolean;
  /** Every plan costs its resources as it sets them itself, where it does. */
  customWeights: boolean;
  /** Plan for the fewest machines instead of the fewest resources. */
  fewestBuildings: boolean;
  /** Newest version whose notes under Settings › Updates were opened. */
  seenUpdates?: string;
  /** Whether the first-run "where are you in the game" question was answered. */
  onboarded: boolean;
  /** Somersloops and power shards the player owns, for auto placement. */
  inventory: { sloops: number; shards: number };
  view: 'graph' | 'table' | 'transport';
  tab: 'targets' | 'recipes' | 'resources';
  plans: Plan[];
  active: string;
  /** Machine opened in the inspector. Not persisted. */
  inspect?: string;
  /** On phones the side panel and the factory floor take turns filling the screen. Not persisted. */
  pane: 'side' | 'floor';
  /** The "All" tab is open: every factory and power plant side by side, read-only. Not persisted. */
  overview?: boolean;
  /** Factory tab being renamed. Not persisted. */
  renaming?: string;
  /** Tabs taken off the top bar (factories, plants, 'codex', 'map'); they stay in the + menu. */
  shut?: string[];
  /** Height of the panel above the factory floor, set by dragging its edge; unset uses the layout default. */
  deckHeight?: number;
  /** Width of the panel beside the floor when it sits on the left or right. */
  sideWidth?: number;
  /** Panel above the floor folded down to its tabs, so the factory gets the whole screen. */
  deckClosed?: boolean;
  /** The totals strip over the factory folded down to one line. */
  summaryClosed?: boolean;
  /** The buttons along the floor's bottom folded away, all but the view switch. */
  floorFolded?: boolean;
  /** Graph direction picked by the player; unset lets the layout choose what fits the screen. */
  graphDir?: 'LR' | 'TB';
  /** A short message at the foot of the screen (a shared link opened, or couldn't be read). Not persisted. */
  notice?: { key: 'sharedOpened' | 'sharedPlantOpened' | 'sharedBroken'; name?: string };
  /** The tab just closed, and everything as it was before, so Undo can put it back. Not persisted. */
  closed?: { name: string; before: Pick<State, 'plans' | 'power' | 'active' | 'activePower'> };

  set: (
    patch: Partial<
      Pick<
        State,
        | 'lang'
        | 'mode'
        | 'codexPage'
        | 'mapFilter'
        | 'mapFocus'
        | 'dialog'
        | 'settingsAt'
        | 'tier'
        | 'equalWeights'
        | 'customWeights'
        | 'fewestBuildings'
        | 'seenUpdates'
        | 'onboarded'
        | 'inventory'
        | 'view'
        | 'tab'
        | 'active'
        | 'activePower'
        | 'inspect'
        | 'overview'
        | 'overviewTab'
        | 'pane'
        | 'renaming'
        | 'shut'
        | 'deckHeight'
        | 'sideWidth'
        | 'deckClosed'
        | 'summaryClosed'
        | 'floorFolded'
        | 'graphDir'
        | 'notice'
        | 'closed'
      >
    >,
  ) => void;
  setSettings: (patch: Partial<Settings>) => void;
  /** Changes the power plant on screen. */
  updatePower: (patch: Partial<Omit<PowerPlan, 'id' | 'chain'>>) => void;
  /** Ticks a factory on the power plant on screen, taking it off any other plant so it isn't counted twice. */
  setPowered: (factory: string, on: boolean) => void;
  addPowerPlan: (name: string) => void;
  duplicatePowerPlan: (id: string) => void;
  removePowerPlan: (id: string) => void;
  renamePowerPlan: (id: string, name: string) => void;
  addPlant: (generator: string, fuel?: string) => void;
  updatePlant: (id: string, patch: Partial<Plant>) => void;
  removePlant: (id: string) => void;
  setFixed: (item: string, rate: number | undefined) => void;
  updatePlan: (patch: Partial<Plan> | ((p: Plan) => Partial<Plan>)) => void;
  /** A new tab: worked out from its targets, or (manual) an empty floor to build on by hand. */
  addPlan: (name: string, manual?: boolean, icon?: string) => void;
  /** A new factory tab built by hand from a game save factory's floor, linked to that factory. */
  /** Links a factory tab to a factory in the game save, or unlinks it; a save factory is linked to one tab at most. */
  /**
   * Opens a factory making one item (the Codex's build buttons): in the tab on screen when it's still blank,
   * otherwise in a new tab named after the item. With a recipe, that recipe is the only one making the item.
   */
  buildFactory: (item: string, name: string, recipe?: string) => void;
  /** Opens a power plant burning one fuel: in the plant on screen when it has no generators yet, otherwise in a new one. */
  buildPlant: (generator: string, fuel: string) => void;
  /** Opens a power plant with a game save circuit's generators, each row a set count: in the plant on screen when it is untouched, otherwise in a new one. */
  plantFromSave: (name: string, rows: SaveGrid['plants']) => void;
  duplicatePlan: (id: string) => void;
  removePlan: (id: string) => void;
  renamePlan: (id: string, name: string) => void;
  /** Sets the picture on a factory's tab; undefined goes back to what it makes. */
  setPlanIcon: (id: string, icon: string | undefined) => void;
  /** Parks the open world and opens a new one: blank, or as the New world window asked. */
  addWorld: (start?: { name?: string; tier?: number; game?: GameRules; randomNodes?: boolean }) => void;
  /** Parks the open world and opens another. */
  openWorld: (id: string) => void;
  renameWorld: (id: string, name: string) => void;
  /** Never the last one; removing the open world opens another. */
  removeWorld: (id: string) => void;
  /** Puts a world's contents (from a cloud copy) in its place; one this device doesn't have is added. The followed save stays. */
  putWorld: (world: ParkedWorld) => boolean;
  /** Puts a factory tab (or, with `power`, a power plant tab) at a new place in the list. */
  moveTab: (id: string, to: number, power?: boolean) => void;

  addTarget: (item: string) => void;
  /** From the Codex: puts an item among the active Auto factory's products and goes to that factory. */
  addToFactory: (item: string) => void;
  setTarget: (i: number, rate: number) => void;
  removeTarget: (i: number) => void;
  addSupply: (item: string, rate?: number, from?: string) => void;
  /** Where an on-hand item comes from: another factory tab, or nowhere in particular. */
  setSupplyFrom: (i: number, from: string | undefined) => void;
  setSupply: (i: number, rate: number) => void;
  removeSupply: (i: number) => void;
  toggleRecipe: (id: string, on?: boolean) => void;
  setRecipes: (ids: string[], on: boolean) => void;
  /** Marks recipes as unlocked (or not) for every new factory. Factories already open keep their own lists. */
  setUnlocked: (ids: string[], on: boolean) => void;
  /** Turns the unlocked recipes on in every factory already open; nothing is turned off. */
  applyUnlocked: () => void;
  /** Marks milestones as not bought (or bought again). */
  markSkipped: (ids: string[], skipped: boolean) => void;
  setCap: (item: string, cap: number | undefined) => void;
  setWeight: (item: string, weight: number | undefined) => void;
  setMod: (recipe: string, mod: RecipeMod | undefined) => void;
  /** Turns a factory nothing has been put in yet into a Manual one; a factory with something in it stays as it is. */
  makeManual: (plan: string) => void;
  /**
   * Changes a factory's hand-built model. The model before goes on the tab's undo list; edits sharing a merge key a
   * moment apart (typing, a slider) undo as one.
   */
  editModel: (plan: string, fn: (m: Model) => Model, merge?: string) => void;
  undoModel: (plan: string) => void;
  redoModel: (plan: string) => void;
  /** Undo and redo for the Auto floor's plan, or the power plant, on screen. */
  undoPlan: () => void;
  redoPlan: () => void;
}

const first = newPlan('Factory 1');
const firstPower = newPowerPlan('Plant 1');

/** The power plant tab on screen. */
export const activePowerPlan = (s: Pick<State, 'power' | 'activePower'>) => s.power.find((p) => p.id === s.activePower) ?? s.power[0];

/** Supplies taken from a factory that isn't there (any more) become plain on-hand items. */
export function dropSource(plans: Plan[], gone: string | ((id: string) => boolean)): Plan[] {
  const test = typeof gone === 'string' ? (id: string) => id === gone : gone;
  // The pool is always there.
  const missing = (id: string) => id !== POOL && test(id);
  const lost = (x: { from?: string }) => !!x.from && missing(x.from);
  return plans.map((p) => {
    let q = p;
    if (p.supplies.some(lost)) q = { ...q, supplies: p.supplies.map(({ from, ...x }) => (from && !missing(from) ? { ...x, from } : x)) };
    // The input cards of a hand-built floor name their source too.
    if (p.model?.nodes.some((n) => n.k === 'in' && lost(n)))
      q = { ...q, model: { ...p.model, nodes: p.model.nodes.map((n) => (n.k === 'in' && lost(n) ? omitFrom(n) : n)) } };
    return q;
  });
}

const omitFrom = <T extends { from?: string }>({ from: _, ...rest }: T) => rest;

/** Whether a patch would change anything in what it's applied to. */
const changes = (before: object, patch: object) =>
  Object.entries(patch).some(([k, v]) => JSON.stringify(v) !== JSON.stringify((before as Record<string, unknown>)[k]));

/** What other factory tabs take from this one: it makes these on top of its own targets. */
export function exportsOf(plans: Plan[], id: string): { item: string; rate: number; to: string }[] {
  return plans.flatMap((q) =>
    q.id === id
      ? []
      : suppliesOf(q)
          .filter((x) => x.from === id && x.rate > 0)
          .map((x) => ({ item: x.item, rate: x.rate, to: q.id })),
  );
}

/** "Motor (2)", or "Motor (3)" when that's taken too: the name a copy of a tab gets. */
function copyName(name: string, taken: string[]): string {
  let n = 2;
  while (taken.includes(`${name} (${n})`)) n++;
  return `${name} (${n})`;
}

/** "Coal plant", or "Coal plant 2" when that name is taken. */
function freeName(base: string, taken: string[]): string {
  if (!taken.includes(base)) return base;
  let n = 2;
  while (taken.includes(`${base} ${n}`)) n++;
  return `${base} ${n}`;
}

/** What a world holds, read off the store. */
export const worldOf = (s: Pick<State, keyof Omit<WorldData, 'game'>> & { settings: Settings }): WorldData => ({
  plans: s.plans,
  active: s.active,
  power: s.power,
  activePower: s.activePower,
  tier: s.tier,
  unlocked: s.unlocked,
  standardOff: s.standardOff,
  skipped: s.skipped,
  inventory: s.inventory,
  save: s.save,
  game: s.settings.game,
  randomNodes: s.randomNodes,
});

/** What a first launch starts with. */
const blankWorld = (): WorldData => {
  const plan = newPlan('Factory 1');
  const pp = newPowerPlan('Plant 1');
  return {
    plans: [plan],
    active: plan.id,
    power: [pp],
    activePower: pp.id,
    tier: MAX_TIER,
    unlocked: [],
    standardOff: [],
    skipped: [],
    inventory: { sloops: 0, shards: 0 },
    game: DEFAULT_SETTINGS.game,
  };
};

/** "World 1", or the first number that's free. */
export const freeWorldName = (taken: string[]) => {
  let n = 1;
  while (taken.includes(`World ${n}`)) n++;
  return `World ${n}`;
};

/** What the plans keep down, from the choice on the Resources tab. */
export const aimOf = (s: Pick<State, 'equalWeights' | 'fewestBuildings' | 'customWeights'>): Aim =>
  s.fewestBuildings ? 'buildings' : s.customWeights ? 'custom' : s.equalWeights ? 'equal' : 'rarity';

/* Read while the store is created, so it has to be defined above it. */
const standard = new Set(data.recipes.filter((r) => r.kind === 'standard').map((r) => r.id));
const optional = new Set(data.recipes.filter((r) => r.kind === 'alternate' || r.kind === 'converter').map((r) => r.id));

/** The unlocked list as saved: only alternate and converter recipes this build knows, each once. */
export const cleanUnlocked = (v: unknown): string[] =>
  Array.isArray(v) ? [...new Set(v.filter((id): id is string => typeof id === 'string' && optional.has(id)))] : [];

/** The standard recipes switched off for new factories, as saved: only standard recipes this build knows, each once. */
export const cleanStandardOff = (v: unknown): string[] =>
  Array.isArray(v) ? [...new Set(v.filter((id): id is string => typeof id === 'string' && standard.has(id)))] : [];

/** What a reload keeps: the part of the state written to the browser's storage. */
export const persisted = (s: State): Persisted => ({
  lang: s.lang,
  mode: s.mode,
  codexPage: s.codexPage,
  mapFilter: s.mapFilter,
  world: s.world,
  worlds: s.worlds,
  randomNodes: s.randomNodes,
  power: s.power,
  activePower: s.activePower,
  settings: s.settings,
  sideWidth: s.sideWidth,
  tier: s.tier,
  unlocked: s.unlocked,
  standardOff: s.standardOff,
  skipped: s.skipped,
  equalWeights: s.equalWeights,
  customWeights: s.customWeights,
  fewestBuildings: s.fewestBuildings,
  seenUpdates: s.seenUpdates,
  onboarded: s.onboarded,
  inventory: s.inventory,
  save: s.save,
  view: s.view,
  tab: s.tab,
  plans: s.plans,
  active: s.active,
  deckHeight: s.deckHeight,
  deckClosed: s.deckClosed,
  summaryClosed: s.summaryClosed,
  floorFolded: s.floorFolded,
  graphDir: s.graphDir,
  shut: s.shut,
});

export const useStore = create<State>()(
  persist(
    (set, get) => {
      // Edits to the power plant on screen; the plant as it was goes on its undo list.
      const power = (fn: (p: PowerPlan) => Partial<PowerPlan>, merge?: string) => {
        const id = activePowerPlan(get()).id;
        set({
          power: get().power.map((p) => {
            if (p.id !== id) return p;
            const patch = fn(p);
            if (changes(p, patch)) record(powerScope(id), p, merge);
            return { ...p, ...patch };
          }),
        });
      };
      // Plan edits go to whatever is on screen: the active factory, or the power plant's fuel plan. On an Auto factory
      // the plan as it was goes on the tab's undo list; edits sharing a merge key a moment apart undo as one.
      const update = (fn: (p: Plan) => Partial<Plan>, merge?: string) => {
        if (get().mode === 'power') return power((pp) => ({ chain: { ...pp.chain, ...fn(pp.chain) } }), merge);
        set({
          plans: get().plans.map((p) => {
            if (p.id !== get().active) return p;
            const patch = fn(p);
            if (p.floor !== 'manual' && changes(p, patch)) record(autoScope(p.id), p, merge);
            return { ...p, ...patch };
          }),
        });
      };
      /** A Manual factory's floor changed: its output cards are the factory's targets from here on. */
      const withFloor = (p: Plan, model: Model): Plan => {
        const targets = floorTargets(model, p.targets);
        return sameTargets(targets, p.targets) ? { ...p, model } : { ...p, model, targets };
      };
      /** Steps the Auto factory's plan, or the power plant, on screen back or forward one edit. */
      const stepPlan = (step: typeof undo) => {
        if (get().mode === 'power') {
          const id = activePowerPlan(get()).id;
          const cur = get().power.find((p) => p.id === id);
          const snap = step(powerScope(id), cur);
          // Which factories a plant feeds is set from the factory tabs too, so it stays as it is, and the tab keeps its name.
          if (snap)
            set({
              power: get().power.map((p) => (p.id === id ? { ...snap, factories: p.factories, name: p.name, autoName: p.autoName } : p)),
              inspect: undefined,
            });
          return;
        }
        const id = get().active;
        const cur = get().plans.find((p) => p.id === id);
        if (!cur || cur.floor === 'manual') return;
        const snap = step(autoScope(id), cur);
        if (!snap) return;
        // The tab keeps its name.
        const { name: _n, ...rest } = snap;
        set({ plans: get().plans.map((p) => (p.id === id ? { ...rest, name: p.name } : p)), inspect: undefined });
      };
      const plants = (fn: (list: Plant[]) => Plant[], merge?: string) => power((pp) => ({ plants: fn(pp.plants) }), merge);
      /** Opens a world over the open one, which the caller has parked in `rest` or dropped. */
      const enter = (next: ParkedWorld, rest: ParkedWorld[]) => {
        const s = get();
        // Undo lists belong to the world they were made in (a Manual floor's is kept under its tab's id).
        for (const p of s.plans) {
          forget(p.id);
          forget(autoScope(p.id));
        }
        for (const pp of s.power) forget(powerScope(pp.id));
        const { game, ...data } = next.data;
        set({
          // A world with no followed save, or not random, has no such key, which would leave the old one in place.
          save: undefined,
          randomNodes: undefined,
          ...data,
          world: { id: next.id, name: next.name },
          worlds: rest,
          settings: { ...s.settings, game },
          inspect: undefined,
          renaming: undefined,
          // Undo of a closed tab would put the old world's tabs back.
          closed: undefined,
        });
      };
      const parkOpen = (): ParkedWorld => ({ ...get().world, data: worldOf(get()) });

      return {
        lang: guessLang(),
        mode: 'factory',
        codexPage: '',
        mapFilter: DEFAULT_MAP_FILTER,
        world: { id: FIRST_WORLD, name: 'World 1' },
        worlds: [],
        power: [firstPower],
        activePower: firstPower.id,
        settings: DEFAULT_SETTINGS,
        tier: MAX_TIER,
        unlocked: [],
        standardOff: [],
        skipped: [],
        equalWeights: false,
        customWeights: false,
        fewestBuildings: false,
        onboarded: false,
        inventory: { sloops: 0, shards: 0 },
        view: 'graph',
        tab: 'targets',
        pane: 'floor',
        plans: [first],
        active: first.id,

        // Going to another tab or planner leaves the "All" page.
        set: (patch) =>
          set(
            'overview' in patch || !('active' in patch || 'activePower' in patch || 'mode' in patch)
              ? patch
              : { ...patch, overview: undefined },
          ),
        setSettings: (patch) => set({ settings: { ...get().settings, ...patch } }),
        updatePower: (patch) => power(() => patch, `power:${Object.keys(patch).join()}`),
        setPowered: (factory, on) => {
          const plans = get().plans;
          const current = activePowerPlan(get()).id;
          const without = (pp: PowerPlan) => [...poweredBy(pp, plans)].filter((id) => id !== factory && plans.some((p) => p.id === id));
          set({
            power: get().power.map((pp) => {
              if (pp.id === current) return { ...pp, factories: on ? [...without(pp), factory] : without(pp) };
              return on && poweredBy(pp, plans).has(factory) ? { ...pp, factories: without(pp) } : pp;
            }),
          });
        },
        addPowerPlan: (name) => {
          // A new plant takes the factories no other plant feeds yet.
          const plans = get().plans;
          const taken = new Set(get().power.flatMap((pp) => [...poweredBy(pp, plans)]));
          const pp = newPowerPlan(
            name,
            plans.map((p) => p.id).filter((id) => !taken.has(id)),
          );
          set({ power: [...get().power, pp], activePower: pp.id, inspect: undefined });
        },
        duplicatePowerPlan: (id) => {
          const src = get().power.find((p) => p.id === id);
          if (!src) return;
          const copy = structuredClone(src);
          copy.id = uid();
          copy.name = freeName(
            src.name,
            get().power.map((p) => p.name),
          );
          copy.chain.id = `chain-${copy.id}`;
          delete copy.autoName;
          // The copy starts out feeding nothing, so no factory is counted on both.
          copy.factories = [];
          const power = [...get().power];
          power.splice(power.indexOf(src) + 1, 0, copy);
          set({ power, activePower: copy.id, inspect: undefined });
        },
        removePowerPlan: (id) => {
          const power = get().power.filter((p) => p.id !== id);
          if (power.length === 0) power.push(newPowerPlan('Plant 1'));
          const activePower =
            get().activePower === id ? power[Math.max(0, get().power.findIndex((p) => p.id === id) - 1)].id : get().activePower;
          set({ power, activePower, inspect: undefined });
        },
        renamePowerPlan: (id, name) =>
          set({ power: get().power.map((p) => (p.id === id && p.name !== name ? { ...p, name, autoName: undefined } : p)) }),
        addPlant: (generator, fuel) => {
          const pp = activePowerPlan(get());
          // An untouched plant is named after its first generator.
          const base = pp.autoName && pp.plants.length === 0 ? PLANT_NAMES[generator] : undefined;
          if (base) {
            const others = get().power.filter((p) => p.id !== pp.id);
            power(() => ({
              name: freeName(
                base,
                others.map((p) => p.name),
              ),
              autoName: undefined,
            }));
          }
          plants((list) => {
            const g = generatorById.get(generator);
            // The first burner covers the whole demand; later ones start as a few generators to split it.
            // Sized to what you have, every burner takes what it can.
            const auto =
              !!g && sizable(g) && (pp.sizeBy === 'have' || !list.some((p) => p.by === 'auto' && sizable(generatorById.get(p.generator)!)));
            const plant: Plant = { id: uid(), generator, fuel, by: auto ? 'auto' : 'count', amount: 1, clock: 1 };
            if (g?.kind === 'geothermal') plant.purity = 'normal';
            return [...list, plant];
          });
        },
        updatePlant: (id, patch) =>
          plants((list) => list.map((p) => (p.id === id ? { ...p, ...patch } : p)), `plant:${id}:${Object.keys(patch).join()}`),
        removePlant: (id) => plants((list) => list.filter((p) => p.id !== id)),
        updatePlan: (patch) =>
          update(
            typeof patch === 'function' ? patch : () => patch,
            typeof patch === 'function' ? undefined : `plan:${Object.keys(patch).join()}`,
          ),
        addPlan: (name, manual, icon) => {
          const p: Plan = {
            ...newPlan(name, get().unlocked, get().standardOff),
            ...(manual ? { floor: 'manual', model: emptyModel() } : {}),
            ...(icon ? { icon } : {}),
          };
          set({ plans: [...get().plans, p], active: p.id, inspect: undefined });
        },
        buildFactory: (item, name, recipe) => {
          const { plans, active } = get();
          const cur = plans.find((p) => p.id === active);
          const blank = cur && !cur.floor && cur.targets.length === 0 && cur.supplies.length === 0 ? cur : undefined;
          let enabled = [...defaultEnabled().filter((id) => !get().standardOff.includes(id)), ...get().unlocked];
          if (recipe) {
            const rivals = new Set(data.recipes.filter((r) => r.id !== recipe && r.outputs[0]?.item === item).map((r) => r.id));
            enabled = [...enabled.filter((id) => !rivals.has(id)), recipe];
          }
          const plan: Plan = {
            ...newPlan(
              freeName(
                name,
                plans.filter((p) => p !== blank).map((p) => p.name),
              ),
            ),
            targets: [{ item, rate: 10 }],
            enabled,
          };
          if (blank) plan.id = blank.id;
          set({
            plans: blank ? plans.map((p) => (p === blank ? plan : p)) : [...plans, plan],
            active: plan.id,
            mode: 'factory',
            tab: 'targets',
            pane: 'floor',
            inspect: undefined,
          });
        },
        buildPlant: (generator, fuel) => {
          if (activePowerPlan(get()).plants.length > 0) get().addPowerPlan(`Plant ${get().power.length + 1}`);
          get().addPlant(generator, fuel);
          set({ mode: 'power', tab: 'targets', pane: 'floor', inspect: undefined });
        },
        plantFromSave: (name, rows) => {
          const blank = activePowerPlan(get());
          if (!blank.autoName || blank.plants.length > 0) get().addPowerPlan(name);
          const id = activePowerPlan(get()).id;
          const plants = rows.map(({ n, ...r }): Plant => ({ ...r, id: uid(), by: 'count', amount: n }));
          set({
            power: get().power.map((pp) => {
              if (pp.id !== id) return pp;
              const { autoName: _, ...rest } = pp;
              const others = get()
                .power.filter((p) => p.id !== id)
                .map((p) => p.name);
              return { ...rest, name: freeName(name, others), plants };
            }),
            mode: 'power',
            tab: 'targets',
            pane: 'floor',
            overview: undefined,
            inspect: undefined,
          });
        },
        duplicatePlan: (id) => {
          const src = get().plans.find((p) => p.id === id);
          if (!src) return;
          const copy = {
            ...structuredClone(src),
            id: uid(),
            name: copyName(
              src.name,
              get().plans.map((p) => p.name),
            ),
          };
          const i = get().plans.indexOf(src);
          const plans = [...get().plans];
          plans.splice(i + 1, 0, copy);
          set({ plans, active: copy.id, inspect: undefined });
        },
        removePlan: (id) => {
          const plans = get().plans.filter((p) => p.id !== id);
          if (plans.length === 0) plans.push(newPlan('Factory 1', get().unlocked, get().standardOff));
          const active = get().active === id ? plans[Math.max(0, get().plans.findIndex((p) => p.id === id) - 1)].id : get().active;
          // Power plants stop counting a factory that's gone, and what came from it is simply on hand now.
          const power = get().power.map((pp) => (pp.factories === 'all' ? pp : { ...pp, factories: pp.factories.filter((f) => f !== id) }));
          set({ plans: dropSource(plans, id), active, power, inspect: undefined });
        },
        renamePlan: (id, name) => set({ plans: get().plans.map((p) => (p.id === id ? { ...p, name } : p)) }),
        setPlanIcon: (id, icon) =>
          set({
            plans: get().plans.map((p) => {
              if (p.id !== id) return p;
              const { icon: _, ...rest } = p;
              return icon ? { ...rest, icon } : rest;
            }),
          }),
        addWorld: (start = {}) => {
          const s = get();
          if (s.worlds.length + 1 >= MAX_WORLDS) return;
          const taken = [s.world.name, ...s.worlds.map((w) => w.name)];
          const blank = blankWorld();
          const data: WorldData = {
            ...blank,
            tier: Math.round(cleanNumber(start.tier, 0, MAX_TIER, blank.tier)),
            game: cleanSettings({ game: start.game }).game,
            ...(start.randomNodes ? { randomNodes: true } : {}),
          };
          enter({ id: uid(), name: worldName(start.name, taken), data }, [...s.worlds, parkOpen()]);
        },
        openWorld: (id) => {
          const next = get().worlds.find((w) => w.id === id);
          if (next)
            enter(
              next,
              get().worlds.map((w) => (w.id === id ? parkOpen() : w)),
            );
        },
        renameWorld: (id, name) => {
          const clean = name.trim().slice(0, NAME_MAX);
          if (!clean) return;
          if (id === get().world.id) set({ world: { ...get().world, name: clean } });
          else set({ worlds: get().worlds.map((w) => (w.id === id ? { ...w, name: clean } : w)) });
        },
        removeWorld: (id) => {
          const { world, worlds } = get();
          if (id === world.id) {
            if (!worlds.length) return;
            enter(worlds[0], worlds.slice(1));
          } else if (worlds.some((w) => w.id === id)) set({ worlds: worlds.filter((w) => w.id !== id) });
          else return;
          void forgetSave(id);
        },
        putWorld: (next) => {
          const s = get();
          if (next.id === s.world.id) {
            // enter() drops the followed save; this world keeps its own.
            enter({ ...next, data: { ...next.data, save: s.save } }, s.worlds);
            return true;
          }
          const mine = s.worlds.find((w) => w.id === next.id);
          if (mine) set({ worlds: s.worlds.map((w) => (w === mine ? { ...next, data: { ...next.data, save: mine.data.save } } : w)) });
          else if (s.worlds.length + 1 < MAX_WORLDS) set({ worlds: [...s.worlds, next] });
          else return false;
          return true;
        },
        moveTab: (id, to, power) => {
          const move = <T extends { id: string }>(list: T[]): T[] | undefined => {
            const from = list.findIndex((p) => p.id === id);
            const at = Math.max(0, Math.min(list.length - 1, to));
            if (from < 0 || from === at) return undefined;
            const next = [...list];
            next.splice(at, 0, ...next.splice(from, 1));
            return next;
          };
          const moved = power ? move(get().power) : move(get().plans);
          if (moved) set(power ? { power: moved as PowerPlan[] } : { plans: moved as Plan[] });
        },

        addTarget: (item) => update((p) => (p.targets.some((t) => t.item === item) ? {} : { targets: [...p.targets, { item, rate: 10 }] })),
        addToFactory: (item) => {
          get().addTarget(item);
          set({ mode: 'factory', tab: 'targets', pane: 'floor', inspect: undefined });
        },
        setTarget: (i, rate) => update((p) => ({ targets: p.targets.map((t, j) => (j === i ? { ...t, rate } : t)) }), `target:${i}`),
        removeTarget: (i) => update((p) => ({ targets: p.targets.filter((_, j) => j !== i) })),
        addSupply: (item, rate = 10, from) =>
          update((p) =>
            p.supplies.some((t) => t.item === item) ? {} : { supplies: [...p.supplies, from ? { item, rate, from } : { item, rate }] },
          ),
        setSupplyFrom: (i, from) =>
          update((p) => ({
            supplies: p.supplies.map((x, j) => {
              if (j !== i) return x;
              const { from: _, ...rest } = x;
              return from ? { ...rest, from } : rest;
            }),
          })),
        setSupply: (i, rate) => update((p) => ({ supplies: p.supplies.map((t, j) => (j === i ? { ...t, rate } : t)) }), `supply:${i}`),
        removeSupply: (i) => update((p) => ({ supplies: p.supplies.filter((_, j) => j !== i) })),
        toggleRecipe: (id, on) =>
          update((p) => {
            const cur = new Set(p.enabled);
            if (on ?? !cur.has(id)) cur.add(id);
            else cur.delete(id);
            return { enabled: [...cur] };
          }),
        setRecipes: (ids, on) =>
          update((p) => {
            const cur = new Set(p.enabled);
            for (const id of ids) {
              if (on) cur.add(id);
              else cur.delete(id);
            }
            return { enabled: [...cur] };
          }),
        setUnlocked: (ids, on) => {
          const cur = new Set(get().unlocked);
          const off = new Set(get().standardOff);
          for (const id of ids) {
            // A standard recipe is on for new factories unless it is in the off list.
            const list = standard.has(id) ? off : cur;
            if (on === !standard.has(id)) list.add(id);
            else list.delete(id);
          }
          set({ unlocked: [...cur], standardOff: [...off] });
        },
        markSkipped: (ids, skipped) => {
          const cur = new Set(get().skipped);
          for (const id of ids) {
            if (skipped) cur.add(id);
            else cur.delete(id);
          }
          set({ skipped: cleanSkipped([...cur]) });
        },
        applyUnlocked: () => {
          const { unlocked, plans } = get();
          set({
            plans: plans.map((p) => {
              const missing = unlocked.filter((id) => !p.enabled.includes(id));
              return missing.length ? { ...p, enabled: [...p.enabled, ...missing] } : p;
            }),
          });
        },
        setCap: (item, cap) =>
          update((p) => {
            const caps = { ...p.caps };
            if (cap === undefined) delete caps[item];
            else caps[item] = cap;
            return { caps };
          }, `cap:${item}`),
        setWeight: (item, weight) =>
          update((p) => {
            const weights = { ...p.weights };
            if (weight === undefined) delete weights[item];
            else weights[item] = weight;
            return { weights: Object.keys(weights).length ? weights : undefined };
          }, `weight:${item}`),
        setFixed: (item, rate) =>
          update((p) => {
            const fixed = { ...p.fixed };
            if (rate === undefined) delete fixed[item];
            else fixed[item] = rate;
            return { fixed };
          }, `fixed:${item}`),
        setMod: (recipe, mod) =>
          update((p) => {
            const mods = { ...p.mods };
            if (!mod || (mod.clock === 1 && mod.sloops === 0)) delete mods[recipe];
            else mods[recipe] = mod;
            return { mods };
          }, `mod:${recipe}`),
        makeManual: (id) =>
          set({
            plans: get().plans.map((p) =>
              p.id === id && !p.floor && p.targets.length === 0 && p.supplies.length === 0
                ? { ...p, floor: 'manual', model: emptyModel() }
                : p,
            ),
            inspect: undefined,
          }),
        editModel: (id, fn, merge) => {
          const plan = get().plans.find((p) => p.id === id);
          // A manual floor saved without its model starts from an empty one.
          const model = plan?.model ?? (plan?.floor === 'manual' ? emptyModel() : undefined);
          if (!model) return;
          const next = fn(model);
          if (next === model) return;
          record(id, model, merge);
          set({ plans: get().plans.map((p) => (p.id === id ? withFloor(p, next) : p)) });
        },
        undoModel: (id) => {
          const plan = get().plans.find((p) => p.id === id);
          const prev = undo(id, plan?.model);
          if (prev) set({ plans: get().plans.map((p) => (p.id === id ? withFloor(p, prev) : p)) });
        },
        redoModel: (id) => {
          const plan = get().plans.find((p) => p.id === id);
          const next = redo(id, plan?.model);
          if (next) set({ plans: get().plans.map((p) => (p.id === id ? withFloor(p, next) : p)) });
        },
        undoPlan: () => stepPlan(undo),
        redoPlan: () => stepPlan(redo),
      };
    },
    {
      name: 'ficsit-planner',
      storage: jsonPlanStorage,
      version: 4,
      partialize: persisted,
      migrate: migrateState,
      merge: mergeState,
    },
  ),
);

// The tier checks all over the app read the skipped list from the unlocks module, so it follows the store.
setSkipped(useStore.getState().skipped);
useStore.subscribe((s, prev) => {
  if (s.skipped !== prev.skipped) setSkipped(s.skipped);
});

type Persisted = Partial<
  Pick<
    State,
    | 'lang'
    | 'mode'
    | 'codexPage'
    | 'mapFilter'
    | 'world'
    | 'worlds'
    | 'randomNodes'
    | 'power'
    | 'activePower'
    | 'settings'
    | 'tier'
    | 'unlocked'
    | 'standardOff'
    | 'skipped'
    | 'equalWeights'
    | 'customWeights'
    | 'fewestBuildings'
    | 'seenUpdates'
    | 'onboarded'
    | 'inventory'
    | 'save'
    | 'view'
    | 'tab'
    | 'plans'
    | 'active'
    | 'deckHeight'
    | 'sideWidth'
    | 'deckClosed'
    | 'summaryClosed'
    | 'floorFolded'
    | 'graphDir'
    | 'shut'
  >
> & {
  /** Before version 3: the one power grid, now the first power plant tab. */
  grid?: unknown;
};

export function migrateState(persisted: unknown, version: number): Persisted {
  const old = persisted as Record<string, unknown>;
  if (version < 2) {
    // v1 kept a single plan at the top level.
    const plan: Plan = { ...newPlan('Factory 1'), ...(old as Partial<Plan>) };
    return {
      lang: old.lang as Lang,
      view: (old.view as State['view']) ?? 'graph',
      tab: (old.tab as State['tab']) ?? 'targets',
      plans: [plan],
      active: plan.id,
    };
  }
  // Before version 4 a tab could hold an Auto factory and a Manual floor at once; now each is a tab of its own.
  if (version < 4 && Array.isArray(old.plans)) return { ...old, plans: splitFloors(old.plans) } as Persisted;
  return old as Persisted;
}

/** One world's tabs and progress, cleaned like a saved session; what is missing or unusable comes from `fallback`. */
function cleanWorld(p: Partial<WorldData> & { grid?: unknown }, fallback: Omit<WorldData, 'game'>): Omit<WorldData, 'game'> {
  const saved = Array.isArray(p.plans) && p.plans.length ? p.plans : fallback.plans;
  const plans = saved.map((x) => cleanPlan(x, newPlan('Factory')));
  // Two tabs with one id would edit each other; give later ones a fresh id.
  const ids = new Set<string>();
  for (const plan of plans) {
    if (ids.has(plan.id)) plan.id = uid();
    ids.add(plan.id);
  }
  const known = new Set(plans.map((x) => x.id));
  for (const [i, plan] of plans.entries()) plans[i] = dropSource([plan], (from) => !known.has(from) || from === plan.id)[0];
  const active = plans.some((x) => x.id === p.active) ? p.active! : plans[0].id;
  const power =
    Array.isArray(p.power) && p.power.length
      ? p.power.map((x) => cleanPowerPlan(x, newPowerPlan('Plant')))
      : p.grid
        ? [
            gridToPower(
              p.grid,
              newPowerPlan('Plant 1'),
              plans.map((x) => x.id),
            ),
          ]
        : fallback.power;
  const powerIds = new Set<string>();
  for (const pp of power) {
    if (powerIds.has(pp.id)) pp.id = uid();
    powerIds.add(pp.id);
  }
  const activePower = power.some((x) => x.id === p.activePower) ? p.activePower! : power[0].id;
  return {
    plans,
    active,
    power,
    activePower,
    tier: Math.round(cleanNumber(p.tier, 0, MAX_TIER, fallback.tier)),
    unlocked: cleanUnlocked(p.unlocked),
    standardOff: cleanStandardOff(p.standardOff),
    skipped: cleanSkipped(p.skipped),
    inventory: {
      sloops: Math.round(cleanNumber(p.inventory?.sloops, 0, 1e4, 0)),
      shards: Math.round(cleanNumber(p.inventory?.shards, 0, 1e4, 0)),
    },
    save: cleanSave(p.save),
    randomNodes: p.randomNodes === true ? true : undefined,
  };
}

/* Read while the store is created, like cleanWorld, so a function and not a const. */
function worldName(v: unknown, taken: string[]) {
  return typeof v === 'string' && v.trim() ? v.trim().slice(0, NAME_MAX) : freeWorldName(taken);
}

/** A parked world as saved or read from a backup, checked like the open one; undefined when nothing valid can be made of it. */
export function cleanParked(raw: unknown, ids: Set<string>, names: string[]): ParkedWorld | undefined {
  try {
    const w = raw as Partial<ParkedWorld> | undefined;
    const d = w?.data;
    if (
      !w ||
      typeof w.id !== 'string' ||
      !w.id ||
      !d ||
      !Array.isArray(d.plans) ||
      !d.plans.length ||
      !Array.isArray(d.power) ||
      !d.power.length
    )
      return undefined;
    const id = w.id.slice(0, 40);
    if (ids.has(id)) return undefined;
    ids.add(id);
    return {
      id,
      name: worldName(w.name, names),
      data: { ...cleanWorld(d, blankWorld()), game: cleanSettings({ game: d.game }).game },
    };
  } catch {
    return undefined;
  }
}

/** Drops ids that no longer exist after a game data re-extract, and a language this build doesn’t ship. */
export function mergeState<S extends State>(persisted: unknown, current: S): S {
  const p = (persisted && typeof persisted === 'object' ? persisted : {}) as Persisted;
  const w = cleanWorld(p, worldOf(current));
  const id = typeof p.world?.id === 'string' && p.world.id ? p.world.id.slice(0, 40) : current.world.id;
  const ids = new Set([id]);
  const names: string[] = [];
  const own = worldName(p.world?.name, []);
  const worlds = (Array.isArray(p.worlds) ? p.worlds : []).slice(0, MAX_WORLDS - 1).flatMap((x) => {
    const parked = cleanParked(x, ids, [own, ...names]);
    if (parked) names.push(parked.name);
    return parked ? [parked] : [];
  });
  return {
    ...current,
    ...w,
    world: { id, name: own },
    worlds,
    lang: isLang(p.lang) ? p.lang : current.lang,
    mode: cleanChoice(p.mode, ['factory', 'power', 'codex', 'map'] as const, 'factory'),
    codexPage: typeof p.codexPage === 'string' ? p.codexPage.slice(0, 200) : '',
    mapFilter: cleanMapFilter(p.mapFilter),
    settings: cleanSettings(p.settings),
    equalWeights: p.equalWeights === true,
    customWeights: p.customWeights === true,
    fewestBuildings: p.fewestBuildings === true,
    seenUpdates: typeof p.seenUpdates === 'string' ? p.seenUpdates.slice(0, 20) : undefined,
    onboarded: p.onboarded === true,
    view: cleanChoice(p.view, ['graph', 'table', 'transport'] as const, current.view),
    tab: cleanChoice(p.tab, ['targets', 'recipes', 'resources'] as const, current.tab),
    deckHeight: typeof p.deckHeight === 'number' ? cleanNumber(p.deckHeight, 100, 4000, 320) : undefined,
    sideWidth: typeof p.sideWidth === 'number' ? cleanNumber(p.sideWidth, 200, 4000, 460) : undefined,
    deckClosed: p.deckClosed === true,
    summaryClosed: p.summaryClosed === true,
    floorFolded: p.floorFolded === true,
    graphDir: p.graphDir === 'LR' || p.graphDir === 'TB' ? p.graphDir : undefined,
    shut: Array.isArray(p.shut) ? p.shut.filter((x): x is string => typeof x === 'string').slice(0, 500) : undefined,
  };
}

/** The followed game save as kept, checked like the rest; anything malformed drops it, as if never imported. */
export function cleanSave(v: unknown): SaveInfo | undefined {
  const s = v as Partial<SaveInfo> | undefined;
  if (!s || typeof s !== 'object' || typeof s.session !== 'string' || !s.seen || !s.answers) return undefined;
  const text = (x: unknown) => (typeof x === 'string' ? x.slice(0, 200) : '');
  const count = (x: unknown) => Math.round(cleanNumber(x, 0, 1e5, 0));
  const a = s.answers;
  return {
    session: s.session.slice(0, 200),
    game: text(s.game),
    file: text(s.file),
    savedAt: cleanNumber(s.savedAt, 0, 1e14, 0),
    playSeconds: Math.round(cleanNumber(s.playSeconds, 0, 1e9, 0)),
    saveVersion: count(s.saveVersion),
    build: cleanNumber(s.build, 0, 1e9, 0),
    ...(typeof s.phase === 'string' ? { phase: s.phase.slice(0, 100) } : {}),
    importedAt: cleanNumber(s.importedAt, 0, 1e14, 0),
    ...(s.from === 'manual' || s.from === 'auto' ? { from: s.from } : {}),
    answers: {
      progress: a.progress !== false,
      inventory: a.inventory !== false,
      factories: a.factories !== false,
      power: a.power !== false,
    },
    ...(s.map ? { map: cleanSaveMap(s.map) } : {}),
    ...(s.grids ? { grids: cleanGrids(s.grids) } : {}),
    seen: {
      tier: Math.round(cleanNumber(s.seen.tier, 0, MAX_TIER, 0)),
      skipped: cleanSkipped(s.seen.skipped),
      unlocked: cleanUnlocked(s.seen.unlocked),
      sloops: count(s.seen.sloops),
      shards: count(s.seen.shards),
    },
  };
}

/** The plan on screen: the active factory, or in the power planner the plant's fuel plan. */
export const currentPlan = (s: Pick<State, 'mode' | 'power' | 'activePower' | 'plans' | 'active'>) =>
  s.mode === 'power' ? activePowerPlan(s).chain : (s.plans.find((p) => p.id === s.active) ?? s.plans[0]);

export const usePlan = () => useStore(currentPlan);

/** The tier, read again when a milestone is skipped or bought: components that check what the tier opens use this. */
export const useTier = () => {
  useStore((s) => s.skipped);
  return useStore((s) => s.tier);
};
