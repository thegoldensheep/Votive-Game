# Votive · The Great Work

A real-time, single-player settlement game. Begin with one temple, an Iron Processor blueprint, one god, 100 mana and no dots. Grow a network of workshops, open three districts and assemble an eight-part orrery above the Temple. The world continues after victory.

Open **New Universe** to begin from scratch. To jump ahead, choose **Saved Worlds → Try a chapter**, pick Ascension, Districts or Convergence and press **Resume**. Each creates an independent, playable world. Districts and Convergence start with supply lines already connected. The orbit button beneath the clock opens **The Great Work**. Its label changes with the next decision or deadline.

**Playing offline** · Open the standalone `Votive.html` in a browser. If your browser limits storage for local files, run the static build on a local server. Export your world before switching browser profiles, devices or URLs. Use **Saved Worlds → Import world** to bring it back.

![An Age II settlement with two specialized halls, three schools and a one-way gate from the military station toward a ruin](docs/votive.png)

## Resource management · revision 14

[Play the new decisions and reproduce the measurements](docs/resource-management.md) · [Opening comparison](docs/opening.md) · [Production choices](docs/production.md) · [PDF coverage by ID](docs/coverage.html)

**Stock** separates finished output, usable inventory, protection, cargo and materials at their destinations. Open **Accounting & trend** for the last five simulated minutes. Select a change under **Policy changes & mana payments** to compare equal windows around the order. **The Great Work → Shortages & timing** shows which destination needs a delivery, its carriers and the effect of an optional ward.

While paused, queue actions and move them into the desired order. Conflicts are checked against the preceding actions. On resume, each order is checked again. Independent orders still run after a rejection. The Temple can exchange four free iron for eight mana after your first birth when charge drops below eight. Half of future prayer income repays four mana before another advance becomes available.

In **Network**, set a refill point below Supply to send larger loads less often. Reserve space for a scarce material at a mixed store, cap an overflow route, copy lines to new recipients or suspend a group while its carriers finish their trips. **Undo policy** reapplies validated settings. It leaves the goods where they are.

## First Light

1. The first **Iron Processor** blueprint is already marked near the temple. God automatically surveys the deposit, mines eight ore and builds the processor.
2. God feeds the processor and returns to mining. The starting blueprint includes **Processing speed I** and **Extraction efficiency I**, so it turns three ore into one ingot every six seconds. Additional processors start at four ore every eight seconds. **Auto-spawn** starts on in new worlds, so two iron ingots and eight mana bring your first worker to life automatically.
3. Assign a worker to a prayer seat at the temple and ponder **Revelation**. Workers take over routine mining and deliveries. God helps build new sites as you place them. A second processor helps keep construction moving while you expand.
4. Build a **Science Hall** for 12 ingots. Seat scientists, research **Copper extraction** and place a Copper Processor. God can survey and mine nearby copper for construction. Houses add six beds. Build a storehouse before your temple fills.

Mark a Science Hall with **Birth first** or **Project first** to choose who receives the next two free iron. The first worker and any necessary replacement still come first. Change **Next** from God, the Temple or the site until pickup. Construction materials already delivered stay put. Once Ascension is available, you can also protect the offering. [Compare opening strategies](docs/opening.md) for the measured effect on staffing and first copper.

At three dots, open **The Great Work**. Send four iron with one courier, or send two workers to survey a ruin for 45 seconds. Both bring back the celestial blueprint. Take rotating orders to exchange surplus stock, or send a salvage party. A courier visits the source building and travels to the district. You can interrupt work, and anything already delivered stays on site. A **Vow** shortens a contract deadline by 40% for a star in the Chronicle.

**Rekindle** helps a stranded god complete the opening before the first worker arrives. It restores a starter reserve of up to 80 mana that cannot pay for spells. Spawning uses carried ingots first and can draw on stored ingots and finished processor output within 300 units of the temple. Manual and automatic births share a 20-second starting cooldown. Auto-spawn reserves iron for marked construction sites when you have workers.

God spends mana during every working tick. Flying costs 1 mana/s, building and upgrading cost 1.5/s, surveying costs 2/s for two seconds, and mining costs 2.5/s for two units. Hauling costs flight mana plus 1.5 mana per pickup or delivery. Holding position, waiting for supplies and the emergency return to Rekindle are free. Open God or the temple to see generation, current work costs and gate upkeep. The HUD shows their net rate. Transfers, births and spells are separate one-time charges.

You can offer the first worker a prayer seat as soon as they are eligible. Choose **Keep mining** to dismiss the suggestion. Reopen prayer help at the Temple at any time. After the first birth, a **Temple advance** exchanges four uncommitted iron for eight mana when you have less than eight. Half of prayer income repays four mana before another advance becomes available. Suspending an active gate also stops its upkeep and changes travel times.

When a birth or divine task needs more mana and no prayer income is expected, **Auto-assign faith worker** offers an available faith dot first, then a worker with the least training. Check the name before clicking. Converting a worker to faith is permanent and removes worker levels, specialty and trade courses. Personal growth, AP, energy and sleep upgrades carry over. Assigning a dot or dismissing this offer closes it permanently for that world.

### Building a settlement

Open **Build** with **B**. Columns group buildings by role and rows show when you can unlock them. Tap a tile once to select it and see costs, builder requirements and unlock instructions. Use the arrow keys to change selection or the role shortcuts on phones. **Place Once** closes placement after one blueprint. **Place Multiple** keeps the same blueprint ready until you choose **Done** or press Escape. On touchscreens, tap each location and confirm. You can queue sites while paused. Each Faith School needs its own consecration.

After delivery, one base worker builds a house in 60 seconds, an Iron Processor in 90 seconds and a Science Hall in 180 seconds. Ice and crystal processors take 240 and 300 seconds respectively. Contributions add together. A second base worker halves the time. God builds as fast as four base workers and mines as fast as two. Advanced sites still need a qualified worker present. Inspect a site to see the current crew and time remaining.

