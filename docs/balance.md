# Great Work balance runs

Use the simulator to answer two different questions. Can each combination finish a campaign? Where does this particular strategy spend its time?

## Reproduce the runs

Use Node 24 and run `npm ci` once. The regular `npm test` suite covers the three established openings and nine short victory fixtures. Each fixture starts with stocked districts after synchronization, commits to one doctrine, saves during a cast, loads it, checks the lockout, and installs eight parts across four cycles. These fixtures measure correctness only.

The full runs use player orders from a new world through the first victory. They advance all 20 simulation ticks per second. No stock, research, staff levels or wins are injected. Use the following commands from the repository root.

```sh
# One civilian campaign on first-light
VOTIVE_BALANCE=1 npx vitest run tests/campaignBalance.test.ts --reporter verbose

# Thirty seeds with one rotating gift and doctrine pair per seed
VOTIVE_BALANCE=30 npx vitest run tests/campaignBalance.test.ts --reporter verbose

# All nine combinations on the same seed
VOTIVE_BALANCE=1 VOTIVE_MATRIX=1 npx vitest run tests/campaignBalance.test.ts --reporter verbose

# Found all three districts through expeditions
VOTIVE_BALANCE=1 VOTIVE_EXPEDITION=1 npx vitest run tests/campaignBalance.test.ts --reporter verbose

# Match the civilian opening with early external orders and permanent supply routes
VOTIVE_BALANCE=1 VOTIVE_NETWORK=1 npx vitest run tests/campaignBalance.test.ts --reporter verbose
```

The fixed seed list starts with `first-light`, `candle`, `votive`, then `votive-3` through `votive-29`. To replay a case, set `VOTIVE_SEED`, enable the matrix for one seed and filter by the gift and doctrine, for example `-t 'scholar · passage'`. Combining the 30 seeds and the full matrix schedules 270 runs and can take a long time.

## Export playable checkpoints

Run the civilian route once with `VOTIVE_EXPORT` set to an existing directory. For example, `VOTIVE_EXPORT=/tmp VOTIVE_BALANCE=1 npx vitest run tests/campaignBalance.test.ts` writes four snapshots. Import a JSON file in Saved Worlds. To reproduce the three positions in **Try a chapter**, also set `VOTIVE_NETWORK=1`.

| File | Situation |
| --- | --- |
| `Votive-Ascension.json` | Choose any of the three gifts. |
| `Votive-Districts.json` | All three districts are open. Prepare two components for synchronization. |
| `Votive-Convergence.json` | Synchronization succeeded. Choose a doctrine. |
| `Votive-Victory.json` | The settlement finished the Great Work with Divine Scholar and Eternal Forge. |

## How the script plays

- The opening trains two scientists, upgrades copper production, studies Mastery and completes the Rite. The settlement then adds another house and sends two workers to recover the blueprint.
- The civilian plan develops Ice, Orange, Purple and Lime with dedicated stores. It connects the Exchange after Orange, the Reliquary after Purple and the Crucible after Lime. The expedition variant first commissions a station and converts four workers, then uses its unit for all three districts, including the guardian.
- Each cycle supplies the two least represented parts, one district at a time. The script tries again after a miss. Forge uses a temporary Ice route to the strained press, Temple brings God home and Passage accelerates a return. Every run checks the saved gift, doctrine and first victory time.
- The baseline holds orders constant across gifts. Scholar changes class capacity automatically. The script leaves the two active gifts unused for this comparison. Add `VOTIVE_ACTIVE_GIFT=1` to run a variant using two gates with a redirected exit or two transmuted Orange crystals.
- With `VOTIVE_NETWORK=1`, the script sends four iron before the second processor, completes Founding charter and Copper tools after first copper, and keeps the same research path. Once all districts open, permanent routes from stores and processors maintain one recipe and two extra Ice per district. Automatic carriers replace manual staging and temporary Ice routes. This setting is independent of the expedition switch.

## Reading the results

Each JSON line reports elapsed simulation minutes at first copper, Ascension, first district, synchronization and victory. Cycle counts include synchronization and retries. Interventions count issued doctrine orders. The summary uses nearest-rank percentiles for successful runs. Investigate any failed run alongside the summary.

This script acts promptly and always knows its next objective. Its times measure a practiced route through the economy. Compare human runs separately, recording pauses, the first mistake players could explain and the last moment they felt able to recover. Avoid inferring gift strength from the rotating seed sweep. Compare the same map, doctrine and player decisions before tuning a branch.

## Scientist University in Age I

