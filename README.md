# Votive

A real-time, single-player settlement game. Start with one temple, one god, 100 mana and no dots. Other civilizations’ temples and ruins are landmarks.

![First Light and nearby deposits](docs/votive.png)

## Your first few minutes

1. Select the iron ore beside your god and choose **Survey with God**. After the survey, select the deposit again and choose **Mine with God**. Every deposit needs its own survey.
2. **Spawn dot** becomes available at eight iron and eight mana. The new worker mines accessible deposits and delivers cargo to First Light. Use the god to help mine and build at twice a base worker’s rate.
3. Open **Temple**, choose a prayer seat, and confirm a worker’s permanent conversion. A seated faith dot restores mana while pondering a shared temple upgrade. If this was your only worker, mine more iron with the god to spawn another.
4. Turn on **Auto-spawn** to keep growing as long as you have iron, mana and a free bed. The god uses cargo first and can draw from temple stock within 300 map units. The first spawn is immediate. Manual and automatic spawns share a 20-second cooldown. Switch automation off to save iron for buildings.
5. Place a **Science Hall** for 48 iron. Workers will supply and build it. Select the site to help with the god. Assign a scientist and choose **Copper extraction**. You can survey copper while the project runs.
6. Place a **House** for 16 iron to expand beyond the six starting beds. Each house adds six beds. Research larger houses, then upgrade each one separately for 12 iron and six copper.

If you run short of mana before creating a dot, use **Rekindle** to get home. Starter mana can only help survey and mine nearby iron and pay for the first worker.

## Dots and projects

| Shape | Role | How to use it |
| --- | --- | --- |
| Circle | Worker | Spawn with the god. Workers mine, haul and build. |
| Triangle | Faith | Assign at the temple. Ponder shorter spawn delays, additional seats or upgrades to individual faith dots. |
| Hexagon | Scientist | Assign at a Science Hall. Research mining, buildings, worker improvements and scientist upgrades. |
| Square | Military | Research military construction, build a station for 24 iron and eight copper, and assign a dot there. |

Release a specialist to free the seat. The dot keeps its specialization and can return to a matching post. One shared science project and one shared pondering project can advance at the same time. Switching projects preserves partial progress. Science upgrades apply to current and future dots of that type.

Research unlocks copper, then ice, then orange, purple and lime shards. Black nanite is the rare black diamond. It cannot be mined. Ice and shards can be gathered and stored. Combat and further uses for these materials are outside this version.

## Controls and saves

Select a unit and tap open space to move. Choose a deposit or construction site to issue a work order. Right-click a target for a quick order. **Auto** returns a worker to automatic duties. Drag to pan, then scroll or pinch to zoom. On touchscreens, tap a building site and confirm. Use G for the god, H for home, B for construction, Space to pause and Escape to close or cancel. The clock shows queued orders and speed controls.

Worlds live in IndexedDB in this browser profile and origin. The game pauses while hidden. **Menu → Saved Worlds** includes backups, export and import. Version 3 starts a new progression system. Versions 1 and 2 remain available for export in their original form. Use a previous game build to play them.

## Development

Use Node.js 24 and npm.

```sh
npm ci
npm test
npm run build
npm run dev
```

With Vite running on the default port, run the desktop and touch browser checks in a second terminal.

```sh
npx playwright install chromium
node tests/browser.mjs
```

Set `CHROMIUM` for an existing Chromium executable or `URL` for a different server. The production output is the static `dist/` directory.

- `src/sim.ts` advances the world at 20 ticks per second and handles spawning.
- `src/data.ts` defines building prices, divine work, research requirements and upgrade tiers.
- `src/economy.ts` handles surveys, movement, mining and construction.
- `src/progression.ts` manages specialist assignments, prayer and research.
- `tests/opening.test.ts` plays three fresh seeds using player commands. It tests the three-to-five-minute copper target for one scientist, then exercises the remaining material unlocks, all four roles and house expansion. The pacing target is a test scenario. Players can accelerate research with more scientists.
