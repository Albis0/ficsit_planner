// The game's own names for items, buildings, schematics and creatures in the chosen language (scripts/extract-names.mjs).
// Data files carry English names; those that are shown are registered here and renamed in place, now and whenever the language changes.
interface Named {
  name: string;
}

let current: Record<string, string> = {};
let version = 0;
/** Changes whenever the names do, for caches that copied some. */
export const namesVersion = () => version;
type Read = (en: string, map: Record<string, string>) => string;
const own: Read = (en, map) => map[en] ?? en;
const named: { o: Named; en: string; read: Read }[] = [];

/** Starts renaming these (and names them in the current language right away). */
export function nameNow(list: Iterable<Named>, read = own) {
  for (const o of list) {
    named.push({ o, en: o.name, read });
    o.name = read(o.name, current);
  }
}

/** English name -> name in the chosen language. An empty map puts the English names back. */
export function setGameNames(map: Record<string, string>) {
  current = map;
  version++;
  for (const { o, en, read } of named) o.name = read(en, map);
}
