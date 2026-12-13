import { expect, it } from 'vitest'
import { activity } from '../src/economicHistory'
import { canMine, capacity, constructionCrew, placement } from '../src/economy'
import { dist, live, spawn, type Entity } from '../src/model'
import { command, population, step } from '../src/sim'
import { worldWithoutConstruction } from './fixtures'

function setup() {
  const w = worldWithoutConstruction('candle')
  const f = w.factions.p,
    home = w.entities[f.temple],
    god = w.entities[f.god]
  f.autoSpawn = false // These scenarios control the exact crew and iron supply.
  command(w, 'hold')
  const resources = live(w).filter((e) => e.kind === 'resource' && e.seen)
  const ore = resources.find((e) => e.type === 'O')!
  const worker = () => spawn(w, { x: 35, y: 0, kind: 'dot', owner: f.id, home: f.temple })
  const order = (action: string, e: Entity, actor = god) =>
    command(w, action, { actor: actor.id, target: e.id })
  return { w, f, home, god, ore, worker, resources, order }
}

it('requires a god survey per deposit and the material unlock, including automatic workers', () => {
  const { w, f, home, god, resources, worker, order } = setup()
  const dot = worker()
  step(w, 200)
  expect(home.inv).toEqual({})
  expect(dot.task).toBeUndefined()
  expect(resources.every((e) => !e.surveyed)).toBe(true)
  for (const e of resources) {
    expect(order('mine', e)).toBeTruthy()
    expect(order('mine', e, dot)).toBeTruthy()
    expect(order('survey', e, dot)).toBeTruthy()
  }
  const copper = resources.find((e) => e.type === 'C')!
  god.x = copper.x
  god.y = copper.y
  expect(order('survey', copper)).toBe('')
  step(w, 39)
  expect(copper.surveyed).toBe(false)
  step(w)
  expect(copper.surveyed).toBe(true)
  expect(f.charge).toBe(96)
  expect(order('survey', copper)).toBeTruthy()
  expect(order('mine', copper)).toMatch(/Copper/)
  step(w, 20)
  expect(dot.task).toBeUndefined()
  f.levels.copper = 1
  expect(order('mine', copper)).toBe('')
  step(w, 20)
  expect(god.inv.C).toBe(2)
  expect(f.charge).toBe(93.5)
  expect(dot.task?.target).toBe(copper.id)
  for (const e of resources) {
    if (e !== copper) expect(canMine(w, e)).toBeTruthy()
    e.surveyed = true
    expect(!canMine(w, e)).toBe(['C', 'O'].includes(e.type))
  }
  f.levels.ice = f.levels.orange = f.levels.purple = f.levels.lime = 1
  for (const e of resources) expect(!canMine(w, e)).toBe(e.type !== 'N')
  const nanite = resources.find((e) => e.type === 'N')!
  expect(order('mine', nanite)).toMatch(/cannot/)
  expect(order('mine', nanite, dot)).toMatch(/cannot/)
})

it('recovers an exhausted god through construction and feeding, while restricting general use', () => {
  const { w, f, home, god, ore, order } = setup()
  f.charge = 0
  god.x = 500
  expect(command(w, 'rekindle')).toBe('')
  expect(command(w, 'move', { x: 40, y: 0 })).toBeTruthy()
  for (let i = 0; i < 150 && god.task; i++) step(w)
  expect(dist(god, home)).toBeLessThan(45)
  const x = god.x
  expect(command(w, 'move', { x: 80, y: 0 })).toBe('')
  step(w, 20)
  expect(god.x).toBe(x)
  expect(order('survey', ore)).toBe('')
  for (let i = 0; i < 100 && god.task; i++) step(w)
  expect(order('mine', ore)).toBe('')
  step(w, 200)
  expect(god.inv.O).toBe(16)
  expect(order('unload', home)).toBe('')
  step(w, 100)
  expect(home.inv).toEqual({})
  expect(command(w, 'birth')).toMatch(/ingot/)
  expect(command(w, 'build', { type: 'ironPlant', x: -80, y: 0 })).toBe('')
  const plant = live(w).find((b) => b.type === 'ironPlant')!
  expect(order('assist', plant)).toBe('')
  for (let i = 0; i < 500 && god.task; i++) step(w)
  expect(plant.built).toBe(true)
  expect(god.inv.O).toBe(8)
  expect(order('unload', plant)).toBe('')
  step(w, 321)
  expect(plant.inv.Fe).toBe(2)
  expect(command(w, 'birth')).toBe('')
  expect(f.kindling).toBe(0)
  expect(f.charge).toBe(0)
  expect(command(w, 'rekindle')).toBeTruthy()
})

