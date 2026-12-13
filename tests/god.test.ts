import { expect, it } from 'vitest'
import { constructionCrew, godDrain } from '../src/economy'
import { recipe } from '../src/production'
import { live, spawn } from '../src/model'
import { command, createWorld, population, step } from '../src/sim'
import { decodeSnapshot, encodeSnapshot } from '../src/snapshot'

function setup() {
  const w = createWorld()
  const god = w.entities[w.factions.p.god]
  const iron = live(w).find((e) => e.type === 'O')!
  const plant = live(w, 'p').find((e) => e.type === 'ironPlant')!
  return { w, god, iron, plant }
}

// Stop on the exact tick the first construction load is mined.
function collectFirstLoad(w: ReturnType<typeof createWorld>) {
  const god = w.entities[w.factions.p.god]
  for (let i = 0; i < 140 && god.inv.O !== 8; i++) step(w)
  expect(god.inv.O).toBe(8)
}

it('includes speed I and efficiency I only on the starter blueprint, even after a reload', () => {
  const { w, plant } = setup()
  expect(command(w, 'build', { type: 'ironPlant', x: 42, y: -57 })).toBe('')
  const saved = decodeSnapshot(encodeSnapshot(w)).world
  const second = live(saved, 'p').find((b) => b.type === 'ironPlant' && b.id !== plant.id)!
  expect(recipe(saved.entities[plant.id])).toMatchObject({ ratio: 3, seconds: 6 })
  expect(recipe(second)).toMatchObject({ ratio: 4, seconds: 8 })
  expect(saved.factions.p.levels).toEqual({})
})

it('surveys, builds, feeds the starting processor and spawns without any orders', () => {
  const { w, god, iron, plant } = setup()
  expect(plant).toMatchObject({ built: false, x: 57, y: 13, inv: {}, work: 0 })
  step(w, 31 * 20)
  expect(iron.surveyed).toBe(true)
  expect(plant.built).toBe(true)
  expect(god.task).toMatchObject({ kind: 'mine', target: iron.id })
  step(w, 5 * 20)
  expect(plant.inv.O).toBe(6)
  expect(w.factions.p.charge).toBeLessThan(75)
  step(w, 16 * 20)
  expect(population(w).dots).toBe(1)
  expect(w.factions.p.charge).toBeGreaterThan(8)
  expect(w.factions.p.charge).toBeLessThan(25)
})

it('only advances surveys and mining on paid ticks and resumes partial work across a save', () => {
  const { w, god, iron } = setup()
  const f = w.factions.p
  god.x = iron.x
  god.y = iron.y
  f.charge = 2
  expect(command(w, 'survey', { target: iron.id })).toBe('')
  step(w, 20)
  expect(f.charge).toBe(0)
  expect(godDrain(w)).toBe(2)
  step(w, 40)
  expect(god.task?.progress).toBeCloseTo(1)
  expect(iron.surveyed).toBe(false)
  expect(godDrain(w)).toBe(0)
  f.charge = 2.625
  step(w, 20)
  expect(iron.surveyed).toBe(true)
  expect(command(w, 'mine', { target: iron.id })).toBe('')
  step(w, 5)
  expect(f.charge).toBe(0)
  expect(godDrain(w)).toBe(2.5)
  step(w, 10)
  expect(godDrain(w)).toBe(0)
  expect(god.task?.progress).toBeCloseTo(0.5)
  expect(god.inv).toEqual({})
  const copy = decodeSnapshot(encodeSnapshot(w)).world
  for (const game of [w, copy]) {
    game.factions.p.charge = 0.625
    step(game, 5)
    expect(game.entities[god.id].inv.O).toBe(1)
    expect(game.factions.p.charge).toBe(0)
  }
  expect(copy).toEqual(w)
})

