# Campaign comparisons · revision 14

All 27 parent campaigns and all 324 branches reached a legal victory and reloaded. Each strategy comparison begins at the same saved tick with the same workers, supplies, tide, gift and doctrine choice. The runner times all preparations after the fork. See [the 324 individual branches](casting.csv), [paired results and campaign controls](resource-results.json) and [the reproduction instructions](resource-management.md).

## Does staging an extra crystal at every district save time?

Positive values mean a faster finish with the Grand Cast policy. Each result is the median of differences within a pair. The first three groups split the runs by supply path. The next three show the same runs split by doctrine.

| Group | Matched pairs | Grand faster | Pairs faster | Tied | Median seconds saved |
| --- | ---: | ---: | ---: | ---: | ---: |
| Local production | 54 | 34 | 20 | 0 | +62.30 |
| Expeditions | 54 | 53 | 1 | 0 | +156.45 |
| Imports | 54 | 36 | 18 | 0 | +39.35 |
| Eternal Forge | 54 | 43 | 11 | 0 | +90.35 |
| Living Temple | 54 | 39 | 15 | 0 | +88.05 |
| Great Passage | 54 | 41 | 13 | 0 | +83.42 |
| All branches | 162 | 123 | 39 | 0 | +87.53 |

## What did each approach spend?

Each row represents 54 winning branches. Each numeric column is a median except the missed-parts column, which sums all unfinished parts. Victory time starts with the settlement. Finish time starts at the synchronized fork. Cycles, operator time through return, Ice and crystals include synchronization. Crystals and Ice count casting expenditures, including intervention Ice.

| Path | Policy | Victory min | Finish s | Cycles | Missed parts | Crew s | Ice | Crystals |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Local | Pairs | 65.18 | 424.45 | 5.0 | 5 | 498.2 | 20.0 | 38.0 |
| Local | Grand first | 63.52 | 396.3 | 4.0 | 4 | 484.5 | 20.0 | 44.0 |
| Expedition | Pairs | 72.78 | 661.7 | 5.0 | 12 | 522.38 | 20.0 | 38.0 |
| Expedition | Grand first | 69.6 | 495.05 | 4.0 | 5 | 510.4 | 20.0 | 44.0 |
| Merchant | Pairs | 80.31 | 574.42 | 5.0 | 0 | 511.93 | 20.0 | 38.0 |
| Merchant | Grand first | 77.27 | 568.08 | 4.0 | 0 | 492.7 | 20.0 | 44.0 |

## Did spending the doctrine intervention help?

Compare intervention preparation and use against passive play on the same seed, path, gift and casting policy. Each doctrine has 54 comparisons. Positive values mean a faster finish under the active policy.

| Doctrine | Active faster | Passive faster | Tied | Median seconds saved |
| --- | ---: | ---: | ---: | ---: |
| Forge | 13 | 41 | 0 | -11.53 |
| Temple | 41 | 13 | 0 | +42.25 |
| Passage | 26 | 21 | 7 | +0.00 |

## How to interpret the comparisons

- The named seeds were first-light, candle and votive. For each one, the script tried each gift and local production, expedition founding and merchant supply. The script selects the gift but does not force extra gate or transmutation orders. The merchant script opens all three suppliers and finishes without researching advanced extraction.
- For each of the 27 synchronized states, the runner reloaded 12 copies. Each branch chose one of the three doctrines, an active or passive intervention policy and pairs or Grand Casts when feasible. It checked the original save again after the branches. The ordinary parent campaign continued independently.
- An active branch uses a fixed intervention rule. A Grand Cast branch can stage extra stock, order imports or increase a supply target. It can miss a press, use pairs, retry a cold piece or finish with a single. Regular pair branches can also retry.
- With local supply, the Scholar gift and passive Eternal Forge, the matched branches on candle took 391.7 seconds with pairs and 298.5 seconds with Grand Casts. On first-light the same strategies took 622.9 and 813.15 seconds respectively. One fewer cycle did not always cover the time spent gathering supplies.
- These are deterministic strategy tests on three maps, with several decisions reused between campaigns. They do not estimate player preferences or win rates. The [earlier 18 campaigns](audited-campaigns.json) reproduce the original review and serve as a historical reference.
