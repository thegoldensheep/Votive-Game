import { expect, it } from 'vitest'
import { godPriorities, godReason } from '../src/focus'
import { live, spawn } from '../src/model'
import { command, createWorld, step } from '../src/sim'
import { decodeSnapshot, encodeSnapshot } from '../src/snapshot'
import { foundingTrials } from './fixtures'

function setup() {
  const w = createWorld()
  const f = w.factions.p
  f.autoSpawn = false
  const god = w.entities[f.god]
  const home = w.entities[f.temple]
  const iron = live(w, 'p').find((b) => b.type === 'ironPlant')!
  iron.built = true
  const worker = spawn(w, { kind: 'dot', owner: 'p', home: f.temple, x: 0, y: 50 })
  command(w, 'hold', { actor: worker.id })
  const build = (type: string, x: number, y: number) => {
    expect(command(w, 'build', { type, x, y })).toBe('')
    return live(w, 'p').find((b) => b.x === x && b.y === y)!
  }
  return { w, f, god, iron, home, worker, build }
}

it('protects the starter site from a newer player order and never records automatic work', () => {
  const w = createWorld()
  const f = w.factions.p
  expect(f.focus).toBeUndefined()
  expect(command(w, 'build', { type: 'ironPlant', x: 42, y: -57 })).toBe('')
  step(w, 35 * 20)
  const plants = live(w, 'p').filter((b) => b.type === 'ironPlant')
  expect(plants.map((b) => b.built)).toEqual([true, false])
  expect(f.focus).toEqual([{ key: 'site:' + plants[1].id, tick: 0 }])
})

it('favors recent work above age blockers, then expires it exactly one game minute later', () => {
  const { w, f, god, build } = setup()
  const hall = build('hall', -75, 35)
  hall.inv.Fe = 12
  w.tick = 100
  const house = build('house', -53, -17)
  house.inv.Fe = 4
  expect(command(w, 'build', { type: 'house', x: 0, y: 0 })).toBeTruthy()
  expect(f.focus).toHaveLength(2)
  const copy = decodeSnapshot(encodeSnapshot(w)).world
  step(w, 5)
  expect(god.task?.target).toBe(house.id)
  expect(godReason(w)).toMatch(/your House/)
  copy.tick = 1295
  step(copy, 5)
  expect(copy.entities[god.id].task?.target).toBe(hall.id)
  expect(godReason(copy)).toMatch(/Ascension/)
})

it('reinforces related successful orders and preserves manual jobs across reprioritization', () => {
  const { w, f, god, build, worker } = setup()
  const a = build('house', -53, -17)
  expect(command(w, 'assist', { actor: worker.id, target: a.id })).toBe('')
  command(w, 'hold', { actor: worker.id })
  w.tick = 300
  const b = build('hall', -75, 35)
  a.inv.Fe = 4
  b.inv.Fe = 12
  const goals = godPriorities(w, [a, b], [], false, false)
  expect(goals[0].building.id).toBe(a.id)
  expect(goals[0].focus / goals[1].focus).toBeCloseTo(1.5)
  step(w, 5)
  expect(god.task?.target).toBe(a.id)
  expect(command(w, 'assist', { target: b.id })).toBe('')
  step(w, 5)
  expect(god.task).toMatchObject({ target: b.id, manual: true })
  expect(godReason(w)).toMatch(/your order/)
  expect(f.focus).toHaveLength(4)
})

