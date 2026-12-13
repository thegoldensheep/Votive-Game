# First Light allocation study

**Next** is a one-time priority on the Temple, God and active construction panels. A blueprint can also set the priority when placed. The first or replacement worker always comes first. A chosen birth takes two uncommitted ingots, still requires eight mana, cooldown and a bed, and leaves auto-spawn under player control. A project ends the preference when materials arrive. An Ascension preference only protects the gift until the player chooses it. Replacing a preference never moves a loaded shipment or a staged ingot.

Choose **Compare sixth birth and copper** with an unfinished Science Hall. Two independent simulations start from the current world, including accepted plans in a paused preview. The estimates assume the first worker prays, two workers staff the Hall, the Hall researches Copper extraction and the Copper Processor fits at (−96, −34). The panel reports any blocked assumption. Each estimate belongs to the time shown. Compare again after changing orders.

## Reproduction

Run from the repository root with Node 24 and installed dependencies.

```sh
npx vitest run tests/next.test.ts tests/nextOpening.test.ts
VOTIVE_NEXT=1 npx vitest run tests/nextOpening.test.ts --reporter verbose
CHROMIUM=/usr/bin/chromium node tests/nextBrowser.mjs
```

The last command expects Vite on port 5173. Set URL for a different server or STANDALONE for the offline build. It exercises first placement, a paused change and cancellation, the simulation comparison and both ways to start prayer on desktop and touch.

The opt-in simulation runs first-light, candle, votive and votive-3 through votive-29. It samples every five ticks at 20 ticks per second. Each seed starts with the original Iron Processor. With no orders, each settlement reached two dots and 40 available iron after five minutes. Assigning the first dot to prayer yielded six dots and 32 iron instead. Median mana was 1.05 versus 91.7.

## Observed campaign milestones

All times are median simulation seconds from creation. The first three rows repeat the study's Hall placement at (−75, 35) after reaching each population threshold. The last two branch the same pre-ingot Hall save and differ only in the priority selected. The first worker prays on every branch. Both priorities gave the first and replacement births at median times of 44s and 64s.

| Hall order | Hall ready | Sixth birth | Research complete | First spendable copper |
| --- | ---: | ---: | ---: | ---: |
| At two dots | 166 | 208.5 | 386 | 421.75 |
| At three dots | 171.25 | 199.25 | 389.25 | 425 |
| At six dots | 199.25 | 144 | 419 | 454.625 |
| Starter build, one birth first | 169.25 | 199 | 387.5 | 423.25 |
| Starter build, Hall first | 166 | 222.25 | 384.5 | 420.375 |

These runs establish the effect of the two priorities under fixed assumptions. For a player study, alternate which goal comes first on a repeated seed. Ask players to predict who gets the next two iron before confirming. Afterward, ask them to identify what waited and explain the result from deliveries and the history. Record first and sixth birth, Hall readiness, first copper, prediction accuracy and whether players can change the result on their second attempt.
