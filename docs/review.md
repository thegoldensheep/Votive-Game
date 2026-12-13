> These findings predate revision 14. See the [resource management guide and current measurements](resource-management.md) for the new rules.

# The Great Work gameplay review

These numbers follow the 30 passes in the review of [0649afc](https://github.com/thegoldensheep/Votive-Game/commit/0649afc8efdaf4ce8d96a771e6d3b6ef661c607d). Use the [player guide](../README.md) for costs and controls and the [campaign runs](balance.md) for comparisons across seeds. Test names below refer to files under [tests](../tests), with the suffix `.test.ts` omitted.

## Opening and economy

| Pass | Rule and regression check | Tests |
| --- | --- | --- |
| 01 | Ten paused accepts and recalls keep both quotes, their clocks, the crew and the stock. Fulfillment and scheduled rotation advance the market. | trade, tradeBrowser.mjs |
| 02 | Ice is the first import. Three paid supplier agreements unlock the crystals. A full merchant run reaches victory without advanced plants or recalls. | trade, campaignBalance |
| 03 | Two distant supply lines replace the Mastery trial. Each three-trial combination reaches Age II, including a settlement with no Industrial Hall. | trialRoutes, opening, trade |
| 04 | Mastery speeds ordinary smelting by 25%. Idle researchers leave it optional after three trials. Compare a sustained metal run and paired campaigns. | trade, campaignBalance |
| 05 | Without an intervention, spare Ice accelerates pressing, a rested operator speeds the return or a mana buffer speeds assembly. | greatWorkReview, campaignBalance |
| 06 | A hundred maps check the single local advanced resource and discoverable alternatives. A failed dispatch leaves the player free to change district sites. | regions, frontier |
| 07 | Surveyed seams show travel and renewal. Compare ten cycles of output for fresh and depleted seams with the same worker. | frontier |
| 08 | Coverage matters after the first six residents. Check the twelve-person service limit, uninterrupted sleep and productive time at equal housing cost. | frontier |
| 09 | Help follows the unaffordable action and expected prayer income. Test 0.9, 1.1, 1.5 and 7.9 mana and permanent dismissal. | faithPrompt |
| 10 | Analysts shorten service. Enumerate short sequences of reciprocal trades with and without one and check the resulting metal balances. | trade |

## Logistics and the Great Work

| Pass | Rule and regression check | Tests |
| --- | --- | --- |
| 11 | Check assignments, routes and overflow as one graph per good. Reject loops and award delivery experience for useful work. Recover loaded cargo in older worlds. | logisticsReview |
| 12 | Queued projects protect partial crystal fees from automatic research and refills. Deliver the sixth crystal and check that the intended project starts. | logisticsReview, outpost |
| 13 | A lone worshipper can train to unlock waiting work at 25 mana. Check safe enrollment, return and automatic project start. | schools |
| 14 | Measure 55 and 88 units per second and compare estimates with travel through gates, expiring bonuses and crosswinds. | greatWorkReview |
| 15 | Compare an available local Engineer with a rested distant operator. Override recommendations and reject stale crews before spending. | greatWorkReview, workBrowser.mjs |
| 16 | Check usable sockets before charting. Discard or clear an obsolete chart, reload and chart a useful return. | greatWorkReview |
| 17 | A failed synchronization keeps both paid test pieces eligible for reheating, including one that finished just before the deadline. | greatWorkReview |
| 18 | Reject Passage on an arrived component and keep the intervention available for the other trip. | greatWorkReview |
| 19 | Compare a full forecast ward with one 15-second late suppression for each hazard, including across reload. | greatWorkReview |
| 20 | Patrols need time to arrive and serve. A resolved or expired forecast returns its crew and cannot protect a later tide. | greatWorkReview |

## Specialists, combat and expansion

| Pass | Rule and regression check | Tests |
| --- | --- | --- |
| 21 | Refill crystals for usable spells. Check mixed casters, explicit preload and return, personal pouches, queue fees and Keep floors. | outpost, supportBrowser.mjs |
| 22 | Compare recruits with trained soldiers and a braced squad. Check the warning, the pulse and the second of attacks spent bracing. | combatGrowth, guardianBrowser.mjs |
| 23 | Track new damage thresholds on the guardian. Repeat the same retreat twice, reload and cap credit at one victory. | combatGrowth |
| 24 | Simulate the selected roster on a copy. Compare outcomes in all three formations, including healing and exhaustion. | expeditions |
| 25 | Extra tiers add simultaneous outbound loads. Compare a tier III store and three basic stores at equal capacity with and without research overhead. | frontier |
| 26 | Both conversion orders retain personal rest ranks. Faith Schools offer core courses and Temple teachings benefit the whole group. | faithCourses, careers, energySaves |
| 27 | Recompute pledges on transfer. Compare the First Offering, demolition and birth before and after a reload. Also protect all unpaid relay lots. | logisticsReview, trade |
| 28 | Use the same active prayer roster for income, Intercession, spell payment and consecration while the original priest rests or studies. | faithProgression |
| 29 | Send an Engineer to a staffed, supplied project. Check automatic reassignment, persistent pins and no work charge while idle. | careers, supportBrowser.mjs |
| 30 | Allow one local depot or Waystation per secured beacon. Compare a 1,200-unit return with and without upkeep and test interruption and duplicate claims. | frontier, frontierBrowser.mjs |

## Save compatibility

Revision 9 preserves the map, inventory, current orders, earned benefits and access already gained. Old Mastery credit still counts in Age I. An existing restored district retains the old import selection. An active Crucible encounter keeps its original timing. Migration repairs unusable charts, expired patrols and circular hauling plans without discarding carried goods. New orders use the revised rules.

To exercise unmodified saves from the reviewed release alongside the shipped chapters, run the following from the repository root.

```sh
old=$(mktemp -d)
git archive 0649afc scenarios | tar -x -C "$old"
VOTIVE_LEGACY="$old/scenarios" npx vitest run tests/chapterMigration.test.ts
```

The test compares the original tick, entities, routes, jobs and installed components. It resumes each chapter for a minute of game time and checks a second save and load.
