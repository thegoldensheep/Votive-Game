import { expect, it } from 'vitest'
import { command, step } from '../src/sim'
import { live, spawn } from '../src/model'
import { shipmentClaims } from '../src/logistics'
import { decodeSnapshot, encodeSnapshot } from '../src/snapshot'
import { worldWithoutConstruction } from './fixtures'
import { construction } from '../src/industryPanels'
import { capacity } from '../src/economy'

function setup() {
  const w = worldWithoutConstruction()
  const f = w.factions.p
  f.autoSpawn = false
  command(w, 'hold')
  const home = w.entities[f.temple]
  const own = { home: home.id, owner: 'p', y: 0 }
  const worker = (x = 0) => spawn(w, { ...own, x, kind: 'dot' })
  const building = (type: string, x: number, built = true) => spawn(w, { ...own, type, x, built, kind: 'building' })
  return { w, home, worker, building }
}

it('splits a distant order across real carriers and preserves exact claims while asleep and through reload', () => {
  const { w, worker, building } = setup()
  const store = building('storehouse', -250)
  store.inv.Fe = 16
  const hall = building('hall', 250, false)
  const crew = Array.from({length: 4}, () => worker())
  step(w, 5)
  expect(crew.map(d => d.task?.quantity)).toEqual([4, 4, 4, undefined])
  expect(shipmentClaims(w, live(w, 'p')).outgoing(store, 'Fe')).toBe(12)
  expect(construction(w, hall, crew[0])).toContain('12 incoming')
  expect(store.inv.Fe).toBe(16)
  step(w, 100)
  expect(store.inv.Fe).toBe(4)
  expect(hall.inv.Fe).toBeUndefined()
  crew[0].energy = 1
  step(w, 6)
  const copy = decodeSnapshot(encodeSnapshot(w)).world
  step(copy, 300)
  expect(copy.entities[hall.id].inv.Fe).toBe(8)
  expect(copy.entities[store.id].inv.Fe).toBe(4)
  expect(copy.entities[crew[1].id].growth?.ap.strength).toBe(1)
  step(copy, 1500)
  expect(copy.entities[hall.id].inv.Fe).toBe(12)
  expect(copy.entities[store.id].inv.Fe).toBe(4)
  expect(copy.entities[crew[0].id].growth?.ap.strength).toBeGreaterThan(0)
})

it('weighs both legs and gates, then rechecks protected stock at pickup', () => {
  const { w, worker, building } = setup()
  const far = building('storehouse', -225)
  const near = building('storehouse', 80)
  far.inv.Fe = near.inv.Fe = 4
  const site = building('house', 200, false)
  const dot = worker()
  step(w, 5)
  expect(dot.task?.source).toBe(near.id)
  near.keep = { Fe: 4 }
  step(w, 5)
  expect(dot.task?.source).toBe(far.id)
  expect(near.inv.Fe).toBe(4)
  step(w, 300)
  expect(site.inv.Fe).toBe(4)
  expect(near.inv.Fe).toBe(4)
})

it('uses a one-way gate for an earlier pickup even if a different source is closer by walking', () => {
  const { w, worker, building } = setup()
  const f = w.factions.p
  f.age = 2
  f.gift = 'gates'
  f.gates = [{ entrance: {x: 0, y: 0}, exit: {x: 190, y: 0}, enabled: true, active: true }]
  const near = building('storehouse', -20)
  const remote = building('storehouse', 220)
  near.inv.Fe = remote.inv.Fe = 4
  building('house', 260, false)
  const d = worker()
  step(w, 5)
  expect(d.task?.source).toBe(remote.id)
})

it('redirects a spare builder after 15s while keeping the only remaining builder at work', () => {
  const { w, worker, building, home } = setup()
  const build = building('hall', 60, false)
  build.inv.Fe = 12
  const crew = [worker(60), worker(60)]
  step(w, 10)
  const other = building('house', -200, false)
  home.inv.Fe = 4
  step(w, 300)
  expect(crew.every(d => d.task?.target === build.id)).toBe(true)
  step(w, 5)
  expect(crew.filter(d => d.task?.target === other.id)).toHaveLength(1)
  const builder = crew.find(d => d.task?.target === build.id)!
  expect(builder.growth?.ap.strength).toBe(15)
  const third = building('house', -210, false)
  home.inv.Fe = 8
  step(w, 320)
  expect(builder.task?.target).toBe(build.id)
  expect(third.inv.Fe).toBeUndefined()
})

it('preserves a partly mined unit before answering an old delivery request', () => {
  const { w, worker, building, home } = setup()
  const ore = live(w).find(d => d.type === 'O')!
  ore.surveyed = ore.seen = true
  const site = building('house', -200, false)
  home.inv.Fe = 4
  w.tick = 301
  site.waitingSince = { Fe: 1 }
  const d = worker(ore.x)
  d.y = ore.y
  d.task = {kind: 'mine', target: ore.id, progress: 0.25}
  step(w, 5)
  expect(d.task?.kind).toBe('mine')
  expect(d.inv.O).toBeUndefined()
  step(w, 14)
  expect(d.inv.O).toBe(1)
  expect(d.task?.target).toBe(site.id)
})

it('applies personal capacity and mining speed and keeps old saves at zero growth', () => {
  const { w, worker } = setup()
  const d = worker()
  w.revision = 6
  const copy = decodeSnapshot(encodeSnapshot(w)).world
  expect(copy.revision).toBe(14)
  expect(copy.entities[d.id].growth).toBeUndefined()
  w.revision = 7
  const ore = live(w).find(b => b.type === 'O')!
  ore.surveyed = ore.seen = true
  d.x = ore.x
  d.y = ore.y
  d.growth = { ap: {}, recent: {}, ranks: { carry: 2, mining: 5 }, active: 0, last: [], ticks: {}, saved: 0 }
  expect(capacity(w, d)).toBe(6)
  expect(command(w, 'mine', {actor: d.id, target: ore.id})).toBe('')
  step(w, 80)
  expect(d.inv.O).toBe(5)
  expect(d.growth.ap.strength).toBe(4)
})

it('rejects malformed reservations, arbitrary district targets and future waiting timestamps', () => {
  const { w, worker, building } = setup()
  const site = building('house', -150, false)
  const d = worker()
  d.task = { kind: 'assist', target: site.id, good: 'Fe', quantity: -1 }
  expect(() => encodeSnapshot(w)).toThrow(/delivery quantity/)
  d.inv.Fe = 1
  d.task = { kind: 'unload', target: site.id, good: 'Fe', quantity: 1, district: true }
  expect(() => encodeSnapshot(w)).toThrow(/district delivery/)
  delete d.task
  site.waitingSince = {Fe: w.tick+1}
  expect(() => encodeSnapshot(w)).toThrow(/supply wait/)
})