Each completed Science Hall, including an Industrial or Military hall, allows one Scientist University. Each pair of living workers allows one Worker Training School, including workers in class or asleep. Placed blueprints and paused plans use up the allowance. Existing schools continue operating if a hall is deleted or a worker converts.

Select a building and choose **Delete Building** at the bottom of its panel to remove it or cancel construction. Confirm after checking the consequences. First recall a deployed station unit. The main Temple is permanent. Inventory and unused supplies move into compatible storage. Make space first if they will not fit. Spent materials are not refunded. Pledges follow transferred stock immediately. Local orders end, but shared research and paid unlocks remain.

Displaced residents, staff and students have first claim on matching vacancies in the order they were displaced. Residents can sleep at the Temple until permanent beds open. Scientists prefer their old specialization, then any free Science Hall seat. Students resume the same course with their progress intact. These priorities survive a save and take precedence over births, new assignments and school bumps.

### Production and storage

Every new world starts near iron and copper. The seed determines which advanced material is nearby. Explore beyond the starting view for the rest. Survey a seam to compare stock, renewal and transport. Near the Temple, one iron ore returns every four seconds, copper every eight, ice every six and a crystal shard every thirty. Beyond 360 units, these intervals fall to one, three, two and eight seconds respectively.

Every processor is built with its own raw material. Other construction uses iron ingots and, for advanced projects, additional processed goods. Workers automatically deliver materials to sites, supply machines and collect finished goods. Research speed and extraction improvements, then install them at individual plants. After the first ranks, specialize each machine. **Overdrive** makes an ingot from four raw units in four seconds. **Precision** uses two in eight seconds. Give the fastest line a reliable supply or prioritize efficiency where the ore is scarce.

**Mastery of Metallurgy** permanently increases ordinary iron and copper processing speed by 25%. It does not accelerate transmutation. It is optional for Ascension.

Queue a number of copper ingots at a transmutation-equipped Iron Processor. Its normal work pauses until the queue finishes or you cancel it. The recipe starts at four iron per copper. A **Catalytic** fitting reduces this to three and lets the plant convert four copper into a researched crystal. Existing machines retain their earned ranks.

The temple holds 40 items. **Dedicate storehouse** permanently restricts a Storehouse to one item and adds 50% capacity. Iron ore and iron ingots are separate choices. Workers move incompatible stock out first. Leave space elsewhere to finish the transfer.

Research **Storehouse capacity** at an Industrial Science Hall, then install each tier at the Storehouses you want to expand. Inventory remains available during installation. The first two tiers require no Orange crystals. Tier III costs six Orange crystals to research once and four more per installation.

| Tier | General | Dedicated | Research points | Materials per Storehouse |
| --- | ---: | ---: | ---: | --- |
| Base | 160 | 240 | — | 4 iron |
| I | 240 | 360 | 486 | 4 iron, 2 copper |
| II | 320 | 480 | 729 | 8 iron, 4 copper |
| III | 480 | 720 | 1,215 | 12 iron, 6 copper, 4 Orange |

### Automatic deliveries

Free workers look across the whole map for supplies. They help active construction and installations, feed processors, clear blocked output, bring refined crystals into storage for projects and help couriers supply active district orders. They can also stage crystals in storage within 300 units of a military station. The caster still collects them from a permitted local source.

Workers account for both legs of the journey, including active gates, and split large orders between carriers. For example, three workers carrying four iron each can supply a new Science Hall together. Inspect a site or processor to see incoming supplies. Cargo stays with the carrier during sleep.

A shortage that lasts **15 game seconds** can draw a spare builder or a routine miner finishing an extraction. Direct orders, assigned work areas, ongoing deliveries and a site's only active builder keep priority. Use **Keep** to protect stock. If a needed product is unavailable, workers prioritize its existing production chain. You still control surveys, research unlocks and which processors to build.

### Running the network

Open **Supply network** beside the orbit button. Select a source, material and destination. **Keep** reserves stock at the source. **Supply** sets the desired inventory at the destination. Choose a priority and connect the line. For example, keep four iron at a Storehouse and supply eight to the Exchange. Free workers carry the excess until the Exchange has eight. Higher priority lines get first claim on available carriers. Follow a line to see its current trip or why it is waiting. **Show lines** returns to the map.

Each Storehouse starts with one outbound route slot and gains one per installed storage tier, up to four. A **Vault** doubles capacity but caps outbound priority at Normal. An **Exchange Depot** adds one more outbound slot and halves capacity. A **Waystation** trades half its storage and dedication for a place to rest away from home. A **Logistics Hall** unlocks an overflow destination. Use a separate hall for Industrial or Military research. For homes, choose between twelve beds in a **Tenement** or six beds with faster sleep in a **Retreat**.

A route cannot circulate a material back to its source, including through overflow, suspended lines and another dot’s assignment. Sending ore out and refined ingots back is allowed. Productive deliveries earn AP. Moving stock between stores with no demand gives no training credit.

A secured ruin supports one **frontier Waystation or Exchange Depot** outside Temple range, within 120 units of the beacon. Research Storehouse capacity I, then send a level II builder with eight iron and two copper for 135 base seconds. Supply one iron locally every two minutes to keep the rest stop or extra dispatch active. A base cannot extend building range. Its inventory is available to physical routes and stays outside settlement-wide spending.

Use **Branches** to compare specializations before committing. The lock applies to that building or dot only. A second building or another dot can take a different path.

### Dot assignments

Select a dot on the map or in **Population**, then choose **Assignment**. The clock stops while you edit. Tap the map to move the preview dot and its circle, and use the slider to set a radius of 25–300 units. **Next** locks the circle. Select a resource or building, or choose it from the list if several objects overlap. Only discovered targets whose centers are in the circle can be used. **Back** lets you adjust the area again.

