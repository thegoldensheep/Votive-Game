import { expect, it } from 'vitest'
import { buildings } from '../src/data'
import { onReceipt } from '../src/civic'
import { cmdEconomy, complete, constructionCost, outputSpace, refitCost, tickEconomy } from '../src/economy'
import { spawn, type Cost, type Good } from '../src/model'
import { createWorld } from '../src/sim'
import { decodeSnapshot, encodeSnapshot } from '../src/snapshot'
import { count } from '../src/stock'
import { panelSteward } from '../src/steward'

function setup() {
  const w = createWorld({ seed: 'the-forge' })
  const f = w.factions.p
  const home = f.temple
  const city = w.entities[home]
  const site = { x: -84, y: 0, owner: f.id, home }
  const mill = spawn(w, { ...site, kind: 'building', type: 'mill', name: 'Wire mill', want: true })
  const lots = (cost: Cost) => Object.entries(cost).map(([g, n]) => ({ g: g as Good, n, owner: f.id, origin: home }))
  const run = (ticks: number) => {
    for (let i = 0; i < ticks; i++) {
      w.tick++
      tickEconomy(w)
    }
  }
  return { w, f, city, site, mill, lots, run }
}

it('delivers a complete refit by carrier, then charges fresh crystals to switch', () => {
  const { w, f, mill, site, run, city, lots } = setup()
  const request = (value: string) => cmdEconomy(w, f, 'upgrade', { target: mill.id, value })
  f.age = 2
  expect(request('rapid')).toBeTruthy()
  f.age = 3
  expect(request('rapid')).toBe('')
  expect(request('buffer')).toBeTruthy()
  spawn(w, { ...site, kind: 'dot', pinJob: 'Haul' })
  city.inv.push(...lots({ A: 4, B: 4, R: 1, Z: 2 }))
  run(600)
  expect(mill.upgrade).toBeUndefined()
  expect(count(mill.inv, 'R')).toBe(1)
  city.inv.push(...lots({ R: 1 }))
  run(300)
  expect(mill.upgrade).toBe('rapid')
  expect(mill.draw).toBe(buildings.mill.power + 2)
  expect(request('rapid')).toBeTruthy()
  expect(request('buffer')).toBe('')
  run(600)
  expect(mill.upgrade).toBe('buffer')
  expect(mill.draw).toBe(buildings.mill.power)
  expect(outputSpace(f, true)).toBe(8)
  expect(count(mill.installed)).toBe(12)
  expect(count(city.inv)).toBe(0)
})

it('preserves the running batch when a rapid line arrives', () => {
  const { w, f, site, mill, run, lots } = setup()
  f.age = 3
  spawn(w, { ...site, kind: 'building', type: 'solar' })
  spawn(w, { ...site, kind: 'dot', role: 'operate', pinJob: 'Operate',
    task: { phase: 'operate', dest: mill.id, n: 0, progress: 0 } })
  mill.inv = lots({ C: 8 })
  run(1)
  expect(mill.cycle.duration).toBe(160)
  expect(cmdEconomy(w, f, 'upgrade', { target: mill.id, value: 'rapid' })).toBe('')
  mill.inv.push(...lots({ A: 2, B: 2, R: 2 }))
  run(158)
  expect(mill.cycle.progress).toBe(159)
  expect(count(mill.inv, 'W')).toBe(0)
  run(2)
  expect(count(mill.inv, 'W')).toBe(2)
  expect(mill.cycle.duration).toBe(120)
})

it('completes a previously accepted construction bill and a legacy refit exactly once', () => {
  const { w, site, lots, f } = setup()
  f.age = 3
  const legacy = { O: 20, A: 12, K: 2 }
  const b = spawn(w, { ...site, kind: 'building', type: 'fabricator', built: false,
    inv: lots(legacy), constructionCost: legacy })
  const worker = spawn(w, { ...site, kind: 'dot' })
  expect(constructionCost(b)).toEqual(legacy)
  complete(w, b, worker)
  expect(b.built).toBe(true)
  expect(count(b.installed, 'W')).toBe(0)
  b.upgrading = 'rapid'
  b.refitCost = { A: 4, B: 2 }
  b.inv = lots(b.refitCost)
  const restored = decodeSnapshot(encodeSnapshot(w)).world
  const building = restored.entities[b.id]
  tickEconomy(restored)
  expect(building.upgrade).toBe('rapid')
  expect(count(building.installed, 'A')).toBe(16)
  expect(cmdEconomy(restored, restored.factions.p, 'upgrade', { target: b.id, value: 'buffer' })).toBe('')
  expect(refitCost(building)).toEqual({ A: 2, B: 2, Z: 2 })
})

it('shows linked supply choices, without making locked sites placeable', () => {
  const { w, f, city, mill } = setup()
  const panel = (panel: string, view: object = {}) => panelSteward({
    w, f, e: mill, city, panel, selected: mill.id, q: '', filter: '', view,
  })
  f.age = 2
  expect(panel('build', { showNext: true })).toContain('Circuit fabricator')
  expect(panel('build', { showNext: true })).not.toContain('Place Circuit fabricator')
  expect(panel('materials', { material: 'B' })).toContain('Circuit fabricator · Age III')
  f.age = 3
  expect(panel('materials', { material: 'B' })).toContain('Place Circuit fabricator')
  expect(panel('materials', { material: 'W' })).toContain('Inspect Wire mill')
  expect(panel('inspect')).toContain('2 ember crystal')
  expect(panel('inspect')).toContain('2 tide crystal')
})

it('celebrates each new product once, even on a split delivery and reload', () => {
  const { w, f, site, city, lots } = setup()
  const carrier = spawn(w, { ...site, kind: 'dot' })
  const load = { ...lots({ W: 1 })[0], batch: 'first-wire' }
  onReceipt(w, carrier, city, [load])
  const restored = decodeSnapshot(encodeSnapshot(w)).world
  onReceipt(restored, restored.entities[carrier.id], restored.entities[f.temple], [{ ...load, offset: 1 }])
  expect(restored.events.filter(e => e.text.startsWith('Wire delivered'))).toHaveLength(1)
})
