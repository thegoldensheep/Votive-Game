// node scripts/rival-history.ts iota 30 0
// Live, headless simulation. No grants, manual orders or age changes.
import { createServer } from 'vite'
import { strict as assert } from 'node:assert'
import type { World } from '../src/model'

const server = await createServer({
  configFile: false,
  optimizeDeps: { noDiscovery: true },
  server: { middlewareMode: true, hmr: false, ws: false },
  appType: 'custom',
})
try {
  const { createWorld, step } = await server.ssrLoadModule('/src/sim.ts')
  const { encodeSnapshot, decodeSnapshot } = await server.ssrLoadModule('/src/snapshot.ts')
  const { audit: balance, covers } = await server.ssrLoadModule('/src/stock.ts')
  const { manaCap } = await server.ssrLoadModule('/src/mana.ts')
  const { buildings } = await server.ssrLoadModule('/src/data.ts')
  const { evidence } = await server.ssrLoadModule('/src/civic.ts')
  const [seed = 'iota', minutes = '30', aggression = '0'] = process.argv.slice(2)
  let w: World = createWorld({ seed, aggression: +aggression })
  const start = performance.now()
  function audit() {
    const all = Object.values(w.entities)
    for (const row of balance(w))
      assert.equal(row.difference, 0, row.g + ' balance failed at tick ' + w.tick)
    for (const f of Object.values(w.factions))
      assert.ok(f.charge >= 0 && f.charge <= manaCap(f), f.name + ' mana outside bounds')
    for (const b of all) {
      if (b.kind === 'building' && b.built && !b.dead && b.type !== 'temple')
        assert.ok(covers(b.installed, buildings[b.type].cost), b.id + ' incomplete structure')
    }
  }
  const seen = new Set<string>()
  while (w.tick < +minutes * 1200 && w.factions.p.state !== 'Extinct') {
    step(w)
    if (w.tick % 20) continue
    if (w.tick % 1200 === 0) audit()
    if (w.tick % 3600 === 0) w = decodeSnapshot(encodeSnapshot(w)).world
    for (const f of Object.values(w.factions)) {
      if (f.id === 'p') continue
      const milestones = ['ore', 'age2', 'mill', 'age3', 'age4', 'hub', 'age5', 'forge', 'assembly']
      for (const key of milestones) {
        if (seen.has(f.id + key)) continue
        const tick = f.proof?.[key]?.[0]?.tick ??
          (['mill', 'forge', 'assembly'].includes(key)
            ? Object.values(w.entities).find((b) => b.owner === f.id && b.type === key && b.built)?.completed
            : undefined)
        if (!tick) continue
        if (key.startsWith('age')) assert.ok(evidence(w, f, +key[3]).ready)
        seen.add(f.id + key)
        console.log(
          seed,
          f.id,
          f.personality,
          key,
          'tick',
          tick,
          'simulated minutes',
          (tick / 1200).toFixed(2),
          'wall seconds',
          ((performance.now() - start) / 1000).toFixed(2),
        )
        audit()
      }
    }
  }
  audit()
  for (const f of Object.values(w.factions)) {
    if (f.id === 'p') continue
    console.log(
      f.name,
      'age',
      f.age,
      'born',
      f.populationBirths,
      'temple prayers',
      f.templePrayers,
      'spells',
      f.tech.filter((id) => /^(ember|tide)/.test(id)),
      'proofs',
      Object.keys(f.proof ?? {}).join(' '),
      'trade deliveries',
      w.routes.filter((r: any) => r.f === f.id && !r.founding).map((r: any) => r.delivered),
    )
  }
} finally {
  await server.close()
}
