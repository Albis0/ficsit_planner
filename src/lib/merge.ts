// Three-way merge of plain JSON, for a world two devices changed since they last agreed (`base`). Whatever only one side
// changed is taken; what both changed is merged inside lists and objects, and where both changed the same single value
// `mine` stands and the clash is counted. Lists of objects with an `id` merge by id; lists of words (recipes, items) as sets.

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
// What names an entry in a list: its id, or the item it is about (targets and things on hand have no id).
const keyOf = (x: Obj) => (typeof x.id === 'string' ? `id:${x.id}` : typeof x.item === 'string' ? `item:${x.item}` : undefined);
const idList = (v: unknown): v is Obj[] => {
  if (!Array.isArray(v) || !v.every((x) => isObj(x) && keyOf(x))) return false;
  return new Set(v.map((x) => keyOf(x as Obj))).size === v.length;
};
const wordList = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === 'string');

export function same(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b || Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) return a.length === (b as unknown[]).length && a.every((x, i) => same(x, (b as unknown[])[i]));
  const ka = Object.keys(a);
  return ka.length === Object.keys(b).length && ka.every((k) => Object.hasOwn(b, k) && same((a as Obj)[k], (b as Obj)[k]));
}

/** A hand-built floor: the same short id may have been handed out on both devices to different cards. */
const isModel = (v: Obj) => Array.isArray(v.nodes) && Array.isArray(v.links);

/** Gives `theirs` new ids where both sides added different cards or belts under the same id, and points its belts at them. */
function apart(base: Obj, mine: Obj, theirs: Obj): Obj {
  const taken = new Set<string>();
  for (const l of [mine.nodes, theirs.nodes, mine.links, theirs.links]) if (idList(l)) for (const x of l) taken.add(x.id as string);
  const fresh = (id: string) => {
    let n = `${id}b`;
    while (taken.has(n)) n += 'b';
    taken.add(n);
    return n;
  };
  const rename = (key: 'nodes' | 'links') => {
    const out = new Map<string, string>();
    const [b, a, t] = [base[key], mine[key], theirs[key]];
    if (!idList(a) || !idList(t)) return out;
    const had = new Set(idList(b) ? b.map((x) => x.id as string) : []);
    const mineBy = new Map(a.map((x) => [x.id as string, x]));
    for (const x of t) {
      const id = x.id as string;
      if (!had.has(id) && mineBy.has(id) && !same(mineBy.get(id), x)) out.set(id, fresh(id));
    }
    return out;
  };
  const nodes = rename('nodes');
  const links = rename('links');
  if (!nodes.size && !links.size) return theirs;
  const pick = (m: Map<string, string>, id: unknown) => (typeof id === 'string' ? (m.get(id) ?? id) : id);
  return {
    ...theirs,
    nodes: (theirs.nodes as Obj[]).map((n) => (nodes.has(n.id as string) ? { ...n, id: nodes.get(n.id as string) } : n)),
    links: (theirs.links as Obj[]).map((l) => ({ ...l, id: pick(links, l.id), a: pick(nodes, l.a), b: pick(nodes, l.b) })),
  };
}

function byId(base: Obj[], mine: Obj[], theirs: Obj[], ctx: { clashes: number }): Obj[] {
  const index = (l: Obj[]) => new Map(l.map((x) => [keyOf(x)!, x]));
  const [B, A, T] = [index(base), index(mine), index(theirs)];
  const out: Obj[] = [];
  for (const x of mine) {
    const id = keyOf(x)!;
    if (T.has(id)) out.push(merge(B.get(id), x, T.get(id), ctx) as Obj);
    else if (!B.has(id)) out.push(x);
    // They removed it: it goes, unless this side changed it after all.
    else if (same(B.get(id), x)) continue;
    else {
      ctx.clashes++;
      out.push(x);
    }
  }
  for (const y of theirs) {
    const id = keyOf(y)!;
    if (A.has(id)) continue;
    if (!B.has(id)) out.push(y);
    // This side removed it, and it stays removed, even if they changed it.
    else if (!same(B.get(id), y)) ctx.clashes++;
  }
  return out;
}

function merge(base: unknown, mine: unknown, theirs: unknown, ctx: { clashes: number }): unknown {
  if (same(mine, theirs) || same(base, theirs)) return mine;
  if (same(base, mine)) return theirs;
  if (isObj(mine) && isObj(theirs)) {
    const b = isObj(base) ? base : {};
    const t = isModel(mine) && isModel(theirs) ? apart(b, mine, theirs) : theirs;
    const out: Obj = {};
    for (const k of new Set([...Object.keys(mine), ...Object.keys(t)])) {
      // A counter that only goes up (the next id to hand out) takes the larger.
      const v =
        k === 'seq' && typeof mine[k] === 'number' && typeof t[k] === 'number'
          ? Math.max(mine[k] as number, t[k] as number)
          : merge(b[k], mine[k], t[k], ctx);
      if (v !== undefined) out[k] = v;
    }
    return out;
  }
  if (Array.isArray(mine) && Array.isArray(theirs)) {
    const b = Array.isArray(base) ? base : [];
    if (idList(mine) && idList(theirs) && idList(b)) return byId(b, mine, theirs, ctx);
    if (wordList(mine) && wordList(theirs) && wordList(b)) {
      const [B, A, T] = [new Set(b), new Set(mine), new Set(theirs)];
      return [...mine.filter((x) => T.has(x) || !B.has(x)), ...theirs.filter((x) => !A.has(x) && !B.has(x))];
    }
  }
  ctx.clashes++;
  return mine;
}

/** `base` is what both devices last agreed on. Where both changed one value, `mine` stands; `clashes` counts those. */
export function merge3<T>(base: T, mine: T, theirs: T): { value: T; clashes: number } {
  const ctx = { clashes: 0 };
  return { value: merge(base, mine, theirs, ctx) as T, clashes: ctx.clashes };
}