it('charges the final flight and pauses an unaffordable transfer without losing the load', () => {
  const { w, god, plant } = setup()
  const f = w.factions.p
  god.inv.O = 8
  god.x = plant.x - god.r - plant.r - 3
  god.y = plant.y
  f.charge = 1.525
  expect(command(w, 'assist', { target: plant.id })).toBe('')
  step(w)
  expect(godDrain(w)).toBe(1)
  step(w, 5)
  expect(godDrain(w)).toBe(0)
  expect(f.charge).toBe(1.475)
  expect(god.inv.O).toBe(8)
  expect(plant.inv).toEqual({})
  f.charge = 1.575
  step(w)
  expect(godDrain(w)).toBe(0)
  expect(f.charge).toBe(0.075)
  expect(plant.inv.O).toBe(8)
  expect(constructionCrew(w, plant).divine).toBe(true)
  step(w)
  expect(godDrain(w)).toBe(1.5)
  expect(f.charge).toBe(0)
  step(w, 10)
  expect(plant.work).toBeCloseTo(0.2)
  expect(godDrain(w)).toBe(0)
})

it('reports actual movement and work together on arrival, then no drain while holding', () => {
  const { w, god, iron } = setup()
  iron.surveyed = true
  god.x = iron.x - god.r - iron.r - 3
  god.y = iron.y
  expect(command(w, 'mine', { target: iron.id })).toBe('')
  step(w)
  expect(godDrain(w)).toBe(3.5)
  expect(w.factions.p.charge).toBe(99.825)
  expect(command(w, 'hold')).toBe('')
  step(w, 20)
  expect(godDrain(w)).toBe(0)
  expect(w.factions.p.charge).toBe(99.825)
})

it('pauses travel at exhaustion and immediately clears the warning when flight resumes', () => {
  const { w, god } = setup()
  const f = w.factions.p
  const x = god.x
  f.charge = 0.05
  expect(command(w, 'move', { x: x + 100, y: god.y })).toBe('')
  step(w, 20)
  expect(god.x).toBe(x + 6.25)
  expect(god.status).toMatch(/Low mana/)
  expect(godDrain(w)).toBe(0)
  f.charge = 1
  step(w)
  expect(god.x).toBe(x + 12.5)
  expect(god.status).toBe('Moving')
  expect(godDrain(w)).toBe(1)
})

it('interrupts automatic mining for a site but honors a manual order on the same deposit', () => {
  for (const manual of [false, true]) {
    const { w, god, iron, plant } = setup()
    collectFirstLoad(w)
    if (manual) expect(command(w, 'mine', { target: iron.id })).toBe('')
    step(w, 20)
    if (manual) {
      expect(god.task).toMatchObject({ kind: 'mine', manual: true })
      expect(plant.inv.O).toBeUndefined()
    } else {
      expect(god.task).toMatchObject({ kind: 'assist', target: plant.id })
      expect(plant.inv.O).toBe(8)
    }
    step(w, 27 * 20)
    expect(plant.built).toBe(true)
  }
})

it('waits 15 seconds from arrival, including across a save, then resumes on the exact tick', () => {
  const { w, god, plant: site } = setup()
  collectFirstLoad(w)
  expect(command(w, 'move', { x: -100, y: 50 })).toBe('')
  for (let i = 0; i < 60 && god.task?.kind === 'move'; i++) step(w)
  expect(god).toMatchObject({ x: -100, y: 50, task: { kind: 'hold' } })
  step(w, 125)
  const copy = decodeSnapshot(encodeSnapshot(w)).world
  for (const game of [w, copy]) {
    const g = game.entities[god.id]
    step(game, 174)
    expect(g).toMatchObject({ x: -100, y: 50, status: 'Auto in 1s' })
    step(game)
    expect(g.task).toMatchObject({ kind: 'assist', target: site.id })
  }
  expect(copy).toEqual(w)
})