For a complete iron route, include a surveyed iron deposit, a working Iron Processor and a Storehouse in the circle. Select the deposit and add **Mine iron ore**. Then use the suggested actions to deliver ore to your processor and haul its ingots to your Storehouse. Each link takes one slot. **Save** starts the assignment, or queues it for when you resume if you were already paused. The dot travels to the center, then works anywhere in the fixed circle. **Cancel** or Escape discards the preview.

A dot picks from up to ten actions as conditions change. It can clear a processor's output, supply a hungry machine, or wait for storage space. **Deliver** uses cargo already carried, including mined resources. **Haul** picks up a specific material from a named building and takes it to a named destination. Mining alone fills the worker's inventory, then it waits. A full destination never sends a shipment to an unselected building.

Specialists use one post per assignment. Scientists can work on specific unlocked tiers or follow a hall's projects. Pay required crystal fees through the research controls first. Faith dots can pray at the Temple or join a station's Faith wing and collect supplies from selected sources. Soldiers serve at a station. Unit commands, recovery and sleep can take a dot outside the area. Its duties resume on return.

**Assigned** dots skip school and keep unfinished coursework. **View area** shows the chosen targets. Use **Edit** to replace missing targets or completed work. **Clear** restores normal duties and school eligibility. Renaming is safe. Confirming a permanent conversion deletes the worker's assignment.

### Roles and education

| Shape | Role | Advancement |
| --- | --- | --- |
| Circle | Worker | Research Worker education. Train builders at a Worker Training School and unlock courses in masonry, prospecting and portage. |
| Triangle | Faith | Assign a worker to the temple. Cast Revelation within temple range with two dots praying, then build a Faith School on the marked ground. |
| Hexagon | Scientist | Assign a worker at a Science Hall. Research University charter after copper and build a Scientist University. |
| Square | Military | In Age II, research Military construction and assign a worker at a station. Research the Military School and doctrines to train soldiers through level IV. |

Converting a worker to a specialist is permanent. After reaching the new post, the dot trains there for 15 seconds before starting work at level I. Reassigning an existing specialist skips this training. Releasing a specialist frees the seat. Students pause their jobs for one class at a time and return to their previous post if a seat is available. Faith Military students keep their station seats reserved.

Training for **level II, III or IV takes 15 seconds** per level. **All other classes take 7.5 seconds** each. Faster training at Worker Training Schools and Accelerated Instruction at Scientist Universities shorten classes by 30% or 60% at each improved building. Sacred Instruction shortens classes at every Faith School by 20%, 40% or 60%. At maximum speed, a level takes 6 seconds and any other class takes 3 seconds. School upgrades do not affect specialist conversion.

**Auto-assign students** starts on at each new school. Existing schools in older saves stay manual until you enable it. Schools prioritize stalled projects and requirements for Ascension, favoring shorter trips when students can help equally. Spare seats go to available dots for role training, then unlocked worker courses. Pause a class to preserve progress until you explicitly resume or bump that student.

Use **Bump in school queue** beside a dot to claim the next available automatic seat for its role, even before a school is built. Dots keep working until their turn. Bumps are served in order and can be undone. A bump can send the last worker or worshipper to class. Otherwise, a school can only take the last worshipper when training would unblock progress and you have at least 25 mana.

Any worker can deliver supplies. Only builders at the required level can work on an advanced site. God can help alongside a qualified builder. Each Science Hall accepts a main project, a junior project and individual scientist assignments. Scientists must meet the project's level requirement. Multiple halls share progress on the same project. **All halls** changes the main project at every compatible hall, preserving junior projects, individual assignments and previous progress. Crystal fees apply once per project rank. Bars above halls and the temple show current progress. A pause symbol means the building has no active contributor. Inspect the building for percentages and estimated completion times.

### Permanent specialties

Open **Branches** and select a dot, or inspect it directly. The choice is permanent for that dot’s profession. Automatic enrollment leaves this decision to you. You can mix specialties across the settlement. Converting a worker to another role clears the worker specialty and trade lessons, while keeping its personal growth, AP, energy and sleep benefits.

| Eligible dot | Choose one |
| --- | --- |
| Worker II | **Artisan** gains 50% construction speed after five uninterrupted seconds. **Prospector** mines 75% faster beyond 300 units or below half stock. **Porter** carries four more items and builds 25% slower. **Engineer** installs upgrades 75% faster, runs district machinery 25% faster and mines 25% slower. |
| Faith III | **Devotion** shifts one point per second from pondering to mana. **Revelation** reverses the trade and improves spell discounts. **Pilgrimage** gives up Temple class bonuses for stronger field healing and faster field cooldowns. |
| Scientist III | **Theorist** adds one research point per second on first ranks. **Analyst** gets that bonus on higher ranks and cuts timed contract service by 20%. Release an **Engineer** to speed up a staffed, supplied installation by 50%. Pin a site or let the Engineer choose the greatest projected time saving after travel. Waiting consumes no work energy. |
| Military III | **Sentinel** protects the party after four seconds in battle. **Vanguard** excels in the first six seconds. **Ranger** moves faster and sees farther on patrol. **Templar** recovers health and takes less damage alongside Faith support. |

After research, Artisans and worker Engineers can study Masonry, Prospectors can study Prospecting and Porters can study Portage. Dots from older worlds keep every previously earned lesson.

### Scientist University

After Copper extraction and **University charter**, open **Research → Scientist University** at a standard or Industrial Science Hall. Research each class once for the settlement. Every Level I scientist can learn all four, one at a time, at any University. Graduates keep their abilities through Ascension and can use them in Military and Logistics Halls too.

