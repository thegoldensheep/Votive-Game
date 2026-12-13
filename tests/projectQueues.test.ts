import { expect, it } from 'vitest'
import { faith, science } from '../src/curriculum'
import { spawn, type Entity } from '../src/model'
import { projectList, projectSummary } from '../src/projectPanels'
import { crystalNeeds } from '../src/progression'
import { command, step } from '../src/sim'
import { decodeSnapshot, encodeSnapshot } from '../src/snapshot'
import { worldWithoutConstruction } from './fixtures'

function setup() {
  const w = worldWithoutConstruction()
  const f = w.factions.p
  f.autoSpawn = false
  f.age = 2
  f.gift = 'scholar'
  const temple = w.entities[f.temple]
  const base = { owner: 'p', home: f.temple, x: 0, y: 0 }
  const hall = (branch?: Entity['branch']) =>
    spawn(w, { ...base, kind: 'building', type: 'hall', name: 'Science Hall', branch })
  const seat = (post: Entity, level = 1, seat = 0) => spawn(w, {
    ...base, kind: 'dot', post: post.id, seat, level, seated: true,
    dotType: post === temple ? 'faith' : 'scientist',
  })
  const queue = (post: Entity, id: string, tier = 1, extra = {}) =>
    command(w, 'queueProject', { target: post.id, id, tier, ...extra })
  return { w, f, temple, hall, seat, queue }
}

it('preserves the active project plus three ordered tiers across pauses, edits and saves', () => {
  const { w, f, temple, seat, queue } = setup()
  seat(temple, 3)
  expect(command(w, 'ponder', { id: 'spawn' })).toBe('')
  expect(queue(temple, 'spawn', 3)).toBeTruthy()
  expect(queue(temple, 'spawn', 2)).toBe('')
  expect(queue(temple, 'spawn', 3)).toBe('')
  expect(queue(temple, 'revelation')).toBe('')
  expect(queue(temple, 'seats')).toContain('full')
  const edit = (index: number, edit: string) =>
    command(w, 'editProjectQueue', { target: temple.id, index, edit, ...temple.projectQueue![index] })
  expect(edit(0, 'remove')).toBeTruthy()
  expect(edit(1, 'up')).toBeTruthy()
  expect(edit(2, 'up')).toBe('')
  expect(edit(1, 'remove')).toBe('')
  expect(command(w, 'projectAuto', { target: temple.id, enabled: false })).toBe('')
  f.progress.spawn = faith.spawn.costs[0] - 0.05
  step(w, 310)
  const copy = decodeSnapshot(encodeSnapshot(w)).world
  expect(copy.factions.p.ponder).toBe('spawn')
  expect(projectList(copy, 'ponder')).toContain('Queue · 2/3')
  expect(command(copy, 'projectAuto', { target: temple.id, enabled: true })).toBe('')
  step(copy)
  expect(copy.factions.p.levels.spawn).toBe(1)
  expect(copy.factions.p.ponder).toBe('spawn')
  expect(copy.entities[temple.id].projectQueue).toEqual([{ id: 'spawn', tier: 3 }])
})

it('shows exact crystal and staffing shortages, preserves FIFO and returns from temporary work', () => {
  const { w, f, temple, seat, queue } = setup()
  const d = seat(temple, 2)
  f.levels.revelation = f.levels.lime = 1
  temple.inv.Lime = 1
  expect(queue(temple, 'blessing')).toBe('')
  expect(queue(temple, 'spawn')).toBe('')
  expect(crystalNeeds(w)).toEqual({}) // no level III leader
  const warning = '2 more processed Lime crystals needed'
  expect(projectList(w, 'ponder')).toContain(warning)
  expect(projectSummary(w, temple)).toContain(warning)
  step(w, 300)
  expect(f.ponder).toBe('')
  expect(temple.temporaryProject).toBeDefined()
  expect(temple.temporaryProject).not.toBe('spawn')
  temple.inv.Lime = 3
  step(w)
  expect(projectSummary(w, temple)).toContain('level III worshipper')
  expect(temple.inv.Lime).toBe(3)
  d.level = 3
  step(w)
  expect(f.ponder).toBe('blessing')
  expect(temple.temporaryProject).toBeUndefined()
  expect(temple.inv.Lime).toBe(0)
  expect(projectList(w, 'ponder')).not.toContain('Queue blocked')
  f.progress.blessing = faith.blessing.costs[0] - 0.05
  step(w)
  expect(f.ponder).toBe('spawn')
})