it('uses research, pondering and resource orders to help the corresponding projects', () => {
  const { w, f, god, build } = setup()
  f.levels.education = f.levels.copper = 1
  const hall = build('hall', -75, 35)
  hall.built = true
  spawn(w, { kind: 'dot', owner: 'p', home: f.temple, x: 0, y: 30 })
  const school = build('workerSchool', -8, -70)
  const copper = build('copperPlant', -96, -34)
  f.levels.revelation = 1
  f.consecration = { x: -68, y: -153 }
  const faith = build('faithSchool', -68, -153)
  w.tick = 1200
  const top = () => godPriorities(w, [school, copper, faith], [], false, false)[0].building.id
  expect(command(w, 'research', { id: 'education', target: hall.id })).toBeTruthy()
  expect(command(w, 'ponder', { id: 'spawn' })).toBe('')
  expect(top()).toBe(faith.id)
  w.tick++
  const deposit = live(w).find((d) => d.type === 'C')!
  expect(command(w, 'survey', { target: deposit.id })).toBe('')
  expect(top()).toBe(copper.id)
  expect(command(w, 'research', { id: 'copper', target: hall.id })).toBeTruthy()
  delete f.levels.education
  w.tick++
  expect(command(w, 'research', { id: 'education', target: hall.id })).toBe('')
  expect(top()).toBe(school.id)
  expect(god.task).toMatchObject({ manual: true, kind: 'survey' })
})

it('supplies an idle processor for the final offering and drops that goal in Age II', () => {
  const { w, f, god, home, build, iron } = setup()
  foundingTrials(w)
  f.levels.copper = f.levels.mastery = f.levels.rite = 1
  const copper = build('copperPlant', -96, -34)
  copper.built = true
  copper.improvements = { speed: 1 }
  home.inv = { Fe: 20, Cu: 6 }
  w.tick = 1200
  step(w, 5)
  expect(god.task?.kind).toBe('survey')
  expect(w.entities[god.task!.target!].type).toBe('C')
  expect(godReason(w)).toMatch(/copper for Ascension · 6\/10/)
  const restored = decodeSnapshot(encodeSnapshot(w)).world
  step(w, 200)
  step(restored, 200)
  expect(w).toEqual(restored)
  expect(copper.inv.C).toBeGreaterThanOrEqual(4)
  f.age = 2
  f.gift = 'gates'
  expect(godPriorities(w, [], [iron, copper], false, false).every((g) => !g.age)).toBe(true)
})

it('explains an advanced construction blocker without bypassing the worker requirement', () => {
  const { w, f, god, build, iron } = setup()
  iron.inv.O = 8 // No other processor needs divine help.
  f.levels.copper = f.levels.speed = 1
  const copper = build('copperPlant', -96, -34)
  copper.built = true
  expect(command(w, 'upgrade', { target: copper.id, key: 'speed' })).toBe('')
  copper.materials = { Fe: 4, Cu: 2 }
  copper.inv.C = 8
  step(w, 10)
  expect(god.task).toBeUndefined()
  expect(copper.work).toBe(0)
  expect(godReason(w)).toMatch(/level II builder/)
})

it('supports imported building IDs and rejects impossible focus entries', () => {
  const { w, f } = setup()
  const site = spawn(w, {
    id: 'old:site:1',
    kind: 'building', owner: 'p', home: f.temple, type: 'house', built: false, x: -75, y: 35,
  })
  expect(command(w, 'assist', { target: site.id })).toBe('')
  const copy = decodeSnapshot(encodeSnapshot(w)).world
  expect(godPriorities(copy, [copy.entities[site.id]], [], false, false)[0].focus).toBeGreaterThan(0)
  f.focus = [{ key: 'site:missing', tick: 0 }]
  expect(() => encodeSnapshot(w)).toThrow(/recent orders/)
  f.focus = [{ key: 'item:Cu', tick: w.tick + 1 }]
  expect(() => encodeSnapshot(w)).toThrow(/recent orders/)
})

it('supplies an unmet project while other workers are unavailable and respects a booked delivery', () => {
  const { w, god, worker, build, iron, home } = setup()
  const school = build('hall', -75, 35)
  home.inv.O = 8
  step(w, 5)
  expect(god.task).toMatchObject({ target: iron.id, good: 'O' })
  expect(godReason(w)).toMatch(/Science Hall/)
  command(w, 'auto')
  worker.task = { kind: 'unload', target: iron.id, source: home.id, good: 'O' }
  step(w, 5)
  expect(god.task).toBeUndefined()
  expect(school.built).toBe(false)
})
