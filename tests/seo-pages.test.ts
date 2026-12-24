import { describe, expect, test } from 'bun:test';
import { existsSync } from 'node:fs';
import { buildPages } from '../scripts/pages.mjs';

const { pages, sitemap } = buildPages('2026-01-01');

describe('pages for search engines', () => {
  test('an item page states the recipe in words a reader can quote', () => {
    const rotor = pages['items/rotor/'];
    expect(rotor).toContain('20 Iron Rod + 100 Screws per minute make 4 Rotor per minute in one Assembler (15 MW).');
    expect(rotor).toContain('Full production line for 4 Rotor per minute');
    expect(rotor).toContain('Rotor recipes compared');
    expect(rotor).toContain('href="/#codex/item/Desc_Rotor_C"');
  });

  test('coal power says the ratio players ask for', () => {
    expect(pages['power/']).toContain('15 Coal and 45 m³ Water per minute, so 8 generators run on 3 Water Extractors');
  });

  test('every page has its own title and address, and is in the sitemap', () => {
    const titles = Object.values(pages).map((html) => html.match(/<title>(.*?)<\/title>/)![1]);
    expect(new Set(titles).size).toBe(titles.length);
    for (const [path, html] of Object.entries(pages)) {
      expect(html).toContain(`<link rel="canonical" href="https://ficsitplanner.app/${path}">`);
      expect(sitemap).toContain(`<loc>https://ficsitplanner.app/${path}</loc>`);
      expect(html).not.toMatch(/\bundefined\b|\bNaN\b|\[object /);
    }
    expect(Object.keys(pages).length).toBeGreaterThan(130);
  });

  test('no link or picture points at nothing', () => {
    for (const html of Object.values(pages)) {
      for (const [, href] of html.matchAll(/href="\/((?:items|belts-miners|power|about)\/[^"]*)"/g)) expect(pages).toHaveProperty([href]);
      for (const [, src] of html.matchAll(/<img src="\/([^"]+)"/g)) expect(existsSync(`public/${src}`)).toBe(true);
    }
  });
});