it('restarts the timer on a new move and lets Stop hold until Auto', () => {
  const { w, god } = setup()
  command(w, 'move', { x: god.x, y: god.y })
  step(w, 290)
  command(w, 'move', { x: god.x + 1, y: god.y })
  step(w, 300)
  expect(god.status).toBe('Auto in 1s')
  expect(command(w, 'hold')).toBe('')
  step(w, 400)
  expect(god.status).toBe('Holding position')
  expect(command(w, 'auto')).toBe('')
  step(w, 5)
  expect(god.task?.kind).toBe('survey')
})

it('does not build an advanced site alone or time out a worker’s move', () => {
  const { w, god } = setup()
  const f = w.factions.p
  f.levels.station = 1
  const worker = spawn(w, { kind: 'dot', x: 0, y: 0, owner: f.id, home: f.temple })
  command(w, 'move', { x: 15, y: 0, actor: worker.id })
  expect(command(w, 'build', { type: 'station', x: -75, y: 15 })).toBe('')
  const site = live(w, 'p').find((e) => e.type === 'station')!
  site.inv = { Fe: 6, Cu: 2 }
  step(w, 35 * 20)
  expect(worker.task?.kind).toBe('hold')
  expect(site.work).toBe(0)
  worker.level = 2
  command(w, 'auto', { actor: worker.id })
  step(w, 60)
  expect(god.task).toMatchObject({ kind: 'assist', target: site.id })
  const before = site.work
  step(w, 20)
  expect(site.work - before).toBeCloseTo(5)
})

it('keeps the next birth funded when the only worker goes to prayer and a hall is marked', () => {
  const { w } = setup()
  step(w, 52 * 20)
  const dot = live(w, 'p').find((e) => e.kind === 'dot')!
  expect(command(w, 'assign', { actor: dot.id, target: w.factions.p.temple, confirm: true })).toBe('')
  expect(command(w, 'build', { type: 'hall', x: -75, y: 35 })).toBe('')
  step(w, 21 * 20)
  expect(population(w).dots).toBe(2)
})

it('uses rekindled mana to start production from stored ore and spawn automatically', () => {
  const { w } = setup()
  const f = w.factions.p
  f.charge = 0
  w.entities[f.temple].inv.O = 16
  expect(command(w, 'rekindle')).toBe('')
  step(w, 45 * 20)
  expect(population(w).dots).toBe(1)
  expect(f.kindling).toBe(0)
  expect(f.charge).toBe(0)
})

it.each(['first-light', 'candle', 'votive'])('rekindles a cold opening from zero mana on %s', (seed) => {
  const w = createWorld({ seed })
  w.factions.p.charge = 0
  expect(command(w, 'rekindle')).toBe('')
  step(w, 60 * 20)
  expect(population(w).dots).toBe(1)
  expect(w.factions.p.kindling).toBe(0)
})

it('keeps partially paid automatic mining through low-mana replanning with workers present', () => {
  const { w, god, iron } = setup()
  const f = w.factions.p
  spawn(w, { kind: 'dot', owner: f.id, home: f.temple, x: 0, y: 0, task: { kind: 'hold', manual: true } })
  iron.surveyed = true
  god.x = iron.x
  god.y = iron.y
  god.task = { kind: 'mine', target: iron.id }
  f.charge = 0.5
  step(w, 20)
  expect(god.task?.progress).toBeCloseTo(0.4)
  expect(f.charge).toBe(0)
  f.charge = 0.75
  step(w, 6)
  expect(god.inv.O).toBe(1)
  expect(f.charge).toBe(0)
})

it('keeps an ordinary processor supplied and collects its output alongside workers', () => {
  const { w, iron, plant } = setup()
  const f = w.factions.p
  f.autoSpawn = false
  plant.built = true
  delete plant.improvements
  spawn(w, { kind: 'dot', owner: f.id, home: f.temple, x: 0, y: 0, task: { kind: 'hold', manual: true } })
  step(w, 8 * 20)
  expect(iron.surveyed).toBe(true)
  expect(plant.inv.O).toBe(8)
  step(w, 8 * 20)
  expect(w.entities[f.temple].inv.Fe).toBe(1)
})

