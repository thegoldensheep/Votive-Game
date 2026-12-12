# Companies and the altar

## Raise a company

At Industry, build a training ground with 18 ore and 8 alloy. Connect it to power and leave at least one civilian available to haul supplies. In **Civilization → Companies → Enlist**, choose a ground, a civilian reserve, an eligible role and a number of recruits. The preview names the workers and shows the projected change in altar reach. A worker finishes carrying goods before training. Each of the two bays needs two alloy and twelve powered seconds per recruit at base speed. Trainees remain civilians until graduation.

For a single recruit, tap the people count and press **+** beside **Military**. Check the worker, training time and altar forecast before confirming. Selecting a soldier on the map opens a compact card. Tap **Company** to command the group.

Select a line, choose its objective and stance, then use **Set target** to pick a location. Confirm the order on the map. **Queue** adds another objective. **Recall** withdraws to the original temple. Choose a civilian for Escort or a known hostile structure for Assault. A company can operate with one survivor. Defeated commanders are replaced from within the company.

Refit individual veterans at the ground. A triangle is faster than its later shapes, so waiting can make sense on a long escort. Rectangles protect nearby allies by taking part of the damage. Hexagons reduce damage to others within 28 units. Demobilization takes six seconds on arrival and retains a person's career. It returns no alloy. The refit policy on the enlistment panel can keep a supply reserve. The policy checks local stocks before placing an order. Other work may still use those stores before delivery.

## A choice of lives

**Civilization → Altar** estimates what happens if the ship falls now. The generous bound assumes instant choices. The practical estimate issues one choice per second, nearest first. Both use straight-line travel and one altar. Neither issues orders. Remote civilians still count when the price is set.

On death choose people by name in the procession. **Find** moves the camera. **Pray** is irreversible. Each name takes one place in order, even if the person behind them arrives first. An offering takes 17 ticks at 20 ticks per second. A dead volunteer leaves a vacancy. The survivors never volunteer automatically. A successful return restores the same ship at 40% health. Check the missing jobs and optional emergency priorities. If you have no living or expected dots and less than 20 mana, use **Rekindle** to restart the first worker. Assign a civilian to temple prayer to refill mana. Everyday prayer is safe and reversible.

The four military shapes, refit bills, stance thresholds, relic values and ritual clock live in `src/military.ts`. Company decisions live in `src/companies.ts`, combat and repairs in `src/war.ts`, and the altar, recovery and extinct sites in `src/ritual.ts`.

## Reproduce the checks

Run after installing the project dependencies. The browser check uses local Chromium or the executable selected by `CHROMIUM_PATH`.

```sh
npx vitest run tests/war.test.ts tests/war-scale.test.ts --silent=false --reporter=verbose
node tests/war-browser.mjs
```

- Twenty domain tests passed on seed `return-720`. They cover the 720/721 deadline, same-tick casualties, a dead queue head, duplicate and stale choices, temple destruction, AI cadence, partial save restoration, training and reserves, demobilization, command succession, protection effects, recovery, salvage and sanctuary.
- On seed `touch-command`, Chromium loaded prepared local saves and issued ordinary interface actions. Four individual commitments and a return passed at 320 × 568, 390 × 844 and 844 × 390 with touch emulation and at 1366 × 768 with mouse input. A Secure objective passed at 390 × 844 and 1366 × 768. These checks used emulation and prepared states. Physical-device testing and human-choice measurements remain open.
- The `war-concentration` fixture starts three player settlements with active trade, 300 civilians, 300 player soldiers and 300 rival soldiers split between two rival factions. A 500-tick run in cloud Node 24.22.3 completed 25 simulated seconds in 1.00 wall seconds, with 198 soldiers still alive and four recorded route deliveries. Tick time was 1.21 ms at the median, 5.29 ms at the 95th percentile, 18.69 ms at the 99th and 51.93 ms at the maximum. Host contention in other runs raised the 95th percentile above 50 ms. This benchmark exercises the headless simulation only. It does not measure rendering, phone frame rates or long-duration memory growth.

## Scope of the model

Company behavior uses local target scoring, radial formation offsets, bounded interception and stance thresholds. Escort follows a named civilian and nearby carriers from the same convoy. It lacks a full route exposure optimizer. Individual dots use direct movement, so a blocked terrain detour is not modeled. AI scouting chooses exploratory headings and considers recent sightings. Veterans receive capped credit for participating in contested contact and protection. Full contribution weighting and automatic recovery of every lost supply link remain incomplete. A restored city can explicitly assign another carrier. Echo lens reduces survey time and Far lens extends powered watch post sight. Each relic effect applies once.

## Recovery under high aggression

Run `npx vitest run tests/pressure.test.ts --silent=false --reporter=verbose` to reproduce seed `second-light` at aggression 100. The player mines and fabricates a first worker using ordinary commands. The fixture adds an exposed depot, a powered watch post and an opposing force of 32 enlisted dots. The rival planner observes the depot and chooses Assault. The simulation handles all movement, combat, casualties and altar service.

The full-health pilot fell at tick 456 and returned at tick 512 after the sole worker was offered. With no workers and an empty hold, the same ship mined eight ore and fabricated a new person. By tick 1,111 the temple had four more ore and the goods ledger balanced. This fixture tests recovery after contact. It does not establish how often a rival builds or deploys such a force in ordinary play.