| Class | Research points | When to take it |
| --- | ---: | --- |
| Peer Review | 81 | Finish one urgent project. Each graduate gets +40% when both scientists study the same project in one hall. |
| Cross-Discipline | 108 | Advance two projects in parallel. Each graduate gets +50% when the pair study different projects. |
| Independent Study | 81 | Staff another hall or cover a partner’s absence. The only active researcher in a hall gets +35%. |
| Lab Notes | 108 | Prepare for a run of discoveries. Bank 10% of personal work on completion, up to 30 points per scientist for their next study. |

Choose **Together** to favor the Main project. A scientist who lacks the required level can still take Junior work. Choose **Split** to put one researcher on each project. If a second study is needed, choose it from the Junior picker. Personal orders take priority. The panel compares both arrangements using the scientists actually working, including substitutes.

At Scientific methods I, two graduates with no personal growth bonuses produce 3.5 points per second together or 3.75 across two studies. Each scientist gets only the speed bonus that matches their current work. Lab Notes works alongside it. Switching projects preserves pending notes. A completed study releases the credit even if someone else finishes it. Notes apply automatically after normal eligibility and fees, and spent notes earn no further credit.

Automatic enrollment prioritizes necessary levels, then the best class for the current work, Lab Notes and remaining electives. The last contributor stays on a project until it finishes. Use a manual enrollment or a queue bump to interrupt it. In paired [balance runs](docs/balance.md), Peer Review saved over two minutes before Ascension. Lab Notes paid back more slowly and carried 60 points into Age II.

Research **Lecture Halls** for 2 then 4 base seats and **Accelerated Instruction** for 30% then 60% shorter classes. Each costs 243 points at Scientist II and 729 points at Scientist III in Age II. Install improvements separately at each University. Divine Scholar adds another seat. Worker Training Schools still use the Industrial Class capacity and Faster training projects.

### Choosing projects

**Research** and **Ponder upgrades** each show a single scrolling list. Every category starts open, with active and ready projects first, followed by locked projects with their requirements and a compact record of completed work. A school shortcut jumps to its section.

Keep one active upgrade and up to **three waiting** in each building’s installation queue, the Temple’s pondering queue, each hall’s Main and Junior queues and each scientist’s personal queue. Choose **Queue all halls** to add a project to compatible Main queues. The usual immediate commands still switch research. Use **Up**, **Down** and **Remove** to edit the waiting order. A later tier must follow its predecessor. While paused, the panel previews your orders and applies them on resume.

Each research lane starts in queue order by default. Enable **Skip blocked projects** in that lane to let qualified staff start a later independent tier while the head waits. The skipped order keeps its position and any protected crystals. The lane checks the head again before starting another tier.

A blocked order keeps its place. Check the warning in the panel for missing staff or supplies. Queuing a paid project authorizes spending processed crystals from the Temple or Storehouses when it starts. Halls share the fee and progress for each tier. Only an active installation requests material deliveries. Completing a shared project clears that exact tier from every queue.

After **15 game seconds** without work (3.75 real seconds at 4×), seated staff look for a project. In Age I after University charter, halls favor one elective suited to their team, then available Ascension research. Otherwise they choose the cheapest free or previously paid project they can advance. If only paid work remains, they start the cheapest eligible project they can afford, after protecting partial fees for eligible queued orders across the settlement. Check reserved and spendable stock before choosing a project. Cost is measured in research or pondering points. Ties follow curriculum order.

The same rules apply to temporary work when nobody can advance a selected project. Staff return to your selection as soon as they qualify. Queued orders have priority. Payments use refined crystals from the Temple and Storehouses and respect Keep and contract pledges. Check the Chronicle for the amount spent.

If nothing qualifies, the building explains what is missing and checks again every five game seconds. Look for automatic starts in **Menu → Chronicle**. Matching notices within one real second update a single count at every game speed. Expand a grouped Chronicle entry to see its individual events. Use **Pause projects** or **Pause pondering** to keep a building on hold until you resume or issue a new selection. Prayer still generates mana. Pausing or hiding the game freezes the simulation clock.

### Temple teachings and the Faith School

Open **Temple → Ponder upgrades**. Divine Reservoir is available immediately under **Divine power & creation**. After Revelation, scroll to **Faith School improvements** and **Individual Faith classes** or jump there from the school. Every standard tier needs a worshipper of the corresponding level to lead prayer. Tier III requires Age II.

| Blessing | Base | I | II | III |
| --- | ---: | ---: | ---: | ---: |
| Divine Reservoir · maximum mana | 100 | 125 | 150 | 200 |
| Sacred Halls · seats per Faith School | 1 | 2 | 4 | 6 |
| Sacred Instruction · shorter classes | 0% | 20% | 40% | 60% |

These blessings cost 243, 729 and 1,944 pondering points. Each takes effect immediately. Divine Reservoir increases capacity without refilling mana. Divine Scholar adds one more seat per school. One unposted, qualified scientist or worshipper can cover a peer’s seat during class or rest, using their own energy.

A qualified substitute counts toward spell prices, cooldowns and the two worshippers needed to consecrate a school. With at least 25 mana, the last worshipper can leave for a promotion needed by the first queued teaching.

**For the individual classes below, ponder each tier first, then enroll each faith dot.** Each tier costs 162, 405 or 972 pondering points and takes 7.5 seconds in class before speed bonuses. Automatic enrollment prioritizes essential role levels, then the lowest available class tier, starting with Devotion and Contemplation.

| Class | I | II | III |
| --- | ---: | ---: | ---: |
| Devotion · extra mana/s while praying | +0.5 | +1 | +1.5 |
| Contemplation · extra pondering points/s while praying | +0.5 | +1 | +1.5 |
| Intercession · spell mana discount | 10% | 20% | 30% |
| Sacred Rhythm · shorter spell cooldowns | 10% | 20% | 30% |
| Pilgrim’s Grace · faster movement | 20% | 40% | 60% |

