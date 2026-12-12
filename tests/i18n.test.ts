import { afterAll, expect, test } from 'bun:test';
import { setGameNames } from '../src/lib/gameNames';
import fs from 'node:fs';
import path from 'node:path';
import { type Lang, LANGS, loadLang } from '../src/lib/lang';
import { en } from '../src/locales/en';

// Loading a language also renames items; other test files expect the English names back.
afterAll(() => setGameNames({}));

// Keys looked up through a variable instead of a literal t('...') call.
const DYNAMIC = [
  'all',
  'standard',
  'alternate',
  'converter',
  'impure',
  'normal',
  'pure',
  'errInfeasible',
  'errPinnedInfeasible',
  'errNoPower',
  'byHave',
  'byWant',
  'byFactories',
  'errStopped',
  'genNote_fuel',
  'genNote_geothermal',
  'genNote_augmenter',
  'areaGraph',
  'areaPower',
  'areaRecipes',
  'areaResources',
  'areaLook',
  'areaOther',
];

const sources = (dir: string): string[] =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return sources(p);
    return /\.tsx?$/.test(e.name) ? [fs.readFileSync(p, 'utf8')] : [];
  });

const code = sources(path.join(import.meta.dir, '..', 'src')).join('\n');
const called = new Set([...code.matchAll(/\bt\('(\w+)'/g)].map((m) => m[1]));
// Keys handed around as values (a table of terms, a component prop) count as used too.
const quoted = new Set([...code.matchAll(/['"](\w+)['"]/g)].map((m) => m[1]).filter((k) => k in en));
const used = new Set([...called, ...quoted]);

// Families of keys built from an id, like t(`cat_${category}`).
const DYNAMIC_PREFIXES = [
  'cat_',
  'codexGroup_',
  'calc_',
  'calcHint_',
  'choose_',
  'guideLine_',
  'sort_',
  'extra_',
  'family_',
  'form_',
  'group_',
  'guide_',
  'guideText_',
  'kind_',
  'landmark_',
  'layer_',
  'mapGroup_',
  'pageKind_',
  'st_',
  'stat_',
  'statUnit_',
  'update_',
];

test('every string the UI asks for exists', () => {
  const missing = [...called].filter((k) => !(k in en));
  expect(missing).toEqual([]);
});

test('every string is used somewhere', () => {
  const unused = Object.keys(en).filter((k) => !used.has(k) && !DYNAMIC.includes(k) && !DYNAMIC_PREFIXES.some((p) => k.startsWith(p)));
  expect(unused).toEqual([]);
});

test('every language fills every key', async () => {
  await Promise.all((Object.keys(LANGS) as Lang[]).map(loadLang));
  for (const { messages } of Object.values(LANGS)) expect(Object.keys(messages).sort()).toEqual(Object.keys(en).sort());
});

const slots = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

test('every language keeps the {placeholders} of the English text', async () => {
  await Promise.all((Object.keys(LANGS) as Lang[]).map(loadLang));
  for (const [code, { messages }] of Object.entries(LANGS)) {
    for (const [key, text] of Object.entries(messages)) {
      if (typeof text === 'string') expect([code, key, slots(text)]).toEqual([code, key, slots((en as Record<string, string>)[key])]);
    }
  }
});

test('no string is empty', () => {
  for (const [key, text] of Object.entries(en)) {
    // Units can be empty on purpose (a count has no unit).
    if (typeof text !== 'string' || key.startsWith('statUnit_')) continue;
    expect([key, text.trim().length > 0]).toEqual([key, true]);
  }
});
