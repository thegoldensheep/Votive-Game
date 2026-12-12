# Votive progression and save checks

All 20 paired runs reached Constellation. Temple worship reached Coordination first. Cooled industry reached Constellation first. A working trade route supplied a second way through the final civic choice.

## Design references

- The [steel](https://wiki.factorio.com/Steel_plate) and [advanced circuit](https://wiki.factorio.com/Advanced_circuit) chains in Factorio informed the choice of where to process materials. In Votive, smelting four iron ore into two alloy halves the load on a long return trip. A circuit line benefits from a short route to three suppliers.
- [Factorio modules](https://wiki.factorio.com/Module) informed the refit choice. A Rapid line spends two extra power for speed. A Buffer bay makes room for two extra batches when carriers are busy.
- [Stellaris strategic resources](https://stellaris.paradoxwikis.com/Resources#Strategic_resources) informed the competing uses for scarce crystals. An early Ember delivery could go to a faster production line or a stronger close spell.
- The [English](https://www.ageofempires.com/games/age-of-empires-iv/civilizations/english/) and [French](https://www.ageofempires.com/games/age-of-empires-iv/civilizations/french/) in Age of Empires IV informed the later uses of early infrastructure. First-age iron and ice still feed the star forge, and a powered Conduit improves prayer at the original temple.

## Reproduce the runs

Use Node 24 and `npm ci` in the project root. The headless player uses the application's command dispatcher and fixed 20 Hz simulation.

```sh
node scripts/playthrough.ts --matrix --solo --quiet
for seed in candle beacon hearth ember lumen; do
  node scripts/playthrough.ts "$seed" industry --solo --exchange --quiet
done
node scripts/playthrough.ts candle industry --works
node scripts/playthrough.ts candle industry --exchange
node scripts/playthrough.ts prospect study --solo --mastery
```

The paired runs used the same five seeds and dropped the rival factions before tick 1 with `--solo`. The two longer `candle` commands above kept both rival civilizations. Aggression was 0, productivity and abundance were 1×. The player started each run with an empty ship, an empty temple and no people. The scripts issue orders whenever their conditions are met, with no time spent reading or aiming. They never create resources, workers or achievements outside the normal rules.

[Per-run results](playtest.csv) give raw simulator ticks and elapsed wall seconds. Divide ticks by 20 for simulated seconds. Empty cells indicate milestones outside the route or measurements that were not collected. Measurements were made during development, including several concurrent runs on a shared Linux CPU. Wall times measure script execution and verification overhead. Performance in the rendered game depends on the device.

## Five-seed comparison

All age and colony columns are **median simulated minutes**. Each opening created the first dot at a median 6.45 seconds and received its first delivery at 13.45 seconds. The colony time is the completion of the hub.

| Opening and final proof | II | III | IV | Hub | V | V range | Commands | Median wall seconds |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Cooled industry, local watch post | 1.70 | 5.07 | 7.08 | 8.59 | 17.31 | 17.20–17.70 | 54–55 | 3.90 |
| Temple worship, local watch post | 1.70 | 4.86 | 7.88 | 9.38 | 18.08 | 17.80–18.43 | 55–56 | 3.41 |
| Research halls, local watch post | 1.70 | 13.21 | 16.13 | 17.82 | 25.87 | 25.62–26.08 | 63–64 | 5.75 |
| Cooled industry, useful exchange | 1.70 | 5.07 | 6.87 | 9.58 | 18.25 | 18.07–18.47 | 57–58 | 5.28 |

The opening preserves the original first-worker and first-delivery times. After the third birth the script sends a civilian to pray for mana. It builds a wire mill in each settlement to supply the circuit fabricators. With these changes the median cooled industry route reached V in 17.31 minutes, up from 17.24. The worship route improved from 18.58 to 18.08 minutes.

- **Industry** raises the alloy stock target and supplies coolant for three cooled batches. No blessing, warfare, sacrifice or research was required.
- **Worship** assigns three additional people to temple prayer and learns Hasten. **Study** staffs the temple and three halls to learn two discoveries at the second tier.
- **Independent industry** stages a full manifest for Expansion. A six-person founding expedition carries the goods and leaves a pioneer. The colony fabricates workers, smelts its own alloy and builds a watch post with local materials.
- **Exchange** qualifies for Expansion with a signal tower before staging. The capital supplies ice that the colony consumes in two separate coolant batches. The local watch post is omitted. Both routes make their own cells and complete an accumulator.

The scripted runs remain faster than the original 120–210 minute design target for a human player. The pilot mines continuously while fabricating six workers, schedules several blueprints at once and flies directly to the northern rift. Study took 49% longer than cooled industry to reach V. The median longest gap between orders was 7.81 simulated minutes for study and 4.69 for industry. Those gaps measure when the script chose to wait. Human discovery time, involuntary waiting and strategy preferences remain unmeasured.

## Isolating the other alternatives

Three additional single-faction checks on seed `candle` used only one of the three qualifying Age II buildings until Industry was earned. The relay run also unlocked Expansion exclusively through two Age III discoveries. No signal tower, court, garden or staged manifest supplied that proof. The full manifest was staged after advancement for the expedition itself.

| Command following `node scripts/playthrough.ts` | II tick | IV tick | V tick | Wall seconds |
| --- | ---: | ---: | ---: | ---: |
| `candle industry --solo --depot` | 1,819 | 8,630 | 20,977 | 25.81 |
| `candle industry --solo --habitat` | 1,889 | 7,540 | 19,578 | 65.89 |
| `candle study --solo --relay --scholar` | 1,817 | 43,657 | 56,501 | 51.16 |

The relay and scholarship route took 47.08 simulated minutes. This branch deliberately held off staging until the second discovery was learned, so it shows the time cost of relying on research alone. A player who also stages goods can qualify much earlier.

## Continued play

The full `candle` industry run reached V at tick 20,848. The colony copied a foundry, powered a Star Forge and delivered Starsteel and Ember crystals to the Assembly Hall before building three landmarks.

| Milestone | Tick | Simulated minutes | Wall seconds |
| --- | ---: | ---: | ---: |
| Copied district complete | 23,184 | 19.32 | 42.39 |
| Assembly Hall powered | 28,223 | 23.52 | 66.82 |
| Meridian Array dedicated | 48,427 | 40.36 | 160.04 |
| Pilgrim Way dedicated | 64,764 | 53.97 | 229.31 |
| Archive of Colors dedicated | 84,787 | 70.66 | 265.70 |

The simulation released the staff after each project. A second full `candle` run advanced with the tower and trade route, reaching V at tick 21,759. All 13 physical goods reconciled at the tested checkpoints, including a convoy in transit. Each checkpoint compared a restored save to an in-memory copy after another 40 ticks.

The `prospect` study run completed 20 civic discoveries, 12 blessings and all eight spell upgrades, including payments in Ember and Tide crystals. It finished at tick 306,898, or 255.75 simulated minutes, in 193.05 wall seconds using 140 orders.

## Browser and storage checks

```sh
npx vitest run tests/archive.test.ts tests/materials.test.ts
node tests/archive-browser.mjs
node tests/archive-ui.mjs
node tests/civic-browser.mjs
node tests/viewport-browser.mjs
node tests/direct-browser.mjs
WEBKIT=1 node tests/direct-browser.mjs
node tests/steward-browser.mjs
node tests/buildings-browser.mjs
node tests/war-browser.mjs
```

Install the Playwright browsers with `npx playwright install --with-deps chromium webkit`. See the [setup guide](README.md#run-from-source) for server commands.

Five automated storage tests passed. They cover malformed saves, incompatible versions, partial altar service, cargo and view restoration, manual and automatic rotation, stale or corrupt revisions, and restoration of the oldest backup while saving the current session. The save format and world generator are now version 2. A migration test loads a version 1 world and checks that existing deposits, paid production cycles and accepted construction prices survive the addition of new deposits. Unsupported snapshots remain untouched.

A Chromium run exercised an actual first delivery, two-tab writer handoff, audio initialization and file transfer through IndexedDB. A separate 390 × 844 emulated touch run used the live game controls to pause, save manually, restore an earlier copy, exit, reload, continue, export and import. Physical phone behavior, forced power loss and real quota exhaustion remain unverified.

The civic browser check passed with an Age II staffing fixture. It exercised posting and releasing civilians, queuing research, choosing a focus, praying, buying a blessing and checking the Ages and Works panels. The tested panels fit at 320 × 568, 390 × 844, 844 × 390 and 768 × 1024 under touch emulation, and 1366 × 768 and 1920 × 1080 using mouse input.

The WebKit and Chromium viewport checks covered the same six sizes at 100% and 150% text. They checked the visibility and hit areas of the HUD controls and horizontal fit of the prayer, Labor and Build panels. Chromium also exercised multi-touch across the overlay and map, map pinch, rotation and a subsequent mining tap. Both engines exercised direct dot commands. These checks use emulation. Physical iPhone and iPad Safari testing is still needed.

## Release checks

The final headless suite passed 108 tests across 14 files, including a manual ship pickup, individual ritual choices, a high-aggression recovery fixture and a concentrated battle. See [companies and recovery](docs/companies.md) for the exact fixture and [rival behavior](docs/rivals.md) for two economic simulations.

`node tests/browser.mjs` starts fresh browser contexts. It uses the public controls to mine, create Dot 01, see the first receipt, place a depot, inspect labor, save, export, reload, continue and follow the same worker. The script compares the worker ID and first delivery site in the two exports. Set `URL` to the server under test and optionally set `WIDTH` to a comma-separated subset of 320, 390, 768, 844, 1366 and 1920. Screenshots are written to the system temporary directory on Linux.