Each column gives the full benefit at that tier. Devotion and Contemplation add together across praying dots. Spells use the best active Intercession and Sacred Rhythm tiers at the moment of casting. Mana costs round up to whole points. Pilgrim’s Grace also helps worshippers travel to class and home to rest.

### Personal growth

Inspect a dot to see its **Personal Growth**. Each dot earns its own Action Points (AP). On waking it buys up to three upgrades based on recent work, profession and specialization. A miner tends to improve mining speed and a healer favors magical defense. Dots with Infinite Energy spend after every five minutes of activity. God uses a separate progression system.

| AP | Earn one point for | Upgrades per rank | First price | Price increase per purchase |
| --- | --- | --- | ---: | ---: |
| Fighting | A damaging attack or taking damage in combat | +5% physical attack or +5% maximum HP | 12 | 12 |
| Magic | A field spell or a second of prayer | +6% spell damage, +5% shard efficiency or +5% magical defense | 60 | 40 |
| Strength | A delivery or a second of mining or construction | +5% mining speed, +1 carrying capacity or +4% movement speed | 20 | 80 |
| Intelligence | A completed class or a second of research | +5% research speed, 5% shorter sleep or +5% maximum energy for scientists | 60 | 40 |

A damaging spell earns both Magic and Fighting AP. Each attack or cast counts once regardless of how many targets it hits. Praying and producing mana together count once per second. Travel and waiting earn no AP. Shard efficiency accumulates credit toward saving whole crystals on field spells. Magical defense reduces guardian wave damage and strengthens the caster's healing spells.

Each upgrade has five ranks. Purchases raise the cost of the next upgrade in the same AP category. Unspent points and ranks stay with the dot across role changes, including points it cannot currently spend. Growth bonuses stack with technology, education and specialization. New energy limits apply on waking and shorter sleep applies at the next rest.

### Energy and sleep

Every dot has a bed. The first six live at the temple, then new arrivals fill completed houses. Each dot starts with five minutes of active work. Work travel, mining, hauling, construction, research, prayer, patrols and guardian challenges use energy. Idle time, training and the journey home are free. God uses mana and never sleeps.

At zero energy a dot travels home or to a nearer Waystation and sleeps for 60 seconds by default. Travel time is separate. The first six residents always receive normal recovery. Additional residents sleep 25% longer without a Retreat or working Waystation within 150 units of home. Each facility serves up to twelve nearby residents. Retreat residents also sleep in half the time. Cargo stays with its carrier. An exhausted soldier leaves a challenge immediately. If everyone withdraws, the challenge ends.

**Population** lists available workers and groups residents who need a home, a post, a classroom, a replacement assignment target or rest coverage. **Auto-spawn with covered beds only** waits for local service after the first six residents. You can still order a birth manually, and a settlement without workers can still replace its first worker.

Inspect an ordinary house to compare local changes from a Retreat and a Tenement. In a Retreat or Waystation, open **Compare nearby residents** and choose **Reserve next slot** to give one resident priority. The preview names anyone losing service and estimates the effect on their next shift. Losing local iron supply pauses a frontier reservation. Moving out of range clears it. A sleep already in progress keeps its original wake time.

Faith dots study energy and sleep at a **Faith School**. No Temple teaching is required for these core classes or the personal rest path. Optional Temple blessings grant all Faith dots 5% more energy per Energy tier and 5% shorter sleep per Sleep tier. Advanced Rest grants 10% faster recovery travel. Other roles study at a **Worker Training School**. Choose a student manually or leave automatic enrollment on to fill spare seats after regular classes. Energy reserves and Efficient sleep can be studied independently.

| Course | Age I | Age II |
| --- | --- | --- |
| Energy reserves | 7½ minutes | 10 minutes |
| Efficient sleep | 45 seconds | 30 seconds |

After both second tiers, inspect the dot and choose one permanent rest path. **Endurance** grants 15 minutes of activity. **Restoration** shortens sleep to 15 seconds. **Shift Training** lets a spare peer cover research or prayer, or take over eligible mining, construction or patrol duties. Pick a replacement of the same role and equal or higher level, or leave selection automatic. Explicit assignments remain with their owners. Existing Infinite Energy benefits and unfinished classes survive migration.

### Ascension

Check **Goals** for progress. Finish any three of the following four trials.

- Train a worker, scientist and worshipper to level II.
- Operate an Industrial Science Hall and an improved Copper Processor.
- Complete three deliveries or civilian expeditions.
- Sustain two supply lines at least 120 units long to distinct destinations. Make three useful deliveries on each within the same 120 seconds.

Have a level II worshipper lead the Rite of Awakening. Auto-spawn now reserves the offering once the Rite and three trials are complete. Offer 20 iron and 10 copper and choose one gift. This closes the other two choices for the world.

- **Keeper of Gates** maintains two pairs and can redirect an exit for free once per cycle.
- **Divine Scholar** adds a seat to each school and enables an understudy to cover a specialist.
- **Master Alchemist** can make researched crystals at an Iron Processor for two copper each. One order at a time can substitute ten iron per crystal.

## Awakening

### Choosing a delivery

Choose one of two external orders. The board rotates every three minutes or when you fulfill an order from the current board. Founding Charter exchanges six iron for two copper. Copper Tools exchanges four copper for eight iron. You can also send two workers on an untimed salvage mission.

Once the Exchange opens, look for **varied exports +20s**. Each new board compares its orders with your last completed export. The largest item in the bill determines the export, with the material ID breaking ties. Switching materials buys 20 extra seconds. The reward stays the same. Each card shows estimated completion and receipt times, plus the last safe departure. These estimates assume the assigned worker can use the listed supplies and routes without interruption.

A **Vow** shortens the adjusted delivery window by 40%. Each fulfilled Vow adds a star and grants a temple favor. You can hold one favor. Spend it to give one ordinary active contract 20 extra seconds. You cannot extend a Vow, extend an order twice or recover the favor by recalling the courier. A recall leaves deliveries at the district. The quote keeps its original clock until the board changes.

