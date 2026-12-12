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
  const { count, codes, covers } = await server.ssrLoadModule('/src/stock.ts')
  const { buildings } = await server.ssrLoadModule('/src/data.ts')
  const { evidence } = await server.ssrLoadModule('/src/civic.ts')
  const [seed = 'iota', minutes = '30', aggression = '0'] = process.argv.slice(2)
  let w: World = createWorld({ seed, aggression: +aggression })
  const start = performance.now()
  function audit() {
    const all = Object.values(w.entities)
    const inventory = all.flatMap((e) => [...e.inv, ...(e.installed ?? [])])
    for (const g of codes) {
      const delta = (k: string) => w.ledger?.[k]?.[g] || 0
      assert.equal(
        count(inventory, g),
        delta('extracted') + delta('made') - delta('loss') - delta('spent'),
        g + ' balance failed at tick ' + w.tick,
      )
    }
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
      const milestones = ['ore', 'age2', 'age3', 'age4', 'hub', 'age5', 'assembly']
      for (const key of milestones) {
        const receipt = f.proof?.[key]?.[0]
        if (!receipt || seen.has(f.id + key)) continue
        if (key.startsWith('age')) assert.ok(evidence(w, f, +key[3]).ready)
        seen.add(f.id + key)
        console.log(
          seed,
          f.id,
          f.personality,
          key,
          'tick',
          receipt.tick,
          'simulated minutes',
          (receipt.tick / 1200).toFixed(2),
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
      'proofs',
      Object.keys(f.proof ?? {}).join(' '),
      'trade deliveries',
      w.routes.filter((r: any) => r.f === f.id && !r.founding).map((r: any) => r.delivered),
    )
  }
} finally {
  await server.close()
}