it('charges only actual flight and cargo transfer and supports redirecting a worker with cargo', () => {
  const { w, f, god, home, worker, ore, order } = setup()
  expect(command(w, 'move', { x: 300, y: -10 })).toBe('')
  step(w, 20)
  expect(god.x).toBe(175)
  expect(f.charge).toBe(99)
  god.inv.O = 4
  expect(order('unload', home)).toBe('')
  step(w, 5)
  expect(home.inv).toEqual({})
  expect(god.inv.O).toBe(4)
  for (let i = 0; i < 30 && god.task; i++) step(w)
  expect(god.inv).toEqual({})
  expect(home.inv.O).toBe(4)
  expect(f.charge).toBeCloseTo(97.5 - 22 * 0.05)
  const dot = worker()
  ore.surveyed = true
  expect(order('mine', ore, dot)).toBe('')
  step(w, 50)
  expect(dot.inv.O).toBe(1)
  expect(activity(w, ore, 'O').departed).toBe(1)
  expect(command(w, 'move', { actor: dot.id, x: 180, y: 12 })).toBe('')
  step(w, 100)
  expect(dot).toMatchObject({ x: 180, y: 12, task: { kind: 'hold' }, inv: { O: 1 } })
  expect(order('unload', home, dot)).toBe('')
  step(w, 55)
  expect(home.inv.O).toBe(5)
  expect(order('auto', home, dot)).toBe('')
  step(w, 200)
  expect(home.inv.O).toBeGreaterThan(5)
})

it('applies efficiency, logistics and movement tiers to existing workers', () => {
  const { w, f, ore, worker, order } = setup()
  const dot = worker()
  expect(capacity(w, dot)).toBe(4)
  f.levels.logistics = f.levels.efficiency = f.levels.movement = 3
  expect(capacity(w, dot)).toBe(12)
  expect(command(w, 'move', { actor: dot.id, x: 150, y: 0 })).toBe('')
  step(w, 20)
  expect(dot.x).toBeCloseTo(35 + 55 * 1.6)
  ore.surveyed = true
  dot.x = ore.x
  dot.y = ore.y
  expect(order('mine', ore, dot)).toBe('')
  step(w, 120)
  expect(dot.inv.O).toBe(12)
  expect(dot.task?.kind).toBe('mine')
})

it('supports a god-only supply run and 4× building, without double-charging the materials', () => {
  const { w, f, god, home, worker, order } = setup()
  expect(command(w, 'build', { type: 'house', x: -80, y: 0 })).toBe('')
  const site = live(w).find((e) => e.type === 'house')!
  home.inv.Fe = 4
  god.x = 0
  god.y = 0
  expect(order('assist', site)).toBe('')
  step(w)
  expect(god.inv.Fe).toBe(4)
  expect(f.charge).toBe(98.5)
  expect(home.inv.Fe).toBe(0)
  expect(site.inv.Fe).toBeUndefined()
  expect(activity(w, home, 'Fe').departed).toBe(4)
  expect(activity(w, site, 'Fe').delivered).toBe(0)
  god.x = site.x
  god.y = site.y
  step(w)
  expect(f.charge).toBe(97)
  expect(site.inv.Fe).toBe(4)
  expect(activity(w, home, 'Fe').departed).toBe(4)
  expect(activity(w, site, 'Fe').delivered).toBe(4)
  step(w, 15 * 20 - 1)
  expect(site.built).toBe(false)
  step(w)
  expect(site.built).toBe(true)
  expect(f.charge).toBe(74.5)
  expect(site.inv).toEqual({})
  expect(population(w).beds).toBe(12)
  expect(order('upgrade', site)).toMatch(/Larger houses/)
  f.levels.houses = 1
  expect(order('upgrade', site)).toMatch(/permanent specialization/)
  expect(command(w, 'fit', { target: site.id, fit: 'tenement', confirm: true })).toBe('')
  expect(order('upgrade', site)).toBeTruthy()
  expect(population(w).beds).toBe(12)
  god.inv = { Fe: 3, Cu: 2 }
  expect(order('assist', site)).toBe('')
  step(w, 100)
  expect(site.work).toBe(0)
  expect(god.status).toMatch(/level 2/)
  const builder = worker()
  builder.level = 2
  builder.x = site.x
  expect(order('assist', site, builder)).toBe('')
  step(w, 20)
  expect(site.work).toBeCloseTo(5)
  step(w, 11 * 20)
  expect(population(w).beds).toBe(18)
  expect(site.upgraded).toBe(true)
  expect(order('upgrade', site)).toBeTruthy()
})