### Importing crystals

Bridge repairs earns six Pure Ice for fourteen iron and four copper. This opens a path to advanced materials without any advanced extraction research. Complete Exchange contracts and send one-time supplier deliveries to unlock more orders. Only fulfilled contracts count toward supplier access.

Rolling delivery pledges twelve iron. Deliver three lots of four to earn four Lime, enough for one Living Conduit. Each paid lot is spent even if you recall the courier or miss the final deadline. Temple glass exchanges two Orange, two Lime and four copper for five Purple. Select **Find** on a missing district material to compare local production, conversion and trade.

| Supplier | Import | Requirement | Delivery |
| --- | --- | --- | --- |
| Ember | Orange | 3 Exchange contracts | 12 iron, 6 copper |
| Verdant | Lime | 6 Exchange contracts | 16 iron, 8 copper |
| Astral | Purple | Both suppliers and an open Reliquary | 10 copper |

The supplier deadline ends at the final payment. Your courier then carries the reward home, making additional trips when needed. **Returning imports** shows units awaiting pickup and in transit. Make space in a compatible store or reserve room there before committing. Goods become usable when unloaded. Starter trades, Ice rewards, salvage and contracts already active in older saves keep their automatic deposits.

### Restoring districts

Open the Exchange, Reliquary and Crucible in any order after returning the blueprint. Compare discovered locations before committing to restoration. Once restoration begins, the district location is permanent. You can mix construction and expeditions. A restoration needs one worker, paid materials and a seated scientist. For an expedition, escort a convoy, defeat the local guardian or secure the Crucible with four soldiers. You can restore all three districts without recruiting a soldier.

| District | Component | Material target per casting |
| --- | --- | --- |
| Exchange | Living Conduit | 8 iron, 4 Lime, 3 Ice |
| Reliquary | Celestial Lens | 6 copper, 4 Purple, 2 Ice |
| Crucible | Solar Assembly | 12 iron, 6 copper, 3 Orange |

The Crucible guardian has 720 health. It strikes the whole squad for 20 damage every eight combat seconds before armor. **Brace** during the two-second warning to reduce that pulse by 75% at the cost of one second of attacks. Fighting credit follows the highest damage reached on that guardian, so a retry earns credit only for new progress.

**Black Tides** are forecast before they disrupt gates, production, energy or transport for 60 seconds. Ward a forecast with two Ice and two copper before it starts. During the tide, that price buys one 15-second suppression. A patrol needs enough time to reach the district and complete its service. Protection or expiry releases it immediately. You can also redirect work until the tide passes. Returning worlds from earlier revisions are sheltered until you start forecasts.

Set up supply lines to maintain each recipe or choose **Stage materials** for a one-off delivery. Once all three districts are open, synchronize two of them. Allow one worker per press. Choose operators before launch or use the recommended crew. Travel, energy, rest, specialization and chamber availability affect the estimate. Worker Movement applies on both legs. Bring the two test pieces home and finish assembly within 120 seconds.

## Convergence

Choose a permanent doctrine. Forge speeds up pressing by 20% while two spare Ice remain after paying the recipe. Passage speeds up ordinary and crosswind returns by 50% if the operator leaves with at least 120 seconds of energy. Charted and express returns replace that bonus. Temple speeds up primary assembly by 20% while you hold at least 30 mana.

Once per cycle, **The Eternal Forge** spends two extra Ice at the strained press to speed it up, **The Great Passage** opens an express return, or **The Living Temple** puts God on a second assembly line at home for one mana per second. You can win without soldiers. Sending two soldiers to scout a route for 35 seconds doubles the next return speed there and protects that shipment from crosswinds. Only destinations with usable sockets can be charted. Discard an unwanted chart to plan another trip.

An ordinary cycle uses two distinct districts while both pieces can fit. A normal press takes 40 seconds, a strained one takes 55. At 60 seconds a crosswind can slow a returning component. The Temple takes 30 seconds per part, so aim for the first by 60 seconds and the second by 90. A cycle Vow awards a star for finishing without divine aid. Spells and the Living Temple intervention break that Vow.

After synchronization, a **Grand Cast** lets three distinct operators launch together. Stage each normal recipe and one extra local crystal at each district. All three bills are due up front. Primary assembly takes 20 seconds per part before bonuses. Compare the projected final return with a pair, and check the outlined sockets before paying. Two successful triples and a pair can fill all eight sockets in three further cycles.

A miss preserves installed parts and unspent supplies. If synchronization fails, both paid test pieces qualify for reheating, including one already finished. The pair must pass together. Reheat an unfinished part with one Ice for a 15-second press. If a single press is needed to finish, send just one worker. Six sockets need two of each component and the last two accept any kind. Complete all eight to end the Black Tide, review the Chronicle and **Continue building**.

Use **Chronicle** to inspect the last eight cycle reports. In **Saved Worlds**, select **Compare** on two saves from the same seed and rules to compare milestones, casting labor and scarce inputs. **Replay same seed** creates an independent settlement. Retry a checkpoint to repeat a decision with the supplies available at that moment.

## Advanced production and expeditions

Train level III and IV dots. Research ice, then each shard color. Survey the deposits and construct separate processors.

| Product | Uses |
| --- | --- |
| Pure Ice | Restore 25 mana at the temple. Enable automatic refueling below 25 mana. |
| Orange crystals | Advanced industrial research and upgrades, Forge Haste and Earth’s Renewal |
| Purple crystals | Divine Bolt and Radiant Burst |
| Lime crystals | Fleetfoot, Mending Light and Circle of Renewal |

Pondering continues even at full mana. A qualified worshipper leads advanced projects and junior worshippers can help. Crystal spells cost three crystals to learn, or six for advanced spells. Casting consumes mana and matching crystals from the temple and storehouses wherever God is.

