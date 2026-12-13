import { expect, it } from 'vitest'
import { science } from '../src/curriculum'
import { spawn, type AssignmentAction, type DotType, type Entity } from '../src/model'
import { supplyIssue } from '../src/outpost'
import { manaRate, scientistProject } from '../src/progression'
import { command, step } from '../src/sim'
import { decodeSnapshot, encodeSnapshot } from '../src/snapshot'
import { worldWithoutConstruction } from './fixtures'

function setup() {
  const w = worldWithoutConstruction()
  const f = w.factions.p
  f.age = 2
  f.gift = 'scholar'
  f.autoSpawn = false
  f.levels = { station: 1, military: 1, revelation: 1, outpost: 1, bolt: 1 }
  command(w, 'hold')
  const temple = w.entities[f.temple]
  const base = { x: 0, y: 0, owner: f.id, home: temple.id }
  const building = (type: string, x = 30) =>
    spawn(w, { ...base, kind: 'building', name: type, type, x })
  const dot = (dotType: DotType, fields: Partial<Entity> = {}) =>
    spawn(w, { ...base, kind: 'dot', dotType, ...fields })
  const assign = (d: Entity, actions: AssignmentAction[]) =>
    command(w, 'setAssignment', { actor: d.id, actions, center: { x: 50, y: 0 }, radius: 125 })
  return { w, f, temple, building, dot, assign }
}

it('works on the chosen tier before hall duty, respecting pauses and suspending personal orders', () => {
  const { w, f, building, dot, assign } = setup()
  const hall = building('hall')
  const d = dot('scientist', { post: hall.id, seat: 0, seated: true, override: 'education' })
  hall.project = 'copper'
  delete f.levels.military
  delete f.levels.station
  delete f.levels.outpost
  const personal = { actor: d.id, target: hall.id, id: 'military', tier: 1 }
  expect(command(w, 'queueProject', personal)).toBe('')
  expect(assign(d, [
    { id: 'hall', kind: 'hallDuty', post: hall.id },
    { id: 'methods', kind: 'research', post: hall.id, project: 'science', tier: 1 },
  ])).toBe('')
  expect(command(w, 'research', { ...personal, id: 'copper' })).toMatch(/assignment/i)
  expect(command(w, 'queueProject', { ...personal, id: 'science' })).toMatch(/assignment/i)
  expect(command(w, 'editProjectQueue', { ...personal, index: 0, edit: 'remove' })).toMatch(/assignment/i)
  step(w, 100)
  expect(d.assignment?.activeActionId).toBe('methods')
  expect(f.progress.science).toBeGreaterThan(0)
  expect(f.progress.copper).toBeUndefined()
  expect(f.progress.education).toBeUndefined()
  expect(command(w, 'projectAuto', { target: hall.id, enabled: false })).toBe('')
  const stopped = f.progress.science
  step(w, 100)
  expect(f.progress.science).toBe(stopped)
  expect(d.status).toMatch(/paused/i)
  expect(command(w, 'projectAuto', { target: hall.id, enabled: true })).toBe('')
  f.progress.science = science.science.costs[0] - 0.05
  step(w, 10)
  expect(d.assignment?.actions[1].completed).toBe(true)
  expect(d.assignment?.activeActionId).toBe('hall')
  expect(f.progress.copper).toBeGreaterThan(0)
  const copy = decodeSnapshot(encodeSnapshot(w)).world
  const restored = copy.entities[d.id]
  expect(command(copy, 'clearAssignment', {
    actor: d.id, expectedRevision: restored.assignment?.revision, confirm: true,
  })).toBe('')
  expect(scientistProject(copy, restored)).toBe('education')
  expect(restored.projectQueue).toEqual([{ id: 'military', tier: 1 }])
})

it('marks named tiers completed by a different scientist and never picks up unassigned projects', () => {
  const { w, f, building, dot, assign } = setup()
  const hall = building('hall')
  const other = building('hall', 80)
  const d = dot('scientist')
  dot('scientist', { post: other.id, seat: 0, seated: true })
  other.project = 'science'
  f.progress.science = science.science.costs[0] - 0.05
  expect(assign(d, [{ id: 'specific', kind: 'research', post: hall.id, project: 'science', tier: 1 }])).toBe('')
  step(w)
  expect(d.assignment?.actions[0].completed).toBe(true)
  expect(d.assignment?.arriving).toBe(true)
  expect(command(w, 'projectAuto', { target: other.id, enabled: false })).toBe('')
  step(w, 600)
  expect(hall.project).toBeUndefined()
  expect(scientistProject(w, d)).toBe('')
  expect(d.status).toMatch(/complete/i)
  expect(f.progress).toEqual({})
  expect(() => encodeSnapshot(w)).not.toThrow()
})

