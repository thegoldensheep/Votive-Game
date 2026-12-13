import 'fake-indexeddb/auto'
import { expect, it } from 'vitest'
import { initArchive, loadWorld, newSlot, releaseWorld, saveWorld } from '../src/archive'
import { spawn, type AssignmentArea, type World } from '../src/model'
import { command, step } from '../src/sim'
import { decodeSnapshot, encodeSnapshot } from '../src/snapshot'
import { planLabel } from '../src/upgradePreview'
import { worldWithoutConstruction } from './fixtures'

const reload = (w: World) => decodeSnapshot(encodeSnapshot(w)).world

function setup() {
  const w = worldWithoutConstruction()
  const f = w.factions.p
  f.autoSpawn = false
  command(w, 'hold')
  const base = { owner: f.id, home: f.temple, x: 0, y: 0 }
  const dot = spawn(w, { ...base, kind: 'dot' })
  const source = spawn(w, { ...base, kind: 'building', type: 'ironPlant', x: 85, inv: { Fe: 3 } })
  const target = spawn(w, { ...base, kind: 'building', type: 'storehouse', x: -70 })
  const area: AssignmentArea = {
    center: { x: 20, y: 0 },
    radius: 125,
    actions: [{ id: 'a1', kind: 'haul', good: 'Fe', source: source.id, target: target.id }],
  }
  const order = { actor: dot.id, ...area }
  return { w, base, dot, source, target, order }
}

it('upgrades revision 4 in place on load without rescaling conversions or losing displacement queues', () => {
  const { w, base, dot } = setup()
  w.revision = 4
  const hall = spawn(w, { ...base, kind: 'building', type: 'hall' })
  spawn(w, { ...base, kind: 'dot', dotType: 'scientist', post: hall.id, seat: 0, conversion: 160 })
  dot.training = { course: 'level', progress: 4.75 }
  w.factions.p.displaced = { jobs: [], homes: [], classes: [dot.id] }
  const copy = reload(w)
  expect(copy).toEqual({ ...w, revision: 14, milestones: {legacy:true}, factions: {p:{...w.factions.p,work:{...w.factions.p.work,quiet:true}}} })
  expect(reload(copy)).toEqual(copy)
})

it('restores a queued assignment from IndexedDB and resumes both physical legs deterministically', async () => {
  const { w, dot, source, target, order } = setup()
  await initArchive()
  const slot = newSlot()
  try {
    const view = { plans: [{ type: 'setAssignment', p: order }] }
    await saveWorld(slot, w, view)
    releaseWorld()
    const restored = await loadWorld(slot)
    expect(restored.view).toEqual(view)
    const copy = restored.world
    const [plan] = restored.view.plans
    expect(planLabel(copy, plan)).toBe('Assign ' + dot.name + ' · 1 action')
    expect(planLabel(copy, { type: 'clearAssignment', p: { actor: dot.id } })).toBe('Clear assignment · ' + dot.name)
    expect(planLabel(copy, { type: 'setAssignment', p: { actions: null } })).toBe('Assign dot')
    expect(copy.entities[dot.id].assignment).toBeUndefined()
    expect(command(copy, plan.type, plan.p)).toBe('')
    expect(reload(copy)).toEqual(copy)
    const worker = copy.entities[dot.id]
    for (let i = 0; i < 60 && !worker.task?.source; i++) step(copy)
    expect(worker.task?.source).toBe(source.id)
    const fetching = reload(copy)
    for (let i = 0; i < 100 && !worker.inv.Fe; i++) {
      step(copy)
      step(fetching)
    }
    expect(worker.inv.Fe).toBe(3)
    expect(worker.task?.source).toBeUndefined()
    expect(worker.task?.target).toBe(target.id)
    expect(fetching).toEqual(copy)
    const carrying = reload(copy)
    step(copy, 120)
    step(carrying, 120)
    expect(carrying).toEqual(copy)
    expect(carrying.entities[target.id].inv.Fe).toBe(3)
  } finally {
    releaseWorld()
  }
})

