<p align="center">
  <img src="public/logo.png" width="96" alt="FICSIT Planner logo">
</p>

<h1 align="center">FICSIT Planner</h1>

<p align="center">
  <a href="https://github.com/Albis0/ficsit_planner/actions/workflows/ci.yml"><img src="https://github.com/Albis0/ficsit_planner/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-GPL--3.0--or--later-blue" alt="License: GPL-3.0-or-later"></a>
</p>

<p align="center"><b><a href="https://ficsitplanner.app">Open FICSIT Planner → ficsitplanner.app</a></b></p>

<p align="center">
  <img src="public/icons/Desc_SpaceElevatorPart_1_C.webp" width="40" alt="Smart Plating">
  <img src="public/icons/Desc_SpaceElevatorPart_2_C.webp" width="40" alt="Versatile Framework">
  <img src="public/icons/Desc_SpaceElevatorPart_3_C.webp" width="40" alt="Automated Wiring">
  <img src="public/icons/Desc_SpaceElevatorPart_4_C.webp" width="40" alt="Modular Engine">
  <img src="public/icons/Desc_SpaceElevatorPart_5_C.webp" width="40" alt="Adaptive Control Unit">
  <img src="public/icons/Desc_SpaceElevatorPart_6_C.webp" width="40" alt="Magnetic Field Generator">
  <img src="public/icons/Desc_SpaceElevatorPart_7_C.webp" width="40" alt="Assembly Director System">
  <img src="public/icons/Desc_SpaceElevatorPart_8_C.webp" width="40" alt="Thermal Propulsion Rocket">
  <img src="public/icons/Desc_SpaceElevatorPart_9_C.webp" width="40" alt="Nuclear Pasta">
  <img src="public/icons/Desc_SpaceElevatorPart_10_C.webp" width="40" alt="Biochemical Sculptor">
  <img src="public/icons/Desc_SpaceElevatorPart_11_C.webp" width="40" alt="Ballistic Warp Drive">
  <img src="public/icons/Desc_SpaceElevatorPart_12_C.webp" width="40" alt="AI Expansion Server">
</p>

