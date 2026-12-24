import raw from '../data/gamedata.json';
import { nameNow } from './gameNames';
import { markIn } from './text';
import { blockedBy, type Lock, isOpen } from './unlocks';

export type Form = 'solid' | 'liquid' | 'gas';

export interface Item {
  id: string;
  name: string;
  form: Form;
  sink: number;
  color?: string;
  raw: boolean;
  /** What it gives a generator: MJ per item, or per m³ for fluids. Only on fuels. */
  energy?: number;
  /** Solids: how many fit in one inventory slot. */
  stack?: number;
}

export interface Stack {
  item: string;
  rate: number;
}

/** 'power' marks the stand-in recipe a power plant becomes for the solver (see lib/power.ts). */
export type RecipeKind = 'standard' | 'alternate' | 'converter' | 'power';

export interface Recipe {
  id: string;
  name: string;
  kind: RecipeKind;
  /** Milestone tier that unlocks it, when it comes from a milestone. */
  tier?: number;
  machine: string;
  duration: number;
  power: number;
  powerRange?: [number, number];
  inputs: Stack[];
  outputs: Stack[];
}

export interface Cost {
  item: string;
  amount: number;
}

export interface Machine {
  id: string;
  name: string;
  power: number;
  powerExp: number;
  variable: boolean;
  somersloopSlots: number;
  /** Milestone tier that unlocks the building. */
  tier: number;
  cost: Cost[];
}

export interface Transport {
  id: string;
  name: string;
  rate: number;
  tier: number;
}

export interface Extractor {
  id: string;
  name: string;
  /** Per minute on a normal node at 100% clock. */
  rate: number;
  power: number;
  powerExp: number;
  /** Resources it can pull; empty means any solid (miners). */
  resources: string[];
  /** Whether node purity applies (water extractors sit on any water). */
  purity: boolean;
  tier: number;
  cost: Cost[];
}

export interface GeneratorFuel {
  item: string;
  /** Spent fuel left behind, per fuel item burnt (nuclear waste). */
  byproduct?: string;
  byproductAmount?: number;
}

export interface Generator {
  id: string;
  name: string;
  /** Fuel burners; geothermal, which runs on a geyser; the augmenter, which boosts the whole grid. */
  kind: 'fuel' | 'geothermal' | 'augmenter';
  /** MW at 100%: a burner's rating, the augmenter's own output. */
  power: number;
  fuels: GeneratorFuel[];
  /** Also needed while running (water), at supplementRatio litres per MJ made. */
  supplement?: string;
  supplementRatio: number;
  /** Geothermal: average output on a normal geyser is constant + factor, times purity for others. */
  swing?: { constant: number; factor: number };
  /** Augmenter: grid-wide boost, and the extra while fed one booster item every duration seconds. */
  boost?: number;
  booster?: { item: string; boost: number; duration: number };
  tier: number;
  cost: Cost[];
}

export interface PowerStorage {
  id: string;
  name: string;
  /** MWh held when full. */
  capacity: number;
  /** Most it charges or discharges at, MW. */
  rate: number;
  tier: number;
  cost: Cost[];
}

/** A vehicle from the game files; what they don't say (speeds, a fluid car's volume) is in lib/transport.ts. */
export interface Vehicle {
  id: string;
  name: string;
  /** Inventory slots; a fluid vehicle has one fluid slot. */
  slots: number;
  fluid: boolean;
  /** MW of fuel burnt while driving (road vehicles). */
  fuelPower?: number;
  /** MW the locomotive draws, idle to full power. */
  powerRange?: [number, number];
  tier: number;
}

export interface Station {
  id: string;
  name: string;
  /** Seconds a vehicle sits there loading or unloading. */
  load: number;
  power: number;
  tier: number;
  /** Fluid Truck Station: 50 m³ stacks in its one fluid slot, a fluid truck's load. */
  fluidStacks?: number;
  /** Drone Port: MJ a round trip takes, fixed and per metre flown, and what one battery holds. */
  trip?: { base: number; perMetre: number; battery: number };
}

interface GameData {
  items: Record<string, Item>;
  recipes: Recipe[];
  machines: Record<string, Machine>;
  worldLimits: Record<string, number | null>;
  belts: Transport[];
  pipes: Transport[];
  extractors: Extractor[];
  generators: Generator[];
  powerStorage: PowerStorage;
  vehicles: Vehicle[];
  stations: Station[];
}

