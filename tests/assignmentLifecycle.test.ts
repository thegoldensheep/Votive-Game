import { expect, it } from 'vitest'
import { assignmentAvailability } from '../src/assignments'
import { buildings } from '../src/data'
import { faithCandidate } from '../src/faithPrompt'
import { spawn, type AssignmentAction, type Entity } from '../src/model'
import { command, step } from '../src/sim'
import { decodeSnapshot, encodeSnapshot } from '../src/snapshot'
import { worldWithoutConstruction } from './fixtures'

function setup() {
  const w = worldWithoutConstruction()
  const f = w.factions.p
  f.autoSpawn = false
  command(w, 'hold')
  const base = { owner: f.id, home: f.temple, x: 40, y: 20 }
  const dot = (extra: Partial<Entity> = {}) => spawn(w, { ...base, kind: 'dot', ...extra })
  const build = (type: string, extra: Partial<Entity> = {}) => spawn(w, {
    ...base, kind: 'building', type, name: buildings[type].name, ...extra,
  })
  const deliver: AssignmentAction = { id: '1', kind: 'deliver', target: f.temple, good: 'O' }
  const order = (d: Entity, actions: AssignmentAction[] = [deliver]) => ({
    actor: d.id, center: { x: 80, y: 0 }, radius: 100, actions, expectedRevision: d.assignment?.revision,
  })
  const clear = (d: Entity) => command(w, 'clearAssignment', {
    actor: d.id, expectedRevision: d.assignment?.revision, confirm: true,
  })
  const remove = (b: Entity) => command(w, 'deleteBuilding', { target: b.id, confirm: true })
  const save = () => decodeSnapshot(encodeSnapshot(w)).world
  return { w, f, dot, build, order, clear, remove, save, deliver }
}

it('walks to an independent center, rejects stale orders, and returns a worker to auto carrying its goods', () => {
  const { w, f, dot, order, clear, save } = setup()
  const d = dot({ inv: { O: 2 } })
  const first = order(d)
  expect(command(w, 'setAssignment', first)).toBe('')
  first.center.x = 800
  first.actions[0].id = 'altered'
  expect(d.x).toBe(40)
  expect(d.assignment?.center.x).toBe(80)
  expect(d.assignment?.actions[0].id).toBe('1')
  expect(d.task).toEqual({ kind: 'move', x: 80, y: 0 })
  step(w)
  expect(d.x).toBeGreaterThan(40)
  expect(d.x).toBeLessThan(80)
  expect(command(w, 'setAssignment', { ...order(d), expectedRevision: undefined })).toBeTruthy()
  const edit = order(d)
  expect(command(w, 'setAssignment', edit)).toBe('')
  const before = encodeSnapshot(w)
  expect(command(w, 'setAssignment', edit)).toBeTruthy()
  expect(command(w, 'clearAssignment', { ...edit, confirm: true })).toBeTruthy()
  expect(command(w, 'clearAssignment', order(d))).toMatch(/Confirm/)
  expect(command(w, 'setAssignment', { ...order(d), actor: f.god })).toBeTruthy()
  expect(encodeSnapshot(w)).toBe(before)
  expect(clear(d)).toBe('')
  expect(d.assignment).toBeUndefined()
  expect(d.task).toBeUndefined()
  expect(d.inv.O).toBe(2)
  expect(d.role).toBe('auto')
  save()
})

it('pauses class progress and blocks manual, bumped and automatic lessons until cleared', () => {
  const { w, dot, build, order, clear, save } = setup()
  const school = build('workerSchool', { autoAssign: true })
  const d = dot({ post: school.id, seat: 0, training: {
    course: 'level', progress: 45, task: { kind: 'hold', manual: true },
  } })
  const enroll = { actor: d.id, target: school.id }
  expect(command(w, 'setAssignment', order(d))).toMatch(/class/)
  expect(d.post).toBe(school.id)
  expect(command(w, 'setAssignment', { ...order(d), confirm: true })).toBe('')
  expect(d.post).toBeUndefined()
  expect(d.training?.task).toBeUndefined()
  expect(command(w, 'assign', enroll)).toMatch(/assignment/)
  expect(command(w, 'schoolQueue', { actor: d.id, enabled: true })).toBeTruthy()
  step(w, 100)
  expect(save().entities[d.id].training).toMatchObject({ course: 'level', progress: 45 })
  expect(clear(d)).toBe('')
  expect(command(w, 'assign', enroll)).toBe('')
  expect(d.training?.progress).toBe(45)
})