**One-Way Gate** uses only mana. Place the entrance and exit on clear ground near known locations. Dots use the shortcut automatically when faster. God flies normally. Each pair costs one mana per second. Gates go dormant when mana runs out or when upkeep would spend the eight mana reserved for an otherwise ready auto-spawn.

### Military education

Specialize a Science Hall in military science and research **Military construction**. Build a Military Station, convert workers into recruits, then research **Military School** (486 points). The school costs 12 iron and 6 copper, needs a level II builder and starts with one seat. Research **Military classrooms** and **Accelerated instruction** at a Military Science Hall and install them locally to expand to two then four base seats and shorten classes by 30% then 60%. Divine Scholar adds one seat.

Each doctrine unlocks a 15-second promotion and the next tier of 7.5-second specialist lessons. Tier I lessons are open to all soldiers of the right level. Select a specialty at Veteran to open its matching tiers II and III. Automatic enrollment favors promotions, then damage and health to qualify for the next promotion. It leaves the last available soldier on duty unless you explicitly bump them.

| Level | Base health | Base damage | Requirements |
| --- | ---: | ---: | --- |
| I · Recruit | 100 | 4 | Station conversion |
| II · Soldier | 110 | 4.5 | Doctrine II (972 points) |
| III · Veteran | 120 | 5 | Doctrine III (1,620) and two different tier I courses |
| IV · Elite | 130 | 5.5 | Doctrine IV (2,430) and two different tier II courses |

Each column gives the total benefit for that course. Field tactics adds one damage per research tier. Pathfinding multiplies the patrol radius after Far-ranging patrols.

| Course | I | II | III |
| --- | ---: | ---: | ---: |
| Forced March · movement | +20% | +40% | +60% |
| Weapon Mastery · damage | +1 | +2 | +3 |
| Sweeping Strikes · extra targets and damage | 1 at 25% | 2 at 40% | 3 at 50% |
| Conditioning · health | +20 | +40 | +60 |
| Fortification · damage reduction | 5% | 10% | 15% |
| Combat Rhythm · attack speed | +10% | +20% | +30% |
| Pathfinding · patrol sight | +20% | +40% | +60% |
| Recuperation · temple healing | 3 HP/s | 4 HP/s | 6 HP/s |

### Command a military unit

Each Military Station controls one unit. Assign one to four soldiers to start. Research and install **Garrison expansion** to raise that station’s capacity to six and then eight. Fill the new seats to grow the unit. A **Military Faith Outpost** adds up to two Faith dots to the same unit, even before they learn spells.

Select the station and tap open ground, or choose **Command unit** to close the panel first. The unit forms up, travels at the pace of its slowest member and holds at the destination. Tap a new location to redirect it. Tap any deployed member to select the unit again. **Recall** brings the unit back to the station for classes, reassignment and resupply. After researching **Patrols**, use **Set patrol route** to send the unit back and forth between the station and a point on the map.

Dots who are training, sleeping or recovering rejoin a move or patrol when they return to duty. An expedition takes the available members at departure.

### Military Faith Outpost

After Military construction and Revelation, research **Military Faith Outpost** for 729 points at a Military Science Hall. Select a completed Military Station and choose **Install Faith wing**. A level II builder needs 10 iron, 6 copper and 210 base seconds. Each station can have one wing. Its two Faith seats are in addition to the four, six or eight military positions.

Transfer existing Faith dots from the temple or assign unposted ones. The station recommends the most versatile casters first and warns when prayer would stop. These dots keep their names, Faith levels, learned spells and homes. The **Faith Military** label follows them through study, supply trips, rest and combat until released. They do not contribute prayer while assigned.

A recruit without spells gets priority for the next automatic Faith School seat after explicit player bumps. The school teaches any required Faith level first. After learning a spell, the caster returns to duty before studying more at lower priority. At a manual school, enroll the caster yourself.

Auto refill follows learned spells. An untrained caster collects nothing. Choose Preload for a specific color or Return to put surplus back into storage. Each caster gathers up to **five crystals per enabled color** from finished processor output, Storehouses and the temple within 300 units of the station. **Crystal pouches** increases each limit to eight then twelve. Set settlement-wide reserves in the station panel to protect shared stock, initially three of each color. Casters resupply between missions and return unused crystals on release.

Ponder each unlock, then teach the lesson to individual Faith dots. Violet Burst and Renewal Circle need Faith III. Other lessons need Faith II. Battle Blessing costs 729 pondering points and three Lime crystals to unlock. Choose Balanced, Attack or Support casting in the station. Each caster spends personal crystals and has separate cooldowns from God.

| Ponder | Field lesson | Effect | Crystals | Cooldown |
| --- | --- | --- | --- | ---: |
| Divine Bolt | Violet Bolt | 18 damage | 1 Purple | 6s |
| Radiant Burst | Violet Burst | 32 area damage | 3 Purple | 18s |
| Mending Light | Mending Ray | Restore 24 HP | 1 Lime | 8s |
| Circle of Renewal | Renewal Circle | Restore 16 HP to nearby allies | 2 Lime | 18s |
| Fleetfoot | Swift Passage | +25% march speed for 20s | 1 Lime | 30s |
| Battle Blessing | Battle Blessing | +15% allied damage for 12s | 2 Lime | 24s |

### Guardian expeditions

Open **Focus → Known ruins** or **Plan expedition** at a station. Choose one unit and a formation. All available soldiers and attached Faith dots march together. Casters need learned field spells and crystals to cast.

Check the selected formation’s forecast before committing. It models arrival energy, damage, escorts, frontline survival and available healing without future divine casts. The first available soldier in seat order takes direct hits. **Shield Wall** reduces direct damage by 25% and outgoing damage by 10%. **Assault** raises outgoing damage by 15% and incoming damage by 10%. **Spread** halves area damage and reduces outgoing damage by 5%.

