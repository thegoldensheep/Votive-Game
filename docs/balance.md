> These findings predate revision 14. See the [resource management guide and current measurements](resource-management.md) for the new rules.

# Great Work balance runs

The simulator plays from a new settlement through first victory and checks the resulting save. See [the gameplay review](review.md) for the individual rule checks.

## Reproduce the runs

Use Node 24 and run `npm ci` once. The regular `npm test` suite covers the three established openings and nine short victory fixtures. Each fixture starts with stocked districts after synchronization, commits to one doctrine, saves during a cast, loads it, checks the lockout, and installs eight parts across four cycles. These fixtures measure correctness only.

The full runs use player orders from a new world through the first victory. They advance all 20 simulation ticks per second. No stock, research, staff levels or wins are injected. Use the following commands from the repository root.

```sh
# One civilian campaign on first-light
VOTIVE_BALANCE=1 npx vitest run tests/campaignBalance.test.ts --reporter verbose

# Thirty seeds with one rotating gift and doctrine pair per seed
VOTIVE_BALANCE=30 npx vitest run tests/campaignBalance.test.ts --reporter verbose

# All nine combinations on three seeds with automatic resupply
VOTIVE_BALANCE=3 VOTIVE_MATRIX=1 VOTIVE_NETWORK=1 npx vitest run tests/campaignBalance.test.ts --reporter verbose

# Found all three districts through expeditions
VOTIVE_BALANCE=3 VOTIVE_EXPEDITION=1 npx vitest run tests/campaignBalance.test.ts --reporter verbose

# Merchant settlements, three suppliers and no recalls
VOTIVE_BALANCE=3 VOTIVE_MERCHANT=1 npx vitest run tests/campaignBalance.test.ts --reporter verbose

# Matched research orders, with automatic research disabled during the comparison
VOTIVE_BALANCE=3 VOTIVE_MASTERY=0 npx vitest run tests/campaignBalance.test.ts --reporter verbose
VOTIVE_BALANCE=3 VOTIVE_MASTERY=1 npx vitest run tests/campaignBalance.test.ts --reporter verbose

# Same Scholar opening, automatic resupply, all three doctrines without interventions
VOTIVE_BALANCE=3 VOTIVE_PASSIVE=1 VOTIVE_NETWORK=1 npx vitest run tests/campaignBalance.test.ts --reporter verbose

# Export the three chapters and a victory for the browser checks
mkdir -p /tmp/votive-chapters
VOTIVE_EXPORT=/tmp/votive-chapters \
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

- The industrial opening trains two scientists, completes the blueprint and two contracts, upgrades copper production, studies Mastery and completes the Rite. A late survey uses two workers. The early offering sends four iron with one courier instead.
- The mapper chooses a known target or explores toward the nearest prospective deposit before surveying. It can adjust building footprints to avoid the local seam. The script knows the geography in advance, which gives it an advantage over a new player.
- The civilian route develops Ice, Orange, Purple and Lime with dedicated stores. It restores the Exchange after Orange, the Reliquary after Purple and the Crucible after Lime. The expedition variant commissions a station, trains four soldiers and braces against the Crucible pulses.
- The merchant route qualifies via two long supply lines, trained workers and external deliveries. It disables idle research and signs three suppliers. It waits for affordable offers and stockpiles enough goods to attempt synchronization and four casts. The run checks that no advanced extraction research or processors were needed.
- Each cycle favors the two least represented parts that still fit. The script repeats a shortfall after a miss. Forge stages extra Ice at the strained press, Temple brings God home and Passage accelerates a return. The passive comparison skips these interventions.
- With `VOTIVE_NETWORK=1`, the script uses an early offering, then establishes permanent supply lines for one recipe and two extra Ice per district. The default script uses manual staging and temporary Ice routes.
- Scholar increases class capacity automatically. Active gifts remain unused in the comparisons below. Set `VOTIVE_ACTIVE_GIFT=1` to try a redirected gate exit or two transmuted Orange crystals on an industrial route.

Each JSON line reports simulation minutes to five milestones. Cycle counts include synchronization and retries. The save check verifies the chosen gift, doctrine and first victory tick. The diagnostic counters sample idle workers, delivery credits and lost health once per game second. Samples can miss short events. Research totals cover completed science levels.

## Revision 9 results

All 78 full campaigns below reached victory and reloaded successfully. These include 30 rotating civilian runs, 27 automatic supply runs, nine without interventions, three merchant runs, three expedition runs and six matched Mastery runs. The earlier merchant tuning runs are excluded from this count.

### Civilian campaigns

The 30-seed sweep rotates the nine gift and doctrine pairs. The median and 90th percentile use nearest ranks. Times include active game time only.

| Milestone | Earliest | Median | 90th percentile | Latest |
| --- | ---: | ---: | ---: | ---: |
| First copper | 7.55 | 7.69 | 7.72 | 8.08 |
| Ascension | 25.33 | 27.60 | 27.64 | 27.95 |
| First district | 40.91 | 42.80 | 43.53 | 44.30 |
| Synchronization | 52.78 | 57.71 | 60.45 | 65.33 |
| Victory | 59.64 | 71.76 | 77.18 | 81.46 |

All 30 campaigns reached victory. Twenty-nine took five cycles and one took six. The script acts immediately and knows what to build next. These results leave the proposed 90–120 minute target for first-time players unverified.

### Matched research, merchants and expeditions

Each row uses the same seed and gift with Eternal Forge. The two Mastery columns hold other research orders fixed and disable idle research. Merchant and expedition routes change several other decisions, so their timing gaps cannot isolate the effect of any one mechanic. All four times are minutes to victory.

| Seed and gift | Skip Mastery | Buy Mastery | Expedition | Merchant | Merchant contracts |
| --- | ---: | ---: | ---: | ---: | ---: |
| first-light · Scholar | 71.21 | 75.79 | 69.47 | 71.77 | 25 |
| candle · Gates | 74.26 | 77.31 | 76.78 | 87.68 | 25 |
| votive · Alchemy | 72.85 | 78.95 | 70.10 | 83.74 | 25 |

Mastery costs 729 research points. Skipping it saved 3.05–6.10 minutes on these routes. The sustained production check in `tests/trade.test.ts` supplies two basic plants continuously for 200 iron and 200 copper. Production falls from 1,600 to 1,280 seconds. Adding 243 seconds to research Mastery at three points per second still saves 77 seconds. This benefit depends on keeping the plants supplied.

All three merchants reached Age II without an Industrial Hall. They paid 28 iron and 24 copper across the three commitments, in addition to the traded goods. The contract count starts after the two opening trades. They used zero recalls and zero doctrine interventions. After protecting all three relay payments, a three-Lime reward produced wins in 84.57, 104.81 and 134.82 minutes. Paying four Lime per completed relay covers one Living Conduit. The same trading strategy then won in 71.77, 87.68 and 83.74 minutes, with 25 contracts after the opening on each map. Previously accepted jobs retain their original reward.

### Automatic resupply

All nine gift and doctrine pairs use the same provisioning policy on each map. Times are game minutes to victory. Gates and Alchemy match because the script does not use their active abilities.

| Seed and gift | Eternal Forge | Living Temple | Great Passage |
| --- | ---: | ---: | ---: |
| first-light · Scholar | 71.92 | 71.76 | 72.06 |
| first-light · Gates | 72.93 | 72.81 | 73.07 |
| first-light · Alchemy | 72.93 | 72.81 | 73.07 |
| candle · Scholar | 60.93 | 61.35 | 61.27 |
| candle · Gates | 60.55 | 61.10 | 60.91 |
| candle · Alchemy | 60.55 | 61.10 | 60.91 |
| votive · Scholar | 69.11 | 68.24 | 69.54 |
| votive · Gates | 64.57 | 63.72 | 64.94 |
| votive · Alchemy | 64.57 | 63.72 | 64.94 |

With Scholar held constant and no intervention orders, the same routes produced the following times.

| Seed | Eternal Forge | Living Temple | Great Passage |
| --- | ---: | ---: | ---: |
| first-light | 71.96 | 71.89 | 72.05 |
| candle | 60.83 | 60.76 | 61.27 |
| votive | 69.11 | 69.39 | 69.52 |

A prepared town can still win without intervening. The controlled cycle in `tests/greatWorkReview.test.ts` varies the conditions separately. Forge rewards holding two Ice beyond the recipe. Passage rewards a courier with at least 120 seconds of energy at departure. Temple rewards keeping 30 mana available for assembly. Total victory time also includes resupply and travel between cycles.

### Frontier and storage

Run `TIMINGS=1 npx vitest run tests/frontier.test.ts --reporter verbose` to compare controlled fixtures. A well-equipped worker delivered 773 ore from a fresh distant seam and 539 locally over ten two-minute cycles. With four outbound lines and 480 capacity, one tier III Storehouse dispatched 144 units in a minute versus 108 from three basic stores. The timing test also accounts for the 2,430 research points required to unlock the tiers. Small stores remain the cheaper way to add capacity.

## Earlier releases

The measurements below predate revision 9. The current commands play the revised rules and generate new chapters.

### Scientist University in Age I

Run `TIMINGS=1 npx vitest run tests/universityBalance.test.ts --reporter verbose` to compare three routes on each opening seed. Each route pauses idle research after University charter and waits for both Level II scientists to return. The control starts Industrial Science Hall immediately. The other routes research one elective, start Industrial Science Hall and send each scientist to class in turn. All routes upgrade the hall, research Processing speed and Mastery of Metallurgy, upgrade the Copper Processor and ascend.

These are elapsed game seconds from a new world to Ascension, including research and training. The script checks progress every quarter second.

| Seed | Levels only | Peer Review | Seconds saved | Lab Notes | Extra seconds |
| --- | ---: | ---: | ---: | ---: | ---: |
| first-light | 1662.75 | 1505.75 | 157 | 1688.25 | 25.5 |
| candle | 1661.75 | 1506.75 | 155 | 1685 | 23.25 |
| votive | 1660.75 | 1503 | 157.75 | 1682.5 | 21.75 |

Peer Review cost 81 research points and took 38.75 seconds to unlock. Lab Notes cost 108 points and took 51.5 seconds. Both routes spent 15 seconds in class and about 14.5 seconds traveling across the two students. Their partner could keep working during each trip.

Peer Review saved over two and a half minutes on each map. Lab Notes took longer to reach Ascension, but both graduates carried 30 points into Age II for their next study. This short route measures two researchers focusing on one project at a time. Split teams and solo researchers have different incentives.

### Opening with the upgraded starter blueprint

The first Iron Processor includes Processing speed I and Extraction efficiency I. It makes an ingot from three ore every six seconds. Additional processors still start at four ore and eight seconds.

All three runs on `first-light` with Divine Scholar and Eternal Forge finished in five cycles, used three interventions and reloaded the victory save. Times are simulation minutes. The previous chapter saves came from the automatic resupply run.

| Orders | First copper | Ascension | First district | Synchronization | Victory |
| --- | ---: | ---: | ---: | ---: | ---: |
| Civilian, late survey and manual staging | 7.68 | 29.08 | 44.97 | 64.30 | 76.73 |
| Civilian, early offering, two contracts and permanent routes | 8.46 | 27.59 | 43.45 | 63.19 | 73.23 |
| Expedition, late survey and manual staging | 7.68 | 29.08 | 52.74 | 66.42 | 81.45 |

The expedition researches military construction before Ice and opens its first district 7.77 minutes later than the matching civilian route. The two civilian runs differ in both their opening and resupply, so the timing difference cannot be attributed solely to routing. One seed leaves the 90–120 minute player pacing target unverified.

### Preliminary measurements before the starter upgrades, Crucible guardian and midpoint crosswinds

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

### Persistence checks

The campaign fixtures reload in mid-cycle with all nine combinations of gift and doctrine. Other tests cover interrupted shipments, cargo after a recall, frozen components, one remaining socket, a protected return and restoring a checkpoint in a new slot.

For a separate migration check, the original opening script from `ff43667` produced two revision 5 worlds. After conversion to revision 6, both worlds had identical entities, gift, research levels, research progress and tick. Each advanced another 1,200 ticks, then saved and loaded with its Black Tide still sheltered. The Ascension file contained 38 entities at tick 30,320 and the Awakening file contained 77 at tick 66,345.
