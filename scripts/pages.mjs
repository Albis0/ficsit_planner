// The pages search engines and AI assistants can read: the app itself is one page drawn by script, so what the planner
// knows about each part is also written out as plain HTML after the build, from the same data and solver results.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import insightsFile from '../src/data/insights.json';
import meta from '../src/data/meta.json';
import { buildingById, craftableItems, data, producersOf, recipeTier } from '../src/lib/data';
import { mainRecipes, versusStandard } from '../src/lib/insights';
import { fuelRate } from '../src/lib/power';
import { recipeLabel } from '../src/lib/text';

const root = join(import.meta.dirname, '..');
const site = (process.env.SITE_URL ?? 'https://ficsitplanner.app').replace(/\/$/, '');
const base = process.env.BASE_PATH ?? '/';
const version = meta.gameVersion.split('.').slice(0, 2).join('.');

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const num = (n) => String(Math.round(n * 100) / 100);
const percent = (share) => (Math.abs(share) < 0.005 ? 'same' : `${share > 0 ? '+' : '−'}${Math.round(Math.abs(share) * 100)}%`);
export const slug = (name) =>
  name
    .toLowerCase()
    .replace(/['’.]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

const items = [...craftableItems].sort((a, b) => a.name.localeCompare(b.name));
const hasPage = new Set(items.map((i) => i.id));
const itemName = (id) => data.items[id]?.name ?? id;
const itemPath = (id) => `${base}items/${slug(itemName(id))}/`;
const itemLink = (id) => (hasPage.has(id) ? `<a href="${itemPath(id)}">${esc(itemName(id))}</a>` : esc(itemName(id)));
const unit = (id) => (data.items[id]?.form === 'solid' ? '' : ' m³');
const amounts = (list) => list.map((s) => `${num(s.rate)}${unit(s.item)} ${itemLink(s.item)}`).join(' + ');
const plain = (list) => list.map((s) => `${num(s.rate)}${unit(s.item)} ${itemName(s.item)}`).join(' + ');
const machineName = (id) => buildingById(id)?.name ?? id;
const icon = (id, size) =>
  existsSync(join(root, 'public', 'icons', `${id}.webp`))
    ? `<img src="${base}icons/${id}.webp" width="${size}" height="${size}" alt="" loading="lazy">`
    : '';
const label = (r) => recipeLabel(r.name, r.kind);
const unlock = (r) => (r.kind === 'alternate' ? `Hard Drive, tier ${recipeTier(r)}` : `Tier ${recipeTier(r)}`);
const power = (r) => (r.powerRange ? `${num(r.powerRange[0])}–${num(r.powerRange[1])} MW` : `${num(r.power)} MW`);
const table = (head, rows) =>
  `<div class="scroll"><table><thead><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows
    .map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`)
    .join('')}</tbody></table></div>`;

const CSS = `:root{color-scheme:dark}body{margin:0;background:#151516;color:#c9ced3;font:16px/1.6 'Segoe UI',system-ui,sans-serif}
main,header,footer{max-width:900px;margin:0 auto;padding:16px}header{display:flex;flex-wrap:wrap;gap:8px 20px;align-items:center}
a{color:#fa9549}h1,h2{color:#fff;line-height:1.25}h1{font-size:28px;display:flex;gap:12px;align-items:center}h2{font-size:20px;margin-top:32px}
.brand{font-weight:700;font-size:18px;text-decoration:none}.scroll{overflow-x:auto}table{border-collapse:collapse;width:100%;font-size:15px}
th,td{border:1px solid #33363a;padding:6px 10px;text-align:left;vertical-align:top}th{background:#222326;color:#fff}
img{vertical-align:middle}.go{display:inline-block;background:#fa9549;color:#151516;font-weight:700;padding:10px 18px;text-decoration:none}
.answer{font-size:18px}ul.cols{columns:3 220px;padding-left:18px}footer{color:#8b9096;font-size:14px}`;

const NAV = [
  ['', 'Open the planner'],
  ['items/', 'Items and recipes'],
  ['belts-miners/', 'Belts and miners'],
  ['power/', 'Power'],
  ['about/', 'About'],
];

/** One whole page; `path` is its address below the site, `crumbs` the pages above it. */
function page({ path, title, description, body, crumbs = [], image = 'og-image.jpg' }) {
  const url = `${site}/${path}`;
  const trail = [['', 'FICSIT Planner'], ...crumbs, [path, title]];
  const ld = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: trail.map(([p, name], i) => ({ '@type': 'ListItem', position: i + 1, name, item: `${site}/${p}` })),
  };
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} | FICSIT Planner</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${url}">
<meta name="robots" content="index, follow, max-image-preview:large">
<meta property="og:type" content="website">
<meta property="og:site_name" content="FICSIT Planner">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${site}/${image}">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="${base}favicon.ico">
<style>${CSS}</style>
<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>
</head>
<body>
<header><a class="brand" href="${base}">FICSIT Planner</a>${NAV.map(([p, n]) => `<a href="${base}${p}">${n}</a>`).join('')}</header>
<main>
${body}
</main>
<footer>Numbers are from Satisfactory ${version}. FICSIT Planner is a free, open source fan tool, not made by Coffee Stain Studios.
<a href="https://github.com/Albis0/ficsit_planner">Source code</a></footer>
</body>
</html>
`;
}

/** The recipes that make the item: its own, or whatever leaves it over when it has none of its own. */
const recipesFor = (id) => {
  const own = mainRecipes(id);
  return (own.length ? own : (producersOf.get(id) ?? [])).toSorted((a, b) => (a.kind === 'alternate') - (b.kind === 'alternate'));
};

function itemPage(it) {
  const recipes = recipesFor(it.id);
  const first = recipes[0];
  const standard = first.kind !== 'alternate';
  const machine = machineName(first.machine);
  const answer = `${standard ? 'Standard recipe' : `Alternate recipe ${label(first)}`}: ${plain(first.inputs)} per minute make ${plain(first.outputs)} per minute in one ${machine} (${power(first)}).`;
  const insight = insightsFile.items[it.id];
  const used = data.recipes.filter((r) => r.inputs.some((i) => i.item === it.id));
  const tier = Math.min(...recipes.map(recipeTier));

  let body = `<h1>${icon(it.id, 56)}${esc(it.name)}: recipe and ratios</h1>
<p class="answer">${esc(answer)}</p>
<p>${standard ? `${esc(it.name)} can be made from tier ${tier}.` : `${esc(it.name)} has no standard recipe; it needs an alternate from a Hard Drive (tier ${tier}).`}${it.sink ? ` One is worth ${it.sink} AWESOME Sink points.` : ''}${it.stack && it.form === 'solid' ? ` A stack holds ${it.stack}.` : ''}</p>
<p><a class="go" href="${base}#codex/item/${it.id}">Plan ${esc(it.name)} in the planner</a></p>
<h2>${esc(it.name)} recipes (per minute, one machine at 100%)</h2>
${table(
  ['Recipe', 'Inputs', 'Outputs', 'Machine', 'Cycle', 'Power', 'Unlock'],
  recipes.map((r) => [
    `${esc(label(r))}${r.kind === 'alternate' ? ' (alternate)' : ''}`,
    amounts(r.inputs),
    amounts(r.outputs),
    esc(machineName(r.machine)),
    `${num(r.duration)} s`,
    power(r),
    unlock(r),
  ]),
)}`;

  if (insight) {
    const { line } = insight;
    body += `
<h2>Full production line for ${num(line.rate)}${unit(it.id)} ${esc(it.name)} per minute</h2>
<p>From raw resources with standard recipes: ${line.raw.length ? amounts(line.raw) : 'water only'} per minute, ${num(line.power)} MW for the production machines, ${line.buildings} buildings.</p>
${table(
  ['Makes', 'Machine', 'Count at 100%'],
  line.steps.map(([id, machines]) => {
    const r = data.recipes.find((x) => x.id === id);
    return [itemLink(r.outputs[0].item), esc(machineName(r.machine)), num(machines)];
  }),
)}
${line.missing.length ? `<p>Also has to be brought in: ${amounts(line.missing)} per minute.</p>` : ''}
${line.surplus.length ? `<p>Left over: ${amounts(line.surplus)} per minute.</p>` : ''}`;
    if (insight.compare.length > 1)
      body += `
<h2>${esc(it.name)} recipes compared</h2>
<p>Every line below makes the same ${num(line.rate)}${unit(it.id)} per minute. Each uses the named recipe for ${esc(it.name)} and standard recipes for its parts. Water is not counted.</p>
${table(
  ['Recipe', 'Raw resources per minute', 'Power', 'Buildings', 'Raw resources vs standard'],
  insight.compare.map((c) => {
    const r = data.recipes.find((x) => x.id === c.recipe);
    const vs = versusStandard(insight, c.recipe);
    return [
      esc(label(r)),
      `${num(c.rawTotal)}${c.missing.length ? ` + ${amounts(c.missing)} brought in` : ''}`,
      `${num(c.power)} MW`,
      String(c.buildings),
      vs && !vs.needsMore ? percent(vs.raw) : '—',
    ];
  }),
)}`;
  }

  if (used.length) {
    const makes = [...new Set(used.map((r) => r.outputs[0].item))].sort((a, b) => itemName(a).localeCompare(itemName(b)));
    body += `\n<h2>What ${esc(it.name)} is used for</h2>\n<ul class="cols">${makes.map((id) => `<li>${itemLink(id)}</li>`).join('')}</ul>`;
  }

  return page({
    path: `items/${slug(it.name)}/`,
    title: `${it.name} recipe and ratios, Satisfactory ${version}`,
    description: answer,
    crumbs: [['items/', 'Items and recipes']],
    body,
  });
}

function itemsIndex() {
  const tiers = Map.groupBy(items, (it) => Math.min(...recipesFor(it.id).map(recipeTier)));
  const body = `<h1>Satisfactory items and recipes</h1>
<p>Recipes, per-minute ratios and full production lines for ${items.length} items, with every alternate recipe compared.</p>
${[...tiers]
  .sort((a, b) => a[0] - b[0])
  .map(
    ([t, list]) =>
      `<h2>Tier ${t}</h2>\n<ul class="cols">${list.map((it) => `<li>${icon(it.id, 24)} ${itemLink(it.id)}</li>`).join('')}</ul>`,
  )
  .join('\n')}`;
  return page({
    path: 'items/',
    title: `All Satisfactory ${version} items and recipes`,
    description: `Recipes, per-minute ratios, production lines and alternate recipes for ${items.length} Satisfactory items.`,
    body,
  });
}

function beltsPage() {
  const miners = data.extractors.filter((e) => e.id.startsWith('Build_Miner')).sort((a, b) => a.rate - b.rate);
  const others = data.extractors.filter((e) => !e.id.startsWith('Build_Miner'));
  const body = `<h1>Satisfactory belt, pipe and miner rates</h1>
<p class="answer">Conveyor belts carry ${data.belts.map((b) => `${b.name} ${b.rate}`).join(', ')} items per minute. Pipelines carry ${data.pipes.map((p) => `${p.name} ${p.rate}`).join(' and ')} m³ per minute.</p>
<h2>Conveyor belts</h2>
${table(
  ['Belt', 'Items per minute', 'Tier'],
  data.belts.map((b) => [b.name, String(b.rate), String(b.tier)]),
)}
<h2>Pipelines</h2>
${table(
  ['Pipeline', 'm³ per minute', 'Tier'],
  data.pipes.map((p) => [p.name, String(p.rate), String(p.tier)]),
)}
<h2>Miners at 100% by node purity</h2>
${table(
  ['Miner', 'Impure', 'Normal', 'Pure', 'Power', 'Tier'],
  miners.map((m) => [m.name, num(m.rate / 2), num(m.rate), num(m.rate * 2), `${num(m.power)} MW`, String(m.tier)]),
)}
<p>Overclocking to 250% multiplies the rate by 2.5, as long as the belt can carry it.</p>
<h2>Other extractors at 100%, normal purity</h2>
${table(
  ['Extractor', 'Per minute', 'Power', 'Tier'],
  others.map((e) => [e.name, num(e.rate), e.power ? `${num(e.power)} MW` : 'none of its own (the Pressurizer draws it)', String(e.tier)]),
)}`;
  return page({
    path: 'belts-miners/',
    title: `Belt, pipe and miner rates, Satisfactory ${version}`,
    description: `Conveyor belt and pipeline speeds, and what each miner and extractor gives per minute by node purity in Satisfactory ${version}.`,
    body,
  });
}

function powerPage() {
  const burners = data.generators.filter((g) => g.kind === 'fuel');
  const water = data.extractors.find((e) => e.id === 'Build_WaterPump_C');
  const coal = burners.find((g) => g.id === 'Build_GeneratorCoal_C');
  const coalWater = (coal.power * 60 * coal.supplementRatio) / 1000;
  const gcd = (x, y) => (y ? gcd(y, x % y) : x);
  const share = gcd(water.rate, coalWater);
  const ratio = `One Coal-Powered Generator burns ${num(fuelRate(coal, 'Desc_Coal_C'))} Coal and ${num(coalWater)} m³ Water per minute, so ${num(water.rate / share)} generators run on ${num(coalWater / share)} Water Extractors at 100%.`;
  const body = `<h1>Satisfactory power: fuel and water per generator</h1>
<p class="answer">${ratio}</p>
${burners
  .map((g) => {
    const wet = g.supplement ? (g.power * 60 * g.supplementRatio) / 1000 : 0;
    return `<h2>${esc(g.name)} (${g.power} MW, tier ${g.tier})</h2>
${table(
  ['Fuel', 'Fuel per minute', 'Water per minute', 'Waste per minute'],
  g.fuels.map((f) => {
    const burn = fuelRate(g, f.item);
    return [
      itemLink(f.item),
      `${num(burn)}${unit(f.item)}`,
      wet ? `${num(wet)} m³` : '—',
      f.byproduct ? `${num(burn * f.byproductAmount)} ${itemLink(f.byproduct)}` : '—',
    ];
  }),
)}`;
  })
  .join('\n')}
<p><a class="go" href="${base}">Plan a power plant in the planner</a></p>`;
  return page({
    path: 'power/',
    title: `Generator fuel and water ratios, Satisfactory ${version}`,
    description: ratio,
    body,
  });
}

function aboutPage() {
  const body = `<h1>FICSIT Planner: a free Satisfactory calculator and factory planner</h1>
<p class="answer">Enter the items you want per minute and FICSIT Planner works out the machines, recipes, belts and power. It runs in the browser, is free and open source, has no ads and no account, and works offline once installed.</p>
<p><a class="go" href="${base}">Open the planner</a></p>
<h2>What it does</h2>
<ul>
<li>Production calculator: targets per minute, parts you already have, alternate recipes, Somersloops, power shards and resource limits.</li>
<li>Factory floor: the result as a diagram with belts, or a floor you lay out by hand.</li>
<li>Power plants and their fuel.</li>
<li>Codex: items, buildings, recipes, milestones, MAM research and creatures.</li>
<li>World map with resource nodes and collectibles.</li>
<li>Reads your game save in the browser; the file is not uploaded.</li>
<li>Share a factory as a link.</li>
<li>19 languages, with item names from the game's own translations where it has them.</li>
<li>Optional copy of your factories in your own cloud storage, to open them on another device.</li>
</ul>
<h2>Price</h2>
<p>Free. There are no ads, paid tiers or accounts. The source code is on <a href="https://github.com/Albis0/ficsit_planner">GitHub</a> under GPL-3.0.</p>
<h2>Installing</h2>
<p>Nothing to install. It opens in any current browser on a computer or a phone. It can also be installed as an app.</p>
<h2>Where factories are kept</h2>
<p>In your browser, on your own device. You can save them to a file.</p>
<h2>Game version</h2>
<p>Satisfactory ${meta.gameVersion}.</p>`;
  return page({
    path: 'about/',
    title: 'About FICSIT Planner, a free Satisfactory calculator',
    description:
      'What FICSIT Planner does: a free, open source Satisfactory production calculator and factory planner that runs in the browser.',
    body,
  });
}

/** Every written page by its address, and the sitemap that lists them. */
export function buildPages(today = new Date().toISOString().slice(0, 10)) {
  const pages = {
    'items/': itemsIndex(),
    'belts-miners/': beltsPage(),
    'power/': powerPage(),
    'about/': aboutPage(),
    ...Object.fromEntries(items.map((it) => [`items/${slug(it.name)}/`, itemPage(it)])),
  };
  const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${['', ...Object.keys(pages)].map((p) => `  <url><loc>${site}/${p}</loc><lastmod>${today}</lastmod></url>`).join('\n')}
</urlset>
`;
  return { pages, sitemap };
}

if (import.meta.main) {
  const dist = join(root, 'dist');
  readFileSync(join(dist, 'index.html')); // only ever run after the app's own build
  const { pages, sitemap } = buildPages();
  for (const [path, html] of Object.entries(pages)) {
    const file = join(dist, path, 'index.html');
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, html);
  }
  writeFileSync(join(dist, 'sitemap.xml'), sitemap);
  console.log(`${Object.keys(pages).length} pages for search engines written`);
}