it('queues compatible mains only, pays once, and removes fulfilled shared tiers from paused and personal queues', () => {
  const { w, f, temple, hall, seat, queue } = setup()
  const a = hall('industrial'), b = hall('industrial'), c = hall('military'), d = hall('industrial')
  f.levels.industrial = f.levels.speed = 1
  const student = seat(d, 3)
  seat(a, 3)
  seat(b, 3)
  expect(command(w, 'projectAuto', { target: d.id, enabled: false })).toBe('')
  expect(queue(d, 'speed', 2, { actor: student.id })).toBe('')
  expect(command(w, 'queueProject', { all: true, id: 'speed', tier: 2 })).toBe('')
  expect(c.projectQueue).toBeUndefined()
  step(w)
  expect(a.project).toBeUndefined()
  expect(crystalNeeds(w)).toEqual({ Orange: 3 })
  expect(projectList(w, 'research', a.id)).toContain('3 more processed Orange crystals needed')
  temple.inv.Orange = 6
  step(w)
  expect([a.project, b.project, d.project]).toEqual(['speed', 'speed', undefined])
  expect(temple.inv.Orange).toBe(3)
  f.progress.speed = science.speed.costs[1] - 0.05
  step(w)
  expect(f.levels.speed).toBe(2)
  expect([a.project, b.project, d.projectQueue, student.projectQueue]).toEqual(Array(4).fill(undefined))
  expect(() => encodeSnapshot(w)).not.toThrow()
})

it('preserves main, junior and personal queues independently and shows local blockers despite remote progress', () => {
  const { w, f, hall, seat, queue } = setup()
  const a = hall(), b = hall()
  const lead = seat(a, 3), junior = seat(a, 1, 1)
  seat(b, 3)
  f.levels.copper = 1
  a.project = b.project = 'ice'
  expect(queue(a, 'education', 1, { slot: 'fallback' })).toBe('')
  expect(queue(a, 'university', 1, { actor: lead.id })).toBe('')
  expect(queue(a, 'science')).toBe('')
  expect(queue(a, 'speed')).toBeTruthy()
  expect(queue(a, 'orange')).toBeTruthy()
  expect(queue(a, 'revelation')).toBeTruthy()
  step(w)
  expect([a.project, a.fallback, lead.override, junior.override]).toEqual(['ice', 'education', 'university', undefined])
  expect(projectSummary(w, a)).toContain('Free a level III scientist')
  expect(projectList(w, 'research', a.id)).toContain('Research blocked')
  expect(projectList(w, 'research', b.id)).not.toContain('Research blocked')
  f.progress.ice = science.ice.costs[0] - 0.05
  step(w)
  expect(a.project).toBe('science')
  expect(a.fallback).toBe('education')
  expect(lead.override).toBe('university')
})

it('keeps planned successor tiers valid after manual switches and rejects corrupt queues', () => {
  const { w, f, hall, seat, queue } = setup()
  const a = hall()
  seat(a, 3)
  a.project = 'science'
  f.progress.science = 45
  expect(queue(a, 'science', 2)).toBe('')
  expect(command(w, 'research', { target: a.id, id: 'education' })).toBe('')
  expect(a.projectQueue?.map((item) => item.tier)).toEqual([1, 2])
  expect(f.progress.science).toBe(45)
  expect(() => encodeSnapshot(w)).not.toThrow()
  a.projectQueue!.reverse()
  expect(() => encodeSnapshot(w)).toThrow(/project queue/)
  a.projectQueue = [{ id: 'revelation', tier: 1 }]
  expect(() => encodeSnapshot(w)).toThrow(/project queue/)
})

it('retains a personal queue in class and prunes a shared completion before the student returns', () => {
  const { w, f, hall, seat, queue } = setup()
  const a = hall(), b = hall()
  const d = seat(a, 1)
  seat(b, 2)
  const school = spawn(w, { owner: 'p', home: f.temple, x: 0, y: 0, kind: 'building', type: 'university' })
  d.override = b.project = 'science'
  expect(queue(a, 'science', 2, { actor: d.id })).toBe('')
  expect(command(w, 'assign', { actor: d.id, target: school.id })).toBe('')
  d.seated = true
  f.progress.science = science.science.costs[0] - 0.05
  step(w)
  expect(d.training?.override).toBeUndefined()
  expect(d.projectQueue).toEqual([{ id: 'science', tier: 2 }])
  const copy = decodeSnapshot(encodeSnapshot(w)).world
  step(copy, 330)
  expect(copy.entities[d.id].override).toBe('science')
  expect(copy.entities[d.id].projectQueue).toBeUndefined()
  expect(() => encodeSnapshot(copy)).not.toThrow()
})

it('rejects a full all-halls queue atomically and never starts a future tier without its predecessor', () => {
  const { w, hall, queue } = setup()
  const a = hall(), b = hall()
  expect(queue(b, 'science')).toBe('')
  expect(queue(b, 'science', 2)).toBe('')
  expect(queue(b, 'science', 3)).toBe('')
  expect(command(w, 'queueProject', { id: 'education', tier: 1, all: true })).toContain('full')
  expect(a.projectQueue).toBeUndefined()
  expect(command(w, 'queueProject', { id: 'science', tier: 2, all: true })).toBeTruthy()
  expect(a.projectQueue).toBeUndefined()
  expect(queue(a, 'education', 1, { actor: b.id })).toBeTruthy()
})
