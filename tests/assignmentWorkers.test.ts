import { decodeSnapshot, encodeSnapshot } from '../src/snapshot'
import { expect, it } from 'vitest'
import { activity } from '../src/economicHistory'
import { constructionCrew } from '../src/economy'
import { live, spawn, type AssignmentAction, type Entity, type World } from '../src/model'
import { outputLimit, total } from '../src/production'
import { command, step } from '../src/sim'
import { worldWithoutConstruction } from './fixtures'

function setup() {
  const w = worldWithoutConstruction()
  const f = w.factions.p
  f.autoSpawn = false
  command(w, 'hold')
  const home = w.entities[f.temple]
  const worker = () => spawn(w, { kind: 'dot', x: 30, y: 0, owner: 'p', home: home.id })
  const building = (type: string, x: number) =>
    spawn(w, { kind: 'building', type, x, y: 0, owner: 'p', home: home.id })
  const ore = live(w).find((e) => e.kind === 'resource' && e.type === 'O')!
  ore.surveyed = true
  ore.cap = 0
  const plant = building('ironPlant', 115)
  const box = building('storehouse', 175)
  const dot = worker()
  const mine = { id: 'm', kind: 'mine', resource: ore.id } as const
  const deliver = { id: 'd', kind: 'deliver', good: 'O', target: plant.id } as const
  const haul = { id: 'h', kind: 'haul', good: 'Fe', source: plant.id, target: box.id } as const
  function assign(actions: AssignmentAction[], d = dot) {
    const center = { x: 100, y: 0 }
    expect(command(w, 'setAssignment', { actor: d.id, center, radius: 95, actions })).toBe('')
  }
  return { w, f, home, dot, plant, box, building, worker, ore, mine, deliver, haul, assign }
}

function until(w: World, condition: () => boolean, ticks = 500) {
  for (let i = 0; i < ticks && !condition(); i++) step(w)
  expect(condition()).toBe(true)
}

it('walks to the center, then repeats the chosen ore chain without touching closer alternatives', () => {
  const { w, dot, ore, plant, home, box, building, mine, deliver, haul, assign } = setup()
  const near = building('storehouse', 110)
  const other = building('ironPlant', 97)
  const initial = ore.stock
  assign([haul, deliver, mine])
  expect(dot.x).toBe(30)
  step(w)
  expect(dot.x).toBeGreaterThan(30)
  expect(dot.x).toBeLessThan(100)
  until(w, () => dot.x === 100 && !dot.task)
  for (const type of ['auto', 'move', 'hold', 'mine', 'assist', 'unload'])
    expect(command(w, type, { actor: dot.id, target: ore.id, x: 0, y: 0 })).toMatch(/assignment/i)
  step(w, 2200)
  expect(box.inv.Fe).toBeGreaterThan(5)
  expect([near.inv, home.inv, other.inv]).toEqual([{}, {}, {}])
  const iron = (e: Entity) => (e.inv.O ?? 0) + (e.inv.Fe ?? 0) * 4
  expect(iron(plant) + iron(box) + iron(dot)).toBe(initial - ore.stock)
})

it('fills up on an isolated mine action and waits without an automatic unload or idle energy cost', () => {
  const { w, dot, mine, assign, home, plant } = setup()
  assign([mine])
  step(w, 200)
  expect(dot.inv.O).toBe(4)
  expect(dot.task).toBeUndefined()
  const energy = dot.energy
  step(w, 200)
  expect(dot.energy).toBe(energy)
  expect([home.inv, plant.inv]).toEqual([{}, {}])
  expect(dot.status).toMatch(/waiting/i)
})

it('clears blocked output before mining and avoids mining more than the named plant can accept', () => {
  const { w, dot, mine, deliver, haul, assign, ore, plant, box } = setup()
  plant.inv = { Fe: outputLimit, O: 16 }
  const initial = ore.stock
  box.inv = { Cu: 160 }
  assign([mine, deliver, haul])
  step(w, 200)
  expect(ore.stock).toBe(initial)
  expect(dot.inv).toEqual({})
  box.inv = {}
  until(w, () => !!dot.inv.Fe)
  expect(dot.assignment?.activeActionId).toBe(haul.id)
  expect(activity(w, plant, 'Fe').departed).toBe(dot.inv.Fe)
  expect(activity(w, box, 'Fe').delivered).toBe(0)
  step(w, 850)
  expect(box.inv.Fe).toBeGreaterThanOrEqual(outputLimit)
  expect(ore.stock).toBeLessThan(initial)
})

it('keeps a named load on its original route over rest, partial delivery and temporary blockage', () => {
  const { w, dot, haul, assign, building, plant, box } = setup()
  const second = building('storehouse', 80)
  const source = building('ironPlant', 40)
  plant.inv = { Fe: 4 }
  assign([haul, { ...haul, id: 'alt', source: source.id, target: second.id }])
  until(w, () => dot.inv.Fe === 4)
  box.inv.Cu = 159
  dot.energy = 1
  step(w, 1500)
  expect(dot.inv.Fe).toBe(3)
  expect(dot.assignment?.activeActionId).toBe(haul.id)
  expect(box.inv.Fe).toBe(1)
  expect(second.inv).toEqual({})
  box.inv.Cu = 156
  step(w, 50)
  expect(dot.inv.Fe).toBeUndefined()
  expect(box.inv.Fe).toBe(4)
  expect(second.inv).toEqual({})
})

