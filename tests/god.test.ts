import { expect, it } from 'vitest'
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

it('surveys, builds, feeds the starting processor and spawns without any orders', () => {
  const { w, god, iron, plant } = setup()
  expect(plant).toMatchObject({ built: false, x: 57, y: 13, inv: {}, work: 0 })
  step(w, 31 * 20)
  expect(iron.surveyed).toBe(true)
  expect(plant.built).toBe(true)
  expect(god.task).toMatchObject({ kind: 'mine', target: iron.id })
  step(w, 5 * 20)
  expect(plant.inv.O).toBe(8)
  expect(w.factions.p.charge).toBeLessThan(75)
  step(w, 16 * 20)
  expect(population(w).dots).toBe(1)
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
