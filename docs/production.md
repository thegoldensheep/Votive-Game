# Production and district supply

A processor's inspector shows its current recipe, the next batch preference, input and dock space, and the district that needs its product. Stock lists uses for each material. In the Great Work panel, open **Find** beside a missing good to compare delivery to the actual recipient.

## Processing choices

The following examples assume a basic processor with no upgrades, tide or haste. At 20 ticks per second, ordinary operation consumes four raw units per product in 160 ticks. The dock holds eight finished units. Changing modes during work affects the next batch. All three special modes apply only to their respective local raw inputs.

| Mode | Price and time | Practical effect |
| --- | --- | --- |
| Orange heat recovery | Five shards for one crystal in 120 ticks when hot | An ordinary batch stores one heat charge locally, even with recovery off. A hot batch spends the heat and one extra shard at startup. The other four shards are consumed at completion. It creates no heat. |
| Purple conservation | Three shards for one crystal in 240 ticks | Saves one shard, with a minimum cost of two, for 50% more work. Precision disables the choice once a normal batch takes just two. |
| Lime paired batch | Eight shards for two crystals in 280 ticks | Takes twice the current ore and 1.75 times the work. Needs two free dock slots before starting. |

The inspector applies the mode to the plant's actual fitting. An advanced crystal batch locks the input, output, quantity, required work and mode on its first working tick. A lock on a hot batch records the paid premium. Reloading, changing a preference or installing a fitting cannot charge it again. Tide and haste can still change how quickly work progresses. Production history counts only the completed output.

Iron transmutation retains its finite order size, discovery and specialization requirements. Master Alchemist can substitute ten iron per researched crystal on one active order at a time. An ordinary output policy waits for any conversion order to finish.

New worlds give the nearby advanced deposit a 20% shorter renewal interval, rounded to whole seconds. Surveying identifies it and reveals the rate. The local Ice interval becomes five seconds and local colored shards renew every 24 seconds. Existing saves retain their deposit locations and renewal rules.

## Output targets and delivery

Use **Output target** to select a compatible location and desired quantity. Use **Plan shipments** for transport. The target does not assign a carrier. Set it back to **Unrestricted** by clearing it.

The stop check counts physical units at the recipient, shipments addressed to it and unbooked, spendable output at the plant. A pickup recorded at both ends of a route contributes only once. Goods on their way elsewhere cannot satisfy this target. The current batch can finish. Automatic feeding and new batches pause when stock is covered and resume after a withdrawal. If a destination disappears, becomes incompatible or shrinks below the target, replace it or clear the policy. Previously loaded carriers keep their goods.

If there is no worker and a bed is free, auto-spawn or **Next · One birth** temporarily suspends iron targets until two spendable ingots are available. This also covers a missing destination. The target stays saved and applies again once the birth is funded.

## Reading estimates

- **Compare delivery** ranks the next comparable lot of existing stock, local processing, legal conversions and an eligible import. It includes physical hauling to the recipient after settlement receipt. The estimate assumes one available courier, unchanged movement conditions and no new competing claims. A price, research requirement, missing input or rest interruption can explain why an option has no firm arrival.
- **Compare output after installation** uses the current stock, observed delivery and departure rates, a short and a sustained window, and the next known deadline when available. Before three incoming receipt times, a surveyed seam and an available worker provide a provisional estimate. Unobserved outbound service is excluded. This comparison assumes the fitting is installed at the start and reports its production effect separately from its capital and construction cost.
- **Mastery** compares starting immediately with waiting for the Industrial Hall's current queue and research first. The estimated crossover is the first matching batch completed at least as early under Mastery. The model holds staffing and transport rates steady. It applies the 25% speed benefit to ordinary metal production only.

## Verification

Run `npx vitest run tests/productionPolicy.test.ts tests/production.test.ts tests/fittings.test.ts tests/regions.test.ts tests/ascensionGifts.test.ts`.

| Review IDs | Coverage |
| --- | --- |
| D01, D19, N23 | Recipe timing, one-time heat payment, mode changes, paired dock admission and mid-batch reload |
| D08, D16 | Shared blocking reason, independent tide modifier and per-plant waiting history for the chain inspector |
| D27 | Target accounting, automatic feeding, completion of active work and repair after destination deletion |
| D23, N13, N42 | Fitting comparisons, ore and transport limits, Precision compatibility and Mastery crossover |
| D41 | One favored local seam across 100 seeds, with ordinary starter iron and reachable frontier resources |
| N01, N04, N24 | Legal conversions, verified material uses and district receipt comparisons under changing local supply |