it('removes bumps and displaced class priority, without affecting new students', () => {
  const { w, f, dot, build, order, remove, save } = setup()
  const school = build('workerSchool')
  const d = dot({ post: school.id, seat: 0, training: { course: 'level', progress: 135 } })
  expect(remove(school)).toBe('')
  expect(f.displaced?.classes).toEqual([d.id])
  const bumped = dot()
  expect(command(w, 'schoolQueue', { actor: bumped.id, enabled: true })).toBe('')
  const other = dot()
  expect(command(w, 'schoolQueue', { actor: other.id, enabled: true })).toBe('')
  for (const student of [d, bumped]) {
    expect(command(w, 'setAssignment', order(student))).toMatch(/priority/)
    expect(command(w, 'setAssignment', { ...order(student), confirm: true })).toBe('')
  }
  expect(f.schoolQueue).toEqual([other.id])
  expect(f.displaced).toBeUndefined()
  const replacement = build('workerSchool', { autoAssign: true })
  step(w)
  expect(other.post).toBe(replacement.id)
  expect(d.post).toBeUndefined()
  expect(bumped.post).toBeUndefined()
  save()
})

it('protects assignments from Faith help, stale conversion prompts and failed conversions', () => {
  const { w, f, dot, build, order, save } = setup()
  const d = dot({ name: 'Opal', inv: { O: 1 } })
  f.charge = 0
  f.autoSpawn = true
  w.entities[f.god].inv.Fe = 2
  expect(command(w, 'setAssignment', order(d))).toBe('')
  expect(faithCandidate(w)).toBeUndefined()
  const convert = { actor: d.id, target: build('hall').id, confirm: true, confirmAssignment: d.assignment!.revision }
  expect(command(w, 'assign', convert)).toMatch(/restore mana/)
  const spare = dot()
  expect(faithCandidate(w)).toBe(spare)
  expect(command(w, 'setAssignment', order(d))).toBe('')
  expect(command(w, 'assign', convert)).toMatch(/assignment/)
  expect(command(w, 'assign', { ...convert, confirmAssignment: undefined })).toMatch(/assignment/)
  expect(d.dotType).toBe('worker')
  expect(command(w, 'assign', { ...convert, confirmAssignment: d.assignment!.revision })).toBe('')
  expect(d.assignment).toBeUndefined()
  expect(d.task).toBeUndefined()
  expect(d.inv.O).toBe(1)
  expect(d.dotType).toBe('scientist')
  expect(assignmentAvailability(w, d)).toMatch(/training/)
  save()
})

it('honors a reserved seat, suspends personal research, visits the center and preserves the post on clear', () => {
  const { w, dot, build, order, clear, save } = setup()
  const hall = build('hall')
  const school = build('university')
  const d = dot({ dotType: 'scientist', post: school.id, seat: 0, training: {
    course: 'level', progress: 125, post: hall.id, seat: 1, override: 'copper', reserved: true,
  } })
  dot({ dotType: 'scientist', post: hall.id, seat: 0 })
  const actions: AssignmentAction[] = [{ id: 'h', kind: 'hallDuty', post: hall.id }]
  expect(command(w, 'setAssignment', { ...order(d, actions), confirm: true })).toBe('')
  expect(d).toMatchObject({ post: hall.id, seat: 1, override: 'copper', seated: false })
  expect(d.training?.post).toBeUndefined()
  expect(d.assignment?.arriving).toBe(true)
  expect(command(w, 'release', { actor: d.id })).toMatch(/assignment/)
  save()
  for (let i = 0; i < 25 && d.assignment?.arriving; i++) step(w)
  expect(d.x).toBeCloseTo(80)
  expect(d.y).toBeCloseTo(0)
  expect(d.seated).toBe(false)
  step(w, 45)
  expect(d.seated).toBe(true)
  expect(clear(d)).toBe('')
  expect(save().entities[d.id]).toMatchObject({ post: hall.id, seat: 1, override: 'copper', seated: true })
})

it('warns about incompatible personal orders and leaves the previous assignment intact when a seat fills', () => {
  const { w, dot, build, order, save } = setup()
  const old = build('hall', { branch: 'industrial' })
  const other = build('hall')
  const d = dot({ dotType: 'scientist', post: old.id, seat: 0, override: 'storage' })
  const initial = order(d, [{ id: 'a', kind: 'hallDuty', post: old.id }])
  expect(command(w, 'setAssignment', initial)).toBe('')
  const edit = order(d, [{ id: 'b', kind: 'hallDuty', post: other.id }])
  expect(command(w, 'setAssignment', edit)).toMatch(/research/)
  for (const seat of [0, 1]) dot({ dotType: 'scientist', post: other.id, seat })
  expect(command(w, 'setAssignment', { ...edit, confirm: true })).toMatch(/seat/)
  expect(save().entities[d.id]).toMatchObject({ post: old.id, override: 'storage', assignment: { postId: old.id } })
})

it('keeps specialists assigned to a missing post without claiming a replacement until edited', () => {
  const { w, f, dot, build, order, remove, save } = setup()
  const old = build('hall')
  const replacement = build('hall')
  const d = dot({ dotType: 'scientist', post: old.id, seat: 1, projectQueue: [{ id: 'copper', tier: 1 }] })
  expect(command(w, 'setAssignment', order(d, [{ id: 'a', kind: 'hallDuty', post: old.id }]))).toBe('')
  expect(remove(old)).toBe('')
  step(w)
  expect(d.assignment?.actions[0].missing).toBe(old.name)
  expect(d.post).toBeUndefined()
  expect(f.displaced).toBeUndefined()
  expect(save().entities[d.id].projectQueue).toBeUndefined()
  expect(command(w, 'setAssignment', order(d, [{ id: 'b', kind: 'hallDuty', post: replacement.id }]))).toBe('')
  expect(d.post).toBe(replacement.id)
})