Production planner for Satisfactory that runs in the browser. Enter what you want per minute and it picks the
recipes, counts the machines, sets their clock speeds and draws the factory with its belts and pipes. The maths is
done by a linear programming solver ([HiGHS](https://highs.dev), compiled to WebAssembly).

A factory is either **Auto** (the planner works it out from your products) or **Manual** (you place every machine and
lay every belt on a floor, and the numbers follow). It also plans power plants and their fuel, has a Codex with the
game's parts, buildings, milestones, research and alternate recipes, and a map of every resource node. It can be
installed as an app (PWA) and then works offline.

Recipes and ratios for every item are also plain web pages: [items](https://ficsitplanner.app/items/), [belts and miners](https://ficsitplanner.app/belts-miners/), [power](https://ficsitplanner.app/power/).

Coded with AI. What changed lately is under **Settings › Updates** in the app, and in [CHANGELOG.md](CHANGELOG.md).

![The factory graph for 10 motors per minute, under the row of tabs and the totals](docs/desktop-graph.webp)

![The power planner: a fuel plant sized to two factories, with crude oil refined into fuel for the generators that feed both factories and its own refineries](docs/desktop-power.webp)

![The Codex: the Motor's page, with every way to make it and what it goes into](docs/desktop-codex.webp)

![The world map with every resource node, coloured by purity](docs/desktop-map.webp)

<p align="center">
  <img src="docs/phone-graph.webp" width="30%" alt="Phone: the factory runs top to bottom">
  <img src="docs/phone-inspector.webp" width="30%" alt="Phone: clock speed and somersloops in a bottom sheet">
  <img src="docs/phone-table.webp" width="30%" alt="Phone: every recipe as a card">
</p>

## Features

- <img src="public/icons/Desc_ModularFrame_C.webp" width="28" height="28" align="top" alt="Modular Frame"> **Tabs.** One row of tabs on the top bar, each with its own picture: your factories and power plants, plus the Codex, the map and All factories when open. The **+** opens any of them or a new factory, which asks for a name, Auto or Manual, and a picture (an item, a building or vehicle, a foundation pattern, or one of your own, kept on this device). Right-click a tab to rename it (F2), change its picture, duplicate, copy, close or delete it; Alt+1 to 9 picks a tab. Everything is saved in the browser.
- <img src="public/icons/Desc_ModularFrameHeavy_C.webp" width="28" height="28" align="top" alt="Heavy Modular Frame"> **Auto factory.** Any number of products per factory, each at its own rate, and the planner picks recipes, counts machines and draws the floor. **I want | I have** turns it around: say what raw resources you have and see the most the factory can make.
- <img src="public/icons/Build_ConstructorMk1_C.webp" width="28" height="28" align="top" alt="Constructor"> **Manual factory.** A floor you build yourself: place machines from the build menu, draw belts and pipes (or route them by hand through stops), set counts and clocks, and the totals follow. Machines that can't run say why, and what a machine makes beyond what the next one takes counts as surplus. Colour areas behind the cards, Tidy up, undo and redo, copy cards between tabs. *Build by hand* on an empty Auto factory turns it into a Manual one.
- <img src="public/icons/Desc_IronPlate_C.webp" width="28" height="28" align="top" alt="Iron Plate"> **On-hand items.** Parts that arrive from elsewhere (another factory, a train). The planner uses them instead of making them.
- <img src="public/icons/Build_AssemblerMk1_C.webp" width="28" height="28" align="top" alt="Assembler"> **Recipes.** Standard, alternate and converter recipes, grouped by product, each one on or off, with a search at the top. Selecting a machine lists the other recipes for what it makes, to tick from there. When something can't be made, the planner says why (the tier that unlocks it, or the recipe that's off) and offers the fix.
- <img src="public/icons/Desc_SpaceElevatorPart_2_C.webp" width="28" height="28" align="top" alt="Versatile Framework"> **Tier.** The Tier button on the top bar picks the highest tier you've unlocked. Recipes, buildings, belts and miners above it are left out and hidden from the recipe list. An alternate also waits for the tier that makes its parts.
- <img src="public/icons/Desc_OreIron_C.webp" width="28" height="28" align="top" alt="Iron Ore"> **Resource limits and what to optimize.** A per-minute cap for each raw resource; empty means the whole map's supply. The plan spares scarce resources first, or, with **All equal**, counts every resource the same (for mods that let you build nodes anywhere), or, with **Fewest buildings**, needs as few buildings as it can, miners and pumps included, without mining more kinds of raw resource than it has to.
- <img src="public/icons/Desc_Coal_C.webp" width="28" height="28" align="top" alt="Coal"> **Pinned inputs.** Type the amount of a raw resource you actually have into the totals strip, and the targets scale to it. If that keeps a ticked alternate out of the plan, the planner names it.
- <img src="public/icons/Desc_CrystalShard_C.webp" width="28" height="28" align="top" alt="Power Shard"> **Machines and clocks.** Select a machine to set how many there are or their clock speed. Power uses the game's formula. Overclocked lines use as few power shards as possible.
- <img src="public/icons/Desc_WAT1_C.webp" width="28" height="28" align="top" alt="Somersloop"> **Somersloops and shards.** Set them per machine, or enter how many you own and let the planner place them (**Auto place** or **Use all**).
- <img src="public/icons/Build_MinerMk2_C.webp" width="28" height="28" align="top" alt="Miner Mk.2"> **Extraction.** Miner mark, node purity and extractor clock decide how many miners and pumps each resource needs, and their power. Enter the nodes you actually have (say one pure and one impure) and extractors go on the best of them first.
- <img src="public/icons/Build_ConveyorBeltMk5_C.webp" width="28" height="28" align="top" alt="Conveyor Belt Mk.5"> **Graph and list.** The graph runs left to right or top to bottom, colours belts by tier and splits a flow over more belts when one isn't enough. A line whose belts or pipes would overflow says how to build it in groups (6 + 4 blenders, say), and a line whose output goes to more than one place is drawn as a card per place, each at its own clock (3 × 81.72% for the rods, 2 × 77.42% for the plates), so there's no splitter ratio to work out; Settings can keep it as one card. **Fit to screen** shows even the biggest factory whole. The list shows every recipe and the build cost; pointing at a line lights up where its inputs come from and where its outputs go. The totals (power, machines, raw input and surplus) sit as tiles on the panel and fold away.
- <img src="public/icons/Desc_FreightWagon_C.webp" width="28" height="28" align="top" alt="Freight Car"> **Transport.** The third view lists everything a factory takes in and sends out. Pick a belt or pipe, a train, a truck, a tractor, an explorer, a fluid truck or a drone for each, type how far it goes, and see how many vehicles, stations and platforms it takes, the round trip, the power and the fuel or batteries. Trains follow the wiki's train throughput formula; trip times rest on top speeds and are marked as estimates. The same calculator is in the Codex.
- <img src="public/icons/Build_GeneratorNuclear_C.webp" width="28" height="28" align="top" alt="Nuclear Power Plant"> **Power planner.** Power plants are tabs too and can mix generators. Size one by the fuel you have, the MW you want or the factories it runs. The fuel chain, water, nuclear waste, augmenters and Power Storage are counted.
- <img src="public/icons/Desc_HardDrive_C.webp" width="28" height="28" align="top" alt="Hard Drive"> **Codex.** Parts, resources, buildings, vehicles, equipment, milestones, MAM research, alternate recipes and the AWESOME Shop, with the game's descriptions, plus creatures, world finds and crash sites. Every part shows its whole production line and how each of its recipes compares; every alternate is ranked against the standard recipe. Guides cover getting started, the Space Elevator, power, oil and nuclear. **Build this factory** opens a factory for any part.
- <img src="public/icons/Build_MinerMk3_C.webp" width="28" height="28" align="top" alt="Miner Mk.3"> **World map.** All 459 resource nodes, 118 well nodes and 31 geysers on the game's map, filtered by resource and purity. Pressing a node shows what each miner or extractor gets from it. Somersloops, Mercer Spheres, power slugs, crash sites, plants and creature spawns can be turned on too. With random resource nodes, the map shows them where your save put them.
- <img src="public/icons/Desc_HardDrive_C.webp" width="28" height="28" align="top" alt="Hard Drive"> **Game save.** Import your save to take its tier, milestones, alternates, Somersloops and power shards; see what you picked up and where you mine on the map; open each factory in it read only, copy it, or link a factory tab to it so what you built gets ticked; and make a power plant tab of each power circuit. See [Game save](#game-save).
- <img src="public/icons/Desc_FreightWagon_C.webp" width="28" height="28" align="top" alt="Freight Wagon"> **Linked factories.** A factory can take an item from another factory tab, which then makes it on top of its own products.
- <img src="public/icons/Desc_ModularFrameLightweight_C.webp" width="28" height="28" align="top" alt="Radio Control Unit"> **Share links.** The **Share** button copies a link that contains the factory (and the power plants that run it). Opening it adds a copy as a new tab. Nothing is uploaded.
- <img src="public/icons/Desc_ModularFrameFused_C.webp" width="28" height="28" align="top" alt="Fused Modular Frame"> **Worlds.** Keep more than one game apart. Each world has its own factories, power plants, tier, unlocked recipes, inventory, game settings and save, under Settings › Worlds.
- <img src="public/icons/Desc_CircuitBoard_C.webp" width="28" height="28" align="top" alt="Circuit Board"> **Settings.** Grouped as Look (layout, factory floor, colours, interface), Game (worlds, game settings, game save) and App (your data, help, updates): panel position, card and text size, spacing, belt labels, colours, interface size, decimals and animations. **Game settings** take your save's part cost, power use and Space Elevator multipliers. Save all factories and settings to a file and load them back. **Help** explains the terms on screen, **Updates** lists what changed. A calculator opens with **C**.
- <img src="public/icons/Desc_HighSpeedConnector_C.webp" width="28" height="28" align="top" alt="High-Speed Connector"> **Cloud copy.** Keep a sealed copy of your worlds in your own Supabase or Firebase project, WebDAV folder or S3 bucket, and pick them up on another device with a code. Settings › Cloud.
- <img src="public/icons/Desc_Computer_C.webp" width="28" height="28" align="top" alt="Computer"> **19 languages.** The interface, with item and building names from the game's own translations where it has them.
- <img src="public/icons/Desc_CrystalOscillator_C.webp" width="28" height="28" align="top" alt="Crystal Oscillator"> **Feedback.** Bug reports and ideas from inside the app, optionally with the factory on screen.
- <img src="public/icons/BP_ItemDescriptorPortableMiner_C.webp" width="28" height="28" align="top" alt="Portable Miner"> **Phones and offline.** Installs as an app and works offline. On phones there is one pane at a time, a bottom bar and the same tabs, as pictures.

## Install as an app

- **Chrome, Edge (desktop), Chrome (Android):** click **Install app** in the top bar, or use the install icon in
  the address bar.
- **iPhone, iPad (Safari):** tap **Share**, then **Add to Home Screen**. The Install app button explains this.
- **Firefox (desktop):** has no install option. Use it as a normal website.

After the first visit everything is cached, including the solver and all icons. The planner then works without a
network. When an update has downloaded, the app asks you to reload, and your factories stay saved in the browser.

To make the cards or the interface bigger or smaller, open **Settings** (top right). The browser's zoom (Ctrl + /
Ctrl −, or pinch on a touch screen) works too. On a desktop, drag the panel's edge to resize it (double-click the
edge to reset it), or click **Hide panel** to give the factory the whole screen. Amounts have up and down buttons
(and the arrow keys) that move them one whole number at a time.

## Game save

**Import save** in the top bar reads a Satisfactory save (1.0 to 1.2) in the browser. Nothing is uploaded: the save
holds your player name and account, so it never leaves your computer, and it is not in backups or share links.

1. Click **Import save**. The save folder's path is copied for you:
   `%LOCALAPPDATA%\FactoryGame\Saved\SaveGames` on Windows.
2. Click **Choose folder**, paste the path into the window's address bar, pick the SaveGames folder and confirm.
   You can also choose a single `.sav` file or drop one on the window. On a phone, choose the file.
3. Pick the game. Its newest save is chosen for you, or pick another.
4. The first time, say what the save may set: tier and alternates, Somersloops and shards, factories, power circuits.
   Change it later in **Settings › Game save**.

What comes in:

- **Progress.** The tier, the milestones you skipped, your alternate recipes (turned on in every factory), and your
  Somersloops and power shards (free and in machines).
- **Map.** What you picked up is greyed out (or hidden), mined nodes get a ring as far round as the miner's clock,
  and the HUB, Space Elevator, MAM, AWESOME Shop, radar towers and your factories are marked.
- **Factories.** The factories found in the save are boxed and named on the map. They are a guess from how far buildings
  stand apart and how long the belts between them run, so check them against your own idea of the factory.
- **Power circuits.** Each circuit with generators shows what it makes and draws, and becomes a power plant tab with
  one click.

**Refresh** reads the newest save of the same game again. If you changed the tier, alternates or inventory since the
last import, you choose which to keep. **Forget** in Settings › Game save removes it from the browser.

## Development

Needs [Bun](https://bun.sh).

```sh
bun install
bun run dev        # http://localhost:1420
bun test           # solver, hand-checked numbers, random plans, graph, saved state and strings
bun run test:dom   # components in a fake browser (happy-dom): the colour wheel, the card menu, Settings › Game save
bun run check      # Biome lint + format check (bun run format to fix)
bun run build      # type check + production bundle in dist/
bun run preview    # serve dist/ with the service worker, as it will be deployed
bun run sweep      # every screen at five window sizes, checked for layout problems (see CONTRIBUTING)
bun run visual     # screenshots of the main screens compared with e2e/baseline
bun run a11y       # axe on the main screens at two sizes; what it finds and we left is in e2e/known-a11y.json
bun run build && node e2e/modeler.mjs   # the click-through walk of the whole app in a real browser (Auto, Manual, Power, All, Codex, phone)
```

CI (GitHub Actions) runs check, test, test:dom and build on every push, then the screen sweep and the accessibility check.

The build is a static site. To serve it from a sub-folder, for example GitHub Pages at `/<repo>/`, set
`BASE_PATH`:

```sh
BASE_PATH=/ficsit_planner/ bun run build
```

On Windows, run that in PowerShell (`$env:BASE_PATH = '/ficsit_planner/'; bun run build`). Git Bash rewrites
arguments that look like Unix paths into Windows paths, so the base comes out as `/Program Files/Git/...`. Prefix
the command with `MSYS_NO_PATHCONV=1` if you want to stay in Git Bash.

### Hosting your own copy

The build in `dist/` is a static site and runs on any static host. Only the in-app **Feedback** form needs a server:
on [ficsitplanner.app](https://ficsitplanner.app) it posts to a Cloudflare Pages Function with a D1
database (`functions/api/report.ts`, schema in `migrations/`). Without it the form offers to post the report as a GitHub
issue instead. [docs/feedback.md](docs/feedback.md) covers what a report holds, how it's checked and stored, and
the setup on Cloudflare.

`SITE_URL` (default `https://ficsitplanner.app`) goes into the canonical link, the social preview tags,
`robots.txt` and `sitemap.xml`, which the build writes. Set it when you host the site somewhere else, including the
sub-folder if there is one: `SITE_URL=https://you.github.io/ficsit_planner`. The social preview image is
`public/og-image.jpg` (1200 × 630).

App icons (favicon, PWA and iOS icons) are generated from `public/logo.png` with `bun run pwa-icons`. Commit the
files it writes to `public/`.

See [CONTRIBUTING.md](CONTRIBUTING.md) for code style and what to check before a change goes in, and
[CHANGELOG.md](CHANGELOG.md) for what changed between versions.

## How the solver works

`src/lib/solver.ts` builds an LP in CPLEX text format and hands it to HiGHS, which runs in a Web Worker
(`src/lib/solver.worker.ts`) so the page never freezes.

- **Variables:** one per enabled recipe (machines running at that recipe's clock and somersloop setting), one per
  raw resource used, and one "missing" variable for every item no enabled recipe can make.
- **Constraints:** for every item, net production ≥ demand − on-hand supply. Raw resources are capped by the
  player's limit, or by the world limit when there is none.
- **Objective:** minimise raw use weighted by scarcity (iron's world limit ÷ the resource's limit; with **All
  equal** every resource but water weighs 1), plus a tiny
  machine-power term so it never builds machines it doesn't need. With **Fewest buildings** each machine costs 1
  instead, and each unit of raw resource costs the miners or pumps it takes; a count in fractions spreads the plan
  over many recipes running a sliver each, so the worker then drops recipes smallest line first, keeping each drop
  that needs no more buildings. Counting buildings alone, a plan mines whatever saves half a machine, so a second
  plan is weighed too: a small integer search with one yes/no per limited raw resource, each kind costing 2
  buildings, picks the kinds worth mining (ore swaps in the converter left out, unless the plan can't do without
  them), and the plan is solved and tidied again with only those. Whichever needs fewer buildings with the kinds
  counted the same way wins. Missing items cost 10⁵ each, so they only appear
  when nothing else works. The solver can also minimise power instead; the app doesn't offer it, because with
  standard recipes both goals nearly always pick the same factory.
- **Power plants** join the model as stand-in recipes: one "machine" is one generator at its clock, taking its
  fuel and water and leaving its waste, so the fuel chain is solved like any factory. When a plant is set to Auto,
  one more row says generation (times the augmenter boost) must cover the outside demand plus every machine and
  extractor in the plan, with the spare capacity on top. Fixed plants are pinned to their count or output.
- **Pinned inputs** are solved in two passes, after one without the pins. The first maximises a scale factor *k*
  on all targets, with the pinned resources as hard limits and every other raw resource held to *k* times what the
  plan without pins uses of it, so a pin isn't swapped for a resource nobody pinned. The second solves the normal
  objective at that *k*. A last solve, the same output without the pins, finds the ticked alternates the pins keep
  out, so the app can name them.
- **Shadow prices** of the item rows give the marginal raw cost of each item. Auto place uses them to send
  somersloops to the machines whose inputs are most expensive.
- **Game settings** change the recipes before the model is built (`src/lib/game.ts`): solid inputs are multiplied
  per craft and rounded half up to whole items (never below one), fluids are multiplied as they are, and recipes that
  take or make packaged fluids keep their numbers. Power use multiplies what machines and extractors draw. The worker
  applies the same multipliers to its own copy of the data with every request.
- **Failures** come back as codes (`infeasible`, `pinnedInfeasible`, `stopped`), and the UI shows them as text in
  the current language.

After solving, fractional machine counts are rounded up to buildings you can actually place, each with its own
clock. `src/lib/graph.ts` then matches each item's producers to its consumers greedily, largest first, which keeps
the belt count low. dagre lays the graph out left to right, or top to bottom on phones.

## Project layout

| Path | What |
| --- | --- |
| `src/lib/solver.ts` | LP model, solve, somersloop/shard auto placement |
| `src/lib/solver.worker.ts`, `solverClient.ts` | the solver in a Web Worker, and its promise API |
| `src/lib/graph.ts` | solution → nodes and belts; layout tries both directions and three rankings, keeps the one that fits the screen with the fewest crossings, and routes belts through space kept for their labels |
| `src/lib/extraction.ts` | miner and pump counts per node purity (or on the player's own nodes), and their MW per unit for the power planner |
| `src/lib/groups.ts` | how to split a line into groups whose belts and pipes each fit |
| `src/lib/split.ts` | who sends what to whom (the graph's belts), and a line split into one group per destination |
| `src/lib/transport.ts` | vehicles, stations and trips for moving an item: freight cars by the wiki's train throughput formula, road vehicles and drones by capacity and round trip; the few numbers the game files lack sit at the top with their source |
| `src/lib/game.ts` | the save's part cost, power and Space Elevator multipliers |
| `src/lib/power.ts`, `src/lib/solution.ts` | generators as solver recipes, and the hooks that solve factories and power plants |
| `src/lib/settings.ts`, `src/lib/backup.ts` | settings and the CSS variables they set; save and load a copy |
| `src/lib/feedback.ts`, `src/lib/feedback-schema.ts`, `functions/api/report.ts` | the feedback window's request, its checks, and the endpoint that stores it |
| `src/lib/codex.ts`, `src/components/Codex.tsx`, `CodexGuides.tsx`, `CodexLine.tsx` | the Codex: its data, index and search, pages and addresses, the guides, and the production lines and recipe comparisons |
| `src/lib/insights.ts`, `scripts/codex-insights.ts` | works out each part's whole production line, its recipes compared and every fuel's cost, with the solver |
| `src/locales/codex-notes.en.ts` | the Codex's Good to know notes on parts and buildings |
| `src/locales/updates.en.ts` | the short notes under Settings › Updates (the long version is `CHANGELOG.md`) |
| `src/lib/data.ts` | typed access to the game data, belt/pipe choice per flow, unlock tiers and why an item can't be made |
| `src/locales/en.ts`, `src/lib/lang.ts`, `src/lib/i18n.ts` | UI strings, language registry, `useT()` |
| `src/lib/install.ts`, `src/components/PwaStatus.tsx` | install button and offline status |
| `index.html`, `vite.config.ts` | page title, search and social preview tags, PWA manifest, `robots.txt` and sitemap |
| `public/_headers`, `public/404.html`, `wrangler.jsonc` | Cloudflare Pages headers, not-found page, project config |
| `src/store.ts` | app state (zustand): factories (tabs), power plants, worlds, settings, undo; saved to `localStorage` |
| `src/components/TabBar.tsx`, `NewTabSheet.tsx`, `WorldsSection.tsx` | the row of tabs with its + menu and right-click menu, the New factory screen, Settings › Worlds |
| `src/components/` | panels, graph view, table view, inspector, power panel and floor, summary tiles, settings and feedback windows, phone navigation, panel splitter |
| `src/components/modeler/`, `src/lib/model/` | the Manual floor: canvas, cards, belts, panels, and its model (edits, layout, numbers in `calc/`, undo) |
| `src/styles/` | the CSS; `console.css` is the machine-console look and loads last |
| `src/lib/slide.ts` | the highlight gliding between picks in tabs and segmented buttons |
| `scripts/deploy.mjs` | checks, tests and builds, then uploads to a preview address or the live site |
| `migrations/`, `scripts/reports.mjs` | feedback database schema, and reading the reports |
| `scripts/extract.mjs`, `scripts/extract-codex.mjs` | game data extractors: the planner's data, and the Codex's |
| `tools/icon-extractor/` | .NET icon extractor |
| `tools/map-extractor/`, `scripts/extract-map.mjs` | .NET world reader (resource nodes, the map picture) and the script that tiles the map |
| `src/lib/world.ts`, `src/components/WorldMap.tsx`, `src/components/MapNav.tsx` | the world map: node data, the map (Leaflet), its filter |
| `src/lib/save/` | the game save reader (header, zlib chunks, objects) in a Web Worker, and what the planner takes from it: progress, map, factories as floors, power circuits |
| `tests/` | solver, hand-checked production lines (`golden`), random plans (`fuzz`), extraction and your own nodes, build groups, split by destination, game multipliers, auto placement, graph layout, unlock tiers, Codex insights, saved state (with a 0.12 save that every later version must still load, `fixtures/`), feedback bans and string tests |
| `e2e/` | the click-through walk (`modeler.mjs`), the screen sweep (`sweep.mjs`, `checks.js`), the accessibility check (`a11y.mjs`) and the screenshot comparison (`visual.mjs`, `baseline/`) |
| `docs/manual-test.md` | a click-through checklist for testing the app by hand before a release |

Saved state is versioned. After a game data refresh, recipes and items that no longer exist are dropped from
saved factories when they load.

### Adding a language

1. Copy `src/locales/en.ts` to a new file and translate the values. TypeScript flags any missing key.
2. Register it in `LANGS` in `src/lib/lang.ts`, along with its number-format locale.
3. Game item and recipe names come from the game's own translations in `CommunityResources/Docs`, so the
   extractor has to be run against an install to add them.

## Game data in this repo

| File | What | Made by |
| --- | --- | --- |
| `src/data/gamedata.json` | items, recipes, buildings, belts, extractors, generators and fuel energy | `bun run extract` |
| `src/data/meta.json` | which game build the data came from | `bun run extract` |
| `src/data/icon-manifest.json` | icon texture path per item/building | `bun run extract` |
| `src/data/codex.json` | descriptions, stack sizes, every building, vehicles, equipment, milestones, MAM research, the AWESOME Shop (loaded when the Codex opens) | `bun run extract:codex` |
| `src/data/milestones.json` | the milestones that unlock something the planner uses, for the tier window | `bun run extract:milestones` |
| `src/data/codex-icons.json` | icon texture paths the Codex needs on top of the planner's | `bun run extract:codex` |
| `src/data/elevator.json` | the Space Elevator's phases: what each asks for and the tiers it opens | `bun run extract:elevator` |
| `src/data/insights.json` | each part's production line, its recipes compared, and every fuel's cost, worked out with the solver | `bun run insights` |
| `public/icons/*.webp` | item and building icons | `bun run icons`, `bun run icons:codex` |
| `src/data/world.json` | every resource node, well node and geyser: resource, purity, place on the map | `bun run extract:map` |
| `public/map/{z}/{x}/{y}.webp` | the game's map picture (8192 px) as 256 px tiles, zoom 0 to 5 | `bun run extract:map` |
| `src/data/finds.json` | somersloops, Mercer Spheres, power slugs, crash sites (with what opens them), plants and creature spawns on the map | `bun run extract:world` |
| `src/data/creatures.json` | each creature's name, description, health, speed and remains, and how many of everything the world holds | `bun run extract:world` |
| `src/data/world-icons.json`, `public/icons/Desc_Hog*.webp` … | creature icons and the textures they come from | `bun run extract:world`, `bun run icons:world` |

Last extract: **Satisfactory 1.2.4.0**, build 517554, Unreal Engine 5.6.1, on 2026-09-24 (see `src/data/meta.json`).

## Refreshing data after a game update (needs the game installed)

```sh
bun run extract                                            # Epic install on C: by default
bun run extract "D:/SteamLibrary/steamapps/common/Satisfactory"
bun run extract:codex                                      # after extract: it reads gamedata.json
bun run extract:milestones                                 # after extract:codex: the milestones the tier window lists
bun run icons                                              # needs the .NET 10 SDK
bun run icons:codex
bun run extract:map                                        # the world map: nodes, tiles and node names, needs .NET too
bun run extract:world                                      # after extract:map: finds, creatures, their icons and pickup names
bun run extract:elevator                                   # the Space Elevator's phases, needs .NET too
bun run insights                                           # last: the Codex's worked-out lines (a test fails until it's run)
dotnet run --project tools/icon-extractor -- "D:/SteamLibrary/steamapps/common/Satisfactory"
```

The extractor also reads the install path from the `SATISFACTORY_DIR` environment variable. `bun run icons` points
at the default Epic install. For any other location, run the `dotnet` line from the repo root.

Commit the changed files under `src/data` and `public/icons` afterwards.

- `scripts/extract.mjs` reads `CommunityResources/Docs/en-US.json` (UTF-16) plus the build `.version` file.
  Seasonal (FICSMAS) recipes are skipped. `scripts/extract-codex.mjs` reads the same file for the Codex.
  Coupons and hard drives have no descriptor there, so their names and icon paths are set in the script.
- `tools/icon-extractor` reads the IoStore archives (`.utoc/.ucas`) with CUE4Parse and writes WebP.
  The game's `FactoryGame.usmap` writes `OptionalProperty` without an inner type, which CUE4Parse expects,
  so `UsmapPatch.cs` inserts a placeholder before loading it. The engine version is set in `Program.cs`
  (`EGame.GAME_UE5_6`). Bump it if a game update moves to a newer Unreal version. Pass `--find <text>` in place
  of the manifest to list archive paths containing that text, to look up an icon by hand.
- `src/data/world-names.json` holds the game's own names of the map's pickups and nodes, in the order of
  `finds.json` and `world.json`. A save names what was picked up but no longer says where it was, so a save import
  finds it by name. Both extract scripts write their part of the file; run both.

## Notes

- World resource limits (used to weigh scarce ores) come from SatisfactoryTools. They were last compared with
  its current numbers on 2026-09-24 and were unchanged.
- Somersloop slot counts come from the game data, not the wiki. The current build gives Smelters 0 slots.

## Thanks

- [@dberlin](https://github.com/dberlin): the fix that keeps changes made while the Manual floor is being laid out.
- [GreyHak](https://github.com/GreyHak/sat_sav_parse) (`sat_sav_parse`) and
  [etothepii](https://github.com/etothepii4/satisfactory-file-parser) (`satisfactory-file-parser`): their save readers
  explained the save format. The planner's reader is its own code; etothepii's parser checks it in the tests.
- Hot-Category2986 and BouBouRziPorC on Reddit, who asked to bring a save in.
- Everyone who reported bugs and asked for features on Reddit; they're named in Settings › Updates.

## License

The planner's code is free software under the **GNU General Public License v3.0 or later**. See
[LICENSE](LICENSE). You can use, study, change and share it. If you distribute it, changed or not, you have to
share the source under the same license.

These parts are not the project's own work, so the GPL doesn't cover them:

- **Game content.** Item and building icons (`public/icons/`), the map picture (`public/map/`) and the game data extracted into `src/data/`
  (names, recipes, numbers) belong to Coffee Stain Studios. They are included only so this free, non-commercial
  fan tool can work, and all rights to them stay with Coffee Stain. Satisfactory is a trademark of Coffee Stain
  Studios. This project is not affiliated with or endorsed by them.
- **Dependencies** keep their own licenses. HiGHS, React, React Flow, dagre, zustand and Workbox are MIT, Leaflet
  is BSD-2-Clause, and elkjs (the Manual floor's layout) is EPL-2.0 with GPL-3.0 as a secondary license. The Heebo, Poppins, Inter, Rajdhani and Barlow fonts are SIL Open Font License 1.1. CUE4Parse, which the icon extractor uses, is Apache-2.0. All of
  them can be combined with GPLv3.
- **World resource limits** come from [SatisfactoryTools](https://github.com/greeny/SatisfactoryTools), MIT.
