# Votive · Resource management

This release implements the five phases in the supplied review against the audited source at `2016c6737c5b062d078184a8376510b001707bfd`. Saves retain the version 4 envelope and advance to rules revision 14. [The searchable register](coverage.html) and its [machine-readable version](resource-management.json) contain the original ID, page, score, recommendation and acceptance check, plus related code, tests and a browser workflow for each entry. Scores describe the original game. A workflow identifies where to exercise a feature and may cover several checks. Automated evidence cannot determine whether people understood the choice.

[Verification record](verification.md) · [Campaign comparison](campaign-results.md) · [Individual branches](casting.csv)

## Try the decisions

1. **Mark a Science Hall before the first ingot.** Choose **Birth first** or **Project first**. The first and replacement workers have priority. Inspect the Hall to see who will receive the next uncommitted iron. Change Next before pickup. Compare the two [measured openings](opening.md).
2. **Pause and commit twice.** Queue two purchases against the same stock, then an independent route edit. Move the first purchase down. The conflict should follow the order. Resume to apply valid actions. An explicit override can release a priority. A change to the reviewed post, seat, duties or route requires another review.
3. **Trace a missing material.** In **The Great Work**, expand **Shortages & timing**. Locate a recipient, inspect the goods already there, assigned loads and couriers carrying them. A ward is an alternate spending scenario. Releasing protected Ice or copper pays the full bill in one action. The headline retains the 90-second warning and can warn earlier for a long patrol.
4. **Try a refill band.** Supply a district up to eight units, with refill at four. Spend one unit, then three more. Compare partial trips with a refill point of seven. Use minimum space for an essential input at a mixed hub. The Logistics Hall unlocks a secondary destination with its own ceiling. A group's preview lists the policies it would change. Copied routes have distinct identities. Unselected routes stay independent.
5. **Protect a shift.** Inspect a house, compare the twelve local service slots of a Retreat or Waystation and reserve the next one for a named resident. Observe who loses service and the projected sleep cost. A sleeping worker keeps the scheduled wake time. Population exposes unmet needs. Covered births and skipping a blocked research project are opt-in.
6. **Change the source.** Compare existing supplies, local production, transmutation and a supplier return beside a district shortage. [Production choices](production.md) explains heat, ore conservation, paired output and stop targets. Watch a carrier return with a supplier reward. Reserve incompatible storage, then release it to let the carrier finish. A fulfilled Vow can bank one favor. An accepted quote retains its terms through a board rotation.
7. **Compare two endings.** Open Saved Worlds → Try a chapter → Convergence. Save a checkpoint before choosing a doctrine. Choose an ordinary pair. Retry the same checkpoint, stage all three bills, add one extra local crystal per district, then choose three different operators. Review the last return, chamber time, doctrine intervention and socket positions. The additional delivery time can outweigh the saved cycle.
8. **Recover and replay.** A missed triple leaves paid unfinished pieces cold. Installed parts remain solid. Reheat a cold piece for one Ice and 15 seconds of pressing. One optional protected Ice courier costs a 30-second casting pause and can pass the Guardian. Compare the last eight reports and fork the checkpoint. Two saves with the same seed and rules can be compared in the archive. A same-seed replay begins with a new world.

## How the simulation measures a decision

| Phase | IDs | Main checks |
| --- | ---: | --- |
| Cost visibility | 13 | Separate payments, deliveries, consumption and completed output. Attribute each shipment to one recipient. |
| Next allocation | 17 | Allocate after Keep and pledges. Protect loaded cargo. Validate paused and live actions with the same command. |
| Supply and service | 27 | Preserve reservations through suspension, cancellation, interruption and loading. Respect capacity, rest, local service and work commitments. |
| Production and trade | 24 | Lock a paid batch. Compare delivery times and test physical returns, rotation, Vows and repeat exchanges. |
| Convergence and replay | 19 | Validate three prepaid presses and legal sockets. Preserve partial success, recovery, chapter forks and same-seed comparisons. |

The simulation runs at 20 ticks per second. An observation is one complete second, with zero represented implicitly. The most recent 300 samples, up to 4,096 movements and 4,096 wait records, 256 policy markers and 256 one-off transactions are retained. A marker between seconds excludes its mixed second from the comparison. Edits made at the same tick share a label. The last-tick assembly drain clears on load. Each graph also has a text summary.

A positive spendable balance need not be close enough to a particular actor. Arrival estimates assume current staffing, stock, gate availability and travel conditions. The urgency list treats delivered district or construction stock locally, gives accepted jobs and Next their own claims and spends the remaining accessible settlement balance in deadline order. It does not earmark more inventory. The additional ward estimate shows the competing use. A measured delivery cadence needs at least three distinct receipt times. Unsupported estimates are marked provisional or unknown.

## Rules and migration