export const data = raw as GameData;

export const generatorById = new Map(data.generators.map((g) => [g.id, g]));

/** Any building by id, for its name, icon and cost: production machines, generators and extractors. */
export const buildingById = (id: string): { id: string; name: string; tier: number; cost: Cost[] } | undefined =>
  data.machines[id] ??
  generatorById.get(id) ??
  data.extractors.find((e) => e.id === id) ??
  (data.powerStorage.id === id ? data.powerStorage : undefined);

export const recipeById = new Map(data.recipes.map((r) => [r.id, r]));

export const producersOf = new Map<string, Recipe[]>();
for (const r of data.recipes) {
  for (const o of r.outputs) {
    const list = producersOf.get(o.item) ?? [];
    list.push(r);
    producersOf.set(o.item, list);
  }
}

/** Items a player would plan for: anything a recipe produces, excluding raw resources. */
/**
 * Gear rather than factory parts: what the Codex files as ammo, equipment or consumables, and power shards. The build
 * menu keeps them on a tab of their own and Add product at the end of its list. A test keeps this in step with the Codex.
 */
export const SPECIAL_ITEMS: ReadonlySet<string> = new Set([
  'BP_ItemDescriptorPortableMiner_C',
  'Desc_CartridgeChaos_C',
  'Desc_CartridgeSmartProjectile_C',
  'Desc_CartridgeStandard_C',
  'Desc_CrystalShard_C',
  'Desc_Fireworks_Projectile_01_C',
  'Desc_Fireworks_Projectile_02_C',
  'Desc_Fireworks_Projectile_03_C',
  'Desc_NobeliskCluster_C',
  'Desc_NobeliskExplosive_C',
  'Desc_NobeliskGas_C',
  'Desc_NobeliskNuke_C',
  'Desc_NobeliskShockwave_C',
  'Desc_Rebar_Explosive_C',
  'Desc_Rebar_Spreadshot_C',
  'Desc_Rebar_Stunshot_C',
  'Desc_SpikedRebar_C',
]);

export const craftableItems = Object.values(data.items).filter((i) => !i.raw && producersOf.has(i.id));

export const rawItems = Object.values(data.items).filter((i) => i.raw);

/** Rarity weight per raw resource: scarcer resources cost more in the optimizer. */
export const resourceWeights: Record<string, number> = (() => {
  const iron = data.worldLimits.Desc_OreIron_C ?? 1;
  const w: Record<string, number> = {};
  for (const [id, limit] of Object.entries(data.worldLimits)) w[id] = limit ? iron / limit : 0;
  return w;
})();

/**
 * Cheapest belt or pipe unlocked at the player's tier that carries this rate. When even the best
 * unlocked one is too slow, lanes says how many to run side by side.
 */
export function transportFor(item: Item, rate: number, tier = 99): { transport: Transport; lanes: number } {
  const all = item.form === 'solid' ? data.belts : data.pipes;
  const unlocked = all.filter((t) => isOpen(t, tier));
  const options = unlocked.length ? unlocked : all.slice(0, 1);
  const fit = options.find((t) => t.rate >= rate - 1e-6);
  if (fit) return { transport: fit, lanes: 1 };
  const best = options.at(-1)!;
  return { transport: best, lanes: Math.ceil(rate / best.rate - 1e-6) };
}

const ownTier = (r: Recipe) => Math.max(r.tier ?? 0, buildingById(r.machine)?.tier ?? 0);

const tierCache = new Map<Recipe, number>();

/**
 * Tier that makes a recipe usable: the later of its own unlock and its building's. Alternates carry no
 * unlock of their own (hard drives can turn up any time), but the game only offers one once its parts can
 * be made, so they also wait for the tier where standard recipes make every item they take or give.
 */
export const recipeTier = (r: Recipe): number => {
  let tier = tierCache.get(r);
  if (tier === undefined) {
    tier = ownTier(r);
    if (r.kind === 'alternate')
      for (const s of [...r.inputs, ...r.outputs]) {
        const tiers = (producersOf.get(s.item) ?? []).filter((p) => p.kind === 'standard').map(ownTier);
        if (tiers.length) tier = Math.max(tier, Math.min(...tiers));
      }
    tierCache.set(r, tier);
  }
  return tier;
};