| Ruin | Distance from temple | Guardian HP | Escorts | Reward of each crystal color |
| --- | ---: | ---: | ---: | ---: |
| I · Ancient | Under 600 | 300 | 0 | 5 |
| II · Guarded | 600–1,199 | 480 | 1 | 8 |
| III · Fortified | 1,200–1,999 | 710 | 2 | 12 |
| IV · Exalted | 2,000+ | 1,080 | 3 | 18 |

Combat begins when the party assembles. Soldiers attack escorts first. Higher guardians send an area attack every four seconds that can also injure casters in the rear. Cast God spells or retreat at any time. Wounded dots recover at the temple before returning to their station. If all soldiers leave, the casters withdraw too. Defeat the guardian and its escorts to collect crystals and light a permanent scouting beacon. Black nanite remains unmineable.

## Controls and saves

Drag to pan, pinch or scroll to zoom. Select a unit and tap open space to move. Tap **×** beside the selected item or press Escape on the map to deselect it. Current orders continue. Right-click a deposit or construction site for a quick order. On touchscreens, tap a position and confirm. G finds God, H returns home, B opens construction, S opens the spellbook, Space pauses and Escape closes or cancels. The clock shows queued orders and speed controls.

God finishes your direct orders before resuming automatic work. Your build, upgrade, research, pondering and resource orders influence automatic tasks for one minute of game time. God helps with recent projects first, then work needed for Ascension. When priority jobs are covered, God helps with routine work too. Auto saves eight mana for a birth only once auto-spawn is enabled, a bed and enough unreserved iron are available, and the cooldown and other checks allow spawning. To bank mana for a spell, choose **Stop**. Check God’s panel to see why a task was chosen. You still decide which buildings to place, projects to pursue and gift to claim.

After a move, God waits 15 seconds of game time at the destination before resuming work. Choose **Stop** to stay there indefinitely. Select **Auto** in the unit panel to return God or a worker to automatic duties. The **Auto-spawn** switch controls births independently.

Worlds live in IndexedDB in this browser profile and origin. The game pauses while hidden. **Saved Worlds** includes backups, export and import. Revision 14 adds economic history, priorities, shipment policies, housing coverage, locked batches, supplier returns, cast outcomes and campaign comparisons. Earlier worlds start with empty history, and past milestone times remain unavailable when missing. Revision 9 preserves existing maps, earned Mastery trial credit, established market access and active contracts. It removes obsolete charts, releases expired patrols and repairs circular hauling assignments with cargo retained. Revision 8 saves University classes, team preferences and Lab Notes. Completed school research in earlier worlds unlocks both sets of improvements. Existing installations and queues stay in place. Partially researched school upgrades stay on the Worker School track. Revision 7 saves personal growth, shortage timers and individual shipment quantities. Existing dots start with zero AP and keep their training. Revision 6 adds the campaign, network and individual specializations. Before converting an older version 4 world, the archive keeps a copy labeled **Before the Great Work**. Save a checkpoint from the campaign panel to try another approach later. The last three checkpoints are retained separately. Retrying one creates a new slot. Existing version 4 worlds retain their progress, including the percentages of unfinished research, construction and training. Revision 5 saves dot assignments, including interrupted deliveries. Older worlds start without assignments. Revision 4 keeps unfinished class percentages and halves the remaining specialist conversion time once. It saves upgrade queues, grouped messages and displaced dots. Revision 3 preserves ongoing guardian challenges under their original rules and caps any earlier project countdown at 15 remaining game seconds. Existing stations can install the new wing after research. Previously installed Faith School improvements remain local minimums and do not stack with blessings. A faith dot studying energy or sleep at a Worker Training School keeps its progress and can resume that class at a Faith School. Existing energy benefits carry over. Versions 1–3 remain available for export in their original form and require an earlier game build to play.

## Development

Use Node.js 24 and npm.

```sh
npm ci
npm test
npm run build
npm run standalone  # creates dist/Votive.html
npm run dev
```

With Vite running on the default port, run the desktop and touch browser checks in a second terminal.

```sh
npx playwright install chromium webkit
node tests/browser.mjs
WEBKIT=1 node tests/browser.mjs
node tests/universityBrowser.mjs
node tests/buildSelection.mjs
node tests/nextBrowser.mjs
node tests/networkBrowser.mjs
node tests/workBrowser.mjs
node tests/tradeBrowser.mjs
node tests/frontierBrowser.mjs
node tests/guardianBrowser.mjs
node tests/supportBrowser.mjs
node tests/assignmentBrowser.mjs
WEBKIT=1 node tests/assignmentBrowser.mjs
```

Set `CHROMIUM` for an existing Chromium executable or `URL` for a different server. Production output is the static `dist/` directory. To verify the single-file game with networking disabled, use `STANDALONE=dist/Votive.html` with `tests/workBrowser.mjs` and `tests/networkBrowser.mjs`.

See the [30 gameplay checks](docs/review.md) and [campaign balance runs](docs/balance.md) for reproducible peaceful, expedition and automated route tests, timing measurements and how to export playable chapter saves. Set `VICTORY` to the full path of an exported victory save to exercise the finale in `tests/workBrowser.mjs`.

The simulation advances at 20 ticks per second. Building and production values live in `src/data.ts`. Research branches and prerequisites live in `src/curriculum.ts`. The opening test plays three seeds using player commands, targeting the first copper ingot in 6½–9 minutes and Ascension in 23–36 minutes with two scientists. It continues the first-light world through all four Age II processing chains and a guardian victory. To export playable checkpoints into an existing directory, run the following command.

```sh
VOTIVE_EXPORT=/tmp TIMINGS=1 npx vitest run tests/opening.test.ts --reporter verbose
```