| Revision | On loading the prior revision |
| --- | --- |
| 10 | Start observations empty. Keep historical timestamps unknown. |
| 11 | Initialize Next, prayer tracking and advance debt as absent. Derive protected quantities after load. |
| 12 | Existing routes use Supply minus one as their default refill point. Existing trips retain their identities. Coverage reservations and optional research policies begin unset. |
| 13 | Keep existing geography. Preserve accepted contract terms and legacy settlement rewards. New supplier orders use physical return trips. |
| 14 | Retain ordinary casts and incomplete work. New triples require a validated proposal. Rebuild transient claims after validation. |

A Temple advance costs four uncommitted iron, yields eight mana and diverts half of future prayer until four mana is repaid. Prayer income changes in multiples of 0.5 mana per second, so an eightieth of a mana is the smallest half-payment per tick. Transfers, births, spells, advances and Ice replenishment have separate entries. The Living Temple example spends 0.05 on each of 90 ticks, beginning at tick 1,379. The HUD shows one mana per second during the drain and the test ends at 85.5 mana.

A prepared Grand Cast uses the ordinary bill plus one local crystal at each site. Normal primary assembly takes 600 ticks, a Grand Cast takes 400. The 2,400-tick cycle deadline is unchanged. The flexible sockets allow at most two installations above the required two per district. The 90 legal installed distributions include 38 that accept a triple, 25 further states permitting pairs, 21 single-only states and six winning states.

The page 57 calculation uses the retained revision 9 checkpoint and checks all 120 assignments of six available operators to three distinct presses. The following are estimates for the best assignment in each case. A separate test runs each provisioned triple to actual installation.

| Doctrine | 30s primary assembly | 20s primary assembly |
| --- | ---: | ---: |
| Eternal Forge | 133.95s | 103.95s |
| Living Temple | 118.95s | 94.05s |
| Great Passage | 132.85s | 102.85s |

## Observation cost

The fixed revision 9 Convergence save produced identical gameplay state after 2,400 ticks with observations on and off. In ten paired runs after four warm-up pairs, median simulation thread CPU time for those two game minutes was 641.2 ms with recording and 609.1 ms without it. The median serialized difference was 68,558 bytes. This one-machine sample excludes display rendering and storage writes. The [raw observations](history-profile.json) show the variation between trials. A shorter, cold one-minute experiment was noisier and showed a larger difference.

## Reproduce the evidence

Use Node 24 and run from the repository root. The regular suite skips the opt-in long campaigns. An optional path to a prior release's scenario directory adds a second migration pass.

```sh
npm ci
npm test
VOTIVE_PROFILE=1 npx vitest run tests/historyParity.test.ts --reporter verbose
VOTIVE_LEGACY=/path/to/previous/scenarios npx vitest run tests/chapterMigration.test.ts
VOTIVE_NEXT=1 npx vitest run tests/nextOpening.test.ts --reporter verbose
VOTIVE_MERCHANT=1 VOTIVE_DELAY_IMPORT=1 VOTIVE_BALANCE=1 VOTIVE_SEED=votive npx vitest run tests/campaignBalance.test.ts
npm run standalone
npm run balance:resources
```

The [audited controls](audited-campaigns.json) record 18 pre-change campaign results. Run the balance script on the new source to write nine raw logs plus a JSON summary and flat CSV in `dist/experiments`. Each seed, gift and economic path gets one synchronized save. Twelve independent branches vary doctrine, intervention policy and casting policy. Each branch must reach eight installations and round-trip its victory save. The ordinary parent campaign must finish independently. All branch time includes resupply, walking, restaging and retries. The automated scripts choose among legal orders and can miss opportunities that a player sees.

```sh
export CHROMIUM=/usr/bin/chromium
export STANDALONE=dist/Votive.html
export VICTORY="$PWD/scenarios/Votive-Victory.json"
node tests/economyBrowser.mjs
node tests/nextBrowser.mjs
node tests/networkBrowser.mjs
node tests/workBrowser.mjs
node tests/grandCastBrowser.mjs
```

To regenerate the playable chapter snapshots, create a directory and set `VOTIVE_EXPORT` to it. Run the first-light Scholar network campaign with `VOTIVE_NETWORK=1 VOTIVE_BALANCE=1 npx vitest run tests/campaignBalance.test.ts`. The first three chapters are embedded in the offline game. The completed world is available separately as `scenarios/Votive-Victory.json` through Import world.

## Human playtest still required

Recruit twelve participants and alternate which opening goal and which ending they see first. Use the same seed within each pair. Ask for predictions before the first pickup and before paying for a cast. Repeat with a late crystal, then let each participant retry. Record the chosen action, recipient, displaced task, supply delay, last press or chamber, installed sockets and recovery time. Use [the blank recording sheet](playtest.csv).

Treat 80% correct recipient predictions, 75% correct explanations of the displaced task and 75% correct predictions of the last stage as proposed evaluation thresholds. Record reasons for choosing a pair. If players cannot see the delayed input, improve the forecast before changing prices. If they always prefer a triple despite understanding its cost, test a larger surcharge. These are proposed human checks. Automated simulation does not supply these results.