it('cancels trips if a source disappears after pickup, preserving cargo and unrelated actions', () => {
  const { w, f, dot, build, order, remove, save, deliver } = setup()
  const source = build('storehouse')
  const d = dot({ inv: { Fe: 2 } })
  const action: AssignmentAction = { id: 'route', kind: 'haul', source: source.id, target: f.temple, good: 'Fe' }
  expect(command(w, 'setAssignment', order(d, [action, deliver]))).toBe('')
  d.assignment!.activeActionId = action.id
  d.task = { kind: 'unload', target: f.temple, good: 'Fe' }
  expect(command(w, 'setAssignment', order(d, [deliver]))).toMatch(/interrupts the trip/)
  expect(remove(source)).toBe('')
  expect(d.assignment?.activeActionId).toBeUndefined()
  expect(d.task).toBeUndefined()
  expect(d.inv.Fe).toBe(2)
  expect(save().entities[d.id].assignment?.actions).toEqual([{ ...action, missing: source.name }, deliver])
})

it('warns before transferring the last worshipper and returns unused crystals from a removed station', () => {
  const { w, f, dot, build, order, remove, save } = setup()
  f.age = 2
  f.gift = 'gates'
  const station = build('station', { improvements: { outpost: 1 } })
  const d = dot({ dotType: 'faith', post: f.temple, seat: 0, seated: true })
  const send = order(d, [{ id: '1', kind: 'stationDuty', post: station.id }])
  expect(command(w, 'setAssignment', send)).toMatch(/stops prayer/)
  expect(command(w, 'setAssignment', { ...send, confirm: true })).toBe('')
  expect(d.seat).toBe(8)
  d.pouch = { Lime: 2 }
  expect(remove(station)).toBe('')
  expect(d.pouch).toBeUndefined()
  expect(save().entities[d.id].inv.Lime).toBe(2)
})

it('allows ten unique actions, rejects an eleventh or a duplicate, and applies the inclusive radius to every endpoint', () => {
  const { w, dot, build, order, save } = setup()
  const d = dot()
  const store = build('storehouse', { x: 140, y: 80 })
  const actions: AssignmentAction[] = ['O', 'C', 'R', 'Z', 'X', 'I', 'Fe', 'Cu', 'Ice', 'Lime', 'Orange']
    .map((good, i) => ({ id: 'a' + i, kind: 'deliver', good, target: store.id } as AssignmentAction))
  expect(command(w, 'setAssignment', order(d, actions))).toBeTruthy()
  expect(command(w, 'setAssignment', order(d, actions.slice(0, 10)))).toBe('')
  expect(save().entities[d.id].assignment?.actions).toHaveLength(10)
  const before = structuredClone(d)
  for (const invalid of [
    [actions[0], { ...actions[0], id: 'other' }],
    [{ ...actions[0], target: 'not-a-building' }],
    [{ ...actions[0], kind: 'pray' }],
    [{ ...actions[0], good: 'N' }],
    [{ ...actions[0], completed: true }],
    [null], [{}], [],
  ]) {
    expect(command(w, 'setAssignment', { ...order(d), actions: invalid })).toBeTruthy()
    expect(d).toEqual(before)
  }
  const other = build('storehouse', { x: 180.01, y: 0 })
  const haul = { kind: 'haul', good: 'Fe', source: store.id, target: other.id, id: 'a' } as const
  for (const action of [haul, { ...haul, target: store.id, source: other.id }])
    expect(command(w, 'setAssignment', order(d, [action]))).toMatch(/circle/)
  expect(d).toEqual(before)
})

it('keeps a picked-up shipment bound to the original destination across an area edit and reload', () => {
  const { w, dot, build, order, save } = setup()
  const d = dot()
  const source = build('ironPlant', { inv: { Fe: 3 } })
  const target = build('storehouse', { x: 155 })
  const haul = { id: 'a1', kind: 'haul', source: source.id, target: target.id, good: 'Fe' } as const
  expect(command(w, 'setAssignment', order(d, [haul]))).toBe('')
  for (let i = 0; i < 100 && !d.inv.Fe; i++) step(w)
  expect(d.inv.Fe).toBe(3)
  const edit = order(d, [{ ...haul, id: 'new' }])
  edit.center.x = 90
  expect(command(w, 'setAssignment', edit)).toBe('')
  const copy = save()
  step(copy, 120)
  expect(copy.entities[target.id].inv.Fe).toBe(3)
  expect(copy.entities[d.id].inv.Fe).toBeUndefined()
  expect(copy.entities[source.id].inv.Fe ?? 0).toBe(0)
})
