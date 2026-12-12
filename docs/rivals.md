# How rival settlements grow

Each sovereign starts with a temple, one pilot and empty holds. The planner in `src/rivals.ts` checks stock, beds, labor, power and surveyed deposits every two simulated seconds. Factions start their checks at different, reproducible ticks. They use the same production, transport, construction, research, worship and altar systems as the player.

After the third worker is born, one available civilian walks to the temple to provide mana. If a faction has no workers and its pilot runs dry, it can use the same restricted Rekindle recovery as the player. A surviving soldier can return to civilian life to pray.

Each faction builds wire mills at home and abroad. Pilots survey ore near a visible rift so the colony can place collectors. Once the colony produces cells and reaches Constellation, the local Star Forge can supply its Assembly Hall before the faction exports surplus energy cells.

The four personalities favor different orders. A Builder makes additional smelting capacity. A Guardian prioritizes training and defense. An Expansionist starts with a depot and favors worship, a fully staged manifest and intercity supply. An Opportunist starts military training earlier than a Builder and can staff a company before a hall. Guardians and Opportunists study Ember spells. Builders and Expansionists study Tide. They survey and spend the corresponding crystal for higher ranks. Military decision timing and scouting live in `src/companies.ts`. The aggression setting changes military choices while the work multiplier and new homeland richness apply separately.

Two rivals are present from the beginning. Traveling with the pilot or a dot can bring more homelands into play. Camera movement alone has no effect. Each distant faction starts young at a seeded location in an unexplored chunk ahead of ordinary sight. Discovered factions continue to run the full simulation. The number of active factions and the cost of updating them can grow on very long journeys.

## Reproduce the checks

Run from the project root after installing dependencies.

```sh
npx vitest run tests/steward.test.ts tests/rival-growth.test.ts
node scripts/rival-history.ts iota 32 0
node scripts/rival-history.ts first-light 32 40
```

The arguments are seed, simulated minutes and aggression. Both runs use default 1× productivity and abundance. The human player gives no orders. The script checks the shared age evaluator, counts physical goods against the ledger every simulated minute and at milestones, checks completed building costs and mana limits, and reloads from a serialized snapshot every three simulated minutes. It prints the observed milestones and final proof keys. An absent milestone indicates that the simulation ended before the faction reached it.

To test the controls, run `npm run dev` and then `node tests/steward-browser.mjs` in a second terminal. Set `URL` if Vite uses a port other than 5173. This uses an Age III fixture and checks labor priority, the automatic birth target, a worker pin, foundry cooling, district copying and export in Chromium at 390 × 844 with touch emulation and 1366 × 768 with a mouse.

## Development observations

The columns show simulated minutes elapsed at each milestone. The script measured the colony's first Star Forge and Assembly Hall from completed structures.

| Seed | Faction | II | III | IV | Hub | V | Star Forge | Assembly Hall |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| iota | Guardian | 1.72 | 5.05 | 8.21 | 15.25 | 22.66 | 24.06 | 28.40 |
| iota | Builder | 1.82 | 5.16 | 7.39 | 12.74 | 21.22 | 22.10 | 26.08 |
| first-light | Opportunist | 1.81 | 4.52 | 6.46 | 13.02 | 19.89 | 20.60 | 24.58 |
| first-light | Expansionist | 2.02 | 5.03 | 9.24 | 11.56 | 18.09 | 19.18 | 21.52 |

All four settlements reached Constellation and completed a Star Forge and Assembly Hall. Each used civilian prayer to regenerate mana and learned the first two ranks of its chosen spell path. Both simulations passed the inventory and mana checks through 32 simulated minutes.

Two bottlenecks changed the implementation. Alloy held for a founding convoy used to suppress fresh production for the circuit fabricator. The planner now excludes protected stock when measuring supply. A lone pioneer could spend its first supplies building a large industrial chain alone. The automated colony now grows to three residents before starting its first construction requests when beds permit.

The machines reached V substantially sooner than the target for a human player. They check the economy frequently, know the recipes, search many legal placements and make their early decisions without hesitation. These observations demonstrate that distinct paths are viable. They leave room to test human pacing, matchup balance, interruptions under sustained attack and larger seed samples.