it('keeps unrelated cargo on delivery and never trades it for stock at a general store', () => {
  const { w, dot, plant, box, assign } = setup()
  dot.inv = { Cu: 3, O: 1 }
  box.inv = { O: 20 }
  assign([
    { id: 'raw', kind: 'deliver', good: 'O', target: box.id },
    { id: 'stock', kind: 'haul', good: 'O', source: box.id, target: plant.id },
  ])
  step(w, 250)
  expect(dot.inv.Cu).toBe(3)
  expect(box.inv.Cu).toBeUndefined()
  expect(total(dot.inv)).toBeLessThanOrEqual(4)
  expect(box.inv.O).toBeLessThan(20)
})

it('reserves a source once across workers and rechecks both ends before pickup', () => {
  const { w, worker, dot, haul, assign, plant, box } = setup()
  const second = worker()
  plant.x = 180
  plant.inv = { Fe: 1 }
  assign([haul])
  assign([haul], second)
  until(w, () => !!dot.task?.source)
  expect(second.task).toBeUndefined()
  plant.inv = {}
  step(w, 60)
  expect(dot.inv).toEqual({})
  expect(second.inv).toEqual({})
  plant.inv = { Fe: 1 }
  until(w, () => !!dot.task?.source)
  box.pending = 'Cu'
  step(w, 100)
  expect(plant.inv.Fe).toBe(1)
  expect(dot.inv).toEqual({})
  expect(box.inv).toEqual({})
  expect(activity(w, plant, 'Fe').departed).toBe(0)
})

it('does not turn a supply trip into unauthorized construction or follow it into another upgrade', () => {
  const { w, dot, plant, box, assign, worker } = setup()
  const builder = worker()
  builder.level = 4
  plant.upgrading = true
  plant.upgrade = 'speed'
  plant.upgradeQueue = [{ key: 'speed', tier: 2 }]
  plant.materials = { Cu: 2 }
  box.inv = { Fe: 12 }
  const site = { target: plant.id, upgrade: 'speed', tier: 1 }
  assign([{ ...site, id: 'supply', kind: 'haul', site: true, good: 'Fe', source: box.id }])
  assign([{ ...site, id: 'build', kind: 'build' }], builder)
  until(w, () => plant.work > 0)
  expect(constructionCrew(w, plant).count).toBe(1)
  expect(dot.task).toBeUndefined()
  plant.work = 59.99
  step(w, 100)
  expect(plant.improvements?.speed).toBe(1)
  expect(plant.upgrade).toBe('speed')
  expect(plant.materials).toEqual({})
  expect(box.inv.Fe).toBe(8)
  for (const d of [dot, builder]) {
    expect(d.assignment?.actions[0].completed).toBe(true)
    expect(d.assignment?.activeActionId).toBeUndefined()
    expect(d.task).toBeUndefined()
  }
})

it('reserves the final input load across assigned miners and ordinary workers', () => {
  const { w, worker, dot, mine, deliver, haul, assign, plant, box, ore } = setup()
  const second = worker()
  // Freeze the current batch long enough to inspect the last input slot.
  plant.inv.O = 12
  const initial = ore.stock
  assign([mine, deliver, haul])
  assign([mine, deliver, haul], second)
  until(w, () => dot.task?.kind === 'mine')
  const ordinary = worker()
  ordinary.inv = { O: 4 }
  step(w, 120)
  expect(plant.inv.O).toBe(16)
  expect(initial - ore.stock).toBe(4)
  expect(dot.inv.O ?? 0).toBe(0)
  expect(second.inv.O ?? 0).toBe(0)
  plant.inv.Fe = outputLimit
  until(w, () => !!box.inv.Fe)
})

it('services both chains when the nearer input and its output remain continuously available', () => {
  const { w, dot, plant, box, building, assign, haul } = setup()
  const other = building('copperPlant', 185)
  const a = building('storehouse', 105)
  const b = building('storehouse', 170)
  a.inv.O = b.inv.C = 120
  plant.improvements = other.improvements = { speed: 2 }
  assign([
    { id: 'raw1', kind: 'haul', source: a.id, target: plant.id, good: 'O' },
    haul,
    { id: 'raw2', kind: 'haul', source: b.id, target: other.id, good: 'C' },
    { ...haul, id: 'other', source: other.id, good: 'Cu' },
  ])
  step(w, 2800)
  expect(box.inv.Cu).toBeGreaterThan(4)
  expect(box.inv.Fe).toBeGreaterThan(4)
  expect(dot.assignment!.lastRun!.every((tick) => w.tick - tick < 1200)).toBe(true)
})

it('continues the iron route through a long shift, sleep and a reload with no stock lost', () => {
  const { w, ore, plant, box, dot, assign, mine, deliver, haul } = setup()
  // Restore the normal renewable deposit for a multi-shift run.
  ore.cap = ore.stock
  assign([mine, deliver, haul])
  dot.energy = 400
  step(w, 2000)
  const saved = decodeSnapshot(encodeSnapshot(w)).world
  const first = box.inv.Fe ?? 0
  step(w, 12000)
  step(saved, 12000)
  expect(saved).toEqual(w)
  expect(box.inv.Fe).toBeGreaterThan(first + 30)
  expect(plant.inv.O ?? 0).toBeLessThanOrEqual(16)
  expect(dot.assignment?.actions).toHaveLength(3)
})
