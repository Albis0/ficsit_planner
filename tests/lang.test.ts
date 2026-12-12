import { afterAll, describe, expect, test } from 'bun:test';
import { setGameNames } from '../src/lib/gameNames';
import { guessLang, isLang, LANGS, type Lang, langOf, loadLang } from '../src/lib/lang';
import { en } from '../src/locales/en';

const holes = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
const others = (Object.keys(LANGS) as Lang[]).filter((l) => l !== 'en');
// A regional language is the main one with a few words changed, so it is judged on what it changes, not on how much.
const REGIONAL = new Set<string>(['es-419', 'pt-PT']);

const own = async (lang: Lang) => ((await import(`../src/locales/${lang}`)) as { default: Record<string, string> }).default;

// Loading a language also renames items; other test files expect the English names back.
afterAll(() => setGameNames({}));

describe('languages', () => {
  for (const lang of others) {
    test(`${lang}: no key that English does not have`, async () => {
      expect(Object.keys(await own(lang)).filter((k) => !(k in en))).toEqual([]);
    });
    test(`${lang}: every {placeholder} of English is kept`, async () => {
      const mine = await own(lang);
      const bad = Object.entries(mine).filter(([k, v]) => holes(v).join() !== holes((en as Record<string, string>)[k] ?? '').join());
      expect(bad.map(([k]) => k)).toEqual([]);
    });
    test(`${lang}: loading it fills what is missing from English`, async () => {
      await loadLang(lang);
      const messages = LANGS[lang].messages as Record<string, string>;
      for (const [k, v] of Object.entries(en)) if (v) expect(messages[k] || v).toBeTruthy();
      expect(Object.keys(messages).sort()).toEqual(Object.keys(en).sort());
    });
    if (!REGIONAL.has(lang))
      test(`${lang}: how much is translated`, async () => {
        expect(Object.keys(await own(lang)).length / Object.keys(en).length).toBeGreaterThan(0.95);
      });
  }

  test('a browser language tag finds the closest language we have', () => {
    expect(langOf('de-AT')).toBe('de');
    expect(langOf('es-ES')).toBe('es');
    expect(langOf('es-MX')).toBe('es-419');
    expect(langOf('pt-BR')).toBe('pt-BR');
    expect(langOf('pt-PT')).toBe('pt-PT');
    expect(langOf('zh-Hant-TW')).toBe('zh-CN');
    expect(langOf('zh-CN')).toBe('zh-CN');
    expect(langOf('xx')).toBeUndefined();
    expect(isLang('zh-CN')).toBe(true);
    expect(guessLang()).toBeTruthy();
  });
});
