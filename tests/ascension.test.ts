import { expect, it } from 'vitest'
import { createWorld, command } from '../src/sim'
import { spawn } from '../src/model'
import { milestones } from '../src/ascension'
import { encodeSnapshot, decodeSnapshot } from '../src/snapshot'
import { foundingTrials } from './fixtures'

it.each(['gates', 'scholar', 'alchemy'])(
  'awards %s only once and charges the offering atomically',
  (gift) => {
    const w = createWorld(),
      f = w.factions.p,
      home = w.entities[f.temple]
    const ascend = () => command(w, 'ascend', { gift, confirm: true })
    home.inv = { Fe: 18, Cu: 9 }
    const store = spawn(w, {
      kind: 'building',
      owner: 'p',
      home: home.id,
      type: 'storehouse',
      x: 60,
      y: 0,
      inv: { Fe: 2 },
    })
    const plant = spawn(w, { kind: 'building', owner: 'p', home: home.id, type: 'copperPlant', x: -60, y: 0 })
    foundingTrials(w)
    delete f.work!.lineTrial
    expect(ascend()).toMatch(/trials · 1\/3/)
    plant.improvements = { speed: 1 }
    expect(ascend()).toMatch(/trials · 2\/3/)
    Object.assign(f.levels, { copper: 1, speed: 1, industrial: 1, mastery: 1 })
    expect(ascend()).toMatch(/trials · 2\/3/)
    f.work!.lineTrial = true
    expect(ascend()).toMatch(/Rite/)
    f.levels.rite = 1
    expect(ascend()).toMatch(/ingots/)
    expect(home.inv.Fe).toBe(18)
    store.inv.Cu = 1
    expect(milestones(w).ready).toBe(true)
    expect(command(w, 'ascend', { gift })).toBeTruthy()
    expect(command(w, 'ascend', { gift: 'invalid', confirm: true })).toBeTruthy()
    expect(ascend()).toBe('')
    expect(f.age).toBe(2)
    expect(f.gift).toBe(gift)
    expect(home.inv).toEqual({ Fe: 0, Cu: 0 })
    expect(store.inv).toEqual({ Fe: 0, Cu: 0 })
    expect(ascend()).toBeTruthy()
    const restored = decodeSnapshot(encodeSnapshot(w)).world
    expect(restored.factions.p.gift).toBe(gift)
    expect(restored.entities[plant.id].improvements?.speed).toBe(1)
  },
)

it('gives a displaced student the new Scholar seat before the next paused order', () => {
  const w = createWorld()
  foundingTrials(w)
  const f = w.factions.p
  Object.assign(f.levels, { copper: 1, speed: 1, industrial: 1, mastery: 1, rite: 1 })
  w.entities[f.temple].inv = { Fe: 20, Cu: 10 }
  const base = { x: 60, y: 30, owner: 'p', home: f.temple }
  spawn(w, { ...base, kind: 'building', type: 'copperPlant', improvements: { speed: 1 } })
  const school = spawn(w, { ...base, kind: 'building', type: 'workerSchool' })
  const student = () => spawn(w, { ...base, kind: 'dot', training: { course: 'level', progress: 12 } })
  Object.assign(student(), { post: school.id, seat: 0 })
  const waiting = student()
  f.displaced = { homes: [], jobs: [], classes: [waiting.id] }
  expect(command(w, 'ascend', { gift: 'scholar', confirm: true })).toBe('')
  expect(waiting.post).toBe(school.id)
  expect(waiting.training?.progress).toBe(12)
  expect(command(w, 'assign', { target: school.id, actor: student().id })).toMatch(/No open seat/)
})