it('preserves an interrupted assignment through sleep and records a lost source after pickup', () => {
  const { w, dot, source, order } = setup()
  expect(command(w, 'setAssignment', order)).toBe('')
  for (let i = 0; i < 100 && !dot.inv.Fe; i++) step(w)
  expect(dot.inv.Fe).toBe(3)
  dot.energy = 1
  step(w)
  expect(dot.rest).toBeDefined()
  expect(reload(w)).toEqual(w)
  expect(command(w, 'deleteBuilding', { target: source.id, confirm: true })).toBe('')
  expect(dot.task).toBeUndefined()
  expect(dot.assignment?.actions[0].missing).toBe(source.name)
  const copy = reload(w)
  step(copy, 1500)
  expect(copy.entities[dot.id].inv.Fe).toBe(3)
  expect(copy.entities[dot.id].assignment).toEqual(dot.assignment)
})

it('retains temporarily blocked routes when a processor changes recipe or a store becomes dedicated', () => {
  const { w, dot, source, target, order } = setup()
  source.improvements = { transmute: 1 }
  expect(command(w, 'setAssignment', order)).toBe('')
  expect(command(w, 'transmute', { target: source.id, good: 'Cu', count: 1 })).toBe('')
  step(w, 60)
  const copy = reload(w)
  expect(copy.entities[dot.id].task).toBeUndefined()
  expect(command(copy, 'dedicate', { target: target.id, good: 'Cu', confirm: true })).toBe('')
  expect(command(copy, 'cancelTransmute', { target: source.id })).toBe('')
  step(copy, 100)
  const blocked = reload(copy)
  expect(blocked.entities[dot.id].assignment?.actions).toEqual(order.actions)
  expect(blocked.entities[source.id].inv.Fe).toBe(3)
  expect(blocked.entities[target.id].inv).toEqual({})
})

it('rejects invalid assignments, stale legs, and attempts to restore unrelated orders', () => {
  const { w, dot, target, order } = setup()
  expect(command(w, 'setAssignment', order)).toBe('')
  const invalid = (alter: (world: World) => void) => {
    const copy = structuredClone(w)
    alter(copy)
    expect(() => reload(copy)).toThrow(/Invalid save/)
  }
  invalid((c) => { c.revision = 4 })
  invalid((c) => { c.entities[dot.id].task!.x = 900 })
  invalid((c) => { c.factions.p.schoolQueue = [dot.id] })
  invalid((c) => { c.entities[c.factions.p.god].assignment = dot.assignment })
  for (const changes of [
    { revision: 0 }, { revision: w.serial + 1 }, { activeActionId: 'unknown' }, { arriving: true },
    { lastRun: [w.tick + 1] }, { postId: target.id }, { radius: 20 }, { center: { x: 2000, y: 1 } },
    { actions: [] }, { actions: Array(11).fill(order.actions[0]) },
    { actions: [{ ...order.actions[0], source: 'unknown' }] },
    { actions: [{ id: 'a1', kind: 'pray', post: w.factions.p.temple }] },
  ]) invalid((c) => { Object.assign(c.entities[dot.id].assignment!, changes) })
  for (let i = 0; i < 60 && !dot.task?.source; i++) step(w)
  expect(dot.task?.source).toBeDefined()
  invalid((c) => { c.entities[dot.id].task!.manual = true })
  invalid((c) => { c.entities[dot.id].task!.source = w.factions.p.temple })
  invalid((c) => { delete c.entities[dot.id].task!.source })
  invalid((c) => { c.entities[dot.id].inv.Fe = 1 })
  invalid((c) => { c.entities[dot.id].task!.target = w.factions.p.temple })
  invalid((c) => { c.entities[dot.id].task!.good = 'O' })
  invalid((c) => { delete c.entities[dot.id].assignment!.activeActionId })
})

it('requires the specialist to occupy its chosen post unless that post was deleted', () => {
  const { w, base, dot } = setup()
  dot.dotType = 'scientist'
  const hall = spawn(w, { ...base, kind: 'building', type: 'hall' })
  const other = spawn(w, { ...base, kind: 'building', type: 'hall' })
  expect(command(w, 'setAssignment', {
    actor: dot.id, center: { x: 40, y: 0 }, radius: 125,
    actions: [{ id: 'a1', kind: 'hallDuty', post: hall.id }],
  })).toBe('')
  expect(reload(w)).toEqual(w)
  const wrongPost = reload(w)
  wrongPost.entities[dot.id].post = other.id
  expect(() => reload(wrongPost)).toThrow(/assignment/)
  expect(command(w, 'deleteBuilding', { target: hall.id, confirm: true })).toBe('')
  const copy = reload(w)
  expect(copy.entities[dot.id].post).toBeUndefined()
  expect(copy.entities[dot.id].assignment?.actions[0].missing).toBe(hall.name)
})