it('never spends a crystal fee on an individual assignment or resumes a paused personal queue', () => {
  const { w, f, building, dot, assign, temple } = setup()
  f.levels.speed = f.levels.industrial = 1
  const hall = building('hall')
  hall.branch = 'industrial'
  temple.inv.Orange = 10
  const d = dot('scientist', { post: hall.id, seat: 0, seated: true, level: 3 })
  const action: AssignmentAction = { id: 'speed', kind: 'research', post: hall.id, project: 'speed', tier: 2 }
  expect(assign(d, [action])).toBeTruthy()
  expect(command(w, 'queueProject', { actor: d.id, target: hall.id, id: 'speed', tier: 2 })).toBe('')
  expect(assign(d, [{ id: 'hall', kind: 'hallDuty', post: hall.id }])).toBe('')
  step(w, 500)
  expect(temple.inv.Orange).toBe(10)
  expect(d.projectQueue).toHaveLength(1)
  expect(d.override).toBeUndefined()
  expect(f.progress.speed).toBeUndefined()
  expect(command(w, 'research', { target: hall.id, id: 'speed' })).toBe('')
  expect(temple.inv.Orange).toBe(7)
  expect(command(w, 'setAssignment', {
    actor: d.id, expectedRevision: d.assignment?.revision, center: { x: 0, y: 0 }, radius: 100, actions: [action],
  })).toBe('')
  step(w, 200)
  expect(f.progress.speed).toBeGreaterThan(0)
  expect(temple.inv.Orange).toBe(7)
})

it('preserves prayer and resumes it after sleep', () => {
  const { w, f, dot, assign, temple } = setup()
  const d = dot('faith')
  f.ponder = 'spawn'
  expect(assign(d, [{ id: 'prayer', kind: 'pray', post: temple.id }])).toBe('')
  step(w, 100)
  expect(manaRate(w)).toBeGreaterThan(0)
  expect(f.progress.spawn).toBeGreaterThan(0)
  d.energy = 1
  step(w)
  expect(manaRate(w)).toBe(0)
  step(w, 1320)
  expect(d.assignment?.activeActionId).toBe('prayer')
  expect(manaRate(w)).toBeGreaterThan(0)
})

it('keeps named crystal sources and colors across saves, respects reserves and resumes station duty after recall', () => {
  const { w, dot, assign, building, temple } = setup()
  const station = building('station')
  station.improvements = { outpost: 1 }
  const soldier = dot('military')
  const caster = dot('faith', { level: 2, fieldSpells: ['violetBolt'] })
  const store = building('storehouse', 170)
  store.inv = { Purple: 4, Lime: 5 }
  temple.inv = { Purple: 1, Lime: 8 }
  const duty = { id: 'duty', kind: 'stationDuty', post: station.id } as const
  expect(assign(soldier, [duty])).toBe('')
  expect(assign(caster, [duty, { id: 'get', kind: 'resupply', post: station.id, source: store.id, good: 'Purple' }])).toBe('')
  step(w, 40)
  expect(caster.gathering).toBe(store.id)
  expect(caster.assignment?.activeActionId).toBe('get')
  const copy = decodeSnapshot(encodeSnapshot(w)).world
  step(copy, 200)
  const d = copy.entities[caster.id]
  const s = copy.entities[soldier.id]
  expect(d.pouch).toEqual({ Purple: 2 })
  expect(copy.entities[store.id].inv).toEqual({ Purple: 2, Lime: 5 })
  expect(copy.entities[temple.id].inv).toEqual({ Purple: 1, Lime: 8 })
  expect(supplyIssue(copy, d)).toMatch(/reserve/)
  expect(command(copy, 'move', { actor: station.id, x: 300, y: 0 })).toBe('')
  step(copy, 200)
  expect(d.deployed && s.deployed).toBe(true)
  expect(d.assignment?.activeActionId).toBeUndefined()
  expect(command(copy, 'recall', { actor: station.id })).toBe('')
  step(copy, 200)
  for (const member of [s, d]) {
    expect(member.seated).toBe(true)
    expect(member.assignment?.activeActionId).toBe('duty')
  }
})