Run `TIMINGS=1 npx vitest run tests/universityBalance.test.ts --reporter verbose` to compare three routes on each opening seed. Each route pauses idle research after University charter and waits for both Level II scientists to return. The control starts Industrial Science Hall immediately. The other routes research one elective, start Industrial Science Hall and send each scientist to class in turn. All routes upgrade the hall, research Processing speed and Mastery of Metallurgy, upgrade the Copper Processor and ascend.

These are elapsed game seconds from a new world to Ascension, including research and training. The script checks progress every quarter second.

| Seed | Levels only | Peer Review | Seconds saved | Lab Notes | Extra seconds |
| --- | ---: | ---: | ---: | ---: | ---: |
| first-light | 1662.75 | 1505.75 | 157 | 1688.25 | 25.5 |
| candle | 1661.75 | 1506.75 | 155 | 1685 | 23.25 |
| votive | 1660.75 | 1503 | 157.75 | 1682.5 | 21.75 |

Peer Review cost 81 research points and took 38.75 seconds to unlock. Lab Notes cost 108 points and took 51.5 seconds. Both routes spent 15 seconds in class and about 14.5 seconds traveling across the two students. Their partner could keep working during each trip.

Peer Review saved over two and a half minutes on each map. Lab Notes took longer to reach Ascension, but both graduates carried 30 points into Age II for their next study. This short route measures two researchers focusing on one project at a time. Split teams and solo researchers have different incentives.

## Opening with the upgraded starter blueprint

The first Iron Processor includes Processing speed I and Extraction efficiency I. It makes an ingot from three ore every six seconds. Additional processors still start at four ore and eight seconds.

All three runs on `first-light` with Divine Scholar and Eternal Forge finished in five cycles, used three interventions and reloaded the victory save. Times are simulation minutes. The three playable chapter saves come from the automatic resupply run.

| Orders | First copper | Ascension | First district | Synchronization | Victory |
| --- | ---: | ---: | ---: | ---: | ---: |
| Civilian, late survey and manual staging | 7.68 | 29.08 | 44.97 | 64.30 | 76.73 |
| Civilian, early offering, two contracts and permanent routes | 8.46 | 27.59 | 43.45 | 63.19 | 73.23 |
| Expedition, late survey and manual staging | 7.68 | 29.08 | 52.74 | 66.42 | 81.45 |

The expedition researches military construction before Ice and opens its first district 7.77 minutes later than the matching civilian route. The two civilian runs differ in both their opening and resupply, so the timing difference cannot be attributed solely to routing. One seed leaves the 90–120 minute player pacing target unverified.

## Preliminary measurements before the starter upgrades, Crucible guardian and midpoint crosswinds

All nine civilian combinations finished on `first-light` with the same opening. Values below are minutes of simulation to victory. Each cell represents one deterministic run.

| Gift | Eternal Forge | Living Temple | Great Passage |
| --- | ---: | ---: | ---: |
| Divine Scholar | 74.32 | 72.96 | 73.84 |
| Keeper of Gates | 75.78 | 76.44 | 75.55 |
| Master Alchemist | 75.78 | 76.44 | 75.55 |

Two Living Temple runs needed a sixth cycle. The remaining combinations finished in five, including synchronization. With the active gift variant and Eternal Forge, Gates finished at 74.46 and Alchemist at 74.94. On this map, using the gifts closed most of the time gap with Scholar.

All 30 rotating civilian runs reached victory and passed the save check. Twenty-seven finished in five cycles and three needed a sixth. The median first victory arrived earlier than the proposed 90–120 minute target. Test whether people need the extra time to plan, experiment and recover before changing production rates.

| Milestone | Earliest | Median | 90th percentile | Latest |
| --- | ---: | ---: | ---: | ---: |
| First copper | 8.35 | 8.39 | 8.47 | 8.49 |
| Ascension | 27.33 | 27.46 | 30.09 | 30.18 |
| First district | 41.52 | 45.29 | 46.67 | 48.78 |
| Synchronization | 61.71 | 63.48 | 66.30 | 67.78 |
| First victory | 72.62 | 76.25 | 79.44 | 80.93 |

## Persistence checks

The campaign fixtures reload in mid-cycle with all nine combinations of gift and doctrine. Other tests cover interrupted shipments, cargo after a recall, frozen components, one remaining socket, a protected return and restoring a checkpoint in a new slot.

For a separate migration check, the original opening script from `ff43667` produced two revision 5 worlds. After conversion to revision 6, both worlds had identical entities, gift, research levels, research progress and tick. Each advanced another 1,200 ticks, then saved and loaded with its Black Tide still sheltered. The Ascension file contained 38 entities at tick 30,320 and the Awakening file contained 77 at tick 66,345.
