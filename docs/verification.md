# Revision 14 verification

## Automated checks

The release build passed TypeScript, the Vite production build and standalone asset inlining. Vite emits a size advisory because the JavaScript entry exceeds 500 kB before compression. The offline build embeds the application, local fonts, artwork and three chapters. The fourth save, Victory, can be imported separately.

The standard run with the three prior chapters supplied through `VOTIVE_LEGACY` passed 674 tests. Two opt-in tests were skipped in that run and passed separately. The long campaign suite also runs separately. The [coverage register](coverage.html) identifies the source rule and the relevant checks by ID. The manifest test verifies references and phase counts. It does not replace the gameplay tests.

| Check | Evidence |
| --- | --- |
| Original control | The 575 pre-change tests passed. The 18 historical Scholar campaigns reproduce the reference timings. See [audited results](audited-campaigns.json). |
| 30 matched opening seeds | Both iron priorities preserve the first worker and replacement. See [exact medians](opening.md). |
| Payment audit | Living Temple displays the first 0.05 payment at tick 1,379. Ninety paid ticks take charge from 90 to 85.5. Prayer repayment includes its final partial installment. |
| Observer neutrality | With and without recording, the same revision 9 checkpoint produces identical gameplay after 2,400 ticks. [Performance trials](history-profile.json) include both the cold and warm readings. |
| Migration | Previous Ascension, Districts and Convergence saves load, preserve active jobs and entities, advance 1,200 ticks and round-trip. Unsupported older format versions remain exportable. |
| Endgame feasibility | The tests cover all 90 legal distributions and 120 operator permutations for each reference doctrine. They also perform real casts, reload partial successes and test cold-piece recovery. |
| Supply and contracts | Tests cover reservation priority, interrupted and suspended trips, rejected stale copies, refill behavior, imports with multiple trips, full stores, reserved space, price cycles and legacy terms. |

## Campaign checks

All 324 policy branches and their 27 parents won. The [campaign report](campaign-results.md) lists the groups, resource costs and paired comparisons. In the additional delayed-import run on votive, a merchant with Scholar held all mixed storage for iron for 30 seconds after service. The courier retained the earned shipment. After release, the campaign won in 66.23 game minutes, with all three suppliers, 24 contract orders in the merchant phase and no advanced extraction research.

## Browser checks

Chromium flows exercised the opening, paused order conflicts and reorder, reservation and assignment controls, history, replay, supply lines, population, University, frontier, trading, support, guardian encounters, campaign chapters and casting. Tests used keyboard, desktop and emulated touch contexts. The building selection checks also passed in WebKit with emulated iPhone and iPad profiles.

Individual workflows were checked as their systems were integrated. The final standalone file was checked again with network access disabled using the Next, Work and Economy browser scripts. Those scripts cover the embedded chapter loads, Victory import, continuing after victory, forecast changes, archiving and replay. The managed browser blocks direct file navigation. The tests provided the exact standalone bytes at an isolated test origin. Local file storage behavior depends on the browser.

## Limits

Human understanding, perceived pacing and preference require playtesting. The [player study](resource-management.md#human-playtest-still-required) records these separately. Browser emulation does not measure performance on a physical phone. Simulation forecasts are conditional on current staffing, inventory, travel and service state. A new order or interruption can change the outcome.