it('starts construction with less than a birth’s worth of mana and works through the last paid tick', () => {
  const { w, god, plant } = setup()
  const f = w.factions.p
  spawn(w, { kind: 'dot', owner: f.id, home: f.temple, x: 0, y: 0, task: { kind: 'hold', manual: true } })
  plant.inv.O = 8
  god.x = plant.x
  god.y = plant.y
  f.charge = 0.3
  step(w, 10)
  expect(plant.work).toBeCloseTo(4 * 4 / 20)
  expect(f.charge).toBe(0)
})

it('leaves unfunded automatic pickups available to another worker', () => {
  const { w, plant, god } = setup()
  const f = w.factions.p
  f.charge = 0.1
  const worker = spawn(w, { kind: 'dot', owner: f.id, home: f.temple, x: 0, y: 0 })
  w.entities[f.temple].inv.O = 8
  step(w, 5)
  expect(worker.task?.target).toBe(plant.id)
  expect(worker.inv.O).toBe(4)
  expect(god.task?.source).toBeUndefined()
})

it('lets a birth interrupt automatic costs until enough mana regenerates, preserving partial work', () => {
  const { w, god, iron } = setup()
  const f = w.factions.p
  w.entities[f.temple].inv.Fe = 2
  f.charge = 7.85
  f.gates = [{ entrance: { x: 50, y: 0 }, exit: { x: 180, y: 0 }, enabled: true, active: true }]
  spawn(w, { kind: 'dot', owner: f.id, home: f.temple, x: 0, y: 0, dotType: 'faith', seated: true, post: f.temple, seat: 0 })
  iron.surveyed = true
  god.x = iron.x
  god.y = iron.y
  god.task = { kind: 'mine', target: iron.id, progress: 0.4 }
  step(w, 2)
  expect(f.charge).toBe(7.95)
  expect(god.status).toMatch(/Saving mana/)
  expect(f.gates[0].active).toBe(false)
  step(w)
  expect(god.task?.progress).toBe(0.4)
  expect(population(w).dots).toBe(2)
  expect(f.charge).toBe(0)
  f.charge = 1
  step(w)
  expect(f.gates[0].active).toBe(true)
  expect(god.task?.progress).toBeCloseTo(0.5)
})

it.each(['disabled', 'cooldown', 'beds full', 'reserved iron', 'manual order'])(
  'spends the last available mana when there is no automatic reserve (%s)',
  (reason) => {
    const { w, god, iron } = setup()
    const f = w.factions.p
    for (let i = 0; i < (reason === 'beds full' ? 6 : 1); i++)
      spawn(w, { kind: 'dot', owner: f.id, home: f.temple, x: 0, y: 0 })
    w.entities[f.temple].inv.Fe = 2
    if (reason === 'disabled') f.autoSpawn = false
    if (reason === 'cooldown') f.lastSpawn = 0
    if (reason === 'reserved iron') expect(command(w, 'build', { type: 'hall', x: -75, y: 35 })).toBe('')
    iron.surveyed = true
    god.x = iron.x
    god.y = iron.y
    god.task = { kind: 'mine', target: iron.id, progress: 0.4, manual: reason === 'manual order' }
    f.charge = 0.125
    step(w)
    expect(f.charge).toBe(0)
    expect(god.task.progress).toBeCloseTo(0.5)
  },
)

it('does not duplicate a worker’s manual processor delivery when already carrying ore', () => {
  const { w, god, plant } = setup()
  const f = w.factions.p
  f.autoSpawn = false
  plant.built = true
  god.inv.O = 2
  const worker = spawn(w, { kind: 'dot', owner: f.id, home: f.temple, x: -140, y: 0, inv: { O: 4 } })
  expect(command(w, 'unload', { actor: worker.id, target: plant.id })).toBe('')
  step(w, 5)
  expect(worker.task?.target).toBe(plant.id)
  expect(god.task?.target).toBe(f.temple)
})
