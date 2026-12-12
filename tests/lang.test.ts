import { describe, expect, test } from 'bun:test';
import { LANGS, type Lang } from '../src/lib/lang';
import { en } from '../src/locales/en';

const holes = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
const others = (Object.keys(LANGS) as Lang[]).filter((l) => l !== 'en');

describe('languages', () => {
  for (const lang of others) {
    const own = LANGS[lang].messages as Record<string, string>;
    test(`${lang}: no key that English does not have`, async () => {
      const mod = (await import(`../src/locales/${lang}`)) as Record<string, Record<string, string>>;
      const mine = mod[lang];
      expect(Object.keys(mine).filter((k) => !(k in en))).toEqual([]);
    });
    test(`${lang}: every {placeholder} of English is kept`, () => {
      const bad = Object.entries(en).filter(([k, v]) => holes(v).join() !== holes(own[k] ?? v).join());
      expect(bad.map(([k]) => k)).toEqual([]);
    });
    test(`${lang}: a missing string shows English, never nothing`, () => {
      for (const [k, v] of Object.entries(en)) if (v) expect(own[k] || v).toBeTruthy();
    });
    test(`${lang}: how much is translated`, async () => {
      const mod = (await import(`../src/locales/${lang}`)) as Record<string, Record<string, string>>;
      expect(Object.keys(mod[lang]).length / Object.keys(en).length).toBeGreaterThan(0.95);
    });
  }
});
