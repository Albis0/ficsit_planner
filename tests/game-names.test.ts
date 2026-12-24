import { describe, expect, test } from 'bun:test';
import fs from 'node:fs';
import codex from '../src/data/codex.json';
import creatures from '../src/data/creatures.json';
import milestones from '../src/data/milestones.json';
import { data } from '../src/lib/data';
import { setGameNames } from '../src/lib/gameNames';
import { type Lang, LANGS, loadLang } from '../src/lib/lang';

const dir = 'src/data/names';
const english = new Set([
  ...Object.values(data.items).map((i) => i.name),
  ...data.recipes.map((r) => r.name),
  ...Object.values(data.machines).map((m) => m.name),
  ...Object.values(codex.items).map((x) => x.name),
  ...Object.values(codex.buildings).map((x) => x.name),
  ...Object.values(codex.vehicles).map((x) => x.name),
  ...Object.values(codex.crafts).flatMap((l) => l.map((x) => x.name)),
  ...codex.schematics.map((x) => x.name),
  ...milestones.map((x) => x.name),
  ...creatures.creatures.map((x) => x.name),
  ...[...data.extractors, ...data.generators, ...data.vehicles, ...data.stations, data.powerStorage].map((x) => x.name),
]);

describe('the game’s own names', () => {
  test('every language but English has a file, and it only renames names the planner has', () => {
    for (const id of Object.keys(LANGS).filter((l) => l !== 'en')) {
      const map = JSON.parse(fs.readFileSync(`${dir}/${id}.json`, 'utf8')) as Record<string, string>;
      expect(Object.keys(map).length).toBeGreaterThan(0);
      for (const [en, own] of Object.entries(map)) {
        expect(own.length).toBeGreaterThan(0);
        expect(english.has(en)).toBe(true);
      }
    }
  });

  test('German shows Eisenplatte for Iron Plate, and the English name comes back', () => {
    const map = JSON.parse(fs.readFileSync(`${dir}/de.json`, 'utf8')) as Record<string, string>;
    setGameNames(map);
    expect(data.items.Desc_IronPlate_C.name).toBe('Eisenplatte');
    setGameNames({});
    expect(data.items.Desc_IronPlate_C.name).toBe('Iron Plate');
  });

  test('a belt or pipe is called what the game calls it, in every language', async () => {
    for (const id of Object.keys(LANGS) as Lang[]) {
      await loadLang(id);
      const map = id === 'en' ? {} : (JSON.parse(fs.readFileSync(`${dir}/${id}.json`, 'utf8')) as Record<string, string>);
      setGameNames(map);
      const m = LANGS[id].messages;
      for (const [list, kind, text] of [
        [data.belts, 'Conveyor Belt', m.beltName],
        [data.pipes, 'Pipeline', m.pipeName],
      ] as const)
        list.forEach((t, i) => {
          const en = `${kind} Mk.${i + 1}`;
          // Ukrainian's game writes the mark as a bare number, which says nothing on a belt's tag: it keeps "Mk.".
          const own = id === 'uk' ? (map[en] ?? en).replace(/ (\d)$/, ' Mk.$1') : (map[en] ?? en);
          expect(`${id}: ${text.replace('{mk}', t.name)}`).toBe(`${id}: ${own}`);
        });
    }
    setGameNames({});
  });
});
