# Votive progression and save checks

All 20 paired runs reached Constellation. The industrial opening was fastest. A working trade route supplied a distinct way through the final civic choice. The scholarship opening took more time to reach Coordination, but it entered the next age with four discoveries already in use.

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
| Cooled industry, local watch post | 1.62 | 4.07 | 6.61 | 8.09 | 17.24 | 16.91–17.30 | 51–52 | 9.15 |
| Temple worship, local watch post | 1.62 | 4.47 | 7.91 | 9.40 | 18.58 | 18.37–18.75 | 53–54 | 11.00 |
| Research halls, local watch post | 1.62 | 12.33 | 15.25 | 16.72 | 25.23 | 24.74–25.33 | 60–61 | 10.18 |
| Cooled industry, useful exchange | 1.62 | 4.07 | 5.98 | 9.49 | 18.22 | 18.02–18.51 | 54–55 | 12.97 |

- **Industry** uses coolant and raises the alloy stock target to create enough demand for three cooled batches. No warfare, worship, sacrifices or research were required.
- **Worship** commits four people to prayer and learns Hasten. **Study** staffs a temple and three halls to learn two discoveries at the second tier. Neither relies on cooled batches.
- **Independent industry** stages a full manifest for Expansion. A six-person founding expedition carries the goods and leaves a pioneer. The colony fabricates workers, smelts its own alloy and builds a local-supply watch post.
- **Exchange** qualifies for Expansion with a signal tower before staging. The capital supplies ice that the colony consumes in two separate coolant batches. The local watch post is omitted. Both routes make their own cells and complete an accumulator.

These results expose a pacing gap. Even the slowest scripted opening reached Age V well before the design target of 120–210 minutes. The player mined continuously while fabricating six workers, scheduled several blueprints at once, chose compact supply legs and flew directly to the northern rift region. Study took roughly three times as long as cooling to unlock Age III, and 46% longer to reach V. Its longest command gap was 7.81 simulated minutes, compared with a median 5.44 for industry. Those gaps measure when the script chose to wait. They do not establish that a human player had nothing useful to do. Human discovery time, involuntary waiting, and preferences among these strategies remain unmeasured.

## Continued play

The full `candle` industry run reached V at tick 20,296. It copied a district by tick 22,534, then built all three landmarks in succession with the same civilization.

| Milestone | Tick | Simulated minutes | Wall seconds |
| --- | ---: | ---: | ---: |
| Copied district complete | 22,534 | 18.78 | 58.26 |
| Meridian Array dedicated | 47,063 | 39.22 | 95.89 |
| Pilgrim Way dedicated | 62,181 | 51.82 | 125.06 |
| Archive of Colors dedicated | 81,052 | 67.54 | 203.78 |

The simulation continued and released the project staff. A separate full `candle` run took the signal tower and trade route to V at tick 21,628. The eight physical goods reconciled at the tested checkpoints, including a convoy in transit. Snapshot continuations were compared with an in-memory copy after 40 further ticks. The `prospect` scholarship run completed all 20 discoveries and 12 blessings at tick 291,326, or 242.77 simulated minutes, in 274.92 wall seconds. It used 128 orders.

## Browser and storage checks

```sh
npx vitest run tests/archive.test.ts
node tests/archive-browser.mjs
node tests/archive-ui.mjs
node tests/civic-browser.mjs
```

Use an installed Chromium, set `CHROMIUM_PATH`, or install the Playwright browser with `npx playwright install chromium`.

Five automated storage tests passed. They cover malformed saves, incompatible versions, partial altar service, cargo and view restoration, manual and automatic rotation, stale or corrupt revisions, and restoration of the oldest backup while saving the current session. The current save format and world generator are both version 1. Unsupported snapshots remain untouched. There is no older released format to migrate.

A Chromium run exercised an actual first delivery, two-tab writer handoff, audio initialization and file transfer through IndexedDB. A separate 390 × 844 emulated touch run used the live game controls to pause, save manually, restore an earlier copy, exit, reload, continue, export and import. Physical phone behavior, forced power loss and real quota exhaustion remain unverified.

The civic browser check passed with an Age II staffing fixture. It exercised posting and releasing civilians, queuing research, choosing a focus, praying, buying a blessing and checking the Ages and Works panels. The tested panels fit at 320 × 568, 390 × 844, 844 × 390 and 768 × 1024 under touch emulation, and 1366 × 768 and 1920 × 1080 using mouse input.