/** What keeps a recipe out of reach: the tier of its unlock or building, or a skipped milestone that opens either. */
export const recipeLock = (r: Recipe, tier: number): Lock | undefined => {
  const needs = recipeTier(r);
  if (needs > tier) return { tier: needs };
  const milestone = blockedBy(r.id) ?? blockedBy(r.machine);
  return milestone ? { milestone } : undefined;
};

/** Is the recipe usable at this tier: its own unlock and its building's, both bought. */
export const recipeUnlocked = (r: Recipe, tier: number) => !recipeLock(r, tier);

/**
 * Earliest tier at which an item can be made with a standard recipe (alternates need hard drives,
 * so they don't count). Undefined when nothing standard makes it.
 */
export function itemTier(id: string): number | undefined {
  const tiers = (producersOf.get(id) ?? []).filter((r) => r.kind === 'standard').map(recipeTier);
  return tiers.length ? Math.min(...tiers) : undefined;
}

/**
 * Earliest tier at which anything takes a raw resource: its first standard recipe (or generator) using it. Uranium
 * waits for nuclear power, though a miner can dig it up from the start. Undefined when nothing does.
 */
export function rawTier(id: string): number | undefined {
  const tiers = data.recipes.filter((r) => r.kind !== 'alternate' && r.inputs.some((s) => s.item === id)).map(recipeTier);
  return tiers.length ? Math.min(...tiers) : undefined;
}

/** AWESOME Sink points a minute that sinking these would score. Fluids and parts worth nothing add none. */
export const sinkPerMin = (list: { item: string; rate: number }[]) =>
  list.reduce((sum, x) => {
    const it = data.items[x.item];
    // Only parts that go in the Sink: it takes no liquid or gas, whatever points the data lists.
    return it?.form === 'solid' ? sum + x.rate * it.sink : sum;
  }, 0);

/**
 * Why an item can't be made yet: no standard recipe for it is open. Names the tier of the earliest one, or, when the
 * tier is reached, a skipped milestone that holds one back. Items nothing standard makes never are locked.
 */
export function itemLock(id: string, tier: number): Lock | undefined {
  const standard = (producersOf.get(id) ?? []).filter((r) => r.kind === 'standard');
  if (!standard.length) return undefined;
  const locks = standard.map((r) => recipeLock(r, tier));
  if (locks.some((l) => !l)) return undefined;
  // The earliest recipe is the one to unlock first, so its reason is the one to give.
  return locks[standard.map(recipeTier).indexOf(Math.min(...standard.map(recipeTier)))];
}

/** Not makeable yet: its standard recipes come with a later tier or a milestone not bought. */
export const itemLocked = (id: string, tier: number) => itemLock(id, tier) !== undefined;

/** Why an item the plan needs has no working recipe, so the UI can offer the matching fix. */
export type MissingReason =
  | { kind: 'tier'; tier: number }
  | { kind: 'milestone'; id: string }
  | { kind: 'off'; recipe: string }
  | { kind: 'none' };

/** The power plant that leaves this item behind as waste, when it's the only way to get it. */
export const wasteOf = (item: string): Generator | undefined => data.generators.find((g) => g.fuels.some((f) => f.byproduct === item));

export function whyMissing(id: string, tier: number, enabled: Set<string>): MissingReason {
  const producers = producersOf.get(id) ?? [];
  const off = producers.filter((r) => recipeUnlocked(r, tier) && !enabled.has(r.id));
  // Turning one recipe back on is enough; the standard one if it's among them.
  const pick = off.find((r) => r.kind === 'standard') ?? off[0];
  if (pick) return { kind: 'off', recipe: pick.id };
  const lock = itemLock(id, tier);
  if (lock) return 'milestone' in lock ? { kind: 'milestone', id: lock.milestone.id } : { kind: 'tier', tier: lock.tier };
  return { kind: 'none' };
}

nameNow([
  ...Object.values(data.items),
  ...data.recipes,
  ...Object.values(data.machines),
  ...data.extractors,
  ...data.generators,
  ...data.vehicles,
  ...data.stations,
  data.powerStorage,
]);
// A belt or pipe goes by its mark alone, taken from the game's full name for it.
nameNow(data.belts, (en, map) => markIn(map[`Conveyor Belt ${en}`] ?? '') ?? en);
nameNow(data.pipes, (en, map) => markIn(map[`Pipeline ${en}`] ?? '') ?? en);