it('automatic workers cooperate to mine, deliver and build without producing resources from nothing', () => {
  const { w, home, worker, ore, f } = setup()
  const location = { x: -80, y: 0 }
  expect(placement(w, 'station', location)).toMatch(/Research/)
  expect(placement(w, 'house', home)).toMatch(/clearance/)
  expect(placement(w, 'hall', { x: 340, y: 0 })).toMatch(/service/)
  expect(placement(w, 'temple', location)).toBeTruthy()
  f.levels.station = 1
  expect(placement(w, 'station', location)).toBe('')
  expect(command(w, 'build', { type: 'hall', ...location })).toBe('')
  const site = live(w).find((e) => e.type === 'hall')!
  expect(command(w, 'build', { type: 'ironPlant', x: 57, y: 15 })).toBe('')
  worker()
  worker()
  worker()
  step(w, 100)
  expect(site.work).toBe(0)
  ore.surveyed = true
  // Use a non-renewing fixture to make all extracted stock measurable.
  ore.cap = 0
  const start = ore.stock
  step(w, 5000)
  expect(site.built).toBe(true)
  const inventory = live(w, 'p').reduce((n, d) => n + (d.inv.O ?? 0) + 4 * (d.inv.Fe ?? 0), 0)
  expect(start - ore.stock).toBe(8 + 48 + inventory)
})

it('counts divine help as exactly four base workers alongside several builders and pauses it without mana', () => {
  const { w, f, god, worker, order } = setup()
  const crew = [god, worker(), worker()]
  expect(command(w, 'build', { type: 'house', x: -80, y: 0 })).toBe('')
  const house = live(w).find((e) => e.type === 'house')!
  house.inv.Fe = 4
  for (const u of crew) {
    u.x = house.x
    u.y = house.y
    expect(order('assist', house, u)).toBe('')
  }
  f.charge = 1.5
  step(w, 20)
  expect(house.work).toBeCloseTo(6)
  expect(f.charge).toBe(0)
  expect(constructionCrew(w, house)).toEqual({ count: 2, divine: false, rate: 2, eta: 27 })
  step(w, 20)
  expect(house.work).toBeCloseTo(8)
  expect(house.built).toBe(false)
  step(w, 26 * 20)
  expect(house.built).toBe(true)
})

it.each([
  [1, false, 60],
  [2, false, 30],
  [0, true, 15],
  [2, true, 10],
] as const)('builds with %i workers and divine help = %s in exactly %is', (count, divine, duration) => {
  const { w, god, worker, order } = setup()
  expect(command(w, 'build', { type: 'house', x: -80, y: 0 })).toBe('')
  const house = live(w).find((e) => e.type === 'house')!
  house.inv.Fe = 4
  const crew = Array.from({ length: count }, worker)
  if (divine) crew.push(god)
  for (const u of crew) {
    u.x = house.x
    u.y = house.y
    expect(order('assist', house, u)).toBe('')
  }
  expect(constructionCrew(w, house)).toEqual({ count, divine, rate: 60 / duration, eta: duration })
  step(w, duration * 20 - 1)
  expect(house.built).toBe(false)
  step(w)
  expect(house.built).toBe(true)
  expect(house.completedAt).toBe(w.tick)
})

it('waits for deliveries without draining energy and pauses advanced work when its builder rests', () => {
  const { w, f, god, worker, order } = setup()
  f.levels.station = 1
  expect(command(w, 'build', { type: 'station', x: -80, y: 0 })).toBe('')
  const site = live(w).find((e) => e.type === 'station')!
  const dot = worker()
  dot.level = 2
  dot.energy = 1
  for (const u of [god, dot]) {
    u.x = site.x
    u.y = site.y
    expect(order('assist', site, u)).toBe('')
  }
  step(w, 20)
  expect(dot.energy).toBe(1)
  expect(constructionCrew(w, site).eta).toBeNull()
  site.inv = { Fe: 6, Cu: 2 }
  step(w)
  expect(site.work).toBeCloseTo(5 / 20)
  expect(dot.rest).toBe(-1)
  expect(constructionCrew(w, site).eta).toBeNull()
  expect(order('assist', site, dot)).toBeTruthy()
  step(w, 20)
  expect(site.work).toBeCloseTo(5 / 20)
  expect(god.status).toMatch(/Waiting for a level 2 worker/)
})

it('combines Masonry and efficiency on the trained builder only', () => {
  const { w, f, god, worker, order } = setup()
  f.levels.efficiency = 3
  const builder = worker()
  builder.courses = ['craft']
  expect(command(w, 'build', { type: 'house', x: -80, y: 0 })).toBe('')
  const house = live(w).find((e) => e.type === 'house')!
  house.inv.Fe = 4
  for (const u of [god, builder, worker()]) {
    u.x = house.x
    u.y = house.y
    expect(order('assist', house, u)).toBe('')
  }
  expect(constructionCrew(w, house).rate).toBe(4 + 2.5 + 2)
  step(w, 20)
  expect(house.work).toBeCloseTo(8.5)
})
