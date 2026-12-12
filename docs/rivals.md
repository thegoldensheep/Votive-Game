# How rival settlements grow

Each sovereign starts with a temple, one pilot and empty holds. The planner in `src/rivals.ts` checks stock, beds, labor, power and surveyed deposits every two simulated seconds. Factions start their checks at different, reproducible ticks. They use the same production, transport, construction, research, worship and altar systems as the player.

The four personalities favor different orders. A Builder makes additional smelting capacity. A Guardian prioritizes training and defense. An Expansionist starts with a depot and favors worship, a fully staged manifest and intercity supply. An Opportunist starts military training earlier than a Builder and can staff a company before a hall. Military decision timing and scouting live in `src/companies.ts`. The aggression setting changes military choices while the work multiplier and new homeland richness apply separately.

Two rivals are present from the beginning. Traveling with the pilot or a dot can bring more homelands into play. Camera movement alone has no effect. Each distant faction starts young at a seeded location in an unexplored chunk ahead of ordinary sight. Discovered factions continue to run the full simulation. The number of active factions and the cost of updating them can grow on very long journeys.

## Reproduce the checks

Run from the project root after installing dependencies.

```sh
npx vitest run tests/steward.test.ts
node scripts/rival-history.ts iota 32 0
node scripts/rival-history.ts first-light 32 40
```

The arguments are seed, simulated minutes and aggression. Both runs use default 1× productivity and abundance. The human player gives no orders. The script checks the shared age evaluator, counts physical goods against the ledger every simulated minute and at milestones, checks completed building costs, and reloads from a serialized snapshot every three simulated minutes. It prints the observed milestones and final proof keys. An absent milestone indicates that the simulation ended before the faction reached it.

To test the controls, run `npm run dev` and then `node tests/steward-browser.mjs` in a second terminal. Set `URL` if Vite uses a port other than 5173. This uses an Age III fixture and checks labor priority, the automatic birth target, a worker pin, foundry cooling, district copying and export in Chromium at 390 × 844 with touch emulation and 1366 × 768 with a mouse.

## Development observations

Times through V are elapsed simulated minutes. The last column gives elapsed wall seconds at V on the shared Linux runner under concurrent workloads. Wall times vary with hardware and load.

| Seed | Faction | II | III | IV | Hub completed | V | Wall seconds at V |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| iota | Builder | 1.58 | 8.00 | 9.61 | 14.37 | 22.22 | 58.49 |
| iota | Guardian | 1.61 | 5.14 | 7.85 | 14.81 | 22.89 | 64.34 |
| first-light | Expansionist | 1.86 | 6.03 | 10.03 | 12.36 | 18.41 | 37.58 |
| first-light | Opportunist | 1.65 | 4.78 | 6.68 | 12.89 | 20.18 | 43.47 |

In the first-light run, the Expansionist reached III with a blessing, IV by staging the manifest and V with batches that consumed imports. The independent-industry receipt came later. The Opportunist qualified through cooled smelting, a support building and local industry. All four settlements reached 46 total births. Both simulations passed their material audits.

Two bottlenecks changed the implementation. Alloy held for a founding convoy used to suppress fresh production for the circuit fabricator. The planner now excludes protected stock when measuring supply. A lone pioneer could spend its first supplies building a large industrial chain alone. The automated colony now grows to three residents before starting its first construction requests when beds permit.

The machines reached V substantially sooner than the target for a human player. They check the economy frequently, know the recipes, search many legal placements and make their early decisions without hesitation. These observations demonstrate that distinct paths are viable. They leave room to test human pacing, matchup balance, interruptions under sustained attack and larger seed samples.
