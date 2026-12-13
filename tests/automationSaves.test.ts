import { expect, it } from 'vitest'
import { command, createWorld, step } from '../src/sim'
import { live, spawn } from '../src/model'
import { decodeSnapshot, encodeSnapshot } from '../src/snapshot'

function setup() {
  const w = createWorld()
  const f = w.factions.p
  const base = { x: -70, y: 0, owner: f.id, home: f.temple }
  const school = spawn(w, { ...base, kind: 'building', type: 'workerSchool' })
  const worker = spawn(w, { ...base, kind: 'dot' })
  spawn(w, { ...base, kind: 'dot' })
  return { w, f, school, worker }
}

it('loads pre-automation v4 saves without adding sites or changing old schools', () => {
  const { w, school } = setup()
  const starter = live(w, 'p').find((e) => e.type === 'ironPlant')!
  delete w.entities[starter.id]
  w.events = []
  const copy = decodeSnapshot(encodeSnapshot(w)).world
  step(copy, 20)
  expect(live(copy, 'p').some((e) => e.type === 'ironPlant' || e.post === school.id)).toBe(false)
  copy.factions.p.levels.education = 1
  for (let i = 0; i < 2; i++) spawn(copy, { kind: 'dot', owner: 'p', home: copy.factions.p.temple, x: 0, y: 0 })
  expect(command(copy, 'build', { type: 'workerSchool', x: 57, y: 13 })).toBe('')
  const added = live(copy, 'p').find((e) => e.type === 'workerSchool' && e.id !== school.id)!
  expect(added.autoAssign).toBe(true)
  expect(copy.entities[school.id].autoAssign).toBeUndefined()
})

it('restores pending decisions and recent orders for deterministic automatic work', () => {
  const { w, f, school, worker } = setup()
  expect(command(w, 'schoolAuto', { target: school.id, enabled: true })).toBe('')
  expect(command(w, 'schoolQueue', { actor: worker.id, enabled: true })).toBe('')
  expect(command(w, 'build', { type: 'house', x: -15, y: 75 })).toBe('')
  expect(f.focus?.length).toBe(1)
  f.faithPromptDone = true
  const copy = decodeSnapshot(encodeSnapshot(w)).world
  step(w, 40)
  step(copy, 40)
  expect(copy).toEqual(w)
  expect(worker.post).toBe(school.id)
  expect(decodeSnapshot(encodeSnapshot(copy)).world).toEqual(w)
})

it('rejects invalid settings, queue entries and focus records on import', () => {
  const { w, f, worker } = setup()
  for (const schoolQueue of [[worker.id, worker.id], ['missing'], [f.temple]]) {
    f.schoolQueue = schoolQueue
    expect(() => encodeSnapshot(w)).toThrow(/school queue/)
  }
  delete f.schoolQueue
  for (const entry of [{ key: 'item:Fe', tick: 12 }, { key: 'site:missing', tick: 0 }]) {
    f.focus = [entry]
    expect(() => encodeSnapshot(w)).toThrow(/recent orders/)
  }
  delete f.focus
  worker.autoAssign = true
  expect(() => encodeSnapshot(w)).toThrow(/school automation/)
  delete worker.autoAssign
  Object.assign(f, { faithPromptDone: 'yes' })
  expect(() => encodeSnapshot(w)).toThrow(/prayer notification/)
})

it('remembers a miner’s last job between orders when choosing an unlocked course', () => {
  const { w, f, school, worker } = setup()
  f.levels = { mining: 1, hauling: 1 }
  const deposit = live(w).find((e) => e.type === 'O' && e.seen)!
  deposit.surveyed = true
  worker.level = 2
  worker.career = 'prospector'
  expect(command(w, 'mine', { actor: worker.id, target: deposit.id })).toBe('')
  expect(command(w, 'auto', { actor: worker.id })).toBe('')
  expect(command(w, 'schoolAuto', { target: school.id, enabled: true })).toBe('')
  expect(command(w, 'schoolQueue', { actor: worker.id, enabled: true })).toBe('')
  const copy = decodeSnapshot(encodeSnapshot(w)).world
  step(copy)
  expect(copy.entities[worker.id].training?.course).toBe('mining')
})
