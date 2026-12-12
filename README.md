# Votive

[Play Votive](https://votive-game.vercel.app/) · [Progression experiments](PLAYTEST.md) · [Rival behavior](docs/rivals.md) · [Companies and the altar](docs/companies.md)

![Votive opening starfield, temple and pilot](docs/votive.png)

Votive is a single-player, real-time settlement game. Every cargo load has a carrier. Every worker has a home and a history. A circle you meet in the first minute can help found a city, lead a company or give its life to bring you back.

## First session

Start **New Universe** and choose a color. Enter `candle` for the map used in the progression study, or keep the generated seed. To learn in peace, set rival aggression to zero. Productivity and resource abundance are independent.

1. **Give someone a name.** Tap the iron seam to the right of the temple and choose **Mine with God**. Once the ship holds eight ore, choose **Create dot**. Fabrication also costs eight mana. Use the star button to follow your first worker and watch it deliver four ore to First Light. Find it in **Civilization → People** to rename it and inspect its record. G returns to your god.
2. **Get a foundry running.** Make more workers. Choose a depot for shorter mining trips or a habitat for more beds. Place solar and a foundry close together, near stock. Workers supply and build the outlines. A working line needs an operator, carriers and more than one long-distance miner. Select the foundry to see its first constraint. Tap the people count to open **Labor**. Use + and − to assign workers, including one to prayer when you need mana.
3. **Choose how to advance.** Open **Ages**. Industry requires two worker-produced alloy batches delivered by dots, an autonomous temple ore receipt, and a depot, habitat or relay. For Coordination, survey crystal, harvest ice and make coolant. Try cooled smelting, research or a first blessing. The alternative you finish first counts automatically.
4. **Build a second home.** In **Explore**, survey renewable ore well beyond the capital. A trade dock can stage the hub manifest before Expansion. Send a pioneer and carriers. The hub needs 48 ore, 24 alloy, 8 coolant and 8 circuits. Once it opens, let it mine and fabricate locally. A locally supplied support building or useful imports consumed by two batches can prove the final alternative.
5. **Form a company.** Build and power a training ground. Use **Companies** to see whom you can spare. Choose an objective, stance and map target, then confirm. Demobilized veterans keep their identity and experience.
6. **Understand the altar before you need it.** Open **Altar** for a forecast. Living worship earns blessings. If the god dies, the ritual runs at 1×. Choosing **Pray** or selecting a clear eligible dot commits that person permanently. A life counts after arrival and 17 ticks of service. A distant first choice holds up everyone behind it. Losing the temple or missing the quota ends that timeline.

There is no compulsory ending after Constellation. Keep growing, revisit a worker or build the Meridian Array, Pilgrim Way and Archive of Colors.

### Inspect and manage

Hover over an object for a preview, or focus the map and use Tab to preview nearby objects. Click, tap or press Enter to open its bottom panel. Expand for more room. **Back** returns to the previous panel and scroll position. **Close** returns to the compact command bar. The game continues at your chosen speed. While paused, orders wait for resume and can be reviewed under the clock.

The top bar shows the settlement, ore and alloy across its completed stores, idle workers, mana and time. Open **Civilization** for settlement, production and trade, progress and world tools. Use **Focus** to check your map coordinates and region.

Select a **Research hall** to see current research, the next two queue slots and the local researcher. **Assign best** selects an eligible local worker above the settlement reserve. **Choose worker** lets you review a named worker. A carrier finishes the delivery before taking the post. **Release to Auto** returns the worker to automatic labor. Halls and the temple share a knowledge bank and one queue for discoveries and spells. Use **Browse research** to add an item, then **Back** to return to the hall.

### Command a dot

Tap a dot to take control and see its role, health, cargo and task. Tap open space to move and hold while its own panel is open or the command bar is compact. With another panel open, an empty tap dismisses it first. Select a surveyed seam, unfinished site, store or vacant processor and use **Mine**, **Build**, **Deliver** or **Operate** in the panel. On desktop you can right-click a valid target to give an immediate order. **Auto** returns the dot to work. **Release** frees a civilian from a post. Give soldiers orders through **Company**. Tap the name on the compact card for the full record.

To grow automatically, select a workshop and turn on **Auto-create dots**. Set **Residents** or use **Fill beds**, then set an iron reserve under **Keep ore**. Workshops share a settlement target and count births already underway.

### Prayer and spells

Switching to a dot puts the god on autopilot. It finishes its order, helps near home, defends the temple and retreats for repairs at 40% health. Select the god for close combat. Select a visible enemy and choose **Attack with God** to focus fire. Ember Strike costs eight mana inside 30 units. Tide Bolt costs five and loses damage with distance out to 95 units. **Research** offers an upgrade to each school in every age from II to V.

Flight costs half a mana per second. Mining costs one per unit, a cargo transfer costs one, construction costs one per second and a survey costs three. Tap the mana gauge to manage prayer. One dot at the temple restores two mana per second. Two, three and four dots restore a total of three, three and a half and four respectively. A powered Conduit adds 25%. Temple reservoirs raise the cap from 100 to 125 and then 150.

With less than 20 mana, no living dots and no birth underway, **Rekindle** tows the god home with up to eight iron ore. Extra cargo remains behind as salvage. The emergency allowance only covers getting nearby iron and restarting the first worker.

### Follow the materials

New capitals start near twelve deposits. Open a material from **Stores** or a construction shortage to see sources, recipes and uses. Workers move the inputs and run powered production lines automatically.

| Age | What to try |
| --- | --- |
| I | Smelt iron ore into alloy and condense ice into coolant. |
| II | Draw copper wire at the wire mill. Combine wire, alloy and clear crystal to fabricate circuits. |
| III | Use Ember for faster production or close spells. Spend Tide on larger buffers, mana reserves or ranged spells. |
| IV | Send alloy, flux and coolant to the star forge for Starsteel. |
| V | Use Starsteel and rare crystals for advanced buildings, then supply enduring works. |

### Controls and saves

Drag the map to pan. Scroll or pinch on the map to zoom. The overlay keeps its size. Select empty space to fly while the god is selected. Use the focus control for home, your god and favorites. On a phone, select a build site and confirm. Drag the ghost to position it above your finger. On desktop, click to place, or press Escape to cancel. B opens Build, G focuses the god, H focuses home and Space pauses. Click the clock to change speed or review pending orders. The settings panel includes key rebinding, text size, reduced motion, contrast, left-handed controls and three audio channels.

Version 1 worlds open in version 2 with existing cargo, production progress and accepted construction prices preserved. Export a backup before trying the new build. Older builds cannot open version 2 saves.

Worlds live in IndexedDB in the current browser profile and origin. There is no server account or offline advancement. **Menu → Saved Worlds** provides export, import and earlier versions. Each slot keeps up to three automatic revisions and two manual revisions. Restoring an older copy creates a new timeline. Export before switching browsers, domains or devices, or clearing site data. Another tab can hold the writer lock. Close it and reopen the world to resume.

## Run from source

Tested with Node.js 24 and npm. The production output is static. Vercel builds the linked GitHub `main` branch.

```sh
npm ci
npm run dev
npm test
npm run build
npm run preview
```

The development server defaults to http://localhost:5173. Build runs strict TypeScript checking followed by Vite and writes to `dist/`. Preview defaults to http://localhost:4173. Run the server commands separately from tests. The game uses procedural Canvas 2D art, semantic HTML controls, bundled fonts and Web Audio.

With the development server running, use the following checks in a second terminal. The browser scripts use Playwright. For a nonstandard Chromium path set both `CHROMIUM` and `CHROMIUM_PATH`.

```sh
npx playwright install --with-deps chromium webkit
node tests/browser.mjs
node tests/viewport-browser.mjs
node tests/direct-browser.mjs
WEBKIT=1 node tests/direct-browser.mjs
node tests/buildings-browser.mjs
node tests/steward-browser.mjs
node tests/archive-browser.mjs
node tests/archive-ui.mjs
node tests/civic-browser.mjs
node tests/inspector-browser.mjs
node tests/war-browser.mjs
node scripts/playthrough.ts candle industry --works
node scripts/playthrough.ts candle industry --exchange
node scripts/playthrough.ts prospect study --solo --mastery
```

See [PLAYTEST.md](PLAYTEST.md) and [the raw measurements](playtest.csv) for seeds, progression alternatives, elapsed simulation and wall times, and the difference between ordinary runs and prepared states.

## Code and balance

| Concern | Files |
| --- | --- |
| World, commands and fixed steps | `src/model.ts`, `src/sim.ts`, `src/factions.ts` |
| Buildings, resources, costs, beds and power | `src/data.ts`, `src/economy.ts`, `src/materialUI.ts` |
| Inventory, split lots and physical accounting | `src/stock.ts` |
| Direct orders, autopilot, mana and spells | `src/direct.ts`, `src/pilot.ts`, `src/mana.ts` |
| Jobs, priorities and plans | `src/economy.ts`, `src/labor.ts`, `src/steward.ts` |
| Civic proofs, research, blessings and enduring works | `src/civic.ts`, `src/discoveries.ts`, `src/civicPanel.ts` |
| Terrain, sensing, routes and settlement | `src/regions.ts`, `src/vision.ts`, `src/frontier.ts`, `src/voyageUI.ts` |
| Competition, companies, damage and rituals | `src/rivals.ts`, `src/military.ts`, `src/companies.ts`, `src/war.ts`, `src/ritual.ts`, `src/armyUI.ts` |
| Snapshot validation, locking and rotation | `src/snapshot.ts`, `src/archive.ts` |
| Controls, HUD, visual and audio presentation | `src/main.ts`, `src/ui.ts`, `src/display.ts`, `src/style.css`, `src/render.ts`, `src/art.ts`, `src/audio.ts` |

The headless clock advances 20 ticks per simulated second. Direct commands are validated on submission. Paused orders execute in sequence on resume. Each step applies rival plans, pilot travel, settlement policies, logistics and production, frontier sensing and transport, combat and altar resolution, then civic updates. Rendering interpolates motion independently. The performance setting enables a timing overlay and **Menu → Diagnostics** with the physical ledger and recent local transactions.

## Scope and remaining work

- Automated openings advance much faster than the target pacing. The five-seed medians to Constellation span 17.31–25.87 simulated minutes. They measure immediate scripted decisions. Human onboarding, long-term balance, and how often people choose each route need playtesting.
- The renderer uses Canvas 2D in place of the suggested Phaser stack. Civilian travel uses direct approaches and dock queues. Trade supports waypoints and hazard comparisons. Dense traffic does not have general obstacle routing or full crowd avoidance. Company tactics and regional forecasts use local heuristics.
- The map uses seeded chunks and absolute world coordinates. Untouched remote deposits can be evicted. Known sites and distant actors remain in memory and continue full simulation. Sprawling worlds can cost more CPU and storage over time. The optional diagnostics do not cover every pathfinding or draw statistic.
- The browser checks use Chromium and WebKit with emulated touch. Actual phone frame rates, a 30-minute rendered memory comparison, human ritual error rates, full accessibility review and real storage exhaustion remain unverified. Unknown save versions are rejected.
