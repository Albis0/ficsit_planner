// The game's own names for items, recipes and buildings, in each language the planner has, from the game's translation
// tables. Writes src/data/names/<language>.json: English name -> name in that language, only where they differ.
// Needs the game installed and the .NET SDK, like extract-world.mjs. Usage: bun scripts/extract-names.mjs [game dir]
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { readLocres } from './locres.mjs';

const GAME = process.argv[2] ?? 'C:/Program Files/Epic Games/Satisfactory';
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'ficsit-names-'));
// App language -> the game's folder for it.
const LANGS = {
  tr: 'tr',
  de: 'de',
  fr: 'fr',
  es: 'es-ES',
  'es-419': 'es-419',
  'pt-BR': 'pt-BR',
  'pt-PT': 'pt-PT',
  nl: 'nl',
  it: 'it',
  pl: 'pl',
  cs: 'cs',
  sk: 'sk',
  uk: 'uk',
  ru: 'ru',
  'zh-CN': 'zh-Hans',
  ja: 'ja',
  ko: 'ko',
  th: 'th',
};
const table = (game) => {
  const out = path.join(TMP, `${game}.locres`);
  execFileSync(
    'dotnet',
    [
      'run',
      '--project',
      'tools/map-extractor',
      '-c',
      'Release',
      '--',
      GAME,
      'raw',
      `FactoryGame/Content/Localization/AllStringTables/${game}/AllStringTables.locres`,
      out,
    ],
    { stdio: ['ignore', 'ignore', 'inherit'] },
  );
  return readLocres(out);
};

const g = JSON.parse(fs.readFileSync('src/data/gamedata.json', 'utf8'));
const names = new Set();
for (const x of Object.values(g.items)) names.add(x.name);
for (const r of g.recipes) names.add(r.name);
for (const x of Object.values(g.machines)) names.add(x.name);
for (const k of ['extractors', 'generators', 'vehicles', 'stations']) for (const x of g[k]) names.add(x.name);
names.add(g.powerStorage.name);
// The Codex has names of its own for the same things, and for hand crafts, schematics, milestones and creatures.
const codex = JSON.parse(fs.readFileSync('src/data/codex.json', 'utf8'));
for (const k of ['items', 'buildings', 'vehicles', 'schematics']) for (const x of Object.values(codex[k])) names.add(x.name);
for (const list of Object.values(codex.crafts)) for (const x of list) names.add(x.name);
for (const x of JSON.parse(fs.readFileSync('src/data/milestones.json', 'utf8'))) names.add(x.name);
for (const x of Object.values(JSON.parse(fs.readFileSync('src/data/creatures.json', 'utf8')).creatures)) names.add(x.name);

const en = table('en-US');
const keysOf = new Map();
for (const [k, v] of en) (keysOf.get(v) ?? keysOf.set(v, []).get(v)).push(k);
// An alternate recipe is "Alternate: Name" in the game and plain "Name" here; the prefix is dropped from the translation too.
const found = new Map();
for (const n of names) {
  const plain = keysOf.get(n);
  found.set(n, plain ? { keys: plain, prefixed: false } : { keys: keysOf.get(`Alternate: ${n}`) ?? [], prefixed: true });
}
const lost = [...names].filter((n) => !found.get(n).keys.length);
if (lost.length) console.warn('no game text for', lost);

fs.mkdirSync('src/data/names', { recursive: true });
// A regional language the game has only partly translated falls back to its parent, as the game does.
const PARENT = { 'es-419': 'es', 'pt-PT': 'pt-BR' };
const made = {};
for (const [app, game] of Object.entries(LANGS)) {
  const t = table(game);
  const map = {};
  for (const n of names) {
    const { keys, prefixed } = found.get(n);
    let v = keys.map((k) => t.get(k)).find((x) => x !== undefined && x !== '');
    if (v && prefixed) v = v.replace(/^[^:：]+[:：]\s*/, '');
    if (v && v !== n) map[n] = v.trim();
  }
  made[app] = map;
  if (PARENT[app]) Object.assign(map, { ...made[PARENT[app]], ...map });
  fs.writeFileSync(`src/data/names/${app}.json`, `${JSON.stringify(map, null, 1)}\n`);
  console.log(app, Object.keys(map).length);
}
